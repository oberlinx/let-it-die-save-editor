#!/usr/bin/env node
// "Level known research" checks (Research tab, src/js/46-research-tiers.js).
//
//   node tools/research-tiers-test.js [save.sav ...]
//
// 1. Chains from masters.db: every chain stops at real, researchable parts, tiers and the Uncap level range come from
//    the data, and the stock Landmine's dangling link is cut off.
// 2. Saves (default: up to 5 from tools/tests.config.json, saves with analyzed blueprints and PlayStation saves first):
//    every slot x every tier x Uncap +min / +12 / +max, applied to a copy of the research:
//      - every change reaches its target: normal tiers their own max, Uncap parts the level picked
//      - parts shown at or below the tier end up at max; tiers above it and Uncap parts (for Tier picks) don't change
//      - nothing is lowered, nothing outside a known chain is added, unrevealed blueprints stay as they were
//      - analyzed blueprints become developed (their 'MAP' entry goes), the next-step markers come out as the game's
//      - PS-only parts follow "Include PS-only" (ticked by default on PlayStation saves, unticked on PC saves)
//      - the preview's Funshot / counter changes are what applying it really does
//    plus the name filter (a shown part's later tiers stay), a second press changes nothing, and the edited save
//    downloads, reads back and loads again with its research intact and no new Save check problem or warning.
//    "Include:" (chain length): for every pick and every choice, the chains with fewer tiers are left out whole (Uncap
//    included), everything else is exactly what "All weapons and armor" does, and the line under the row agrees.
// 3. Modded masters.db (made in memory): a 5th tier, a tier inserted mid-chain (gap filled), a tier with a +9 max,
//    a looping / dangling chain and a chain with two Uncap parts (left alone).
// masters.db comes from tools/tests.config.json ("masters"), or the LID_MASTERS environment variable when set.
const fs = require('fs');
const path = require('path');
const { createEditor, collectSaves, kindOf } = require('./lib/editor-sandbox');

const cfgFile = path.join(__dirname, 'tests.config.json');
const cfg = fs.existsSync(cfgFile) ? JSON.parse(fs.readFileSync(cfgFile, 'utf8')) : {};
if (process.env.LID_MASTERS) cfg.masters = process.env.LID_MASTERS;
let failed = 0;
const fail = msg => { failed++; console.log('  FAIL ' + msg); };
const ok = msg => console.log('  ok   ' + msg);
const check = (label, errs) => { const e = JSON.parse(JSON.stringify(errs || [])); e.length ? fail(`${label}: ${e.slice(0, 4).join(' | ')}${e.length > 4 ? ` (+${e.length - 4} more)` : ''}`) : ok(label); };

