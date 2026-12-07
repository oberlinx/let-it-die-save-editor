#!/usr/bin/env node
// Damage calculator checks (Tools > Damage).
//
//   node tools/damage-test.js [save.sav ...]
//
// 1. Decal coverage: every master_skill type is handled by the game's script switch (40-damage-decal-script.js),
//    by the engine's native part (DMG_NATIVE_TYPES), or is listed as having no effect on damage (DMG_NODMG_TYPES).
//    A new decal type in a game update fails here until it's sorted into one of them.
// 2. CalcPartParam: the four parts in docs/damage-formula.md give the documented values.
// 3. Headshot: the per-weapon rate (base × hsscl) only on shots; every gun lists its shot first.
// 4. Screamer: DIY armour gives negative shot resistance (x1.05 per piece), the gear lists are filled.
// 5. Sanity: for each fighter with a weapon in the given saves (default: those in tools/tests.config.json, first 3),
//    one hit on a Tuber and a boss gives a positive, finite number, min <= max, and crit >= non-crit.
// masters.db comes from tools/tests.config.json ("masters").
const fs = require('fs');
const path = require('path');
const { createEditor, collectSaves } = require('./lib/editor-sandbox');

const cfgFile = path.join(__dirname, 'tests.config.json');
const cfg = fs.existsSync(cfgFile) ? JSON.parse(fs.readFileSync(cfgFile, 'utf8')) : {};
let failed = 0;
const fail = msg => { failed++; console.log('  FAIL ' + msg); };
const ok = msg => console.log('  ok   ' + msg);

