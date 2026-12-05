// ==== R&D Materials: edits to the save ====
// Putting materials straight into the Storage Box, and finishing research steps. The sums are in 43-rnd-costs.js and
// the page in 44-rnd-tab.js (which also has the Reward Box send).

// rndFitPlan(): a rndSendPlan() cut down to the free Storage Box slots (one per unit), filling in the plan's order.
function rndFitPlan(plan, free) {
  const out = [];
  let left = free;
  for (const p of plan) {
    const num = Math.min(p.num, left);
    if (num > 0) out.push(Object.assign({}, p, { num }));
    left -= num;
  }
  return out;
}

// rndAddToStorage(): each unit of the plan as a new item (or raw mushroom) in a free slot. Returns how many went in.
function rndAddToStorage(plan) {
  let added = 0;
  for (const p of plan) for (let k = 0; k < p.num; k++) {
    const i = storageFreeSlotIndex();
    if (i < 0) return added;
    if (MSR_INDEX[p.id]) storagePutMushroom(i, p.id, false, added); else storagePutItem(i, p.id, added);
    added++;
  }
  return added;
}

// rndTake(): removes n of a material or mushroom as the game does: from the played fighter's Death Bag first, then the
// Storage Box. Grilled mushrooms are left. Returns how many were removed.
function rndTake(id, n) {
  const cl = SAVE.cl;
  let left = n;
  const c = rndPlayedFighter();
  for (const [ list, idKey ] of [ [ 'psitems', 'itemId' ], [ 'psmsrs', 'msrid' ] ]) {
    const bag = arr(c && c[list]);
    for (let i = bag.length - 1; i >= 0 && left > 0; i--) {
      if (bag[i][idKey] !== id || (list === 'psmsrs' && Number(bag[i].cooked))) continue;
      bag.splice(i, 1);
      left--;
    }
  }
  for (let i = 0; i < cl.slots.length && left > 0; i++) {
    const s = cl.slots[i];
    for (const [ key, list, idKey ] of [ [ 'eitemid', 'items', 'itemId' ], [ 'emsrid', 'msrs', 'msrid' ] ]) {
      if (!s[key] || s[key] === '-1') continue;
      const at = arr(cl[list]).findIndex(x => x[key] === s[key]);
      if (at < 0 || cl[list][at][idKey] !== id || (list === 'msrs' && Number(cl[list][at].cooked))) continue;
      cl[list].splice(at, 1);
      cl.slots[i] = sbEmptySlot(i);
      left--;
      break;
    }
  }
  return n - left;
}

// rndMidRun(): the save is paused in a run. Choku-Funsha is out of reach then, and the SPLithium in the save belongs to
// the run, so nothing is researched.
const RND_MID_RUN = 'This save is in the middle of a run. Research is done in the Waiting Room, so end the run first (Current Run tab), download, and load that save.';
function rndMidRun() { return !!(SAVE && SAVE.soul && SAVE.soul.pause); }

/**
 * Whether the next steps of the given parts can all be researched together now.
 * @returns {{steps: Array, materials: Array<{id, num, storage, bag}>, spirit: number, tank: number, problem: string}}
 *   materials says how many of each would come from the Storage Box and the Death Bag; problem is '' when it can go ahead.
 */
function rndResearchCheck(ptids) {
  const onHand = rndOnHand(), wanted = new Set(ptids);
  const steps = rndNextSteps(SAVE.user_research, { uncap: true, unrevealed: true, ps: true }, onHand).filter(s => wanted.has(s.ptid));
  const total = rndSum(steps), tank = Number(SAVE.soul.spirit) || 0;
  const short = rndAllocate([ total ], onHand)[0].short;
  const materials = total.materials.map(([ id, num ]) => {
    const bag = Math.min(num, onHand.bag.get(id) || 0);
    return { id, num, bag, storage: Math.min(num - bag, onHand.storage.get(id) || 0) };
  });
  let problem = '';
  if (rndMidRun()) problem = RND_MID_RUN;
  else if (!steps.length || steps.length !== wanted.size) problem = 'Some of these parts have no step that can be researched now.';
  else if (short.length) problem = `Not enough materials: short ${short.map(([ id, n ]) => `${n} ${rndMatName(id)}`).join(', ')}.`;
  else if (total.spirit > tank) problem = `Not enough SPLithium: ${rndNum(total.spirit)} needed, ${rndNum(tank)} in the tank.`;
  return { steps, materials, spirit: total.spirit, tank, problem };
}

// rndCountSpent(): adds paid SPLithium to the account's total spent (a string in the save). A save without the total
// doesn't gain it.
function rndCountSpent(spirit) {
  const money = SAVE.playlog && SAVE.playlog[0] && SAVE.playlog[0].money;
  if (!money || !('total_use_spirit' in money)) return;
  const sum = BigInt(Math.trunc(Number(money.total_use_spirit) || 0)) + BigInt(spirit);
  money.total_use_spirit = typeof money.total_use_spirit === 'string' ? String(sum) : Number(sum);
}

// rndDevelopedOfRarity(): how many different parts of a rarity (the stars) have been developed.
function rndDevelopedOfRarity(rarity) {
  const ids = arr(SAVE.user_research).filter(r => r && r.research_type === 'FINISHED').map(r => r.ptid);
  return Array.from(new Set(ids)).filter(id => PT_INDEX[id] && Number(PT_INDEX[id].rarity) === rarity).length;
}

// rndCreditQuests(): brings taken "develop N different parts of a rarity" quests up to date, as the game's own check
// does: progress becomes the number developed (up to the goal) and never goes down. Quests not taken are left alone.
// Returns [{qid, from, to, max}] for the ones that moved.
function rndCreditQuests() {
  const q = questData(), moved = [];
  if (!q) return moved;
  const param = (rows, qid, no) => { const r = arr(rows).find(x => x.qid === qid && Number(x.no) === no); return r && r.val; };
  for (const o of q.ord) {
    const m = questMeta().byId[o.qid];
    if (!m || m.type !== 'QUESTTP_PARTRANDD') continue;
    if (param(AP.questParamStr, o.qid, 0) !== 'DEVELOP' || param(AP.questParamStr, o.qid, 1) !== 'RARITY') continue;
    const count = rndDevelopedOfRarity(Number(param(AP.questParamInt, o.qid, 0)));
    const from = Number(o.prgnow) || 0, to = Math.min(count, Number(o.prgmax) || 0);
    if (to <= from) continue;
    o.prgnow = to;
    moved.push({ qid: o.qid, from, to, max: o.prgmax });
  }
  return moved;
}

// rndResearch(): finishes the next step of each part, paying materials and SPLithium. It keeps the next-step entries,
// Funshots, "Research done" and the developed-parts count in step, as the Research tab does, and also counts the
// spending and credits research quests. Nothing changes if rndResearchCheck() has a problem.
function rndResearch(ptids) {
  const c = rndResearchCheck(ptids);
  if (c.problem) return c;
  const before = stampTotalsNow(), doneBefore = researchCountsNow();
  for (const m of c.materials) rndTake(m.id, m.num);
  SAVE.soul.spirit = c.tank - c.spirit;
  for (const s of c.steps) researchFinishStep(SAVE.user_research, s.ptid, s.lvl);
  normalizeResearchMarkers(SAVE.user_research);
  adjustStampFromResearch(before);
  adjustResearchDone(doneBefore);
  rndCountSpent(c.spirit);
  c.quests = rndCreditQuests();
  return c;
}
