// ==== R&D costs (Items > R&D Materials) ====
// What the Choku-Funsha R&D screen charges per research level, and what is still needed to finish research.
// The formulas are the game's own (docs/rnd-costs.md). No page code here, and nothing here writes to the save.
//
// "Level" here is always the raw level stored in user_research (1 = developing the part), not the in-game +n.

// rndTimes100(): the master table's decimals reach the game's formulas as integers 100 times as large, rounded to the
// nearest (1.14 gives 114, not 113). Checked against the in-game R&D screen (docs/rnd-costs.md, "Times 100").
function rndTimes100(v) { return Math.round((Number(v) || 0) * 100); }

// rndMaterialCount(): how many of material i (1-5) a master_part_research row asks for to reach raw level lvl.
// Native GetPartResearchItemNum: add_lv is the level the extra starts from, then it grows every level.
function rndMaterialCount(row, i, lvl) {
  if (lvl <= 1) return Math.trunc(rndTimes100(row[`craft_mate${i}_num`]) / 100);
  const base = rndTimes100(row[`lvup_mate${i}_num`]), from = Number(row[`lvup_mate${i}_add_lv`]) || 0;
  if (lvl < from) return Math.trunc(base / 100);
  return Math.trunc((base + (lvl - from) * rndTimes100(row[`lvup_mate${i}_add_num`])) / 100);
}

// rndMaterials(): [[material id, count], ...] for one level of a row; materials that come to 0 are left off, as in game.
function rndMaterials(row, lvl) {
  const out = [];
  for (let i = 1; i <= 5; i++) {
    const id = row[`mate${i}_id`];
    if (!id) continue;
    const n = rndMaterialCount(row, i, lvl);
    if (n > 0) out.push([ id, n ]);
  }
  return out;
}

// rndSpirit(): SPLithium to reach raw level lvl. Native GetPartResearchSpiritNum: the level-up price compounds, in
// 64-bit integer fixed point, so it is done in BigInt the same way (a float power drifts).
function rndSpirit(row, lvl) {
  if (lvl <= 1) return Number(row.craft_spirit) || 0;
  const base = BigInt(Math.trunc(Number(row.lvup_spirit) || 0)), c = BigInt(rndTimes100(row.lvup_spirit_c)), H = BigInt(100);
  if (lvl === 2) return Number(base * c / H);
  const steps = lvl - 2;
  let p = c;
  for (let i = 0; i < steps; i++) { p *= c; if (i >= 5) p /= H; }
  for (let i = steps; i < 5; i++) p *= H;
  return Number(base * p / BigInt('1000000000000'));
}

// ---- which parts and levels count ----
// scope values, in the order the tab offers them
const RND_SCOPES = [ [ 'next', 'Next step only' ], [ 'known', 'Known parts' ], [ 'chains', 'Known chains' ], [ 'all', 'Everything' ], [ 'pins', 'Pinned parts' ] ];

// master_part_research by ptid, rebuilt when another masters.db is loaded.
let RND_ROWS = null, RND_ROWS_FOR = null;
function rndRow(ptid) {
  if (RND_ROWS_FOR !== AP) { RND_ROWS = new Map(arr(AP.partresearch).map(r => [ r.ptid, r ])); RND_ROWS_FOR = AP; }
  return RND_ROWS.get(ptid) || null;
}

// rndPartAllowed(): the same parts the Research tab's bulk buttons allow; PS-only ones on request.
function rndPartAllowed(ptid, includePs) {
  if (!PT_INDEX[ptid] || !rndRow(ptid)) return false;
  if (isResearchAllowed(ptid)) return true;
  return !!includePs && isPsOnlyPart(ptid) && !RESEARCH_BLOCKLIST.has(ptid) && !hasNoBlueprint(ptid);
}

// rndChain(): the whole upgrade chain of a part, first tier first (like chainOf, but without scanning every part).
function rndChain(ptid) {
  let root = ptid, guard = 0;
  while (guard++ < 50 && prevPtid(root)) root = prevPtid(root);
  const out = [ root ];
  guard = 0;
  while (guard++ < 50) {
    const next = (PT_INDEX[out[out.length - 1]] || {}).nextptid;
    if (!next || !PT_INDEX[next]) break;
    out.push(next);
  }
  return out;
}