(async () => {
  if (!cfg.masters || !fs.existsSync(cfg.masters)) { console.error('masters.db not found: set "masters" in tools/tests.config.json (run node tools/run-tests.js once to make it).'); process.exit(2); }
  const ed = await createEditor();
  await ed.loadMasters(cfg.masters);

  console.log('Decal coverage');
  const cov = ed.run(`(() => {
    const types = [...new Set(AP.skls.map(s => s.type))];
    const missing = types.filter(t => !DMG_SCRIPT_TYPES.includes(t) && !DMG_NATIVE_TYPES.includes(t) && !DMG_NODMG_TYPES.includes(t));
    const both = DMG_NATIVE_TYPES.filter(t => DMG_NODMG_TYPES.includes(t));
    return { n: types.length, missing, both, tables: dmgMissingTables() };
  })()`);
  if (cov.missing.length) fail(`${cov.missing.length} decal types not handled: ${cov.missing.join(', ')}`); else ok(`all ${cov.n} decal types are handled`);
  if (cov.both.length) fail(`listed as both native and no-effect: ${cov.both.join(', ')}`); else ok('no type is both native and no-effect');
  if (cov.tables.length) fail(`masters.db is missing calculator tables: ${cov.tables.join(', ')}`); else ok('all calculator tables loaded');

  console.log('CalcPartParam');
  const cpp = ed.run('[dmgCalcPartParam(10, 405, 1.055), dmgCalcPartParam(10, 1041, 1.045), dmgCalcPartParam(10, 905, 1.135), dmgCalcPartParam(10, 89, 1.145), dmgCalcPartParam(1, 500, 1.1)]');
  const want = [628, 1481, 2718, 289, 500];
  if (JSON.stringify(cpp) !== JSON.stringify(want)) fail(`got ${cpp}, want ${want}`); else ok(`${want.join(', ')}`);

  console.log('Headshot and gun moves');
  const hs = ed.run(`(() => {
    const att = (num, hsscl, gun) => ({ arms: { R: { empty: false, gun, num, hsscl } }, S: { HeadShotDamageUpRate: 1 } });
    const rate = (num, hsscl, gun, id) => dmgHeadshot(att(num, hsscl, gun), 'R', { id }, {}).rate;
    const gunsWithoutShot = [...DMG_GUN_TYPES].filter(n => !/_Fire/.test(dmgMovesFor(n)[0].id));
    return { bow: rate(46, 700, true, 'ANI_CH_ATK_WP46_Fire'), ar: rate(31, 40, true, 'ANI_CH_ATK_WP31_Fire'), bash: rate(31, 40, true, 'ANI_CH_ATK_WP31_Attack'), melee: rate(1, 100, false, 'ANI_CH_ATK_WP01_Special_Out'), gunsWithoutShot };
  })()`);
  const hsWant = { bow: 28, ar: 1.6, bash: 1, melee: 1 };
  const hsBad = Object.keys(hsWant).filter(k => Math.abs(hs[k] - hsWant[k]) > 1e-4);
  if (hsBad.length) fail('headshot rates: ' + hsBad.map(k => `${k} ${hs[k]} (want ${hsWant[k]})`).join(', ')); else ok('headshot: Bow shot ×28, Assault Rifle shot ×1.6, bash and melee ×1');
  if (hs.gunsWithoutShot.length) fail('guns whose first move is not a shot: ' + hs.gunsWithoutShot.join(', ')); else ok('every gun offers its shot first');

  console.log('Screamer target');
  const sc = ed.run(`(() => {
    const n = dmgTargetScreamer({ bodyLvl: 1, partLvl: 1 }, 1), one = dmgTargetScreamer({ body: 'PT_DIY_TOPS_001', bodyLvl: 1, partLvl: 1 }, 1), three = dmgTargetScreamer({ head: 'PT_DIY_HEAD_001', body: 'PT_DIY_TOPS_001', legs: 'PT_DIY_BTM_001', bodyLvl: 1, partLvl: 1 }, 1);
    return { none: n.resist[3], one: one.resist[3], three: three.resist[3], kind: n.kind, heads: dmgArmourParts('HEAD').length, bodies: dmgArmourParts('BODY').length, legs: dmgArmourParts('LEGS').length, floor1: dmgFloorScale('MET_FLR_01', 'zombie').def };
  })()`);
  const near = (a, b) => Math.abs(a - b) < 1e-4;
  if (!near(sc.none, 1) || !near(sc.one, 1.05) || !near(sc.three, 1.1) || sc.kind !== 'screamer') fail(`Screamer shot resistance: none ${sc.none}, one DIY piece ${sc.one}, three ${sc.three} (want 1, 1.05, 1.1)`); else ok('Screamer: DIY armour takes 5% more from shots per piece');
  if (!sc.heads || !sc.bodies || !sc.legs) fail('Screamer gear lists are empty'); else ok(`gear lists: ${sc.heads} head, ${sc.bodies} body, ${sc.legs} legs pieces`);

  console.log('Sanity');
  let saves = process.argv.slice(2);
  if (!saves.length && cfg.saves) saves = [].concat(...[].concat(cfg.saves).map(p => collectSaves(p, cfg.depth || 2))).slice(0, 3);
  for (const file of saves) {
    try { await ed.loadSave(file); } catch (e) { console.log(`  skip ${path.basename(file)}: ${e.message}`); continue; }
    const res = ed.run(`(() => {
      const out = [];
      for (const c of arr(SAVE.soul.chrs)) {
        const spec = dmgSpecFromChr(c);
        const b = dmgBuild(spec, {});
        const arm = !b.arms.R.empty ? 'R' : 'L';
        const moves = dmgMovesFor(b.arms[arm].num);
        for (const tgt of [dmgTargetTuber('ZAKO_SCRATCH', 5), dmgTargetBoss('MBOSS1', 10)]) for (const mv of moves.slice(0, 3)) {
          const r = dmgResult(b, tgt, mv, { arm });
          const bad = [r.lo.damage, r.hi.damage, r.clo.damage, r.chi.damage].some(v => !Number.isFinite(v) || v < 1) || r.lo.damage > r.hi.damage || r.clo.damage < r.lo.damage;
          if (bad) out.push(c.name + ' / ' + mv.label + ' / ' + tgt.name + ': ' + [r.lo.damage, r.hi.damage, r.clo.damage, r.chi.damage].join(' '));
        }
        if (b.states.some(s => s.state === 'unknown')) out.push(c.name + ': decal with no handler');
      }
      return { n: arr(SAVE.soul.chrs).length, bad: out };
    })()`);
    if (res.bad.length) fail(`${path.basename(file)}: ${res.bad.slice(0, 5).join('; ')}`); else ok(`${path.basename(file)}: ${res.n} fighters`);
  }
  console.log(failed ? `\n${failed} check(s) failed.` : '\nAll damage checks passed.');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
