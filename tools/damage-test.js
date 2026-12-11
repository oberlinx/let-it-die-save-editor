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
// 5. Move elements and the M2G-87: a move with its own element row uses it; the FireFly fires the _FF_ shots; each
//    M2G-87 bullet scales the headshot; a flail counter hit adds 40%. Numbers are from a logged game session.
// 6. A logged fighter: a level 281 fighter rebuilt from its server data (decals, mastery 20, death count) and the gear,
//    research and HP the game logged at one moment must give the game's own totals: arms (one truncation of attack +
//    research, then decals), the fist in an empty hand, bare-body attack, defence with the bare 30, and stats. Then a
//    jump attack uses the bare-body total with no weapon rates, and an armour-piercing shot doubles the arm total.
//    Animals (logged frog and lizard): 2 HP, defence 30, VIT 10, no resistance, so a punch kills one.
// 7. Research rounding: each research bonus is added to the running total as a float32, then truncated.
// 8. Mastery rounding: mastery rewards are summed as float32 (val0 × 0.01, level by level), as the game does.
// 9. Fireworks Addict: the Fireworks' rate is applied to its projectiles (shots, rage shots), not its bash.
// 10. Sanity: for each fighter with a weapon in the given saves (default: those in tools/tests.config.json, first 3),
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

  console.log('Move elements and the M2G-87');
  const mv = ed.run(`(() => {
    const mk = ptid => { const n = dmgPartWeaponNum(ptid), rec = dmgIdx().pt[ptid]; return { empty: false, num: n, gun: DMG_GUN_TYPES.has(n), hsscl: Number(rec.hsscl) || 0, split: (dmgIdx().atkattr[ptid] || [0, 0, 0, 0, 0, 0, 0]).slice() }; };
    const att = a => ({ arms: { R: a, L: a }, S: { HeadShotDamageUpRate: dmgF(1.7) } });
    const ff = mk('PT_ARM_WP056_0H1'), m2 = mk('PT_ARM_WP056_005'), ar = mk('PT_ARM_WP031_0B5');
    const id = (a, x) => dmgHitAttackId(a, x);
    const hs = (a, x) => Math.round(dmgHeadshot(att(a), 'R', { id: id(a, x) }, {}).rate * 1000) / 1000;
    const sp = (a, x) => dmgHitSplit(a, false, id(a, x)).join(',');
    return {
      ffRifle: hs(ff, 'ANI_CH_ATK_WP56_Fire_01'), ffKnife: hs(ff, 'ANI_CH_ATK_WP56_Fire_03'), ffShotgun: hs(ff, 'ANI_CH_ATK_WP56_Fire_02'), m2Rage: hs(m2, 'ANI_CH_ATK_WP56_Special'), ar: hs(ar, 'ANI_CH_ATK_WP31_Fire'),
      ffId: id(ff, 'ANI_CH_ATK_WP56_Fire_01'), m2Id: id(m2, 'ANI_CH_ATK_WP56_Fire_01'),
      ffKnifeSplit: sp(ff, 'ANI_CH_ATK_WP56_Fire_03'), rageSplit: sp(m2, 'ANI_CH_ATK_WP56_Special'), bashSplit: sp(ar, 'ANI_CH_ATK_WP31_Attack'), shotSplit: sp(ar, 'ANI_CH_ATK_WP31_Fire'),
      rows: Object.keys(dmgIdx().scaleAttr).length
    };
  })()`);
  const mvWant = { ffRifle: 2.244, ffKnife: 2.72, ffShotgun: 1, m2Rage: 1, ar: 2.72, ffId: 'ANI_CH_ATK_WP56_FF_Fire_01', m2Id: 'ANI_CH_ATK_WP56_Fire_01', ffKnifeSplit: '0,80,0,0,20,0,0', rageSplit: '0,0,0,70,30,0,0', bashSplit: '0,0,100,0,0,0,0', shotSplit: '0,0,0,100,0,0,0' };
  const mvBad = Object.keys(mvWant).filter(k => mv[k] !== mvWant[k]);
  if (!mv.rows) fail('master_atk_scale_atkattr not loaded'); else ok(`${mv.rows} moves with their own element`);
  if (mvBad.length) fail('move elements / M2G-87: ' + mvBad.map(k => `${k} ${mv[k]} (want ${mvWant[k]})`).join(', ')); else ok('M2G-87 bullets: rifle ×2.244, knife ×2.72, shotgun ×1 headshot; FireFly fires _FF_ shots; rage, bash and knife use their own elements');

  console.log('Logged fighter');
  const lf = ed.run(`(() => {
    const spec = { cid: null, name: 'logged', type: 'COL', grade: 6, lb: 4, lvl: 281, stat: { hp: 45, str: 45, dex: 45, vit: 45, stm: 45, luk: 45 },
      arms: { R: { ptid: 'PT_ARM_WP031_0B5', lvl: 15, dur: 11083 }, L: null }, quick: { R: [], L: [] },
      armor: { HEAD: { ptid: 'PT_MIL_HEAD_022', lvl: 5, dur: 650 }, BODY: { ptid: 'PT_MIL_TOPS_022', lvl: 5, dur: 1650 }, LEGS: { ptid: 'PT_MIL_BTM_022', lvl: 5, dur: 1254 } },
      slots: 9, decals: ['SKL_FIGHTER_STUP_02_P', 'SKL_ATKUP_DEFUP_P', 'SKL_SYLVIA_NMH_02_P', 'SKL_ARRNG_STATUP_ALL_P', 'SKL_CRIUP_ATKUP_01_P', 'SKL_WHITEFEATHER_P', 'SKL_FEMALE_GUNMAN_P', 'SKL_SUPER_ALLOY_DZ_P', 'SKL_NTHEAL_ATDFUPHPMAX_P'], decalsCut: [],
      mastery: { PTARMTP_00: 20, PTARMTP_31: 20 }, research: { SLASH: 51.6000519, HIT: 48.7999725, SHOOT: 40.8000107, HEAD: 56.4001427, BODY: 55.4001389, LEGS: 52.4001274 },
      totalDied: 4628, escdie: 0, enemy: false, atkScale: 1, defScale: 1 };
    const b = dmgBuild(spec, { hpPct: 100 });
    const t = b.total, cs = t.CharaStatus;
    const tgt = dmgTargetCustom({ level: 1, hp: 1, def: 1000, vit: 0, resist: [0, 100, 100, 100, 100, 100, 100] });
    const step = (r, k) => (r.steps.find(s => s.k === k) || {});
    const jump = dmgHit(b, tgt, { id: 'ANI_CH_ATK_JUMPATTACK', rage: false }, { arm: 'R', roll: 0 });
    const shot = dmgHit(b, tgt, { id: 'ANI_CH_ATK_WP31_Fire', rage: false }, { arm: 'R', roll: 0, armorPiercing: true });
    const punch = dmgHit(b, tgt, { id: '', rage: false }, { arm: 'L', roll: 0 });
    const frog = dmgTargetBeast('BST_FROG'), frogHit = dmgHit(b, frog, { id: '', rage: false }, { arm: 'L', roll: 0 });
    return { R: t.ArmRAttackPower, L: t.ArmLAttackPower, N: t.NakedAtkPower, D: t.DefencePower, stats: [cs.Str, cs.Dex, cs.Vit, cs.Luk, cs.Hp].join(','),
      jumpAp: step(jump, 'arm').v, jumpAdj: step(jump, 'adjust').x, shotAp: step(shot, 'pierce').v, punchAp: step(punch, 'arm').v,
      frog: [frog.hp, frog.def, frog.vit, frog.resist.join(','), dmgBeastList().length > 20, frogHit.damage >= frog.hp].join(' ') };
  })()`);
  const lfWant = { R: 17668, L: 117, N: 84, D: 35045, stats: '450,503,310,128,36720', jumpAp: 84, jumpAdj: 1, shotAp: 35336, punchAp: 117, frog: '2 30 10 0,1,1,1,1,1,1 true true' };
  const lfBad = Object.keys(lfWant).filter(k => lf[k] !== lfWant[k]);
  if (lfBad.length) fail(`logged fighter: ${lfBad.map(k => `${k} ${lf[k]} (game ${lfWant[k]})`).join(', ')}`);
  else ok('totals match the game: Assault Rifle 17668, fist 117, bare body 84, defence 35045, stats; jump attack 84 ×1; armour-piercing 35336; animals 2 HP, defence 30, VIT 10, no resistance, a punch kills');

  console.log('Research rounding');
  const rr = ed.run(`(() => {
    const R = { SLASH: 50.8, HIT: 47.2, SHOOT: 41.6 };
    const sp = dmgIdx().atkattr['PT_ARM_WP007_001'], st = dmgPartStatus({ ptid: 'PT_ARM_WP007_001', lvl: 17, dur: null });
    return [dmgResearchOnto(750, 750, 41.6), Math.trunc(dmgF(dmgF(750 * dmgF(41.6)) * DMG_P01)), st.attack, st.attack + dmgResearchAdd(st.attack, sp, R)].join(' ');
  })()`);
  // 750 × 41.6% is 311.99998 in float32: alone it truncates to 311, but the game adds it to 750 first (1062)
  const rrWant = '1062 311 750 1062';
  if (rr !== rrWant) fail(`research onto the running total gave ${rr}, want ${rrWant}`); else ok('research is added to the running total before truncating (750 + 41.6% = 1062, not 1061)');

  console.log('Mastery rounding');
  const mr = ed.run(`(() => {
    const out = [];
    for (const lvl of [1, 10, 11, 12, 13, 20]) {
      const spec = { cid: null, name: 'bare', type: 'COL', grade: 6, lb: 4, lvl: 1, stat: { hp: 1, str: 1, dex: 1, vit: 1, stm: 1, luk: 1 }, arms: { R: null, L: null }, quick: { R: [], L: [] }, armor: {},
        slots: 0, decals: [], decalsCut: [], mastery: { PTARMTP_00: lvl }, research: {}, totalDied: 0, escdie: 0, enemy: false, atkScale: 1, defScale: 1 };
      out.push(lvl + ':' + dmgBuild(spec, { hpPct: 100 }).total.NakedAtkPower);
    }
    return out.join(' ');
  })()`);
  // bare hands 11-12: the float32 sum of the level rewards is 0.59999996, so 10 × 1.5999999 truncates to 15 (16 with exact maths)
  console.log('  info ' + mr);
  if (!/ 11:15 12:15 /.test(' ' + mr + ' ')) fail(`bare-body attack by bare-hand mastery: ${mr} (want 15 at 11 and 12)`); else ok('bare-hand mastery sums in float32 like the game (11-12: bare body 15, not 16)');

  console.log('Fireworks Addict');
  const fw = ed.run(`(() => {
    const spec = { cid: null, name: 'fw', type: 'COL', grade: 6, lb: 4, lvl: 1, stat: { hp: 10, str: 10, dex: 10, vit: 10, stm: 10, luk: 1 }, arms: { R: { ptid: 'PT_ARM_WP044_001', lvl: 10, dur: null }, L: null }, quick: { R: [], L: [] }, armor: {},
      slots: 1, decals: [], decalsCut: [], mastery: {}, research: {}, totalDied: 0, escdie: 0, enemy: false, atkScale: 1, defScale: 1 };
    const tgt = dmgTargetCustom({ level: 1, hp: 1, def: 0, vit: 0, resist: [0, 100, 100, 100, 100, 100, 100] });
    const hit = (d, id) => { spec.decals = d; return dmgHit(dmgBuild(spec, {}), tgt, { id, rage: /Special/.test(id) }, { arm: 'R', roll: 0, crit: false }).damage; };
    const r = id => (hit(['SKL_FIREWKS_ATK_UP_01_P'], id) / hit([], id)).toFixed(2);
    return [r('ANI_CH_ATK_WP44_Fire'), r('ANI_CH_ATK_WP44_Special'), r('ANI_CH_ATK_WP44_Attack')].join(' ');
  })()`);
  // the game applies AtkUpWeaponFireworks on the projectile path (BrgProjectile_Fireworks / FireworksSp): shots and rage shots, not the bash
  if (fw !== '1.30 1.30 1.00') fail(`Fireworks Addict on shot / rage / bash: ${fw} (want 1.30 1.30 1.00)`); else ok('Fireworks Addict: shots and rage shots ×1.30, the bash ×1');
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