// the part's maker (master_part.drcat), for the Maker filter
const RND_MAKERS = [ [ 'DRCAT_HOMECENTER', 'D.O.D. ARMS' ], [ 'DRCAT_MILITARY', 'War Ensemble' ], [ 'DRCAT_FANTASY', 'Candle Wolf' ], [ 'DRCAT_SPORT', 'M.I.L.K.' ] ];
const RND_KINDS = [ 'Weapon', 'Head', 'Chest (TOPS)', 'Pants (BTM)' ];
// rndPartMatches(): the Part and Maker filters; an empty one lets everything through.
function rndPartMatches(ptid, opt) {
  const p = PT_INDEX[ptid];
  return (!opt.kind || partSlotLabel(p) === opt.kind) && (!opt.maker || p.drcat === opt.maker);
}

// rndState(): what the save's research list says. top: ptid -> highest FINISHED level; entries: ptid -> its entries.
function rndState(research) {
  const top = new Map(), entries = new Map();
  for (const r of arr(research)) {
    if (!r || !r.ptid) continue;
    (entries.get(r.ptid) || entries.set(r.ptid, []).get(r.ptid)).push(r);
    if (r.research_type === 'FINISHED' && Number(r.lvl) > (top.get(r.ptid) || 0)) top.set(r.ptid, Number(r.lvl));
  }
  return { top, entries };
}

// rndNextLevel(): the level the R&D screen offers for a part now (its LEVELUP / REMODEL / blueprint entry), or 0.
function rndNextLevel(state, ptid) {
  const top = state.top.get(ptid) || 0, max = maxPartLevel(PT_INDEX[ptid]) || 1;
  for (const r of state.entries.get(ptid) || []) {
    if (r.research_type === 'FINISHED') continue;
    const l = Number(r.lvl) || 1;
    if (l > top && l <= max) return l;
  }
  return 0;
}

const rndLevelsFrom = (top, to) => { const out = []; for (let l = top + 1; l <= to; l++) out.push(l); return out; };

/**
 * The parts and levels a scope counts.
 * @param {object} opt { scope, uncap, unrevealed, ps, pins, kind, maker }: pins is { ptid: target raw level } for the
 *   'pins' scope, which ignores every other switch and filter; kind and maker are rndPartMatches() filters.
 * @returns {Array<{ptid:string, levels:number[], unrevealed:boolean}>} only parts with at least one level left.
 */
function rndParts(research, opt) {
  const state = rndState(research), want = new Map();
  const unrevealed = ptid => researchKnownState(research, ptid) === 'unrevealed';
  const put = (ptid, levels) => {
    if (!levels.length || !rndPartAllowed(ptid, opt.ps)) return;
    if (!opt.uncap && PT_INDEX[ptid].is_limitbreak) return;
    if (!opt.unrevealed && unrevealed(ptid)) return;
    if (!rndPartMatches(ptid, opt)) return;
    want.set(ptid, levels);
  };
  const toMax = ptid => put(ptid, rndLevelsFrom(state.top.get(ptid) || 0, maxPartLevel(PT_INDEX[ptid]) || 1));
  const known = [ ...state.entries.keys() ].filter(id => PT_INDEX[id] && (opt.unrevealed || !unrevealed(id)));
  if (opt.scope === 'next') {
    for (const id of known) { const l = rndNextLevel(state, id); if (l) put(id, [ l ]); }
  } else if (opt.scope === 'known') {
    known.forEach(toMax);
  } else if (opt.scope === 'all') {
    arr(AP.partresearch).map(r => r.ptid).filter(id => PT_INDEX[id]).forEach(toMax);
  } else if (opt.scope === 'pins') {
    // a pinned part needs every earlier tier of its chain maxed first
    const target = new Map();
    const raise = (id, l) => target.set(id, Math.max(target.get(id) || 0, l));
    for (const [ id, to ] of Object.entries(opt.pins || {})) {
      if (!PT_INDEX[id]) continue;
      const chain = rndChain(id);
      for (const before of chain.slice(0, chain.indexOf(id))) raise(before, maxPartLevel(PT_INDEX[before]) || 1);
      raise(id, Math.min(Number(to) || 1, maxPartLevel(PT_INDEX[id]) || 1));
    }
    // pins are explicit, so the Uncap and unrevealed switches don't hide them
    for (const [ id, to ] of target) {
      const levels = rndLevelsFrom(state.top.get(id) || 0, to);
      if (levels.length && rndPartAllowed(id, true)) want.set(id, levels);
    }
  } else {
    const seen = new Set();
    for (const id of known) for (const c of rndChain(id)) if (!seen.has(c)) { seen.add(c); toMax(c); }
  }
  return [ ...want ].map(([ ptid, levels ]) => ({ ptid, levels, unrevealed: unrevealed(ptid) }));
}