// In-page helpers (run inside the editor's scope).
const HELPERS = String.raw`
var __rt = {
  tops(research) { const m = new Map(); for (const r of research) if (r && r.research_type === 'FINISHED' && !(m.get(r.ptid) >= r.lvl)) m.set(r.ptid, r.lvl); return m; },
  slotParts(slot) { return blueprintableParts().filter(p => partSlotLabel(p) === slot); },
  // applies one pick to a copy and returns the problems found
  verify(slot, tier, uncap, shown) {
    const errs = [], research = SAVE.user_research, c = rtChains();
    shown = shown || this.slotParts(slot);
    const before = JSON.parse(JSON.stringify(research)), st = rtState(before), tb = this.tops(before);
    const plan = rtPlan(before, shown, tier, uncap);
    const after = JSON.parse(JSON.stringify(before));
    rtApplyChanges(after, plan.changes);
    const ta = this.tops(after), label = slot + ' ' + (tier === 'U' ? 'Uncap +' + uncap : 'Tier ' + tier) + ': ';
    const known = new Set(); for (const p of shown) { const i = c.byPart.get(p.id); if (i && rtKnownChain(st, i)) for (const id of i.ids) known.add(id); }
    for (const ch of plan.changes) {
      const rec = PT_INDEX[ch.ptid];
      const want = rec.is_limitbreak ? rawFromDisplay(rec, uncap) : maxPartLevel(rec);
      if (ch.to !== want) errs.push(label + rec.name + ' target ' + ch.to + ' not ' + want);
      if ((ta.get(ch.ptid) || 0) !== ch.to) errs.push(label + rec.name + ' ended at ' + ta.get(ch.ptid) + ' not ' + ch.to);
      if (!known.has(ch.ptid)) errs.push(label + rec.name + ' is not in a known chain shown');
      if (!isResearchBulkAllowed(ch.ptid)) errs.push(label + rec.name + ' is not allowed (PS-only / no blueprint)');
      if (tier !== 'U' && rec.is_limitbreak) errs.push(label + 'Uncap part ' + rec.name + ' changed on a Tier pick');
    }
    for (const [ id, lv ] of tb) if ((ta.get(id) || 0) < lv) errs.push(label + id + ' lowered ' + lv + ' -> ' + ta.get(id));
    for (const [ id ] of ta) if (!tb.has(id) && !known.has(id)) errs.push(label + id + ' added outside a known chain');
    // every shown known part at or below the tier is at max now (unless not allowed or an unusual chain)
    for (const p of shown) {
      const i = c.byPart.get(p.id); if (!i || !rtKnownChain(st, i) || i.unusual || !isResearchBulkAllowed(p.id)) continue;
      const pos = i.normals.indexOf(p.id), isU = i.uncaps.includes(p.id);
      if (tier === 'U' ? true : (!isU && pos + 1 <= Number(tier))) {
        const want = isU ? Math.max(tb.get(p.id) || 0, rawFromDisplay(PT_INDEX[p.id], uncap)) : Math.max(tb.get(p.id) || 0, maxPartLevel(PT_INDEX[p.id]));
        if ((ta.get(p.id) || 0) < want) errs.push(label + p.name + ' should be at ' + want + ', is ' + (ta.get(p.id) || 0));
      }
    }
    // on a Tier pick nothing above the tier changes (earlier tiers are always below it)
    if (tier !== 'U') for (const ch of plan.changes) { const i = c.byPart.get(ch.ptid); if (i.normals.indexOf(ch.ptid) + 1 > Number(tier)) errs.push(label + PT_INDEX[ch.ptid].name + ' raised though it is above the tier'); }
    for (const [ id, lv ] of ta) if (lv !== (tb.get(id) || 0) && !plan.changes.some(ch => ch.ptid === id)) errs.push(label + id + ' changed without being in the plan');
    // unrevealed ('') entries untouched; developed parts lose their MAP entry
    const unrev = r => JSON.stringify(r.filter(e => e && e.research_type === '').sort((a, b) => a.ptid < b.ptid ? -1 : 1));
    if (unrev(before) !== unrev(after)) errs.push(label + 'unrevealed blueprints changed');
    for (const e of after) if (e.research_type === 'MAP' && ta.has(e.ptid)) errs.push(label + e.ptid + ' developed but still has its analyzed entry');
    for (const ch of plan.changes) if (ch.analyzed && !st.analyzed.has(ch.ptid)) errs.push(label + ch.ptid + ' marked analyzed wrongly');
    // markers: running the normalizer again changes nothing
    const again = JSON.parse(JSON.stringify(after)); normalizeResearchMarkers(again);
    if (JSON.stringify(again) !== JSON.stringify(after)) errs.push(label + 'next-step markers not settled');
    // a second press changes nothing
    if (rtPlan(after, shown, tier, uncap).changes.length) errs.push(label + 'a second press would change more');
    // counts add up
    const n = plan.counts;
    if (n.developed + n.raised + n.uncap !== plan.changes.length) errs.push(label + 'counts do not add up');
    return { errs, plan };
  },
  // "Include:" k against "All" (k = 1): left-out chains untouched, the rest identical, the note and counts agree
  lenCheck(slot, tier, uncap, k) {
    const errs = [], c = rtChains(), shown = this.slotParts(slot), research = SAVE.user_research, label = slot + ' ' + (tier === 'U' ? 'Uncap +' + uncap : 'Tier ' + tier) + ' len ' + k + ': ';
    const all = rtPlan(research, shown, tier, uncap, 1), some = rtPlan(research, shown, tier, uncap, k);
    const short = id => c.byPart.get(id).normals.length < k;
    const want = all.changes.filter(ch => !short(ch.ptid)).map(ch => ch.ptid + '>' + ch.to).sort(), got = some.changes.map(ch => ch.ptid + '>' + ch.to).sort();
    if (JSON.stringify(want) !== JSON.stringify(got)) errs.push(label + 'changes differ from All minus the left-out chains');
    for (const ch of some.changes) if (short(ch.ptid)) errs.push(label + PT_INDEX[ch.ptid].name + ' changed though its chain is left out');
    const lo = rtLeftOut(research, shown, k);
    if (JSON.stringify(lo) !== JSON.stringify(some.leftOut)) errs.push(label + 'left-out list differs from the note\'s');
    if (some.counts.left !== lo.length) errs.push(label + 'left-out count ' + some.counts.left + ' vs ' + lo.length);
    for (const r of lo) if (c.byPart.get(r).normals.length >= k) errs.push(label + r + ' left out but has enough tiers');
    const note = rtLenNote(research, shown, k, slot);
    if (k > 1 && lo.length && !note.startsWith('Leaves out ' + lo.length + ' ')) errs.push(label + 'note says: ' + note);
    if (k > 1 && !lo.length && !note.startsWith('No known')) errs.push(label + 'note says: ' + note);
    if (k === 1 && !note.startsWith('Includes every')) errs.push(label + 'note says: ' + note);
    return errs;
  },
  // the preview's side effects against really applying it to SAVE (restored afterwards)
  sideEffects(slot, tier, uncap) {
    const errs = [], research = SAVE.user_research;
    const keep = JSON.stringify([ research, SAVE.soul.researchstamp, SAVE.playlog && SAVE.playlog[0] && SAVE.playlog[0].base ]), keepResearch = JSON.stringify(research);
    const keepMark = Object.assign({}, STAMP_MARK);
    const plan = rtPlan(research, this.slotParts(slot), tier, uncap);
    const fx = rtSideEffects(research, plan.changes);
    const st0 = stampTotalsNow(), base = SAVE.playlog && SAVE.playlog[0] && SAVE.playlog[0].base, cnt0 = base ? Number(base.total_research_cnt) : 0;
    const stampsSaved0 = JSON.stringify(SAVE.soul.researchstamp);
    if (JSON.stringify(research) !== keepResearch) errs.push('the preview changed the research');
    if (JSON.stringify(SAVE.soul.researchstamp) !== stampsSaved0) errs.push('the preview changed the Funshots');
    const before = stampTotalsNow(), doneBefore = researchCountsNow();
    rtApplyChanges(research, plan.changes); adjustStampFromResearch(before); adjustResearchDone(doneBefore);
    const st1 = stampTotalsNow();
    for (const t of RESEARCH_STAMP_TYPES) {
      const d = Math.round(((st1[t] || 0) - (st0[t] || 0)) * 10) / 10, f = (fx.funshots.find(x => x[0] === t) || [ t, 0 ])[1];
      if (Math.abs(d - f) > 0.001) errs.push('Funshot ' + t + ' preview ' + f + ' real ' + d);
    }
    if (fx.done != null && base && Number(base.total_research_cnt) - cnt0 !== fx.done) errs.push('Research done preview ' + fx.done + ' real ' + (Number(base.total_research_cnt) - cnt0));
    // restore
    const k = JSON.parse(keep); research.length = 0; for (const r of k[0]) research.push(r);
    SAVE.soul.researchstamp = k[1]; if (base && k[2]) Object.assign(base, k[2]); STAMP_MARK = keepMark;
    return { errs, changes: plan.changes.length };
  }
};
true`;

