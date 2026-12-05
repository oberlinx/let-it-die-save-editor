#!/usr/bin/env node
// R&D cost checks (Items > R&D Materials).
//
//   node tools/rnd-test.js [save.sav ...]
//
// 1. Formulas: the three rows read off the in-game R&D screen (docs/rnd-costs.md, "Checked in game") give the same
//    figures, the table's decimals convert to the nearest hundredth, and the SPLithium fixed point agrees with exact integer powers.
// 2. Table: every researchable part gives whole, non-negative counts at every level, and every material has a name.
// 3. Saves (default: those in tools/tests.config.json, first 3): totals for every scope, nested the way the scopes
//    are (next <= known <= chains <= everything), and working them out leaves the save as it was.
// 4. Part and Maker filters, pin ranking, spare materials.
// 5. The two edits (send to Storage Box, research a step) change exactly what they should, add no Save check
//    findings and survive a rebuild.
// masters.db comes from tools/tests.config.json ("masters").
const fs = require('fs');
const path = require('path');
const { createEditor, collectSaves } = require('./lib/editor-sandbox');

const cfgFile = path.join(__dirname, 'tests.config.json');
const cfg = fs.existsSync(cfgFile) ? JSON.parse(fs.readFileSync(cfgFile, 'utf8')) : {};
let failed = 0;
const fail = msg => { failed++; console.log('  FAIL ' + msg); };
const ok = msg => console.log('  ok   ' + msg);
const same = (label, got, want) => JSON.stringify(got) === JSON.stringify(want) ? ok(label) : fail(`${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

(async () => {
  if (!cfg.masters || !fs.existsSync(cfg.masters)) { console.error('masters.db not found: set "masters" in tools/tests.config.json (run node tools/run-tests.js once to make it).'); process.exit(2); }
  const ed = await createEditor();
  await ed.loadMasters(cfg.masters);

  console.log('Formulas');
  const row = (ptid, lvl) => ed.run(`(() => { const p = PT_INDEX[${JSON.stringify(ptid)}];
    return { mats: rndMaterials(rndRow(p.id), ${lvl}).map(([id, n]) => n + ' ' + (ITEM_INDEX[id] || MSR_INDEX[id]).name), spl: rndSpirit(rndRow(p.id), ${lvl}) }; })()`);
  const plain = o => JSON.parse(JSON.stringify(o));
  same('Astaroth +0 -> +1', plain(row('PT_ARM_WP003_0H4', 2)), { mats: [ '4 Corinthian Bronze', '3 Lignum Vitae', '3 Reversal Metal', '3 Candle Wolf Orange Metal', '2 Candle Wolf Platinum Metal' ], spl: 252000 });
  same('Combat Knife E (Uncap) +11 -> +12', plain(row('PT_ARM_WP002_005', 8)), { mats: [ '2 Chrome-Moly', '1 Orichalcum', '2 Aluminum Alloy 9048', '2 War Ensemble Orange Metal', '1 War Ensemble Platinum Metal' ], spl: 54048 });
  same('Hell Spike Crusher +0 -> +1 SPLithium', row('PT_ARM_WP054_0H1', 2).spl, 90060);
  same('times 100 rounds to the nearest', plain(ed.run('[1.01, 1.05, 1.14, 0.26, 0.13].map(rndTimes100)')), [ 101, 105, 114, 26, 13 ]);
  // the add level is where the extra starts, then it grows every level
  same('add level', plain(ed.run('[1,2,3,4,5].map(l => rndMaterialCount({ craft_mate1_num: 1, lvup_mate1_num: 1, lvup_mate1_add_num: 1, lvup_mate1_add_lv: 3 }, 1, l))')), [ 1, 1, 1, 2, 3 ]);
  const drift = ed.run(`(() => { let bad = 0; for (const r of AP.partresearch) { const c = BigInt(rndTimes100(r.lvup_spirit_c)), b = BigInt(r.lvup_spirit || 0);
    for (let l = 2; l <= 20; l++) { const exact = Number(b * c ** BigInt(l - 1) / BigInt(100) ** BigInt(l - 1)); if (Math.abs(rndSpirit(r, l) - exact) > 1) bad++; } } return bad; })()`);
  same('SPLithium fixed point against exact powers', drift, 0);

  console.log('Table');
  const tbl = ed.run(`(() => { let bad = 0; const ids = new Set(); for (const r of AP.partresearch) { const p = PT_INDEX[r.ptid]; if (!p) continue;
    for (let l = 1; l <= maxPartLevel(p); l++) { for (const [id, n] of rndMaterials(r, l)) { ids.add(id); if (!Number.isInteger(n) || n <= 0) bad++; } const s = rndSpirit(r, l); if (!Number.isSafeInteger(s) || s < 0) bad++; } }
    return { bad, n: ids.size, unnamed: [...ids].filter(id => !(ITEM_INDEX[id] || MSR_INDEX[id])) }; })()`);
  same('whole, non-negative counts', tbl.bad, 0);
  same(`all ${tbl.n} materials have names`, plain(tbl.unnamed), []);

  console.log('Saves');
  const given = process.argv.slice(2);
  const saves = given.length ? given.flatMap(p => collectSaves(p)) : (cfg.saves || []).flatMap(p => collectSaves(p, cfg.depth == null ? 2 : cfg.depth)).slice(0, 3);
  if (!saves.length) ok('no saves configured, skipped');
  for (const f of saves) {
    if (!await ed.loadSave(f)) continue;
    const r = ed.run(`(() => { const before = JSON.stringify(SAVE);
      const o = { uncap: true, unrevealed: true, ps: isPsSave(), pins: {} };
      const t = {}; for (const [s] of RND_SCOPES) t[s] = rndTotals(rndParts(SAVE.user_research, Object.assign({}, o, { scope: s })));
      const hand = rndOnHand(); const ready = rndReadyNow(SAVE.user_research, o, hand);
      // pinning every part of 'chains' to its top level is the same list
      const pins = {}; for (const p of rndParts(SAVE.user_research, Object.assign({}, o, { scope: 'chains' }))) pins[p.ptid] = p.levels[p.levels.length - 1];
      const pinned = rndTotals(rndParts(SAVE.user_research, Object.assign({}, o, { scope: 'pins', pins })));
      return { next: t.next.units, known: t.known.units, chains: t.chains.units, all: t.all.units, pinned: pinned.units, ready: ready.length, changed: JSON.stringify(SAVE) !== before }; })()`);
    const name = path.basename(f);
    if (r.changed) fail(`${name}: working out totals changed the save`);
    else if (!(r.next <= r.known && r.known <= r.chains && r.chains <= r.all)) fail(`${name}: scopes don't nest (${JSON.stringify(r)})`);
    else if (r.pinned !== r.chains) fail(`${name}: pinning the known chains gives ${r.pinned}, the scope gives ${r.chains}`);
    else ok(`${name}: next ${r.next}, known ${r.known}, chains ${r.chains}, everything ${r.all} materials; ${r.ready} steps ready now`);
  }

  console.log('Send and CSV');
  if (!saves.length) ok('no saves configured, skipped');
  else if (await ed.loadSave(saves[0])) {
    const r = ed.run(`(() => {
      const o = { scope: 'chains', uncap: true, unrevealed: true, ps: isPsSave(), pins: {} };
      const rows = () => rndMaterialRows(rndTotals(rndParts(SAVE.user_research, o)), rndOnHand());
      const plan = rndSendPlan(rows(), 7), before = SAVE.presents.length;
      const want = rows().filter(x => x.missing > x.reward).length;
      rndAddPresents(plan);
      const added = SAVE.presents.slice(before);
      const again = rndSendPlan(rows().filter(x => x.id === (plan[0] || {}).id), 7)[0];
      const row = plan.length ? rows().find(x => x.id === plan[0].id) : null;
      const csv = rndCsv(rndParts(SAVE.user_research, o), rndOnHand(), 'Known chains');
      return { plan: plan.length, want, added: added.length, over: plan.filter(p => p.num > 7 || p.num < 1).length,
        bad: added.flatMap(p => presentProblems(p).concat(presentUnfit(p, true) || [])),
        waiting: !row || row.reward >= plan[0].num, again: !again || again.num <= row.missing - row.reward,
        csvRows: csv.split('\\r\\n').length, materials: rows().length };
    })()`);
    same('one entry per missing material, none over the cap', [ r.added, r.over ], [ r.want, 0 ]);
    same('entries are in the game\'s format', JSON.parse(JSON.stringify(r.bad)), []);
    same('what was sent counts as waiting, so it is not sent twice', [ r.waiting, r.again ], [ true, true ]);
    if (r.csvRows > r.materials) ok(`CSV has ${r.csvRows} lines`); else fail(`CSV has only ${r.csvRows} lines`);
  }

  console.log('Filters, ranking and spare');
  if (!saves.length) ok('no saves configured, skipped');
  else if (await ed.loadSave(saves[0])) {
    const r = ed.run(`(() => {
      const base = { scope: 'chains', uncap: true, unrevealed: true, ps: isPsSave(), pins: {} };
      const units = o => rndTotals(rndParts(SAVE.user_research, Object.assign({}, base, o))).units;
      const byKind = RND_KINDS.reduce((a, kind) => a + units({ kind }), 0), byMaker = RND_MAKERS.reduce((a, [maker]) => a + units({ maker }), 0);
      const totals = rndTotals(rndParts(SAVE.user_research, base));
      const badSpl = [...totals.materials.values()].flatMap(m => m.users).filter(u => !(u.spirit > 0 || u.spirit === 0)).length;
      const hand = rndOnHand(), steps = rndNextSteps(SAVE.user_research, base, hand);
      const got = rndAllocate(steps, hand), used = new Map();
      steps.forEach((s, i) => { for (const [id, n] of s.materials) used.set(id, (used.get(id) || 0) + n - ((got[i].short.find(x => x[0] === id) || [id, 0])[1])); });
      const over = [...used].filter(([id, n]) => n > rndHave(hand, id)).length;
      const two = steps.filter(s => s.materials.length).slice(0, 2).map(s => s.ptid), pins = {};
      for (const id of two) pins[id] = maxPartLevel(PT_INDEX[id]);
      const plan = rndPinPlan(SAVE.user_research, pins, hand), together = rndTotals(rndParts(SAVE.user_research, { scope: 'pins', pins }));
      const planUnits = plan.reduce((a, p) => a + p.materials.reduce((b, x) => b + x[1], 0), 0);
      const spare = rndSpare(SAVE.user_research, 'all', false, hand), need = rndTotals(rndParts(SAVE.user_research, Object.assign({}, base, { scope: 'all', ps: false }))).materials;
      const badSpare = spare.filter(x => x.spare > rndHave(hand, x.id) - ((need.get(x.id) || {}).need || 0) || MSR_INDEX[x.id]).length;
      return { all: units({}), byKind, byMaker, badSpl, over, pins: [plan.map(p => p.ptid).join() === Object.keys(pins).join(), planUnits - together.units, plan.reduce((a, p) => a + p.spirit, 0) - together.spirit], badSpare, two: two.length };
    })()`);
    same('Part and Maker filters split the total', [ r.byKind, r.byMaker ], [ r.all, r.all ]);
    same('SPLithium for every part listed under a material', r.badSpl, 0);
    same('handing out materials never uses more than is held', r.over, 0);
    same('pin ranking keeps the order and counts each level once', r.pins, [ true, 0, 0 ]);
    same('spare is never more than what is left over, no mushrooms', r.badSpare, 0);
  }

  console.log('Shopping list CSV');
  if (!saves.length) ok('no saves configured, skipped');
  else if (await ed.loadSave(saves[0])) {
    const r = ed.run(`(() => {
      const hand = rndOnHand(), ids = rndNextSteps(SAVE.user_research, { uncap: true, unrevealed: true, ps: false }, hand).filter(s => s.materials.length).slice(0, 2).map(s => s.ptid);
      if (!ids.length) return null;
      const pins = Object.fromEntries(ids.map(id => [id, maxPartLevel(PT_INDEX[id])]));
      const totals = rndTotals(rndParts(SAVE.user_research, { scope: 'pins', pins })), rows = rndMaterialRows(totals, hand);
      const csv = rndShopCsv(SAVE.user_research, pins, hand), lines = csv.trim().split(String.fromCharCode(13, 10));
      // the Needed column, counted from the end so a comma in a name can't shift it
      const units = lines.slice(3).reduce((a, l) => a + Number(l.split(',').slice(-6)[0]), 0);
      // each row opens with a material's in-game name, and no internal ID is left in the file
      const named = rows.every(x => lines.some(l => l.startsWith(csvCell(x.name) + ','))), ids2 = rows.filter(x => csv.includes(x.id)).length;
      return { bom: csv.charCodeAt(0) === 0xFEFF, rows: lines.length - 3 - rows.length, same: named && !ids2, units: units - totals.units,
        empty: rndShopCsv(SAVE.user_research, {}, hand).trim().split(String.fromCharCode(13, 10)).length };
    })()`);
    if (!r) ok('no step to pin in this save, skipped');
    else {
      same('only the pinned parts\' materials, one row each, adding up', [ r.bom, r.rows, r.same, r.units ], [ true, 0, true, 0 ]);
      same('nothing pinned gives just the headings', r.empty, 3);
    }
  }

  // both edit a freshly loaded save, then check it like the editor does before a download
  const problems = () => ed.run('(() => { runSaveCheck(); return HEALTH.items.filter(i => i.level !== "note").map(i => i.level + ": " + i.text.replace(/<[^>]*>/g, "")); })()');
  const roundTrip = async () => ed.run(`(async () => { const back = await parseBrgSav(new Uint8Array(await buildBrgSav(buildDownloadRoot()))); return JSON.stringify(back).length; })()`);

  console.log('Send to Storage Box');
  if (!saves.length) ok('no saves configured, skipped');
  else if (await ed.loadSave(saves[0])) {
    const had = JSON.parse(JSON.stringify(problems()));
    const r = ed.run(`(() => {
      const o = { scope: 'chains', uncap: true, unrevealed: true, ps: isPsSave(), pins: {} };
      const rows = rndMaterialRows(rndTotals(rndParts(SAVE.user_research, o)), rndOnHand());
      const free = rndFreeSlots(), plan = rndFitPlan(rndSendPlan(rows, 7), free), want = plan.reduce((a, p) => a + p.num, 0);
      const before = rndOnHand(), added = rndAddToStorage(plan), after = rndOnHand();
      const wrong = plan.filter(p => (after.storage.get(p.id) || 0) - (before.storage.get(p.id) || 0) !== p.num).length;
      return { free, want, added, wrong, left: rndFreeSlots(), over: rndAddToStorage([{ id: plan[0] ? plan[0].id : 'ITMT_WOOD_8', num: rndFreeSlots() + 5 }]), full: rndFreeSlots() };
    })()`);
    same('every unit takes one free slot', [ r.added, r.wrong, r.free - r.left ], [ r.want, 0, r.want ]);
    same('a full box stops the send', [ r.over, r.full ], [ r.left, 0 ]);
    same('no new Save check findings', JSON.parse(JSON.stringify(problems())).filter(p => !had.includes(p)), []);
    if (await roundTrip() > 0) ok('rebuilt save reads back'); else fail('rebuilt save does not read back');
  }

  // research needs a save that isn't paused in a run, with something ready to research: the first such one
  let home = null;
  const every = given.length ? saves : (cfg.saves || []).flatMap(p => collectSaves(p, cfg.depth == null ? 2 : cfg.depth));
  for (const f of every.slice(0, 60)) {
    if (!await ed.loadSave(f)) continue;
    if (ed.run('!rndMidRun() && Number(SAVE.soul.spirit) >= 1000000 && rndReadyNow(SAVE.user_research, { uncap: true, unrevealed: true, ps: true }, rndOnHand()).length > 5')) { home = f; break; }
  }

  console.log('Research from the tab' + (home ? ` (${path.basename(home)})` : ''));
  if (!home) ok('no Waiting Room save with ready steps, skipped');
  else if (await ed.loadSave(home)) {
    const had = JSON.parse(JSON.stringify(problems()));
    const r = ed.run(`(() => {
      const hand = rndOnHand(), all = rndNextSteps(SAVE.user_research, { uncap: true, unrevealed: true, ps: true }, hand);
      const ready = all.filter(s => !s.shortUnits);
      // one of each kind of step the save offers, picked so that they can be paid together
      const type = s => (SAVE.user_research.find(e => e.ptid === s.ptid && e.research_type !== 'FINISHED') || {}).research_type;
      const pick = [];
      for (const s of ready) if (!pick.some(p => type(p) === type(s)) && !rndResearchCheck(pick.concat(s).map(x => x.ptid)).problem) pick.push(s);
      for (const s of ready) if (pick.length < 6 && !pick.includes(s) && !rndResearchCheck(pick.concat(s).map(x => x.ptid)).problem) pick.push(s);
      const kinds = pick.map(type), ids = pick.map(s => s.ptid), sum = rndSum(pick);
      const orphaned = () => SAVE.cl.items.filter(i => !SAVE.cl.slots.some(s => s.eitemid === i.eitemid)).length, orphansBefore = orphaned();
      const paused = SAVE.soul.pause; SAVE.soul.pause = 'FLOOR'; const asIs = JSON.stringify(SAVE); const midRun = !!rndResearch(ids).problem && JSON.stringify(SAVE) === asIs; SAVE.soul.pause = paused;
      const done = researchFinishedCount(), cnt = Number(SAVE.playlog[0].base.total_research_cnt) || 0, spl = SAVE.soul.spirit;
      const log = SAVE.playlog[0], used = log.money.total_use_spirit, kinds0 = log.base.shop_enable_equip_kind;
      const markersBefore = normalizeResearchMarkers(JSON.parse(JSON.stringify(SAVE.user_research)));
      const res = rndResearch(ids), after = rndOnHand();
      const wrong = sum.materials.filter(([id, n]) => rndHave(hand, id) - rndHave(after, id) !== n).length;
      const state = rndState(SAVE.user_research);
      const levels = pick.filter(s => state.top.get(s.ptid) !== s.lvl || SAVE.user_research.filter(e => e.ptid === s.ptid && e.research_type === 'FINISHED' && e.receive_type === 'CHARGE').length !== 1).length;
      const orphans = orphaned() - orphansBefore;
      const untouched = JSON.stringify(SAVE);
      SAVE.soul.spirit = 0; const poor = rndResearch(all.filter(s => !s.shortUnits && s.spirit > 0).slice(0, 1).map(s => s.ptid)).problem; SAVE.soul.spirit = spl - sum.spirit;
      const lack = all.filter(s => s.shortUnits).slice(0, 1).map(s => s.ptid), refused = lack.length ? !!rndResearch(lack).problem : true;
      return { n: pick.length, kinds: [...new Set(kinds)], problem: res.problem, wrong, levels, spl: spl - (SAVE.soul.spirit), price: sum.spirit, done: researchFinishedCount() - done, cnt: (Number(SAVE.playlog[0].base.total_research_cnt) || 0) - cnt,
        markers: normalizeResearchMarkers(JSON.parse(JSON.stringify(SAVE.user_research))), markersBefore, orphans, midRun, poor: !!poor, refused, same: JSON.stringify(SAVE) === untouched,
        used: Number(log.money.total_use_spirit) - Number(used), usedType: [typeof used, typeof log.money.total_use_spirit], developed: log.base.shop_enable_equip_kind - kinds0, firsts: pick.filter(s => s.lvl === 1).length, kindsType: typeof log.base.shop_enable_equip_kind };
    })()`);
    if (!r.n) ok('no step is ready in this save, skipped');
    else {
      ok(`researching ${r.n} steps (${r.kinds.join(', ')})`);
      same('one level each, one CHARGE entry per part', [ r.problem, r.levels, r.done ], [ '', 0, r.n ]);
      same('materials and SPLithium fall by exactly the price', [ r.wrong, r.spl ], [ 0, r.price ]);
      same('"Research done" rises with it', r.cnt, r.n);
      same('SPLithium spent and parts developed are counted', [ r.used, r.developed ], [ r.price, r.firsts ]);
      same('the counters keep their types', [ r.usedType[1], r.kindsType ], [ r.usedType[0], 'number' ]);
      same('next-step entries are already right', r.markers, 0);
      same('no item records left without a slot', r.orphans, 0);
      same('refused in the middle of a run, changing nothing', r.midRun, true);
      same('refused without SPLithium or materials, changing nothing', [ r.poor, r.refused, r.same ], [ true, true, true ]);
      same('no new Save check findings', JSON.parse(JSON.stringify(problems())).filter(p => !had.includes(p)), []);
      if (await roundTrip() > 0) ok('rebuilt save reads back'); else fail('rebuilt save does not read back');
    }
  }

  console.log('Develop, upgrade tier, Death Bag');
  if (!home) ok('no Waiting Room save with ready steps, skipped');
  else if (await ed.loadSave(home)) {
    const had = JSON.parse(JSON.stringify(problems()));
    const r = ed.run(`(() => {
      const tank = Number(SAVE.soul.spirit);
      // a two-tier chain the save doesn't have at all
      const root = Object.keys(PT_INDEX).find(id => isChainRoot(id) && rndPartAllowed(id, false) && rndChain(id).length > 1 && rndPartAllowed(rndChain(id)[1], false)
        && !rndChain(id).some(c => SAVE.user_research.some(e => e.ptid === c)));
      if (!root) return null;
      const second = rndChain(root)[1], max = maxPartLevel(PT_INDEX[root]);
      SAVE.user_research.push({ ptid: root, lvl: 1, research_type: 'MAP', receive_type: 'UNKNOWN', is_announced: 0, is_checked: 1, before_ptid: '', before_lvl: 0 });
      // room in the box for the materials: empty it first
      SAVE.cl.slots.forEach((s, i) => { if (s.eitemid !== '-1' || s.emsrid !== '-1') SAVE.cl.slots[i] = sbEmptySlot(i); });
      SAVE.cl.items = []; SAVE.cl.msrs = [];
      const fighter = rndPlayedFighter(); fighter.psitems = []; fighter.psmsrs = [];
      const out = { steps: [], bag: null }, kinds0 = SAVE.playlog[0].base.shop_enable_equip_kind;
      for (const [ptid, lvl] of [...Array.from({ length: max }, (_, i) => [root, i + 1]), [second, 1]]) {
        const mats = rndMaterials(rndRow(ptid), lvl);
        // the first unit of the first material waits in the Death Bag, the rest in the box
        mats.forEach(([id, n], k) => {
          if (!k) { if (MSR_INDEX[id]) fighter.psmsrs.push({ emsrsid: 'x', emsrid: 'edit-bag' + lvl, msrid: id, cooked: false }); else fighter.psitems.push({ eitemid: 'edit-bag' + lvl, itemId: id }); n--; }
          rndAddToStorage([{ id, num: n }]);
        });
        SAVE.soul.spirit = tank;
        const type = (SAVE.user_research.find(e => e.ptid === ptid && e.research_type !== 'FINISHED') || {}).research_type;
        const res = rndResearch([ptid]), left = rndOnHand();
        if (out.bag == null && mats.length) out.bag = mats[0][0];
        out.steps.push({ type, problem: res.problem, top: rndState(SAVE.user_research).top.get(ptid) === lvl, spent: mats.every(([id]) => !rndHave(left, id)) });
      }
      SAVE.soul.spirit = tank;
      const first = SAVE.user_research.find(e => e.ptid === root && e.lvl === 1), next = SAVE.user_research.find(e => e.ptid === second && e.lvl === 1);
      out.links = [first.before_ptid, first.before_lvl, next.before_ptid === root, next.before_lvl === max];
      out.markers = normalizeResearchMarkers(JSON.parse(JSON.stringify(SAVE.user_research)));
      out.developed = SAVE.playlog[0].base.shop_enable_equip_kind - kinds0;
      return out;
    })()`);
    if (!r) ok('no unused two-tier chain in this save, skipped');
    else {
      same('each new part is counted once', r.developed, 2);
      same('develop from a blueprint, level to max, then the next tier', [r.steps[0].type, r.steps[r.steps.length - 1].type], ['MAP', 'REMODEL']);
      same('every step goes through and spends Storage Box and Death Bag', r.steps.filter(x => x.problem || !x.top || !x.spent), []);
      same('level 1 entries point back as the game writes them', JSON.parse(JSON.stringify(r.links)), ['', 0, true, true]);
      same('next-step entries are already right', r.markers, 0);
      same('no new Save check findings', JSON.parse(JSON.stringify(problems())).filter(p => !had.includes(p)), []);
      if (await roundTrip() > 0) ok('rebuilt save reads back'); else fail('rebuilt save does not read back');
    }
  }

  console.log('Death Bag first, missing counters');
  if (!home) ok('no Waiting Room save with ready steps, skipped');
  else if (await ed.loadSave(home)) {
    const r = ed.run(`(() => {
      const step = rndNextSteps(SAVE.user_research, { uncap: true, unrevealed: true, ps: true }, rndOnHand()).find(s => s.materials.length && !MSR_INDEX[s.materials[0][0]]);
      if (!step) return null;
      const [id, n] = step.materials[0], fighter = rndPlayedFighter();
      fighter.psitems = []; fighter.psmsrs = [];
      // enough of everything in the box, and more than the step takes of the first material in the Death Bag
      SAVE.cl.slots.forEach((s, i) => { if (s.eitemid !== '-1' || s.emsrid !== '-1') SAVE.cl.slots[i] = sbEmptySlot(i); });
      SAVE.cl.items = []; SAVE.cl.msrs = [];
      rndAddToStorage(step.materials.map(([m, num]) => ({ id: m, num })));
      for (let k = 0; k <= n; k++) fighter.psitems.push({ eitemid: 'edit-bag' + k, itemId: id });
      SAVE.soul.spirit = Math.max(Number(SAVE.soul.spirit), step.spirit);
      delete SAVE.playlog[0].money.total_use_spirit; delete SAVE.playlog[0].base.shop_enable_equip_kind;
      const before = rndOnHand(), plan = rndResearchCheck([step.ptid]).materials.find(m => m.id === id);
      const res = rndResearch([step.ptid]), after = rndOnHand(), at = (h, k) => h[k].get(id) || 0;
      return { n, problem: res.problem, plan: [plan.bag, plan.storage], bag: at(before, 'bag') - at(after, 'bag'), box: at(before, 'storage') - at(after, 'storage'),
        gained: ['total_use_spirit' in SAVE.playlog[0].money, 'shop_enable_equip_kind' in SAVE.playlog[0].base] };
    })()`);
    if (!r) ok('no step with an item material, skipped');
    else {
      same('materials come out of the Death Bag before the Storage Box', [ r.problem, r.plan, r.bag, r.box ], [ '', [ r.n, 0 ], r.n, 0 ]);
      same('a save without a counter does not gain it', JSON.parse(JSON.stringify(r.gained)), [ false, false ]);
    }
  }

  console.log('Developed parts on Research tab edits');
  if (!home) ok('no Waiting Room save with ready steps, skipped');
  else if (await ed.loadSave(home)) {
    const r = ed.run(`(() => {
      const init = researchInitialSet();
      const [a, b] = Object.keys(PT_INDEX).filter(id => rndPartAllowed(id, false) && !init.has(id) && !SAVE.user_research.some(e => e.ptid === id));
      if (!b) return null;
      const base = SAVE.playlog[0].base, start = base.shop_enable_equip_kind;
      const step = fn => { const before = researchCountsNow(); fn(); adjustResearchDone(before); return base.shop_enable_equip_kind - start; };
      const finish = (ptid, lvl) => SAVE.user_research.push({ ptid, lvl, research_type: 'FINISHED' });
      const out = [ step(() => { finish(a, 1); finish(a, 2); finish(b, 1); }), step(() => finish(a, 3)),
        step(() => SAVE.user_research.splice(SAVE.user_research.findIndex(e => e.ptid === b), 1)) ];
      delete base.shop_enable_equip_kind;
      const before = researchCountsNow(); finish(b, 1); adjustResearchDone(before);
      out.push('shop_enable_equip_kind' in base);
      return out;
    })()`);
    if (!r) ok('every part is already researched in this save, skipped');
    else same('new parts are counted once, never lowered, never added to a save without the counter', JSON.parse(JSON.stringify(r)), [ 2, 2, 2, false ]);
  }

  console.log('Research quest');
  if (!home) ok('no Waiting Room save with ready steps, skipped');
  else if (await ed.loadSave(home)) {
    const r = ed.run(`(() => {
      const quest = arr(AP.quests).find(m => m.type === 'QUESTTP_PARTRANDD'), q = questData();
      if (!quest || !q) return null;
      const six = Object.keys(PT_INDEX).filter(id => Number(PT_INDEX[id].rarity) === 6).slice(0, 5);
      const done = ids => ids.flatMap(ptid => [1, 2].map(lvl => ({ ptid, lvl, research_type: 'FINISHED' })));
      const real = SAVE.user_research;
      const run = (ids, from) => {
        q.ord = from == null ? [] : [{ qid: quest.qid, prgnow: from, prgmax: quest.prgmax }];
        SAVE.user_research = done(ids).concat([{ ptid: six[4], lvl: 1, research_type: 'MAP' }]);
        const moved = rndCreditQuests();
        return [q.ord.length ? q.ord[0].prgnow : null, moved.length];
      };
      const out = { none: run(six.slice(0, 4), null), two: run(six.slice(0, 2), 0), full: run(six.slice(0, 5), 1), down: run(six.slice(0, 1), 3) };
      SAVE.user_research = real;
      // through a research step
      q.ord = [{ qid: quest.qid, prgnow: 0, prgmax: quest.prgmax, timer: 0, expire: 0, term: 0, rwd: quest.first_rwd || quest.rwd, order: 0 }];
      const step = rndReadyNow(SAVE.user_research, { uncap: true, unrevealed: true, ps: true }, rndOnHand()).find(s => !rndResearchCheck([s.ptid]).problem);
      if (step) { const res = rndResearch([step.ptid]); out.live = [q.ord[0].prgnow, Math.min(quest.prgmax, rndDevelopedOfRarity(6)), res.problem, res.quests.length]; }
      return out;
    })()`);
    if (!r) fail('masters.db has no research quest');
    else {
      const plain = JSON.parse(JSON.stringify(r));
      same('a quest not taken is left alone', plain.none, [ null, 0 ]);
      same('progress is the number of different ★6 parts developed', plain.two, [ 2, 1 ]);
      same('progress stops at the goal', plain.full, [ 4, 1 ]);
      same('progress never goes down', plain.down, [ 3, 0 ]);
      if (plain.live) same('researching updates a taken quest', [ plain.live[0], plain.live[2], plain.live[3] ], [ plain.live[1], '', plain.live[1] ? 1 : 0 ]);
      if (await roundTrip() > 0) ok('rebuilt save reads back'); else fail('rebuilt save does not read back');
    }
  }

  console.log(failed ? `${failed} check(s) failed` : 'All R&D checks passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