/**
 * Materials and SPLithium for the parts of rndParts().
 * @returns {{materials: Map<string, {id, need, normal, uncap, users: Array<{ptid, total, levels: number[][]}>}>,
 *            parts: number, levels: number, units: number, spirit: number}}  users.levels holds [raw level, count].
 */
function rndTotals(parts) {
  const materials = new Map();
  let levels = 0, units = 0, spirit = 0;
  for (const p of parts) {
    const row = rndRow(p.ptid), uncap = !!PT_INDEX[p.ptid].is_limitbreak, mine = new Map();
    for (const l of p.levels) {
      levels++;
      spirit += rndSpirit(row, l);
      for (const [ id, n ] of rndMaterials(row, l)) {
        let m = materials.get(id);
        if (!m) materials.set(id, m = { id, need: 0, normal: 0, uncap: 0, users: [] });
        m.need += n; m[uncap ? 'uncap' : 'normal'] += n; units += n;
        let u = mine.get(id);
        if (!u) { mine.set(id, u = { ptid: p.ptid, total: 0, levels: [], spirit: 0 }); m.users.push(u); }
        u.total += n; u.levels.push([ l, n ]);
      }
    }
    // SPLithium is the price of the part's counted levels as a whole, not of one material
    const price = p.levels.reduce((a, l) => a + rndSpirit(row, l), 0);
    for (const u of mine.values()) u.spirit = price;
  }
  return { materials, parts: parts.length, levels, units, spirit };
}

// rndPlayedFighter(): the fighter being played (state USE; the editor's crntcid when none is).
function rndPlayedFighter() {
  const chrs = arr(SAVE && SAVE.soul && SAVE.soul.chrs);
  return chrs.find(c => c && c.state === 'USE') || chrs.find(c => c && c.cid === SAVE.soul.crntcid) || null;
}

/**
 * Where the account's materials and mushrooms are. The R&D screen counts storage + bag (the Storage Box and the played
 * fighter's Death Bag); others (other fighters' bags) and reward (the Reward Box) are only for information.
 * Grilled mushrooms don't count.
 * @returns {{storage: Map, bag: Map, others: Map, reward: Map}} id -> count
 */
function rndOnHand() {
  const out = { storage: new Map(), bag: new Map(), others: new Map(), reward: new Map() };
  const add = (m, id, n = 1) => { if (id) m.set(id, (m.get(id) || 0) + n); };
  const cl = SAVE.cl || {};
  const items = new Map(arr(cl.items).map(p => [ p.eitemid, p ])), msrs = new Map(arr(cl.msrs).map(p => [ p.emsrid, p ]));
  for (const s of arr(cl.slots)) {
    const it = items.get(s.eitemid), ms = msrs.get(s.emsrid);
    if (it) add(out.storage, it.itemId);
    if (ms && !Number(ms.cooked)) add(out.storage, ms.msrid);
  }
  const played = rndPlayedFighter();
  for (const c of arr(SAVE.soul && SAVE.soul.chrs)) {
    if (!c || c.state === 'DUMMY') continue;
    const to = c === played ? out.bag : out.others;
    for (const i of arr(c.psitems)) add(to, i.itemId);
    for (const i of arr(c.psmsrs)) if (!Number(i.cooked)) add(to, i.msrid);
  }
  for (const p of arr(SAVE.presents)) if (p && /^ITTP_|MUSHROOM|^MSR/.test(String(p.type))) add(out.reward, p.val0, Number(p.num) || 1);
  return out;
}