(async () => {
  if (!cfg.masters || !fs.existsSync(cfg.masters)) { console.error('masters.db not found: set "masters" in tools/tests.config.json (run node tools/run-tests.js once to make it).'); process.exit(2); }
  const ed = await createEditor();
  await ed.loadMasters(cfg.masters);
  ed.run(HELPERS);

  console.log('Chains');
  const ch = JSON.parse(JSON.stringify(ed.run(`(() => { const c = rtChains(), errs = [], researchable = new Set(AP.partresearch.map(r => r.ptid));
    for (const [ id, i ] of c.byPart) { for (const x of i.ids) if (!PT_INDEX[x] || !researchable.has(x)) errs.push(id + ' chain has ' + x);
      if (new Set(i.ids).size !== i.ids.length) errs.push(id + ' chain repeats'); if (!i.ids.includes(id)) errs.push(id + ' not in its own chain'); }
    const land = c.byPart.get('PT_ARM_WP023_001');
    return { errs, maxTiers: c.maxTiers, uncap: [ c.uncapMin, c.uncapMax ], landmine: land ? land.ids : null, n: c.byPart.size }; })()`)));
  check(`${ch.n} researchable parts: every chain only real, researchable parts, no repeats`, ch.errs);
  ch.maxTiers >= 4 ? ok(`Tier list runs to ${ch.maxTiers}`) : fail(`Tier list runs to ${ch.maxTiers}`);
  ch.uncap[0] >= 1 && ch.uncap[1] > ch.uncap[0] ? ok(`Uncap levels +${ch.uncap[0]}..+${ch.uncap[1]}`) : fail(`Uncap level range ${ch.uncap}`);
  if (ch.landmine) ch.landmine.length === 1 ? ok('Landmine chain stops at its dangling link') : fail('Landmine chain: ' + ch.landmine.join(', '));
  const picks = JSON.parse(JSON.stringify(ed.run(`(() => { const out = { start: Object.assign({}, RT_PICK) }; RT_PICK = { tier: '', uncap: '', len: RT_LEN_DEFAULT }; out.blank = Object.assign({}, rtPickValid());
    RT_PICK = { tier: String(rtChains().maxTiers + 1), uncap: '999', len: '99' }; out.bad = Object.assign({}, rtPickValid());
    RT_PICK = { tier: 'U', uncap: '12', len: '3' }; out.good = Object.assign({}, rtPickValid()); out.options = rtLenOptions(); return out; })()`)));
  picks.start.tier === '' && picks.start.uncap === '' && picks.start.len === '2' ? ok('Tier and Uncap level start blank, Include starts on "Skip single-tier gear"') : fail('start picks: ' + JSON.stringify(picks.start));
  picks.bad.tier === '' && picks.bad.uncap === '' && picks.bad.len === '2' ? ok('a pick this masters.db does not offer goes back to its default') : fail('bad pick kept: ' + JSON.stringify(picks.bad));
  picks.good.tier === 'U' && picks.good.uncap === '12' && picks.good.len === '3' ? ok('a valid pick is kept') : fail('valid pick lost: ' + JSON.stringify(picks.good));
  const optText = picks.options.map(o => o[1]).join(' | ');
  optText === [ 'All weapons and armor', 'Skip single-tier gear', ...Array.from({ length: ch.maxTiers - 2 }, (_, i) => i + 3 === ch.maxTiers ? `Only gear with all ${i + 3} tiers` : `Only gear with ${i + 3}+ tiers`) ].join(' | ') ? ok('Include choices: ' + optText) : fail('Include choices: ' + optText);

  console.log('Saves');
  const given = process.argv.slice(2);
  let pool = given.length ? given.flatMap(p => collectSaves(p)) : (cfg.saves || []).flatMap(p => collectSaves(p, cfg.depth == null ? 2 : cfg.depth));
  const seen = new Set(); pool = pool.filter(f => { let k; try { k = fs.statSync(f).size + ':' + path.basename(f); } catch (e) { return false; } if (seen.has(k)) return false; seen.add(k); return true; });
  const chosen = [];
  if (given.length) chosen.push(...pool);
  else {
    // saves with analyzed blueprints and PlayStation saves first, then the others, up to 5
    const info = [];
    for (const f of pool.slice(0, 25)) {
      if (!await ed.loadSave(f)) continue;
      info.push({ f, map: ed.run('arr(SAVE.user_research).filter(r => r.research_type === "MAP").length'), ps: ed.run('isPsSave()') });
    }
    const pick = x => { if (x && !chosen.includes(x.f) && chosen.length < 5) chosen.push(x.f); };
    pick(info.find(x => x.map > 0 && !x.ps)); pick(info.find(x => x.map > 0 && x.ps)); pick(info.find(x => x.ps)); pick(info.find(x => !x.ps));
    for (const x of info) pick(x);
  }
  if (!chosen.length) ok('no saves configured, skipped');
  for (const f of chosen) {
    if (!await ed.loadSave(f)) continue;
    ed.pageErrors.length = 0;
    if (f === chosen[0]) ed.run('RT_PICK.tier') === 'U' && ed.run('RT_PICK.uncap') === '12' && ed.run('RT_PICK.len') === '3' ? ok('picks are kept when a save is loaded') : fail('picks were reset by loading a save');
    const meta = ed.run('({ ps: isPsSave(), box: RESEARCH_FORM.includePs, map: arr(SAVE.user_research).filter(r => r.research_type === "MAP").length, un: arr(SAVE.user_research).filter(r => r.research_type === "").length })');
    console.log(` ${path.basename(path.dirname(f))}/${path.basename(f)} (${meta.ps ? 'PlayStation' : 'PC'}, ${meta.map} analyzed, ${meta.un} unrevealed)`);
    meta.box === meta.ps ? ok(`"Include PS-only" starts ${meta.box ? 'ticked' : 'unticked'} on a ${meta.ps ? 'PlayStation' : 'PC'} save`) : fail(`"Include PS-only" starts ${meta.box ? 'ticked' : 'unticked'} on a ${meta.ps ? 'PlayStation' : 'PC'} save`);
    for (const ps of [ meta.ps, !meta.ps ]) {
      ed.run(`RESEARCH_FORM.includePs = ${ps}`);
      const r = JSON.parse(JSON.stringify(ed.run(`(() => { const c = rtChains(), errs = [], tot = { changes: 0, developed: 0 };
        for (const slot of [ 'Weapon', 'Head', 'Chest (TOPS)', 'Pants (BTM)' ])
          for (const [ tier, unc ] of [ ...Array.from({ length: c.maxTiers }, (_, i) => [ String(i + 1), 0 ]), [ 'U', c.uncapMin ], [ 'U', 12 ], [ 'U', c.uncapMax ] ]) {
            const v = __rt.verify(slot, tier, unc); errs.push(...v.errs); tot.changes += v.plan.changes.length; tot.developed += v.plan.counts.developed;
            if (!${ps}) for (const x of v.plan.changes) if (isPsOnlyPart(x.ptid)) errs.push(slot + ' PS-only ' + x.ptid + ' changed with the box unticked');
          }
        return { errs, tot }; })()`)));
      check(`${ps ? 'PS-only included' : 'PS-only left out'}: every slot x every tier and Uncap level (${r.tot.changes} part changes, ${r.tot.developed} analyzed developed)`, r.errs);
    }
    ed.run(`RESEARCH_FORM.includePs = ${meta.box}`);
    const lens = JSON.parse(JSON.stringify(ed.run(`(() => { const c = rtChains(), errs = [], tot = {}; for (const slot of [ 'Weapon', 'Head', 'Chest (TOPS)', 'Pants (BTM)' ]) {
        for (let k = 1; k <= c.maxTiers; k++) { tot[k] = (tot[k] || 0) + rtLeftOut(SAVE.user_research, __rt.slotParts(slot), k).length;
          for (const [ tier, unc ] of [ ...Array.from({ length: c.maxTiers }, (_, i) => [ String(i + 1), 0 ]), [ 'U', c.uncapMin ], [ 'U', c.uncapMax ] ]) errs.push(...__rt.lenCheck(slot, tier, unc, k)); } }
      return { errs, tot }; })()`)));
    check(`Include: every choice x every pick leaves out only shorter chains, whole (left out per choice: ${Object.entries(lens.tot).map(([ k, n ]) => k + ':' + n).join(' ')})`, lens.errs);
    // name filter: show only the first tier of a known chain; its later tiers stay
    const flt = JSON.parse(JSON.stringify(ed.run(`(() => { const c = rtChains(), st = rtState(SAVE.user_research);
      const info = [ ...new Set(c.byPart.values()) ].find(i => !i.unusual && i.normals.length >= 3 && rtKnownChain(st, i) && i.normals.every(isResearchBulkAllowed) && (st.top.get(i.normals[0]) || 0) < maxPartLevel(PT_INDEX[i.normals[0]]));
      if (!info) return null;
      const shown = [ PT_INDEX[info.normals[0]] ];
      const v = __rt.verify(partSlotLabel(PT_INDEX[info.root]), String(c.maxTiers), 0, shown);
      const touched = v.plan.changes.map(x => x.ptid);
      if (touched.some(id => id !== info.normals[0])) v.errs.push('filter: a hidden tier changed: ' + touched.join(', '));
      return { errs: v.errs, name: PT_INDEX[info.root].name }; })()`)));
    if (!flt) ok('filter: no known chain with a part below max, skipped');
    else check(`filter: showing only ${flt.name}, Tier ${ch.maxTiers} raises just that part`, flt.errs);
    // preview side effects equal the real thing
    const fx = JSON.parse(JSON.stringify(ed.run(`(() => { const errs = []; let n = 0; for (const slot of [ 'Weapon', 'Head', 'Chest (TOPS)', 'Pants (BTM)' ]) for (const t of [ '1', 'U' ]) { const r = __rt.sideEffects(slot, t, 12); errs.push(...r.errs); n += r.changes; } return { errs, n }; })()`)));
    check(`preview Funshots / Research done match applying it (${fx.n} changes)`, fx.errs);
    // apply Uncap +max to every slot for real, download, read back, load again
    const findings0 = new Set(ed.run('HEALTH.items').filter(it => it.level !== 'note').map(it => it.level + ':' + kindOf(it.text)));
    const applied = ed.run(`(() => { const c = rtChains(); let n = 0; for (const slot of [ 'Weapon', 'Head', 'Chest (TOPS)', 'Pants (BTM)' ]) { const p = rtPlan(SAVE.user_research, __rt.slotParts(slot), 'U', c.uncapMax); const before = stampTotalsNow(), d = researchCountsNow(); rtApplyChanges(SAVE.user_research, p.changes); adjustStampFromResearch(before); adjustResearchDone(d); rndCreditQuests(); n += p.changes.length; } return n; })()`);
    const want = JSON.stringify(ed.run('[ ...__rt.tops(SAVE.user_research) ].sort()'));
    const built = JSON.parse(JSON.stringify(ed.run('buildDownloadRoot()')));
    const bytes = new Uint8Array(await ed.run('buildBrgSav')(built));
    if (!await ed.loadBytes(bytes, 'brggame.sav')) fail('the edited save did not load again');
    else {
      const got = JSON.stringify(ed.run('[ ...__rt.tops(SAVE.user_research) ].sort()'));
      got === want ? ok(`${applied} changes (Uncap +${ch.uncap[1]}, every slot) survive download and reload`) : fail('research differs after download and reload');
      const fresh = ed.run('HEALTH.items').filter(it => it.level !== 'note').map(it => it.level + ':' + kindOf(it.text)).filter(k => !findings0.has(k));
      fresh.length ? fail('new Save check findings: ' + fresh.join(' | ')) : ok('no new Save check problem or warning');
    }
    ed.pageErrors.length ? fail('page errors: ' + ed.pageErrors.slice(0, 3).join(' | ')) : ok('no page errors');
  }

  console.log('Modded masters.db (in memory)');
  if (!chosen.length) ok('needs a save, skipped');
  else {
    await ed.loadSave(chosen[0]);
    const m = JSON.parse(JSON.stringify(ed.run(`(() => {
      const out = {}, errs = [];
      const reset = () => { RT_CHAIN_CACHE = null; ALLOWED_RESEARCH_SET = null; OBTAINABLE_SET = null; };
      const c0 = rtChains();
      const base = [ ...new Set(c0.byPart.values()) ].find(i => !i.unusual && i.normals.length === c0.maxTiers && i.uncaps.length === 1 && i.normals.every(id => isResearchAllowed(id)));
      if (!base) return { skip: true };
      const t4 = base.normals[base.normals.length - 1], unc = base.uncaps[0];
      // a real modded masters.db changes master_part, which the editor reads into both AP.pts and PT_INDEX
      const apRec = id => AP.pts.find(p => p.id === id);
      const setNext = (id, next) => { PT_INDEX[id].nextptid = next; if (apRec(id) && apRec(id) !== PT_INDEX[id]) apRec(id).nextptid = next; };
      const addPart = (id, from, next, extra) => { const rec = Object.assign({}, PT_INDEX[from], { id, nextptid: next, name: 'Test ' + id }, extra || {}); PT_INDEX[id] = rec; AP.pts.push(rec); AP.partresearch.push(Object.assign({}, AP.partresearch.find(r => r.ptid === from), { ptid: id })); return rec; };
      const keepUncNext = PT_INDEX[unc].nextptid, keepPts = AP.pts.length, keepPr = AP.partresearch.length, keepNext = PT_INDEX[t4].nextptid, keepRes = JSON.parse(JSON.stringify(SAVE.user_research));
      const slot = partSlotLabel(PT_INDEX[base.root]);
      // (a) a 5th tier between tier 4 and Uncap, with a +9 max
      addPart('PT_TEST_TIER5', t4, unc, { reflvllmt: 10 }); setNext(t4, 'PT_TEST_TIER5'); reset();
      const c1 = rtChains(); out.maxTiers = c1.maxTiers; out.lastOption = rtLenOptions().pop()[1];
      if (c1.byPart.get(base.root).normals.length !== base.normals.length + 1) errs.push('5th tier not in the chain');
      // known chain: develop the root
      SAVE.user_research = SAVE.user_research.filter(r => !base.ids.includes(r.ptid) && r.ptid !== 'PT_TEST_TIER5');
      SAVE.user_research.push(researchEntry(base.root, 1, true));
      const p5 = rtPlan(SAVE.user_research, __rt.slotParts(slot), String(c1.maxTiers), 0).changes.find(x => x.ptid === 'PT_TEST_TIER5');
      if (!p5 || p5.to !== 10) errs.push('Tier ' + c1.maxTiers + ' should take the 5th tier to raw 10, got ' + JSON.stringify(p5));
      else if (displayFromRaw(PT_INDEX.PT_TEST_TIER5, p5.to) !== 9) errs.push('5th tier max shows +' + displayFromRaw(PT_INDEX.PT_TEST_TIER5, p5.to));
      const v5 = __rt.verify(slot, String(c1.maxTiers), 0); errs.push(...v5.errs.filter(e => /PT_TEST|Test /.test(e)));
      // (b) gap: tiers 1-4 and Uncap researched, the inserted tier not -> Uncap fills it
      SAVE.user_research = SAVE.user_research.filter(r => !base.ids.includes(r.ptid));
      for (const id of base.normals) for (let l = 1; l <= maxPartLevel(PT_INDEX[id]); l++) SAVE.user_research.push(researchEntry(id, l, l === maxPartLevel(PT_INDEX[id])));
      SAVE.user_research.push(researchEntry(unc, 1, true));
      const gap = rtPlan(SAVE.user_research, __rt.slotParts(slot), 'U', c1.uncapMin).changes.find(x => x.ptid === 'PT_TEST_TIER5');
      if (!gap || gap.to !== 10) errs.push('the gap (inserted tier) was not filled: ' + JSON.stringify(gap));
      // never lowers: the Uncap part at its max stays there when a lower Uncap level is picked
      SAVE.user_research = SAVE.user_research.filter(r => r.ptid !== unc);
      for (let l = 1; l <= maxPartLevel(PT_INDEX[unc]); l++) SAVE.user_research.push(researchEntry(unc, l, l === maxPartLevel(PT_INDEX[unc])));
      const low = rtPlan(SAVE.user_research, __rt.slotParts(slot), 'U', c1.uncapMin);
      if (low.changes.some(x => x.ptid === unc)) errs.push('an Uncap part at its max would be lowered to +' + c1.uncapMin);
      if (!low.already.includes(unc)) errs.push('an Uncap part above the pick is not counted as already there');
      // (c) a loop and a dangling link never hang and stay finite
      setNext('PT_TEST_TIER5', base.root); reset();
      const loop = rtChains().byPart.get(base.root); if (!loop || loop.ids.length > base.ids.length + 1) errs.push('looping chain: ' + (loop && loop.ids.length));
      setNext('PT_TEST_TIER5', 'PT_DOES_NOT_EXIST'); reset();
      const dang = rtChains().byPart.get(base.root); if (!dang || dang.ids.includes('PT_DOES_NOT_EXIST')) errs.push('dangling link kept');
      // (d) two Uncap parts in one chain: unusual, left alone and counted
      setNext('PT_TEST_TIER5', unc); addPart('PT_TEST_UNC2', unc, ''); setNext(unc, 'PT_TEST_UNC2'); reset();
      const ci = rtChains().byPart.get(base.root);
      if (!ci.unusual) errs.push('two Uncap parts not flagged unusual');
      const pu = rtPlan(SAVE.user_research, __rt.slotParts(slot), 'U', 12);
      if (pu.changes.some(x => ci.ids.includes(x.ptid))) errs.push('unusual chain was changed');
      if (!pu.unusual.includes(base.root)) errs.push('unusual chain not listed');
      // put everything back
      setNext(unc, keepUncNext); setNext(t4, keepNext);
      delete PT_INDEX.PT_TEST_TIER5; delete PT_INDEX.PT_TEST_UNC2; AP.pts.length = keepPts; AP.partresearch.length = keepPr; SAVE.user_research = keepRes; reset();
      out.errs = errs; return out; })()`)));
    if (m.skip) ok('no 4-tier chain with Uncap in this masters.db, skipped');
    else {
      m.maxTiers === ch.maxTiers + 1 ? ok(`an added tier shows up as Tier ${m.maxTiers}`) : fail(`Tier list after adding a tier: ${m.maxTiers}`);
      m.lastOption === `Only gear with all ${m.maxTiers} tiers` ? ok(`and Include offers "${m.lastOption}"`) : fail('last Include choice: ' + m.lastOption);
      check('added tier at its own max (+9), mid-chain gap filled, a higher Uncap never lowered, loop / dangling link safe, two-Uncap chain left alone', m.errs);
    }
    const back = ed.run('rtChains().maxTiers');
    back === ch.maxTiers ? ok('chains back to the real masters.db afterwards') : fail('chains not restored: ' + back);
  }

  console.log(failed ? `${failed} check(s) failed` : 'All Level known research checks passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