// rndHave(): what the R&D screen would count for one material.
function rndHave(onHand, id) { return (onHand.storage.get(id) || 0) + (onHand.bag.get(id) || 0); }

// rndNextSteps(): the next research step of every part the options allow (unrevealed blueprints can't be researched),
// each with what it is short of on its own. short: [[material id, how many more], ...].
function rndNextSteps(research, opt, onHand) {
  return rndParts(research, Object.assign({}, opt, { scope: 'next' })).filter(p => !p.unrevealed).map(p => {
    const row = rndRow(p.ptid), lvl = p.levels[0], materials = rndMaterials(row, lvl);
    const short = materials.map(([ id, n ]) => [ id, n - rndHave(onHand, id) ]).filter(x => x[1] > 0);
    return { ptid: p.ptid, lvl, materials, spirit: rndSpirit(row, lvl), short, shortUnits: short.reduce((a, x) => a + x[1], 0) };
  });
}

// rndReadyNow(): the next research steps whose materials are all on hand (each checked on its own, not added up).
function rndReadyNow(research, opt, onHand) { return rndNextSteps(research, opt, onHand).filter(s => !s.shortUnits); }

/**
 * Hands out what is on hand to a list of steps, first come first served: an earlier step claims what it can even when
 * it ends up short.
 * @param {Array<{materials: Array}>} steps  materials: [[id, count], ...]
 * @returns {Array<{short: Array, shortUnits: number}>} in the same order
 */
function rndAllocate(steps, onHand) {
  const left = new Map();
  const have = id => left.has(id) ? left.get(id) : rndHave(onHand, id);
  return steps.map(s => {
    const short = [];
    for (const [ id, n ] of s.materials) {
      const take = Math.min(n, have(id));
      left.set(id, have(id) - take);
      if (take < n) short.push([ id, n - take ]);
    }
    return { short, shortUnits: short.reduce((a, x) => a + x[1], 0) };
  });
}

// rndSum(): the materials and SPLithium of several steps added together.
function rndSum(steps) {
  const m = new Map();
  let spirit = 0;
  for (const s of steps) { spirit += s.spirit; for (const [ id, n ] of s.materials) m.set(id, (m.get(id) || 0) + n); }
  return { materials: [ ...m ], spirit };
}

// rndPinPlan(): the pins in rank order (first = most wanted), each with what it needs beyond the pins above it, and how
// far what is on hand goes when handed out in that order.
function rndPinPlan(research, pins, onHand) {
  const claimed = new Set();
  const list = Object.keys(pins || {}).filter(id => PT_INDEX[id] && rndRow(id)).map(ptid => {
    const levels = [];
    for (const p of rndParts(research, { scope: 'pins', pins: { [ptid]: pins[ptid] } })) {
      const row = rndRow(p.ptid);
      for (const l of p.levels) {
        const key = p.ptid + ':' + l;
        if (claimed.has(key)) continue;
        claimed.add(key);
        levels.push({ materials: rndMaterials(row, l), spirit: rndSpirit(row, l) });
      }
    }
    return Object.assign({ ptid, levels: levels.length }, rndSum(levels));
  });
  const got = rndAllocate(list, onHand);
  return list.map((p, i) => Object.assign(p, got[i]));
}

/**
 * R&D materials held beyond everything left to research in a scope ('all' or 'chains'), Uncap and unrevealed
 * blueprints included and no part filters. Mushrooms are left out: skills use them too.
 */
function rndSpare(research, scope, ps, onHand) {
  const need = rndTotals(rndParts(research, { scope, uncap: true, unrevealed: true, ps })).materials;
  const ids = new Set();
  for (const r of arr(AP.partresearch)) for (let i = 1; i <= 5; i++) if (r[`mate${i}_id`] && !MSR_INDEX[r[`mate${i}_id`]]) ids.add(r[`mate${i}_id`]);
  return [ ...ids ].map(id => {
    const storage = onHand.storage.get(id) || 0, bag = onHand.bag.get(id) || 0, n = (need.get(id) || {}).need || 0;
    const spare = Math.max(0, storage + bag - n);
    return { id, name: (ITEM_INDEX[id] || {}).name || id, storage, bag, need: n, spare };
  }).filter(r => r.spare > 0).sort((a, b) => b.spare - a.spare || a.name.localeCompare(b.name));
}

// rndMaterialRows(): one row per material of totals, with where the account has it and what is still missing.
function rndMaterialRows(totals, onHand) {
  return [ ...totals.materials.values() ].map(m => {
    const storage = onHand.storage.get(m.id) || 0, bag = onHand.bag.get(m.id) || 0;
    return Object.assign({ name: (ITEM_INDEX[m.id] || MSR_INDEX[m.id] || {}).name || m.id, storage, bag, others: onHand.others.get(m.id) || 0, reward: onHand.reward.get(m.id) || 0, missing: Math.max(0, m.need - storage - bag) }, m);
  });
}

/**
 * What "send missing" would put in the Reward Box: per material, what is missing less what already waits there, up to cap.
 * @returns {Array<{id:string, name:string, num:number}>}
 */
function rndSendPlan(rows, cap) {
  const most = Math.max(1, Math.min(Math.floor(Number(cap) || 0) || 1, RB_NUM_MAX));
  return rows.map(r => ({ id: r.id, name: r.name, num: Math.min(most, Math.max(0, r.missing - r.reward)) })).filter(p => p.num > 0);
}

// rndShopCsv(): the shopping list on its own: one row per material the pinned parts need, most missing first.
function rndShopCsv(research, pins, onHand) {
  const totals = rndTotals(rndParts(research, { scope: 'pins', pins }));
  const rows = rndMaterialRows(totals, onHand).sort((a, b) => b.missing - a.missing || a.name.localeCompare(b.name));
  const line = cells => cells.map(csvCell).join(',');
  const L = [ line([ 'R&D shopping list', `${totals.parts} parts`, `${totals.levels} levels`, `${totals.spirit} SPLithium` ]), '' ];
  L.push(line([ 'Material', 'Needed', 'Storage Box', 'Death Bag', 'Missing', 'Other fighters\' bags', 'Reward Box' ]));
  for (const r of rows) L.push(line([ r.name, r.need, r.storage, r.bag, r.missing, r.others, r.reward ]));
  return '﻿' + L.join('\r\n') + '\r\n';
}

// rndCsv(): the material list, then each part level's SPLithium, then which part needs how many at each level (UTF-8 BOM and CRLF for spreadsheets).
function rndCsv(parts, onHand, title) {
  const totals = rndTotals(parts), rows = rndMaterialRows(totals, onHand).sort((a, b) => b.missing - a.missing || a.name.localeCompare(b.name));
  const line = cells => cells.map(csvCell).join(',');
  const L = [ line([ 'R&D materials', title, `${totals.parts} parts`, `${totals.levels} levels`, `${totals.spirit} SPLithium` ]), '' ];
  L.push(line([ 'Material', 'Needed', 'Normal', 'Uncap', 'Storage Box', 'Death Bag', 'Missing', 'Other fighters\' bags', 'Reward Box', 'Material ID' ]));
  for (const r of rows) L.push(line([ r.name, r.need, r.normal, r.uncap, r.storage, r.bag, r.missing, r.others, r.reward, r.id ]));
  L.push('', line([ 'Part', 'Uncap', 'Level', 'SPLithium', 'Part ID' ]));
  for (const x of parts) {
    const p = PT_INDEX[x.ptid], row = rndRow(x.ptid);
    for (const l of x.levels) L.push(line([ p.name, p.is_limitbreak ? 'yes' : '', '+' + displayFromRaw(p, l), rndSpirit(row, l), x.ptid ]));
  }
  L.push('', line([ 'Material', 'Part', 'Uncap', 'Level', 'Count', 'Part ID' ]));
  for (const r of rows) for (const u of r.users) {
    const p = PT_INDEX[u.ptid];
    for (const [ l, n ] of u.levels) L.push(line([ r.name, p.name, p.is_limitbreak ? 'yes' : '', '+' + displayFromRaw(p, l), n, u.ptid ]));
  }
  return '﻿' + L.join('\r\n') + '\r\n';
}
