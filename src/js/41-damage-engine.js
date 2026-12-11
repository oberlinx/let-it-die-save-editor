// ==== Damage calculator: the engine ====
// The formula read from the game (docs/damage-formula.md), worked out the way the game does it: 32-bit floats
// (dmgF), integer truncation where the game truncates, and the game's own decal script (40-damage-decal-script.js).
//
//   dmgSpecFromChr(chr)          a fighter from the save as a plain "spec" the calculator can edit (what-ifs only)
//   dmgBuild(spec, cond)         the fighter's totals: body, gear, mastery, research, decals, mushrooms
//   dmgTargetFrom(...)           a target: Tuber, mid-boss / boss, a fighter (Hater) or custom numbers
//   dmgHit(att, tgt, move, opt)  one hit: Step 1 (attack power) and Step 2 (damage taken)
//   dmgResult(att, tgt, ...)     min / max roll, crit, per move, hits to kill, and the steps for the breakdown
// Nothing here reads or writes the save except dmgSpecFromChr, which only reads.

// The masters.db tables the calculator needs on top of the editor's own (loaded as optional tables in 05).
const DMG_MASTER_TABLES = [
  ['dmgAtkScale', 'SELECT id, scale, strrate, dexrate FROM master_atk_scale'],
  ['dmgAtkScaleAttr', 'SELECT id, attr, value FROM master_atk_scale_atkattr'],
  ['dmgDefattr', 'SELECT id, attr, value FROM master_part_defattr'],
  ['dmgParamOfs', 'SELECT id, type, value FROM master_part_param_offset'],
  ['dmgSklmv', 'SELECT id, name, atk_rate FROM master_sklmv'],
  ['dmgSklType', 'SELECT id, "group" AS grp FROM master_skill_type'],
  ['dmgSklGroup', 'SELECT id, max_value FROM master_skill_group'],
  ['dmgZako', 'SELECT type, lvl, name, value FROM master_zako_param_int'],
  ['dmgMboss', "SELECT type, lvl, name, value FROM master_mboss_param_int WHERE name IN ('hp', 'str', 'dex', 'vit', 'luk', 'stm', 's_lvl', 's_type')"],
  ['dmgExpert', "SELECT ptarmtp, lvl, type, val0 FROM master_expert_lvl_reward WHERE type IN ('MASTER_LVL_RWDTP_ATKUP', 'MASTER_LVL_RWDTP_RAGEMOVE')"],
  ['dmgFfm', 'SELECT type, lvl, name, value FROM master_fourforcemen_param_int'],
  ['dmgFloors', 'SELECT id, name, sname, stgid, no, zmbatkup, zmbdefup, peatkup, pedefup, zklvlmin, zklvlmax, mbslvlmin, mbslvlmax FROM master_floor']
];

// 32-bit float rounding: the game computes in single precision, and a truncated result can move by 1 otherwise.
const dmgF = Math.fround;
const DMG_P01 = dmgF(0.01);
const DMG_ELEMENTS = ['', 'Slash', 'Blunt', 'Shoot', 'Fire', 'Electric', 'Poison'];
const DMG_ATTR_INDEX = { ATKATTR_SLASH: 1, ATKATTR_HIT: 2, ATKATTR_SHOOT: 3, ATKATTR_FIRE: 4, ATKATTR_ELEC: 5, ATKATTR_POISON: 6 };
const DMG_STATS = [['hp', 'Hp'], ['str', 'Str'], ['dex', 'Dex'], ['vit', 'Vit'], ['stm', 'Stamina'], ['luk', 'Luk']];
const DMG_PRMOFS = { PRMOFS_HP: 'Hp', PRMOFS_STM: 'Stamina', PRMOFS_STR: 'Str', PRMOFS_DEX: 'Dex', PRMOFS_VIT: 'Vit', PRMOFS_LUK: 'Luk' };
const DMG_FACTIONS = { DRCAT_HOMECENTER: 'HomeCenter', DRCAT_MILITARY: 'Military', DRCAT_FANTASY: 'Fantasy', DRCAT_SPORT: 'Sport' };
const DMG_FACTION_LABEL = { HomeCenter: 'D.O.D. ARMS', Military: 'War Ensemble', Fantasy: 'Candle Wolf', Sport: 'M.I.L.K.' };
const DMG_ARMOR_SITES = [['HEAD', 'EQSITE_HEAD', '_HEAD_', 'Research_Head', 'HEAD'], ['BODY', 'EQSITE_BODY', '_TOPS_', 'Research_Tops', 'BODY'], ['LEGS', 'EQSITE_LEGS', '_BTM_', 'Research_Btms', 'LEGS']];

// PTARMTP number -> the game's EBrgWeaponType (what the decal script's GetWeaponType compares against).
const DMG_WEAPON_ENUM = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 55, 9: 57, 10: 58, 11: 8, 12: 9, 13: 10, 14: 59, 15: 60, 16: 11, 17: 12, 18: 13, 19: 24, 20: 16, 21: 14, 22: 61, 23: 15, 24: 17, 25: 18, 26: 19, 27: 62, 28: 23, 29: 20, 30: 22, 31: 21, 32: 29, 33: 25, 34: 34, 35: 32, 36: 31, 37: 36, 38: 38, 39: 41, 40: 39, 41: 28, 42: 35, 43: 33, 44: 26, 45: 42, 46: 27, 47: 37, 48: 30, 50: 40, 51: 43, 52: 44, 53: 45, 54: 46, 55: 47, 56: 48, 57: 49, 58: 50, 59: 51, 62: 52, 63: 53, 64: 54 };
// PTARMTP number -> the AtkUpWeapon<field> GetWeaponSkillAtkUpRate uses for it (types not listed get no weapon rate,
// except Fireworks, whose shots get AtkUpWeaponFireworks on the projectile path: see dmgHit).
const DMG_WEAPON_RATE_FIELD = { 11: 'Hammer', 1: 'Machete', 26: 'Sabre', 31: 'AssaultRifle', 37: 'Iron', 4: 'Crossbow', 16: 'Katana', 43: 'IceHockey', 6: 'CircleSaw', 17: 'Revolver', 19: 'Sword', 48: 'ChainSaw', 28: 'PitchingMachine', 2: 'Knife', 20: 'Claw', 35: 'Bowling', 42: 'Cleaver', 25: 'SniperRifle', 5: 'NailBat', 12: 'Pecker', 45: 'RocketLauncher', 3: 'BattleAxe', 21: 'ShotGun', 41: 'Bike', 47: 'ThunderRod', 18: 'StunRod', 36: 'Drill', 32: 'NailGun', 34: 'Arcwelding', 29: 'FireRod', 40: 'FireBaton', 38: 'Shovel', 7: 'FireRadiation', 39: 'ThrowingKnife', 24: 'MorningStar', 46: 'Archery', 30: 'BoxingGlove', 33: 'Yoyo', 13: 'Spear', 62: 'Shishimai', 63: 'TaserGun', 64: 'SquareTimber' };
// <X>_ATK_UP decal name part -> AtkUpWeapon<field>.
const DMG_ATKUP_FIELD = { ARCHERY: 'Archery', ARCWELDING: 'Arcwelding', BATTLEAXE: 'BattleAxe', BAT: 'NailBat', BIKE: 'Bike', BOWLING: 'Bowling', BOXINGGLOVE: 'BoxingGlove', CHAINSAW: 'ChainSaw', CIRCLESAW: 'CircleSaw', CLAW: 'Claw', CLEAVER: 'Cleaver', CROSSBOW: 'Crossbow', DRILL: 'Drill', FIREBATON: 'FireBaton', FIREROD: 'FireRod', FIREWKS: 'Fireworks', FLAMERADIATION: 'FireRadiation', HAMMER: 'Hammer', ICEHOCKEY: 'IceHockey', IRON: 'Iron', KATANA: 'Katana', KNIFE: 'Knife', MACHETE: 'Machete', MORNINGSTAR: 'MorningStar', NAILGUN: 'NailGun', PECKER: 'Pecker', PITCHINGMACHINE: 'PitchingMachine', REVOLVER: 'Revolver', RIFLE: 'AssaultRifle', ROCKETLAUNCHER: 'RocketLauncher', SABER: 'Sabre', SHISHIMAI: 'Shishimai', SHOTGUN: 'ShotGun', SHOVEL: 'Shovel', SNIPERRIFLE: 'SniperRifle', SPEAR: 'Spear', SQUARETIMBER: 'SquareTimber', STUNROD: 'StunRod', SWORD: 'Sword', TASERGUN: 'TaserGun', THROWINGKNIFE: 'ThrowingKnife', THUNDERROD: 'ThunderRod', YOYO: 'Yoyo' };
const DMG_K7_FIELD = { REVOLVER_UP_K7: 'Revolver', SNIPERRIFLE_UP_K7: 'SniperRifle', KNIFE_UP_K7: 'Knife', ROCKETLAUNCHER_UP_K7: 'RocketLauncher', BEAM_MACHETE_UP_NMH: 'Machete', KATANA_UP_NMH: 'Katana' };
// Weapon types that fire projectiles (for the script's IsGun and the gun-attack decals). Estimate: from the weapon classes.
const DMG_GUN_TYPES = new Set([4, 7, 17, 21, 25, 28, 31, 32, 45, 46, 63]);

// Decal types the native helper sets, that change damage, and where (see dmgNativeSkillStatus). Every other type that
// isn't in the script either is listed in DMG_NODMG_TYPES (money, EXP, stamina, eat speed, durability, ...).
const DMG_NATIVE_TYPES = ['ATKUP', 'DEFUP', 'ATKUP_DEFUP', 'HPUP', 'HPUP_ATKUP', 'STRENGTHEN_BODY', 'STRENGTHEN_BODY_B', 'ATK_CRIATK_MONEYUP', 'ATKUP_CRIUP_DEFDOWN', 'DISALL_ATKUP_HPDWN', 'FIGHTER_STATUP', 'STATUP_K7', 'DMGUPLIFELOW_STATUP', 'STATUP_FASTEAT_HPCUREUP', 'CRIUP', 'CRIUP_ATKUP', 'CRIUP_ATKUP_K7', 'CRIUP_DECDUR_DOWN', 'CRI_ATKUP', 'HEADSHOTUP', 'RAGE_SPDUP_ATKUP_K7', 'ATKDEFUP_HPMAX', 'NATURALHEAL_ATKDEFUPHPMAX', 'ATKDEFUP_HPLOW', 'TOHEAVEN', 'ATKUP_NODMG', 'ATK_CHARGED', 'LESDMG_STEALTH', 'LESDMGFALL_ATKUPSTEALTH', 'DISCOUNT_ALL_NMH', 'WDMG_DOWN', 'WEP_SPDUP', 'DMGUP_ELIFELOW', 'ATKUP_ANTI_HIGHLV', 'ATKUPSURROUNDENEMY', 'JUST_GUARD_ATK_UP', 'FINAL_BLOW', 'SPDUP_DODGEUP_NMH', 'DOWNDAMAGE_DOWN', 'SANDBAG', 'NODMG_CRI', 'DEFUP_DEATH_PROOF', 'DEFUP_NODMG_RANDOM', 'GUN_BURST_WOT', 'ZERO_POSITION_SHOT_WOT', 'DEFUP_RAGEGAUGEUP_FORT', 'NODMG_RANDOM_WOT']
  .concat(Object.keys(DMG_ATKUP_FIELD).map(k => k + '_ATK_UP'), Object.keys(DMG_K7_FIELD)).map(t => 'SKLTP_' + t);
const DMG_NODMG_TYPES = ['ABPUP', 'ADVENTURE', 'DEATH_PROOF', 'DECDUR_DOWN', 'DECELEC', 'DECFIRE', 'DEC_FIREELEC_WOT', 'DISCOUNT_ALL', 'DISCOUNT_DEX', 'DISCOUNT_HP', 'DISCOUNT_LUK', 'DISCOUNT_STM', 'DISCOUNT_STR', 'DISCOUNT_VIT', 'DODGEUP', 'DRAIN', 'EV_DISCOUNT', 'EXPLODEENEMYKILL_DRAIN', 'EXPLODE_ENEMYKILL', 'EXPUP', 'FASTEAT', 'FAST_RELOAD', 'FIRE_DISCOVERY', 'GAUGEUP_REVENGE_WOT', 'GRAVITY_DROPKICK', 'HARD_STAN', 'HPCUREUP', 'JUSTGUARD_EXTEND', 'LESDMG_FALLING', 'LESS_DIFFUSION_WOT', 'LILYBERGAMO', 'MONEYUP', 'MSRUP', 'NATURAL_HEAL_UP', 'NODMG_FALLING', 'NO_EYE_DAMAGE_FORTGUARD', 'PATROL_WOT', 'RAGE_GAUGE_FORT_UP', 'RAGE_GAUGE_STARTUP_SPDUP', 'RAGE_GAUGE_START_UP', 'RESOURCEUP_DECDURDOWN', 'REVIVALTIME_EXTEND', 'RGSPDUP', 'RGSPDUP_RDURDOWN', 'SEARCHITEM_MONEYUP_K7', 'SEARCHLIFT_SPIRITUP_K7', 'SEARCHUP_ITEM', 'SEASONING_M', 'SHORT_DROPKICK', 'SLASHSTRIKE_DECDURDOWN', 'SNOWWHITE', 'SPDUP', 'SPIRIT_UP', 'STATUS_AILMENT_DISABLE_S', 'STEALTHUP', 'STMNUP', 'STMUP_DASHDODGE'].map(t => 'SKLTP_' + t);
// Decals that only work on an enemy fighter (Hater / TDM defender), and ones that only work on your own fighter.
const DMG_ENEMY_ONLY = ['GUARD_HEADSHOT', 'GUARD_HEADSHOT_EX', 'PHOENIX', 'ATKUP_FORTGUARD', 'HPUP_FORTGUARD', 'ATKDEFHPUP_FORTGUARD'].map(t => 'SKLTP_' + t);
const DMG_PLAYER_ONLY = ['ATKUP_DEFUP_D', 'ASSAULT_ATKUP_WOT'].map(t => 'SKLTP_' + t);
// Rage-move set boosts (GetSkillMoveSkillAtkRate): move ID pattern -> decal status field.
const DMG_SKILLMOVE_SET = [[/^SKL_29_/, 'AtkUpSkillMoveSword', 'Sword set'], [/^SKL_35_0$/, 'AtkUpSkillMoveIceHockey', 'Ice Hockey set'], [/^SKL_31_0$/, 'AtkUpSkillMoveBike', 'Bike set'], [/^SKL_15_0$/, 'AtkUpSkillMoveShotGun', 'Shotgun set'], [/^SKL_01_/, 'AtkUpSkillMoveBeamMachte', 'Beam Machete set']];

// Mid-boss / stage boss element rates (class defaults of mAttackAttrRate): Slash, Blunt, Shoot, Fire, Elec, Poison.
const DMG_BOSSES = {
  MBOSS1: ['COEN', [0.5, 0.5, 0.5, 0.75, 0.5, 0.25]],
  MBOSS2: ['JIN-DIE', [0.5, 0.5, 0.25, 0.75, 0.2, 0.2]],
  MBOSS3: ['GOTO-9', [0.5, 0.5, 0.3, 0.2, 0.25, 0]],
  MBOSS4: ['U-10', [0.5, 0.5, 0.5, 0.5, 0.5, 0.5]],
  STAGE_BOSS1: ['Max', [0.5, 0.5, 0.5, 0.5, 0.5, 0.5]],
  STAGE_BOSS2: ['Jackson', [0.5, 0.5, 0.15, 0, 0, 0.25]],
  STAGE_BOSS3: ['Crowley', [0.25, 0.5, 0.03, 0, 0.25, 0]],
  STAGE_BOSS4: ['Gunkanyama', [0.5, 0.5, 0.18, 0.5, 0.5, 0.5]]
};
// The Four Horsemen: name, armour faction prefix, and weapon model numbers (left, right) from GetFourForcemenPartId.
// Levels 1-3 wear the _021 armour and _001 weapons, level 4 (Hell) and up the _022 armour and _0H1 weapons.
const DMG_FFM = {
  whitesteel: ['White Steel', 'PT_DIY', ['055', '054']],
  rednapalm: ['Red Napalm', 'PT_MIL', ['056']],
  blackthunder: ['Black Thunder', 'PT_FAN', ['058', '057']],
  palewind: ['Pale Wind', 'PT_SPO', ['059']]
};
const DMG_FFM_LEVELS = { 1: 'Normal', 2: 'Hard', 3: 'Nightmare', 4: 'Hell', 5: 'Hell +1', 6: 'Hell +2', 7: 'Hell +3', 8: 'Hell +4' };
// Their per-weapon damage rates (param / 100): the attacker's weapon type -> the params that apply, by normal / rage / shot.
function dmgFfmRateNames(num, rage, shot) {
  const R = (n, r) => rage ? r : n;
  const map = {
    16: R(['KATANADMGDOWNRATE'], ['KATANARAGEDMGDOWNRATE']), 26: R([], ['SABRERAGEDMGDOWNRATE']), 19: ['SWORDDMGDOWNRATE'],
    4: R(['CROSSBOWDMGDOWNRATE'], ['CROSSBOWRAGEDMGDOWNRATE']), 31: ['ASSAULTRIFLEDMGDOWNRATE'], 56: ['REDNAPALMGUNDMGDOWNRATE'],
    39: R(['THKNIFEDMGDOWNRATE'], ['THKNIFERAGEDMGDOWNRATE']), 47: ['THUNDERRODDMGDOWNRATE'], 29: ['FIRERODDMGDOWNRATE'], 7: ['FLAMERADDMGDOWNRATE'],
    24: R(['MORNINSTARDMGDOWNRATE'], ['MORNINSTARRAGEDMGDOWNRATE']), 54: R(['WSCLAWDMGDOWNRATE'], []), 58: ['MEDUSADMGDOWNRATE'],
    35: R([], ['BOWLINGRAGEDMGDOWNRATE']), 44: R([], ['FIREWORKSRAGEDMGDOWNRATE']), 48: R(['CHAINSAWDMGDOWNRATE'], ['CHAINSAWRAGEDMGDOWNRATE']),
    36: R(['DRILLDMGDOWNRATE'], ['DRILLRAGEDMGDOWNRATE']), 34: ['ARCWELDINGDMGDOWNRATE'],
    28: shot ? ['PITCHINGMACHINEDMGDOWNRATE'] : ['PITCHINGMACHINENATKDMGDOWNRATE'], 33: R(['YOYODMGDOWNRATE'], []), 52: R(['BEAMYOYODMGDOWNRATE'], []),
    38: ['SHOVELDMGDOWNRATE'], 13: R(['SPEARDMGDOWNRATE'], []), 59: ['BOBSLEDDMGDOWNRATE'], 63: ['TASERGUNDMGDOWNRATE'],
    64: ['SQUARETIMBERDMGDOWNRATE'], 32: ['NAILGUNDMGDOWNRATE'], 12: ['PECKERDMGDOWNRATE'], 41: R([], ['BIKERAGEDMGDOWNRATE'])
  };
  return map[num] || [];
}
const DMG_TUBERS = { ZAKO_SCRATCH: 'Scratch Tuber', ZAKO_BONE: 'Bone Tuber', ZAKO_HOVERING: 'Hovering Tuber', ZAKO_TURRET: 'Bullet Tuber', ZAKO_REVERSAL: 'Reversal Tuber', ZAKO_TREASURE: 'Treasure Tuber' };
// Mushroom effects the calculator offers (master_mushroom_efc values).
const DMG_MUSH_ATTACK = { none: null, ATK_UP: { label: 'Attack Up (+50%)', atk: 50 }, RISK_01: { label: 'Risk 1 (+100% attack)', atk: 100 }, RISK_02: { label: 'Risk 2 (+120% attack)', atk: 120 }, RISK_03: { label: 'Risk 3 (+200% attack)', atk: 200 }, RISK2: { label: 'Risk 4/5 (+75% attack)', atk: 75 } };
const DMG_MUSH_TRUMP = { 0: 'None', 100: 'Next hit ×2 (100)', 150: 'Next hit ×2.5 (150)', 300: 'Next hit ×4 (300)' };
const DMG_MUSH_TARGET = { none: { label: 'None', rate: 0 }, DEF_UP: { label: 'Damage Down (−50%)', rate: 0.5 }, RISK_01: { label: 'Risk 1 (+50% taken)', rate: -0.5 }, RISK_02: { label: 'Risk 2 (+60% taken)', rate: -0.6 }, RISK_03: { label: 'Risk 3 (+80% taken)', rate: -0.8 }, RISK2: { label: 'Risk 4/5 (+25% taken)', rate: -0.25 } };

// ---- master data lookups (built once per loaded masters.db) ----
let DMG_IDX = null;
function dmgIdx() {
  if (DMG_IDX && DMG_IDX.ap === AP) return DMG_IDX;
  const I = { ap: AP, ffm: {}, pt: {}, atkattr: {}, defattr: {}, ofs: {}, scale: {}, scaleAttr: {}, sklmv: {}, skl: {}, grp: {}, grpMax: {}, expert: {}, zako: {}, mboss: {}, ptarm: {}, floors: {} };
  for (const r of arr(AP.pts)) I.pt[r.id] = r;
  for (const r of arr(AP.atkattr)) { const e = DMG_ATTR_INDEX[r.attr]; if (e) (I.atkattr[r.id] = I.atkattr[r.id] || [0, 0, 0, 0, 0, 0, 0])[e] += Number(r.value) || 0; }
  for (const r of arr(AP.dmgDefattr)) { const e = DMG_ATTR_INDEX[r.attr]; if (e) (I.defattr[r.id] = I.defattr[r.id] || [0, 0, 0, 0, 0, 0, 0])[e] += Number(r.value) || 0; }
  for (const r of arr(AP.dmgParamOfs)) { const k = DMG_PRMOFS[r.type]; if (k) ((I.ofs[r.id] = I.ofs[r.id] || {})[k] = (I.ofs[r.id][k] || 0) + (Number(r.value) || 0)); }
  for (const r of arr(AP.dmgAtkScale)) I.scale[r.id] = r;
  for (const r of arr(AP.dmgAtkScaleAttr)) { const e = DMG_ATTR_INDEX[r.attr]; if (e && Number(r.value) > 0) (I.scaleAttr[r.id] = I.scaleAttr[r.id] || [0, 0, 0, 0, 0, 0, 0])[e] += Number(r.value); }
  for (const r of arr(AP.dmgSklmv)) I.sklmv[r.id] = r;
  for (const r of arr(AP.skls)) I.skl[r.id] = r;
  for (const r of arr(AP.dmgSklType)) if (r.grp) I.grp[r.id] = r.grp;
  for (const r of arr(AP.dmgSklGroup)) I.grpMax[r.id] = Number(r.max_value);
  for (const r of arr(AP.dmgExpert)) (I.expert[r.ptarmtp] = I.expert[r.ptarmtp] || []).push(r);
  for (const r of arr(AP.dmgZako)) ((I.zako[r.type] = I.zako[r.type] || {})[r.lvl] = I.zako[r.type][r.lvl] || {})[r.name] = Number(r.value);
  for (const r of arr(AP.dmgMboss)) ((I.mboss[r.type] = I.mboss[r.type] || {})[r.lvl] = I.mboss[r.type][r.lvl] || {})[r.name] = Number(r.value);
  for (const r of arr(AP.ptarmtps)) I.ptarm[r.id] = r;
  I.ffm = {};
  for (const r of arr(AP.dmgFfm)) ((I.ffm[r.type] = I.ffm[r.type] || {})[r.lvl] = I.ffm[r.type][r.lvl] || {})[r.name] = Number(r.value);
  for (const r of arr(AP.dmgFloors)) I.floors[r.id] = r;
  DMG_IDX = I;
  return I;
}
// Which calculator tables this masters.db is missing (the tab names them instead of failing).
function dmgMissingTables() {
  return DMG_MASTER_TABLES.map(t => t[0]).filter(k => !arr(AP && AP[k]).length);
}
function dmgConst(id, fallback) { return AP ? getConstInt(id, fallback) : fallback; }

// ---- part numbers ----
// The integer percent the game sees for a part's _c column (1.05 -> 105). Non-whole ones (1.055) truncate by default;
// DMG_C_MODE = 'round' rounds them instead (one in-game reading would settle which is right; see the doc).
let DMG_C_MODE = 'trunc';
function dmgCPercent(c) {
  const x = Math.round(Number(c || 0) * 1e6) / 1e4;
  return DMG_C_MODE === 'round' ? Math.round(x) : Math.floor(x);
}
// UBrgDatabase::CalcPartParam (native 0x140fccd70): base scaled by c% per level above 1, in the game's integer maths.
function dmgCalcPartParam(lvl, base, c) {
  lvl = Number(lvl) || 0; base = Number(base) || 0;
  const ci = dmgCPercent(c);
  if (lvl <= 1) return base;
  if (lvl === 2) return Math.trunc(base * ci / 100) | 0;
  const C = BigInt(ci);
  let p = C, k = 0;
  for (; k <= lvl - 3; k++) { p = BigInt.asIntN(64, p * C); if (k >= 5) p = BigInt.asIntN(64, p / 100n); }
  for (; k < 5; k++) p = BigInt.asIntN(64, p * 100n);
  return Number(BigInt.asIntN(64, BigInt.asIntN(64, BigInt(Math.trunc(base)) * p) / 1000000000000n));
}
// A part's weapon type number (PT_ARM_WP037_001 -> 37), or -1 for a non-weapon.
function dmgPartWeaponNum(ptid) { const m = /^PT_ARM_WP(\d{3})_/.exec(String(ptid || '')); return m ? Number(m[1]) : -1; }
function dmgPtarmId(n) { return 'PTARMTP_' + String(n).padStart(2, '0'); }
// Max durability and the attack/defence of one part at its level and durability (GetEquipStatus).
function dmgPartStatus(p) {
  const rec = dmgIdx().pt[p.ptid];
  if (!rec) return null;
  const lvl = Number(p.lvl) || 1;
  const maxDur = dmgCalcPartParam(lvl, rec.dur, rec.dur_c);
  const cur = p.dur == null ? maxDur : Number(p.dur);
  const durRate = dmgF(maxDur > 0 ? Math.min(1, Math.max(0, cur / maxDur)) : 1);
  const neo = dmgF(p.neo || 1);
  const line = (v0, v, c) => { const a0 = dmgCalcPartParam(lvl, v0, c), a = dmgCalcPartParam(lvl, v, c); return Math.trunc(dmgF(dmgF(a0 + dmgF((a - a0) * durRate)) * neo)); };
  return { rec, lvl, maxDur, durRate, attack: line(rec.atk0, rec.atk, rec.atk_c), defence: line(rec.def0, rec.def, rec.def_c) };
}

// The part an empty hand holds.
const DMG_FIST_PART = 'PT_ARM_WP000_001';
// Research (GetEquipStatus, 0x140fa45d7): each bonus (part value × rate × 0.01, float32) is added to the running
// total as a float32 and only then truncated, so a bonus a hair under a whole number (750 × 41.6% = 311.99998) still
// rounds up when the sum can't hold the fraction (750 + 311.99998 -> 1062). Truncating each bonus alone gave 1061.
function dmgResearchOnto(total, value, rate) {
  return Math.trunc(dmgF(dmgF(dmgF(value * dmgF(rate || 0)) * DMG_P01) + dmgF(total)));
}
// Weapon research: the slash / blunt / shot rates, each on the part's attack, for the elements the part has.
// Returns the amount added to the attack.
function dmgResearchAdd(attack, split, research) {
  let t = attack;
  for (const [e, k] of [[1, 'SLASH'], [2, 'HIT'], [3, 'SHOOT']]) if (split[e]) t = dmgResearchOnto(t, attack, research[k]);
  return t - attack;
}

// ---- fighters from the save ----
// A fighter as a plain, editable description. Weapons: the held one in each hand plus the other quick-slot weapons.
function dmgSpecFromChr(chr) {
  const parts = {};
  for (const p of arr(chr.pspts)) parts[p.eptid] = p;
  const made = {};
  const part = eid => { const p = parts[eid]; if (!p) return null; return made[eid] = made[eid] || { ptid: p.ptid, lvl: Number(p.lvl) || 1, dur: Number(p.dur) }; };
  const eq = site => { const e = arr(chr.eqpts).find(x => x.site === site); return e ? part(e.eptid) : null; };
  const quick = { R: [], L: [] };
  for (const [hand, base] of [['R', 0], ['L', 3]]) for (let i = 0; i < 3; i++) { const eid = chr.armslots && chr.armslots[base + i]; const p = eid && part(eid); if (p) quick[hand].push(p); }
  const arms = { R: eq('EQSITE_ARMR'), L: eq('EQSITE_ARML') };
  for (const h of ['R', 'L']) if (arms[h] && !quick[h].includes(arms[h])) quick[h].unshift(arms[h]);
  const bl = chr.bodylvl || {};
  const R = fighterRanges(chr.type || 'BAL', chr.grade != null ? chr.grade : 1, chr.limit_break || 0);
  const slots = Math.min(Math.max(R.skillBase + (bl.skill || 0), R.skillFloor), R.skillCap);
  const decals = arr(chr.eqskls).slice().sort((a, b) => (a.slot || 0) - (b.slot || 0)).map(s => s.sklid).filter(Boolean);
  const mastery = {};
  for (const m of arr(SAVE && SAVE.soul && SAVE.soul.mstlvl)) if (m && m.ptarmtp) mastery[m.ptarmtp] = Number(m.lvl) || 1;
  const research = {};
  for (const r of arr(SAVE && SAVE.soul && SAVE.soul.researchstamp)) if (r && r.type) research[r.type] = Number(r.rate) || 0;
  const died = SAVE && SAVE.playlog && SAVE.playlog[0] && SAVE.playlog[0].died;
  return {
    cid: chr.cid, name: chr.name || '(no name)', type: chr.type || 'BAL', grade: chr.grade != null ? chr.grade : 1, lb: chr.limit_break || 0, lvl: Number(chr.lvl) || 1,
    stat: { hp: bl.hp || 1, str: bl.str || 1, dex: bl.dex || 1, vit: bl.vit || 1, stm: bl.stm || 1, luk: bl.luk || 1 },
    arms, quick,
    armor: { HEAD: eq('EQSITE_HEAD'), BODY: eq('EQSITE_BODY'), LEGS: eq('EQSITE_LEGS') },
    slots, decals: decals.slice(0, slots), decalsCut: decals.slice(slots),
    mastery, research, totalDied: died ? Number(died.total_died_cnt) || 0 : 0, escdie: Number(chr.escdie) || 0,
    enemy: false, atkScale: 1, defScale: 1
  };
}
// A blank fighter for theorycrafting (the same slot and owned-decal rules apply).
function dmgBlankSpec(type, grade, lb) {
  const R = fighterRanges(type, grade, lb);
  const spec = dmgSpecFromChr({ type, grade, limit_break: lb, bodylvl: { hp: R.statCap, str: R.statCap, dex: R.statCap, vit: R.statCap, stm: R.statCap, luk: R.statCap, skill: R.skillCap - R.skillBase }, name: 'Custom fighter' });
  spec.cid = null;
  return spec;
}

// ---- building a fighter's totals ----
// cond: the situation the decals look at (HP, floor, TDM, enemies around, one-shot buffs, ...). See dmgDefaultCond.
function dmgDefaultCond() {
  return { hpPct: 100, floor: 0, fort: false, fortRevenge: false, enemies: 1, provoked: false, justGuarded: false, dodged: false, noDmgKills: 0, bagSpare: 0, mush: 'none', trump: 0, targetMush: 'none', neoHell: false };
}

function dmgBuild(spec, cond, opts) {
  cond = Object.assign(dmgDefaultCond(), cond || {});
  opts = opts || {};
  const I = dmgIdx();
  const notes = [];
  // body stats: a plain lookup by stat level (rows are keyed by class, grade and level; the limit break only unlocks levels)
  const body = {};
  for (const [k, K] of DMG_STATS) { const lv = Number(spec.stat[k]) || 1, row = arr(AP.bodylvlsts).find(r => r.type === spec.type && r.grade === spec.grade && r.lvl === lv); body[K] = row ? Number(row[k]) || 0 : 0; if (!row) notes.push(`No ${k.toUpperCase()} row for this class and level.`); }
  // gear
  const research = spec.research || {};
  const masteryRows = (pt, type) => { const lvl = (spec.mastery || {})[pt] || 1; return arr(I.expert[pt]).filter(x => x.type === type && Number(x.lvl) <= lvl).sort((a, b) => Number(a.lvl) - Number(b.lvl)); };
  const masteryRate = (pt, type) => masteryRows(pt, type).reduce((r, x) => r + (Number(x.val0) || 0), 0);
  // The game (0x140fcb870) adds each level's val0 × 0.01 as float32, in level order, then 1 + that sum: bare hands at
  // 11-12 sum to 0.59999996, so the bare body is 15, not 16.
  const masteryMul = (pt, type) => { let r = 0; for (const x of masteryRows(pt, type)) r = dmgF(r + dmgF(dmgF(Number(x.val0) || 0) * DMG_P01)); return dmgF(1 + r); };
  const arms = {};
  const equip = { ArmLAttackAttrParamArray: [0, 0, 0, 0, 0, 0, 0], ArmRAttackAttrParamArray: [0, 0, 0, 0, 0, 0, 0], CategoryArmLAtk: {}, CategoryArmRAtk: {}, CategoryDef: {}, CategoryArmorNum: {}, bDoubleGripR: false };
  for (const f of Object.values(DMG_FACTIONS)) { equip.CategoryArmLAtk[f] = 0; equip.CategoryArmRAtk[f] = 0; equip.CategoryDef[f] = 0; equip.CategoryArmorNum[f] = 0; }
  for (const hand of ['R', 'L']) {
    const p = spec.arms && spec.arms[hand];
    const n = p ? dmgPartWeaponNum(p.ptid) : -1;
    const st = p && n >= 0 ? dmgPartStatus(p) : null;
    if (!st) {
      // An empty hand holds the fist part (PT_ARM_WP000_001): its attack, blunt research and bare-hand mastery make the
      // hand's total, which punches use (checked against a logged session: 14 -> 65 at mastery 20).
      const fp = { ptid: DMG_FIST_PART, lvl: 1, dur: null }, fs = dmgPartStatus(fp);
      const fsplit = (I.atkattr[DMG_FIST_PART] || [0, 0, 100, 0, 0, 0, 0]).slice();
      const fres = fs ? dmgResearchAdd(fs.attack, fsplit, research) : 0, fm = masteryRate('PTARMTP_00', 'MASTER_LVL_RWDTP_ATKUP'), fmul = masteryMul('PTARMTP_00', 'MASTER_LVL_RWDTP_ATKUP');
      arms[hand] = { empty: true, fist: true, num: 0, ptarm: 'PTARMTP_00', enumType: 0, base: fs ? fs.attack : 0, research: fres, attack: fs ? Math.trunc(dmgF((fs.attack + fres) * fmul)) : 0, split: fsplit, masteryAtk: fm, masteryRage: masteryRate('PTARMTP_00', 'MASTER_LVL_RWDTP_RAGEMOVE'), masteryRageMul: masteryMul('PTARMTP_00', 'MASTER_LVL_RWDTP_RAGEMOVE') };
      equip[hand === 'L' ? 'ArmLAttackAttrParamArray' : 'ArmRAttackAttrParamArray'] = fsplit;
      continue;
    }
    const ptarm = dmgPtarmId(n), pr = I.ptarm[ptarm] || {};
    const split = (I.atkattr[p.ptid] || [0, 0, 0, 0, 0, 0, 0]).slice();
    const resAdd = dmgResearchAdd(st.attack, split, research);
    const mAtk = masteryRate(ptarm, 'MASTER_LVL_RWDTP_ATKUP');
    const mul = masteryMul(ptarm, 'MASTER_LVL_RWDTP_ATKUP');
    // ReflectionEquipStatus: one truncation of (attack + research) × mastery (828 of 828 logged arms)
    const total = Math.trunc(dmgF((st.attack + resAdd) * mul));
    const fac = DMG_FACTIONS[st.rec.drcat] || null;
    arms[hand] = { empty: false, part: p, rec: st.rec, num: n, ptarm, enumType: DMG_WEAPON_ENUM[n] || 0, doubleGrip: pr.grip === 'GRIP_DOUBLE', gun: DMG_GUN_TYPES.has(n), faction: fac, base: st.attack, research: resAdd, masteryAtk: mAtk, masteryRage: masteryRate(ptarm, 'MASTER_LVL_RWDTP_RAGEMOVE'), masteryRageMul: masteryMul(ptarm, 'MASTER_LVL_RWDTP_RAGEMOVE'), attack: total, split, sklmv: st.rec.sklmv || pr.sklmv || '', maxDur: st.maxDur, durRate: st.durRate, grdscl: Number(st.rec.grdscl) || 100, hsscl: Number(st.rec.hsscl) || 0, grgscl: Number(st.rec.grgscl) || 100 };
    equip[hand === 'L' ? 'ArmLAttackAttrParamArray' : 'ArmRAttackAttrParamArray'] = split;
    if (fac) equip[hand === 'L' ? 'CategoryArmLAtk' : 'CategoryArmRAtk'][fac] = total;
  }
  equip.bDoubleGripR = !!(arms.R && arms.R.doubleGrip);
  const armor = {};
  let defence = 0;
  const resist = [0, 100, 100, 100, 100, 100, 100];
  const ofs = { Hp: 0, Stamina: 0, Str: 0, Dex: 0, Vit: 0, Luk: 0 };
  for (const [key, , , , rkey] of DMG_ARMOR_SITES) {
    const p = spec.armor && spec.armor[key];
    const st = p ? dmgPartStatus(p) : null;
    if (!st) continue;
    // added onto the running defence of all armour so far (head, then top, then bottom), as the game does
    const add = dmgResearchOnto(defence + st.defence, st.defence, research[rkey]) - (defence + st.defence);
    const fac = DMG_FACTIONS[st.rec.drcat] || null;
    armor[key] = { part: p, rec: st.rec, defence: st.defence, research: add, faction: fac, series: st.rec.series || '' };
    defence += st.defence + add;
    if (fac) { equip.CategoryDef[fac] += st.defence; equip.CategoryArmorNum[fac]++; }
    const da = I.defattr[p.ptid];
    if (da) for (let e = 1; e <= 6; e++) resist[e] -= da[e];
  }
  for (const p of [arms.R && arms.R.part, arms.L && arms.L.part, ...Object.values(armor).map(a => a.part)]) if (p && I.ofs[p.ptid]) for (const [k, v] of Object.entries(I.ofs[p.ptid])) ofs[k] += v;
  for (let e = 1; e <= 6; e++) resist[e] = Math.max(0, resist[e]);
  const chara = {};
  for (const [, K] of DMG_STATS) chara[K] = body[K] + Math.trunc(ofs[K] * body[K] / 100);
  const nakedBase = dmgConst('NAKED_ATK', 10);
  const naked = Math.trunc(dmgF(nakedBase * masteryMul('PTARMTP_00', 'MASTER_LVL_RWDTP_ATKUP')));
  // the bare body's defence (NAKED_DEF, mNakedDefPower) is part of the base the decals scale (logged: 17320 + 30 -> 35045)
  const nakedDef = dmgConst('NAKED_DEF', 30);
  const T = { ArmRAttackPower: arms.R.attack || 0, ArmLAttackPower: arms.L.attack || 0, NakedAtkPower: naked, DefencePower: defence + nakedDef, CharaStatus: Object.assign({}, chara) };

  // decals (GetSkillStatus): the native helper, the script switch, then the conditional adds
  const owned = arr(spec.decals).map(id => I.skl[id]).filter(Boolean);
  const rowOf = r => ({ id: r.id, type: r.type, vals: [r.val0, r.val1, r.val2, r.val3, r.val4, r.val5].map(v => Number(v) || 0), premium: !!r.premium });
  const rows = owned.map(rowOf);
  const charaType = spec.enemy ? 1 : 0;
  const floorNo = Number(cond.floor) || 0;
  const pawn = { Health: 1, HealthMax: 1, meCharaType: charaType, mbAtkUpProvoke: !!cond.provoked, mbAtkUpJustGuardCounter: !!cond.justGuarded, mAtkUpJustGuardCounterRate: 1, mAtkUpProvokeRate: 1 };
  const series = (cat, id) => Object.entries(armor).filter(([k, a]) => a.series === cat + DMG_ARMOR_SITES.find(s => s[0] === k)[2] + id).length;
  const weaponType = n => { const a = arms.R.doubleGrip ? arms.R : arms.L.doubleGrip ? arms.L : (n === 0 ? arms.L : arms.R); return a.enumType || 0; };
  const ctx = {
    db: true,
    dbGetSkill: (id, cb) => { const r = I.skl[id]; if (!r) return false; cb(rowOf(r)); return true; },
    weaponType, seriesArmorNum: series,
    isDoubleGrip: () => !!(arms.R.doubleGrip || arms.L.doubleGrip),
    // BrgWeapon_GunBase with mbMilitary; the M2G-87 (BrgWeapon_RedNapalmGun) is a GunBase too
    isEquipMilitaryGun: () => ['R', 'L'].some(h => (arms[h].gun || arms[h].num === 56) && arms[h].faction === 'Military'),
    isEquipAttackAttr: a => ['R', 'L'].some(h => !arms[h].empty && arms[h].split[a] > 0),
    isEquipWeaponType: t => ['R', 'L'].some(h => !arms[h].empty && arms[h].enumType === t),
    isGun: side => (arms[side] && arms[side].gun) ? arms[side] : null,
    getPrevantDeathNum: () => rows.filter(r => r.type === 'SKLTP_DEATH_PROOF' || r.type === 'SKLTP_DEFUP_DEATH_PROOF').reduce((s, r) => s + (r.type === 'SKLTP_DEATH_PROOF' ? r.vals[0] : r.vals[1]), 0),
    fortAssault: !!cond.fort, fortRevenge: !!cond.fortRevenge,
    escapeDieCount: spec.escdie || 0, enemiesTargeting: Number(cond.enemies) || 0,
    loadPlaylog: () => ({ totalDied: Number(spec.totalDied) || 0 }),
    pawn, equip,
    meArmLWeaponType: arms.L.enumType || 0, meArmRWeaponType: arms.R.enumType || 0,
    mbFrog: false, mbArmorPiercingShot: false,
    skillStatus: null,
    initSkillStatus: S => dmgInitSkillStatus(S),
    nativeSkillStatus: (S, list, TT) => dmgNativeSkillStatus(S, list, TT, { floorNo, cond, charaType }),
    setSkillLimit: (type, S) => dmgSetSkillLimit(type, S)
  };
  const runDecals = (list, health, healthMax) => {
    const S = {};
    pawn.Health = health; pawn.HealthMax = healthMax;
    const P = { bSkillDisable: false, NoDmgKillAttackUpRate: 0, Health: health, HealthMax: healthMax, DoppelgangerKillerRate: 0, bMuleAttackUpValid: false, BagSpareNum: Number(cond.bagSpare) || 0 };
    dmgScriptSkillStatus(S, list, T, P, ctx);
    // ATKUP_NODMG: per kill without taking damage (the game keeps this rate on the pawn)
    if (S.NoDmgKillAttackUpPer > 0 && cond.noDmgKills > 0) {
      const r = dmgF(Math.min(S.NoDmgKillAttackUpPer * cond.noDmgKills, S.NoDmgKillAttackUpMax || 1));
      for (const [s, t] of [['ArmLAttackPower', 'ArmLAttackPower'], ['ArmRAttackPower', 'ArmRAttackPower'], ['NakedAttackPower', 'NakedAtkPower']]) S[s] = (S[s] + Math.trunc(dmgF(dmgF(T[t]) * r))) | 0;
    }
    return S;
  };
  // HP max depends on the HP decals, and some decals depend on HP, so run once for HP max, then for real
  const hpMax0 = T.CharaStatus.Hp + runDecals(rows, 1, 2).CharaStatus.Hp;
  const healthMax = Math.max(1, hpMax0);
  const health = cond.hpPct >= 100 ? healthMax : Math.max(1, Math.round(healthMax * cond.hpPct / 100));
  const S = runDecals(rows, health, healthMax);
  ctx.skillStatus = S;

  // ReflectionSkillStatus: add the decal status into the totals
  const total = {
    ArmRAttackPower: T.ArmRAttackPower + S.ArmRAttackPower, ArmLAttackPower: T.ArmLAttackPower + S.ArmLAttackPower, NakedAtkPower: T.NakedAtkPower + S.NakedAttackPower,
    DefencePower: Math.max(0, T.DefencePower + S.DefencePower), CharaStatus: {}, resist: [0]
  };
  for (const [, K] of DMG_STATS) total.CharaStatus[K] = T.CharaStatus[K] + (S.CharaStatus[K] || 0);
  for (let e = 1; e <= 6; e++) total.resist[e] = Math.max(0, dmgF(resist[e] - S.DefenceAttrParamArray[e]));
  // mushrooms (after decals, so "% of total" includes decal boosts)
  const mush = DMG_MUSH_ATTACK[cond.mush];
  if (mush) for (const k of ['ArmRAttackPower', 'ArmLAttackPower', 'NakedAtkPower']) total[k] += Math.trunc(total[k] * mush.atk / 100);
  const tm = DMG_MUSH_TARGET[cond.targetMush] || DMG_MUSH_TARGET.none;

  // per-decal state: active / inactive / no effect on damage / enemy only
  const states = owned.map(r => {
    let state;
    if (DMG_NODMG_TYPES.includes(r.type)) state = 'nodmg';
    else if (!spec.enemy && DMG_ENEMY_ONLY.includes(r.type)) state = 'enemyonly';
    else if (spec.enemy && DMG_PLAYER_ONLY.includes(r.type)) state = 'playeronly';
    else if (!DMG_SCRIPT_TYPES.includes(r.type) && !DMG_NATIVE_TYPES.includes(r.type)) state = 'unknown';
    else state = dmgScriptIsEnableEqSkill(r.id, ctx) ? 'active' : 'inactive';
    return { id: r.id, type: r.type, state };
  });
  return { spec, cond, body, T, S, total, arms, armor, equip, ofs, resist, health, healthMax: T.CharaStatus.Hp + S.CharaStatus.Hp, states, rows, notes, damageDown: tm.rate, ctx };
}

// InitializeSkillStatusStruct: the rate fields that start at 1.0, everything else 0 / false.
function dmgInitSkillStatus(S) {
  for (const k of Object.keys(S)) delete S[k];
  for (const k of DMG_SKST_INT) S[k] = 0;
  for (const k of DMG_SKST_FLOAT) S[k] = 0;
  for (const k of DMG_SKST_BOOL) S[k] = false;
  for (const k of DMG_SKST_ONES) S[k] = 1;
  for (const [k, n] of Object.entries(DMG_SKST_ARRAYS)) S[k] = new Array(n).fill(0);
  S.CharaStatus = {};
  for (const k of DMG_SKST_CHARA) S.CharaStatus[k] = 0;
  S.LevelCheck = [];
}
// SetSkillLimit: cap the four master_skill_group sums.
function dmgSetSkillLimit(type, S) {
  const I = dmgIdx(), g = I.grp[type];
  const cap = (field, div) => { if (I.grpMax[g] != null) S[field] = Math.min(S[field], dmgF(I.grpMax[g] / div)); };
  if (g === 'SKLGP_H_ATKUP_DEFUP') cap('FloorAtkDefUpRate', 100);
  else if (g === 'SKLGP_D_ATKUP_DEFUP') cap('TotalDiedCountAtkDefUpRate', 100);
  else if (g === 'SKLGP_NODAMAGE') cap('InvincibleRandomRate', 1);
  else if (g === 'SKLGP_PAYBACK') cap('DmgChargePer', 100);
}

// The native half of GetSkillStatus (GetSkillStatus_IndependentPawnStatus): the types the script switch doesn't handle.
// Hand-written from the disassembly (docs/damage-formula.md, "Decals").
function dmgNativeSkillStatus(S, list, T, env) {
  const P = v => dmgF(dmgF(v) * DMG_P01);
  const addAtk = p => {
    S.ArmLAttackPower = (S.ArmLAttackPower + Math.trunc(dmgF(dmgF(T.ArmLAttackPower) * p))) | 0;
    S.ArmRAttackPower = (S.ArmRAttackPower + Math.trunc(dmgF(dmgF(T.ArmRAttackPower) * p))) | 0;
    S.NakedAttackPower = (S.NakedAttackPower + Math.trunc(dmgF(dmgF(T.NakedAtkPower) * p))) | 0;
  };
  const addDef = p => { S.DefencePower = (S.DefencePower + Math.trunc(dmgF(dmgF(T.DefencePower) * p))) | 0; };
  const addStat = (K, v) => { S.CharaStatus[K] = (S.CharaStatus[K] + Math.trunc(T.CharaStatus[K] * v / 100)) | 0; };
  const allStats = v => { for (const K of ['Hp', 'Stamina', 'Str', 'Dex', 'Vit', 'Luk']) addStat(K, v); };
  for (const r of list) {
    const V = r.vals, t = r.type.replace(/^SKLTP_/, '');
    const m = /^(.*)_ATK_UP$/.exec(t);
    if (m && DMG_ATKUP_FIELD[m[1]]) { const f = 'AtkUpWeapon' + DMG_ATKUP_FIELD[m[1]]; S[f] = dmgF(S[f] + P(V[0])); continue; }
    if (DMG_K7_FIELD[t]) {
      const f = 'AtkUpWeapon' + DMG_K7_FIELD[t]; S[f] = dmgF(S[f] + P(V[0]));
      if (t === 'BEAM_MACHETE_UP_NMH') S.AtkUpProvokeBeamMachete = dmgF(S.AtkUpProvokeBeamMachete + P(V[1]));
      continue;
    }
    switch (t) {
      case 'ATKUP': addAtk(P(V[0])); break;
      case 'DEFUP': addDef(P(V[0])); break;
      case 'ATKUP_DEFUP': addAtk(P(V[0])); addDef(P(V[0])); break;
      case 'HPUP': addStat('Hp', V[0]); break;
      case 'HPUP_ATKUP': addStat('Hp', V[0]); addAtk(P(V[1])); break;
      case 'STRENGTHEN_BODY': addStat('Hp', V[0]); addAtk(P(V[1])); addDef(P(V[2])); break;
      case 'STRENGTHEN_BODY_B': addAtk(P(V[0])); S.CriticalUpPer = dmgF(S.CriticalUpPer + V[1]); S.InvincibleRandomRate = dmgF(S.InvincibleRandomRate + V[5]); break;
      case 'ATK_CRIATK_MONEYUP': addAtk(P(V[0])); S.CriticalAtkUpPer = dmgF(S.CriticalAtkUpPer + P(V[1])); break;
      case 'ATKUP_CRIUP_DEFDOWN': addAtk(P(V[0])); S.CriticalUpPer = dmgF(S.CriticalUpPer + V[1]); addDef(-P(V[2])); break;
      case 'DISALL_ATKUP_HPDWN': addAtk(P(V[0])); addStat('Hp', -V[2]); break;
      case 'FIGHTER_STATUP': case 'STATUP_K7': allStats(V[0]); break;
      case 'DMGUPLIFELOW_STATUP': allStats(V[2]); S.TargetHpLowAddDamageRate = dmgF(S.TargetHpLowAddDamageRate + P(V[0])); S.TargetHpLowAddDamagePer = P(V[1]); break;
      case 'STATUP_FASTEAT_HPCUREUP': allStats(V[2]); break;
      case 'CRIUP': case 'CRIUP_DECDUR_DOWN': S.CriticalUpPer = dmgF(S.CriticalUpPer + V[0]); break;
      case 'CRIUP_ATKUP': case 'CRIUP_ATKUP_K7': S.CriticalUpPer = dmgF(S.CriticalUpPer + V[0]); S.CriticalAtkUpPer = dmgF(S.CriticalAtkUpPer + P(V[1])); break;
      case 'CRI_ATKUP': S.CriticalAtkUpPer = dmgF(S.CriticalAtkUpPer + P(V[0])); break;
      case 'HEADSHOTUP': S.HeadShotDamageUpRate = dmgF(S.HeadShotDamageUpRate + P(V[0])); break;
      case 'WHITEFEATHER': S.HeadShotDamageUpRate = dmgF(S.HeadShotDamageUpRate + P(V[1])); break;
      case 'RAGE_SPDUP_ATKUP_K7': S.SkillMoveAtkUpRate = dmgF(S.SkillMoveAtkUpRate + P(V[1])); break;
      case 'ATKDEFUP_HPMAX': S.HpMaxAtkDefUpRate = dmgF(S.HpMaxAtkDefUpRate + P(V[0])); break;
      case 'NATURALHEAL_ATKDEFUPHPMAX': S.HpMaxAtkDefUpRate = dmgF(S.HpMaxAtkDefUpRate + P(V[1])); break;
      case 'ATKDEFUP_HPLOW': S.HpLowAtkDefUpRate = dmgF(S.HpLowAtkDefUpRate + P(V[0])); S.HpLowAtkDefUpPer = P(V[1]); break;
      case 'TOHEAVEN': S.FloorAtkDefUpRate = dmgF(S.FloorAtkDefUpRate + dmgF(dmgF(V[0] * dmgF(0.001)) * env.floorNo)); dmgSetSkillLimit(r.type, S); break;
      case 'ATKUP_NODMG': S.NoDmgKillAttackUpPer = dmgF(S.NoDmgKillAttackUpPer + P(V[0])); S.NoDmgKillAttackUpMax = Math.max(S.NoDmgKillAttackUpMax, P(V[1])); break;
      case 'ATK_CHARGED': S.DmgChargePer = dmgF(S.DmgChargePer + P(V[0])); dmgSetSkillLimit(r.type, S); break;
      case 'LESDMG_STEALTH': case 'LESDMGFALL_ATKUPSTEALTH': S.BackAttackDamageUpRate = dmgF(S.BackAttackDamageUpRate + P(V[0])); break;
      case 'DISCOUNT_ALL_NMH': S.BackAttackDamageUpRate = dmgF(S.BackAttackDamageUpRate + P(V[1])); break;
      case 'WDMG_DOWN': S.DownAttackDamageUpRate = dmgF(S.DownAttackDamageUpRate + P(V[0])); break;
      case 'WEP_SPDUP': S.DoubleGripAttackDamageUpRate = dmgF(S.DoubleGripAttackDamageUpRate + P(V[0])); break;
      case 'DMGUP_ELIFELOW': S.TargetHpLowAddDamageRate = dmgF(S.TargetHpLowAddDamageRate + P(V[0])); S.TargetHpLowAddDamagePer = P(V[1]); break;
      case 'ATKUP_ANTI_HIGHLV': S.LevelCheck.push({ delta: V[0], rate: P(V[1]) }); break;
      case 'ATKUPSURROUNDENEMY': S.AtkUpSurroundedEnemy = dmgF(S.AtkUpSurroundedEnemy + P(V[0])); S.AtkUpSurroundedEnemyMin = V[1]; S.AtkUpSurroundedEnemyMax = V[2]; break;
      case 'JUST_GUARD_ATK_UP': S.AtkUpJustGuardCounter = dmgF(S.AtkUpJustGuardCounter + P(V[0])); break;
      case 'SPDUP_DODGEUP_NMH': S.AtkUpJustGuardCounter = dmgF(S.AtkUpJustGuardCounter + P(V[3])); break;
      case 'FINAL_BLOW': S.AtkUpProvoke = dmgF(S.AtkUpProvoke + P(V[0])); break;
      case 'DOWNDAMAGE_DOWN': S.DownDamageRate = dmgF(1 - P(V[0])); break;
      case 'SANDBAG': S.GuardDamageRate = dmgF(S.GuardDamageRate - P(V[0])); break;
      case 'NODMG_CRI': S.bNoDmgCritical = true; break;
      case 'DEFUP_DEATH_PROOF': addDef(P(V[0])); break;
      case 'DEFUP_NODMG_RANDOM': addDef(P(V[0])); S.InvincibleRandomRate = dmgF(S.InvincibleRandomRate + V[1]); dmgSetSkillLimit(r.type, S); break;
      case 'NODMG_RANDOM_WOT': S.InvincibleRandomRate = dmgF(S.InvincibleRandomRate + V[0]); dmgSetSkillLimit(r.type, S); break;
      case 'DEFUP_RAGEGAUGEUP_FORT': if (env.cond.fort) addDef(P(V[0])); break;
      case 'GUN_BURST_WOT': S.bArmorPiercingShot = true; S.ArmorPiercingShotAtkUpRate = dmgF(S.ArmorPiercingShotAtkUpRate + P(V[0])); S.ArmorPiercingShotTime = V[1]; break;
      case 'ZERO_POSITION_SHOT_WOT': S.ZeroPosAtkUpRate = dmgF(S.ZeroPosAtkUpRate + P(V[0])); S.ZeroPosDistMin = V[1]; S.ZeroPosDistMax = V[2]; break;
    }
  }
}

// ---- moves ----
let DMG_MOVES = null;
function dmgMoves() {
  if (!DMG_MOVES) { const el = document.getElementById('damage-moves-data'); DMG_MOVES = el ? JSON.parse(el.textContent) : {}; }
  return DMG_MOVES;
}
// A readable label for an attack ID (ANI_CH_ATK_WP01_Combo_02_B -> "Combo 2, heavy").
function dmgMoveLabel(id) {
  const generic = { ANI_CH_ATK_Back_01: 'Backstab', ANI_CH_ATK_Back_02: 'Backstab (strong)', ANI_CH_ATK_Counter: 'Counter', ANI_CH_ATK_DROPKICK: 'Drop kick', ANI_CH_ATK_JUMPATTACK: 'Jump attack', ANI_CH_ATK_JumpAttack_02: 'Jump attack 2', ANI_CH_ATK_STOMP: 'Stomp', ANI_CH_ATK_STOMP_02: 'Stomp 2', ANI_CH_ATK_WRESTLINGTHROW: 'Wrestling throw', ANI_CH_ATK_ALL_Backstab: 'Stealth kill' };
  if (generic[id]) return generic[id];
  if (/BackDrop_0(\d)/.test(id)) return 'Throw ' + RegExp.$1;
  const mode = dmgM2gMode(id);
  if (mode && !/_[PE]$/.test(id)) return 'Shot ' + id.slice(-1) + ' (' + DMG_M2G_MODE_LABEL[mode] + ')';
  let s = id.replace(/^ANI_(CH|WP)_ATK_WP\d+_/, '').replace(/^ANI_CH_ATK_/, '');
  s = s.replace(/^Fire_MultiHiot$/, 'Shot (multi-hit)').replace(/^Fire_0?(\d)_P$/, 'Shot $1, projectile').replace(/^Fire_0?(\d)_E$/, 'Shot $1, explosion').replace(/^Fire_0?(\d)$/, 'Shot $1').replace(/^Fire$/, 'Shot').replace(/^Attack$/, 'Melee bash');
  s = s.replace(/Combo_0?(\d+)/, 'Combo $1').replace(/Special_Out_C0?(\d)/, 'Rage $1').replace(/Special_Atk0?(\d)/, 'Rage $1').replace(/Special_C0?(\d)/, 'Rage $1').replace(/Special_0?(\d)/, 'Rage $1').replace(/Special_Out_02/, 'Rage (finish)').replace(/Special_Out/, 'Rage').replace(/Special2/, 'Rage 2').replace(/Special01/, 'Rage').replace(/Special/, 'Rage').replace(/Attack_0?(\d)/, 'Attack $1');
  s = s.replace(/_B_L$|_L_B$/, ', heavy, left').replace(/_B_R$|_R_B$/, ', heavy, right').replace(/_B$/, ', heavy').replace(/_B_0(\d)$/, ', heavy $1').replace(/_L$/, ', left').replace(/_R$/, ', right').replace(/_Loop$/, ' (loop)').replace(/_Out$/, ' (end)').replace(/_out$/, ' (end)').replace(/_Strike$/, ' (strike)').replace(/_/g, ' ');
  return s.trim();
}
// The moves for a weapon (by its WP model number), then the moves every weapon has. Each: {id, label, rage, m}.
function dmgMovesFor(num) {
  const all = dmgMoves(), out = [];
  const nn = String(Math.max(0, num)).padStart(2, '0');
  const re = new RegExp(`^ANI_(CH|WP)_ATK_WP${nn}_`);
  for (const id of Object.keys(all)) if (re.test(id)) out.push({ id, label: dmgMoveLabel(id), rage: /Special/.test(id), m: all[id] });
  // master_atk_scale rows with no animation data (gun shots and some rage moves). _FF_ rows are the FireFly M2G-87's
  // copies of the first three shots, with the same scales, so they're left out.
  for (const id of Object.keys(dmgIdx().scale)) if (re.test(id) && !all[id] && !/_FF_/.test(id)) out.push({ id, label: dmgMoveLabel(id), rage: /Special/.test(id), m: null });
  // a gun's shot first: it's what the weapon is mostly used for
  if (DMG_GUN_TYPES.has(num)) out.sort((x, y) => (/_Fire/.test(y.id) ? 1 : 0) - (/_Fire/.test(x.id) ? 1 : 0));
  out.push({ id: '', label: 'Other hit (no move data: ×1.0, STR/DEX 50/50)', rage: false, m: null });
  for (const id of ['ANI_CH_ATK_Back_01', 'ANI_CH_ATK_Back_02', 'ANI_CH_ATK_Counter', 'ANI_CH_ATK_JUMPATTACK', 'ANI_CH_ATK_DROPKICK', 'ANI_CH_ATK_STOMP', 'ANI_CH_ATK_STOMP_02', 'ANI_CH_ATK_WRESTLINGTHROW', 'ANI_CH_ATK_BackDrop_01', 'ANI_CH_ATK_BackDrop_02']) if (all[id]) out.push({ id, label: dmgMoveLabel(id), rage: false, generic: true, m: all[id] });
  return out;
}
// master_atk_scale values for a move (no row: scale 1.0, STR/DEX 0.5 / 0.5).
function dmgMoveScale(id) {
  const r = id ? dmgIdx().scale[id] : null;
  return r ? { scale: Number(r.scale) / 100, str: Number(r.strrate) / 100, dex: Number(r.dexrate) / 100, found: true } : { scale: 1, str: 0.5, dex: 0.5, found: false };
}

// ---- targets ----
// Every target is {kind, name, level, hp, def, vit, luk, resist[1..6] (multipliers), fighter?: build, ...}.
function dmgTubers() { const I = dmgIdx(); return Object.keys(DMG_TUBERS).filter(t => I.zako[t]).map(t => ({ type: t, name: DMG_TUBERS[t], levels: Object.keys(I.zako[t]).map(Number).sort((a, b) => a - b) })); }
function dmgBossList() { const I = dmgIdx(); return Object.keys(DMG_BOSSES).filter(t => I.mboss[t]).map(t => ({ type: t, name: DMG_BOSSES[t][0], levels: Object.keys(I.mboss[t]).map(Number).sort((a, b) => a - b) })); }
function dmgTargetTuber(type, lvl) {
  const r = (dmgIdx().zako[type] || {})[lvl] || {};
  const mk = r.s_type ? `Mk-${r.s_lvl} (series 2)` : `Mk-${r.s_lvl || lvl}`;
  return { kind: 'tuber', name: `${DMG_TUBERS[type] || type} ${mk}`, sub: `table level ${lvl}`, level: lvl, hp: r.HpMax || 0, hpMin: r.HpMin || 0, def: dmgConst('NAKED_DEF', 30), vit: r.VIT || 0, luk: r.LUK || 0, resist: [0, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], downRate: dmgConst('DOWN_DAMAGE_DECREASE_RATE', 650) / 1000, canPoison: false };
}
function dmgTargetBoss(type, lvl) {
  const r = (dmgIdx().mboss[type] || {})[lvl] || {};
  const b = DMG_BOSSES[type] || [type, [1, 1, 1, 1, 1, 1]];
  return { kind: 'boss', name: b[0], sub: `level ${lvl}`, level: lvl, hp: r.hp || 0, def: dmgConst('NAKED_DEF', 30), vit: r.vit || 0, luk: r.luk || 0, resist: [0].concat(b[1]), downRate: dmgConst('DOWN_DAMAGE_DECREASE_RATE', 650) / 1000 };
}
// A fighter as a target (a Hater, or one of your own). scale: the Hater's defence scale ((100 + defup) / 100).
function dmgTargetFighter(build, defScale, label) {
  const s = build.S, tot = build.total;
  return {
    kind: 'fighter', name: label || build.spec.name, sub: '', level: build.spec.lvl, hp: build.healthMax,
    def: dmgF(tot.DefencePower * dmgF(defScale)), defRaw: tot.DefencePower, defScale, vit: tot.CharaStatus.Vit, luk: tot.CharaStatus.Luk,
    resist: [0].concat([1, 2, 3, 4, 5, 6].map(e => dmgF(tot.resist[e] / 100))),
    downRate: Math.min(s.DownDamageRate, dmgConst('DOWN_DAMAGE_DECREASE_RATE', 650) / 1000),
    noCrit: !!s.bNoDmgCritical, guardHeadshot: build.rows.filter(r => r.type === 'SKLTP_GUARD_HEADSHOT' || r.type === 'SKLTP_GUARD_HEADSHOT_EX').map(r => dmgF(r.vals[0] * DMG_P01)),
    phoenix: build.rows.find(r => r.type === 'SKLTP_PHOENIX') || null, enemy: !!build.spec.enemy,
    damageDown: build.damageDown || 0, guardRate: s.GuardDamageRate, arms: build.arms, build
  };
}
// A Horseman: built like a Hater with no decals, from master_fourforcemen_param_int and their fixed gear (level 1,
// full durability, no research). The damage they take then goes through their own rates (see dmgHit).
function dmgFfmList() { const I = dmgIdx(); return Object.keys(DMG_FFM).filter(t => I.ffm[t]).map(t => ({ type: t, name: DMG_FFM[t][0], levels: Object.keys(I.ffm[t]).map(Number).sort((a, b) => a - b) })); }
function dmgTargetFfm(type, lvl) {
  const I = dmgIdx(), P = (I.ffm[type] || {})[lvl] || {}, F = DMG_FFM[type] || ['?', 'PT_DIY', []];
  const hell = lvl >= 4, suf = hell ? '_022' : '_021';
  let def = 0;
  const resist = [0, 100, 100, 100, 100, 100, 100], ofs = { Hp: 0, Vit: 0 };
  const parts = ['_HEAD', '_TOPS', '_BTM'].map(s => F[1] + s + suf).concat(F[2].map(n => `PT_ARM_WP${n}_${hell ? '0H1' : '001'}`));
  for (const id of parts) {
    if (!/_ARM_/.test(id)) { const st = dmgPartStatus({ ptid: id, lvl: 1 }); if (st) def += st.defence; const da = I.defattr[id]; if (da) for (let e = 1; e <= 6; e++) resist[e] -= da[e]; }
    const o = I.ofs[id]; if (o) for (const k of ['Hp', 'Vit']) ofs[k] += o[k] || 0;
  }
  const hp = (P.HP || 0) + Math.trunc((P.HP || 0) * ofs.Hp / 100), vit = (P.VIT || 0) + Math.trunc((P.VIT || 0) * ofs.Vit / 100);
  const defScale = (P.DEFUP != null ? P.DEFUP : 100) / 100;
  return {
    kind: 'ffm', ffmType: type, ffm: P, name: F[0], sub: DMG_FFM_LEVELS[lvl] || 'level ' + lvl, level: lvl, hp,
    def: dmgF(def * dmgF(defScale)), defRaw: def, defScale, vit, luk: P.LUK || 0,
    resist: [0].concat([1, 2, 3, 4, 5, 6].map(e => dmgF(Math.max(0, resist[e]) / 100))),
    downRate: dmgConst('DOWN_DAMAGE_DECREASE_RATE', 650) / 1000, hardRate: P.HARDDAMAGEADJUSTRATE && type !== 'whitesteel' && type !== 'rednapalm' ? P.HARDDAMAGEADJUSTRATE / 1000 : 0
  };
}
// Catchable animals (BrgPawn_MushBeast*): logged with 2 HP, NAKED_DEF, VIT 10 and no resistance
// (GetDeffecneAttributePower is the base 1.0). Any hit that deals 2 kills; fire roasts them instead.
function dmgBeastList() { return arr(AP && AP.bsts).slice().sort((a, b) => (a.idx || 0) - (b.idx || 0)).map(b => ({ type: b.id, name: (BST_INDEX[b.id] || {}).name || b.id })); }
function dmgTargetBeast(type) {
  return { kind: 'beast', name: (BST_INDEX[type] || {}).name || type || 'Animal', sub: 'animal', level: 1, hp: 2, def: dmgConst('NAKED_DEF', 30), vit: 10, luk: 10, resist: [0, 1, 1, 1, 1, 1, 1], downRate: dmgConst('DOWN_DAMAGE_DECREASE_RATE', 650) / 1000, canPoison: false };
}
function dmgTargetCustom(o) {
  return { kind: 'custom', name: 'Custom target', sub: '', level: Number(o.level) || 1, hp: Number(o.hp) || 0, def: Number(o.def) || 0, vit: Number(o.vit) || 0, luk: 0, resist: [0].concat([1, 2, 3, 4, 5, 6].map(e => (Number(o.resist && o.resist[e]) || 0) / 100)), downRate: dmgConst('DOWN_DAMAGE_DECREASE_RATE', 650) / 1000 };
}
// A Screamer: a generated zombie, built like a fighter with no weapon or decals. Its gear sets its defence and its resistances
// (some armour has negative resistance: DIY pieces take 5% more from shots each). bodyLvl sets all six stat levels. defScale is the
// floor's zombie defence scale (floors 1-3 are about x0.05, so a Screamer there has almost no defence).
function dmgArmourParts(siteKey) {
  const site = DMG_ARMOR_SITES.find(x => x[0] === siteKey);
  return site ? Object.keys(dmgIdx().pt).filter(id => id.includes(site[2]) && /^PT_/.test(id)).sort() : [];
}
function dmgTargetScreamer(o, defScale) {
  const L = Math.max(1, Math.round(Number(o.bodyLvl) || 1)), pl = Math.max(1, Math.round(Number(o.partLvl) || 1));
  const spec = dmgSpecFromChr({ cid: '__screamer', name: 'Screamer', type: 'BAL', grade: 1, limit_break: 0, lvl: L, bodylvl: { hp: L, str: L, dex: L, vit: L, stm: L, luk: L, skill: 0 }, eqpts: [], pspts: [] });
  spec.enemy = true; spec.decals = []; spec.decalsCut = []; spec.arms = { R: null, L: null }; spec.quick = { R: [], L: [] };
  for (const [k, id] of [['HEAD', o.head], ['BODY', o.body], ['LEGS', o.legs]]) spec.armor[k] = id ? { ptid: id, lvl: pl } : null;
  const b = dmgBuild(spec, { hpPct: 100, mush: 'none', targetMush: 'none' });
  const t = dmgTargetFighter(b, defScale == null ? 1 : defScale, 'Screamer');
  t.kind = 'screamer'; t.sub = `stat level ${L}, gear +${pl - 1}`;
  return t;
}
// Hater scales for a floor: generated Haters use zmbatkup/zmbdefup, other players' fighters peatkup/pedefup.
function dmgFloorScale(flrid, kind) {
  const f = dmgIdx().floors[flrid];
  if (!f) return { atk: 1, def: 1 };
  const a = kind === 'player' ? f.peatkup : f.zmbatkup, d = kind === 'player' ? f.pedefup : f.zmbdefup;
  return { atk: Math.max(0, (100 + (Number(a) || 0)) / 100), def: Math.max(0, (100 + (Number(d) || 0)) / 100) };
}

// ---- headshot (BrgPawn_Base.AdjustAttackPowerParts) ----
// Only a projectile can headshot: its rate is fixed when fired as base (atk_scale ANI_CH_ATK_Shot_HeadShot, 400 = ×4)
// × the weapon's hsscl / 100 × HeadShotDamageUpRate, raised to 1 if lower, then cut by the target's headshot guard.
// A melee hit on the head gets ×1. Weapons with hsscl 0 (most of them) gain nothing from a headshot.
// The M2G-87 fires a different bullet per mode, and each scales that rate again (REDNAPALM_BULLET_HEADSHOT_*):
// rifle 33%, shotgun 0, knife 40%, grenade 0, fireworks 34%, rocket 0. Its rage move is not a projectile.
const DMG_M2G_MODES = ['RIFLE', 'SHOTGUN', 'KNIFE', 'GRENADE', 'FIREWORKS', 'ROCKET'];
const DMG_M2G_MODE_LABEL = { RIFLE: 'rifle', SHOTGUN: 'shotgun', KNIFE: 'knife', GRENADE: 'grenade', FIREWORKS: 'fireworks', ROCKET: 'rocket' };
const DMG_M2G_HS_DEFAULT = { RIFLE: 33, SHOTGUN: 0, KNIFE: 40, GRENADE: 0, FIREWORKS: 34, ROCKET: 0 };
function dmgM2gMode(id) { const m = /_WP56(?:_FF)?_Fire_0?(\d)/.exec(id || ''); return m ? DMG_M2G_MODES[Number(m[1]) - 1] || null : null; }
// Armour-piercing shot (FEMALE_GUNMAN): with a Military gun (the M2G-87 counts) held for ArmorPiercingShotTime seconds,
// the next shot bursts (BrgProjectile_Base.CheckHitArmorPiercingExplode): the projectile's attack power (the arm total)
// × ArmorPiercingShotAtkUpRate, hitting every pawn in the radius with no hit bone, so no headshot. Logged: 13755 -> 27510.
function dmgCanArmorPierce(att, arm, move) {
  const a = att.arms[arm] || att.arms.R, id = (move && move.id) || '';
  if (!att.S.bArmorPiercingShot || !att.ctx || !att.ctx.isEquipMilitaryGun()) return false;
  return !a.empty && (a.gun || a.num === 56) && (/_Fire/.test(id) || (/_Special/.test(id) && a.num !== 56));
}
function dmgHeadshot(att, arm, move, tgt) {
  const a = att.arms[arm] || att.arms.R;
  const ranged = !a.empty && (a.gun || a.num === 56);
  const id = (move && move.id) || '';
  const shot = ranged && (/_Fire/.test(id) || (/_Special/.test(id) && a.num !== 56));
  if (!shot) return { rate: 1, why: ranged ? 'not a shot: no bonus' : 'melee: no bonus' };
  if (!a.hsscl) return { rate: 1, why: 'this weapon has no headshot bonus' };
  const hs = dmgIdx().scale.ANI_CH_ATK_Shot_HeadShot;
  const base = dmgF((hs ? Number(hs.scale) : 400) / 100);
  const up = att.S.HeadShotDamageUpRate;
  let R = dmgF(dmgF(dmgF(a.hsscl * 0.01) * up) * base);
  const mode = a.num === 56 ? dmgM2gMode(id) : null;
  const modePct = mode ? dmgConst('REDNAPALM_BULLET_HEADSHOT_' + mode, DMG_M2G_HS_DEFAULT[mode]) : null;
  if (mode) R = dmgF(dmgF(R * modePct) / 100);
  if (R < 1) R = 1;
  for (const g of tgt.guardHeadshot || []) if (tgt.enemy) R = dmgF(R - dmgF((R - 1) * g));
  return { rate: R, base, weapon: a.hsscl, up, mode: mode ? DMG_M2G_MODE_LABEL[mode] : null, modePct };
}

// ---- one hit ----
// The attack ID a move really hits with. An M2G-87 with a fire, electric or poison element (the FireFly) fires the
// _FF_ copies of its rifle, shotgun and knife shots (BrgProjectile_RedNapalm*.InitializeSpawn): same scale, own elements.
function dmgHitAttackId(a, id) {
  if (id && a && !a.empty && a.num === 56 && (a.split[4] > 0 || a.split[5] > 0 || a.split[6] > 0)) { const m = /^(ANI_CH_ATK_WP56)_(Fire_0[123])$/.exec(id); if (m && dmgIdx().scale[m[1] + '_FF_' + m[2]]) return m[1] + '_FF_' + m[2]; }
  return id || '';
}
// The element split of a hit: the move's own (master_atk_scale_atkattr, SetAttackAttributeUseAttackID) when it has one,
// otherwise the weapon's (bare hands: blunt).
// Moves played from KickAtkState, DropKickAtkState, BackAtkState (the back grab: BackDrop_01-06), JumpAtkState or a
// non-weapon StompAtkState hit with the bare body (IsUseNakedAttackPower): NakedAtkPower, and GetCurrentUseArm is 2,
// so no weapon, element or faction decal rate. Checked on a logged jump attack (attack 66 = naked, rate ×1 against
// ×1.5 for weapon hits). JumpAttack_02 is the same state's other animation (BeginJumpAttack). Back_01/02, Counter
// and throws were not traced to these states and keep the arm.
const DMG_NAKED_MOVES = new Set(['ANI_CH_ATK_JUMPATTACK', 'ANI_CH_ATK_JumpAttack_02', 'ANI_CH_ATK_DROPKICK', 'ANI_CH_ATK_STOMP', 'ANI_CH_ATK_STOMP_02', 'ANI_CH_ATK_BackDrop_01', 'ANI_CH_ATK_BackDrop_02', 'ANI_CH_ATK_BackDrop_03', 'ANI_CH_ATK_BackDrop_04', 'ANI_CH_ATK_BackDrop_05', 'ANI_CH_ATK_BackDrop_06']);
function dmgIsNakedMove(id) { return DMG_NAKED_MOVES.has(id || ''); }
function dmgHitSplit(a, naked, id) {
  const own = id ? dmgIdx().scaleAttr[id] : null;
  if (own) return own.slice();
  return naked || a.empty ? [0, 0, 100, 0, 0, 0, 0] : a.split;
}
// opt: arm 'R' | 'L', crit, roll (0-49: the 1.000-1.049 random), back, dodging, down, head, backstab, stomp,
// targetHpPct, levelDiff, counter, tired, blind, flipped, payback, dist, guard, justGuard.
function dmgHit(att, tgt, move, opt) {
  const S = att.S, a = att.arms[opt.arm] || att.arms.R, tot = att.total, cond = att.cond;
  const steps = [];
  // the bare body (kicks, jump attacks, stomps, back grabs); an empty hand punches with its fist total like a weapon
  const naked = dmgIsNakedMove(move && move.id);
  const hitId = dmgHitAttackId(a, move && move.id);
  const ms = dmgMoveScale(hitId);
  const split = dmgHitSplit(a, naked, hitId);
  // GetAttackPower: arm total (or naked) × base scale × charge × power-up (× rage rate)
  let ap = dmgF(naked ? tot.NakedAtkPower : (opt.arm === 'L' ? tot.ArmLAttackPower : tot.ArmRAttackPower));
  steps.push({ k: 'arm', label: naked ? 'Bare-body attack (kick, jump, stomp)' : a.empty ? 'Fist attack (with decals)' : 'Weapon attack (with decals)', v: ap });
  const pierce = !!opt.armorPiercing && dmgCanArmorPierce(att, opt.arm, move);
  if (pierce) { ap = Math.trunc(dmgF(ap * att.S.ArmorPiercingShotAtkUpRate)); steps.push({ k: 'pierce', label: 'Armour-piercing shot (Female Gunman)', x: att.S.ArmorPiercingShotAtkUpRate, v: ap }); }
  ap = dmgF(ap * dmgF(att.spec.atkScale || 1));
  if ((att.spec.atkScale || 1) !== 1) steps.push({ k: 'scale', label: 'Hater attack scale', x: att.spec.atkScale });
  if (opt.charge && opt.charge !== 1) { ap = dmgF(ap * dmgF(opt.charge)); steps.push({ k: 'charge', label: 'Charge', x: opt.charge }); }
  let rage = 1;
  if (move && move.rage) {
    const mst = a.masteryRageMul || dmgF(1 + (a.masteryRage || 0) / 100);
    let set = 1, setLabel = '';
    for (const [re, f, l] of DMG_SKILLMOVE_SET) if (re.test(a.sklmv || '')) { set = S[f]; setLabel = l; }
    const mv = dmgIdx().sklmv[a.sklmv];
    const moveRate = mv ? dmgF(Number(mv.atk_rate) / 1000) : 1;
    rage = dmgF(dmgF(dmgF(mst * S.SkillMoveAtkUpRate) * dmgF(set)) * moveRate);
    ap = dmgF(ap * rage);
    steps.push({ k: 'rage', label: `Rage move: mastery ×${mst.toFixed(2)}, decals ×${S.SkillMoveAtkUpRate.toFixed(2)}${setLabel ? `, ${setLabel} ×${dmgF(set).toFixed(2)}` : ''}, move ×${moveRate}`, x: rage });
  }
  // GetAttackPowerAdjustRate
  let adj = dmgF(1);
  const adjParts = [];
  const lvDiff = Number(opt.levelDiff) || 0;
  for (const lc of S.LevelCheck || []) if (lvDiff >= lc.delta) { adj = dmgF(adj * dmgF(1 + lc.rate)); adjParts.push(['Higher-level target', dmgF(1 + lc.rate)]); }
  if (cond.justGuarded && S.AtkUpJustGuardCounter !== 1) { adj = dmgF(adj * S.AtkUpJustGuardCounter); adjParts.push(['After a just guard', S.AtkUpJustGuardCounter]); }
  if (cond.provoked && S.AtkUpProvoke !== 1) { adj = dmgF(adj * S.AtkUpProvoke); adjParts.push(['After a provoke', S.AtkUpProvoke]); }
  if (cond.dodged && (a.num === 2 || a.num === 17) && S.AtkUpAfterDodge !== 1) { adj = dmgF(adj * S.AtkUpAfterDodge); adjParts.push(['After a dodge', S.AtkUpAfterDodge]); }
  if (cond.provoked && a.num === 1 && S.AtkUpProvokeBeamMachete !== 1) { adj = dmgF(adj * S.AtkUpProvokeBeamMachete); adjParts.push(['Machete after a provoke', S.AtkUpProvokeBeamMachete]); }
  if (S.AtkUpSurroundedEnemy > 0) {
    const n = Math.max(0, Math.min((Number(cond.enemies) || 0) - S.AtkUpSurroundedEnemyMin + 1, S.AtkUpSurroundedEnemyMax - S.AtkUpSurroundedEnemyMin + 1));
    const r = dmgF(1 + dmgF(S.AtkUpSurroundedEnemy * n));
    if (n > 0) { adj = dmgF(adj * r); adjParts.push([`Surrounded (${n})`, r]); }
  }
  // GetWeaponSkillAtkUpRate. Fireworks (PTARMTP_44) isn't in the game's per-hand list; its rate is applied on the
  // projectile path instead (BrgProjectile_Fireworks / FireworksSp), so only its shots and rage shots get it, not the bash.
  const fireworksShot = a.num === 44 && /^ANI_CH_ATK_WP44_(Fire|Special)/.test((move && move.id) || '');
  const fld = DMG_WEAPON_RATE_FIELD[a.num] || (fireworksShot ? 'Fireworks' : null);
  let wr = dmgF(1);
  if (!naked) {
    const wAtk = fld ? S['AtkUpWeapon' + fld] : 1;
    const attr = opt.arm === 'L' ? S.ArmLWeaponAttrUpRate : S.ArmRWeaponAttrUpRate;
    const cat = opt.arm === 'L' ? S.ArmLCategoryAtkUpRate : S.ArmRCategoryAtkUpRate;
    wr = dmgF(dmgF(wAtk * attr) * cat);
    if (a.num === 31 && att.health >= att.healthMax) wr = dmgF(wr * S.AtkUpWeaponAssaultRifleHpMax);
    if (wAtk !== 1) adjParts.push([`${fld} decals`, wAtk]);
    if (attr !== 1) adjParts.push(['Element decals', attr]);
    if (cat !== 1) adjParts.push(['Faction decals', cat]);
    if (a.num === 31 && att.health >= att.healthMax && S.AtkUpWeaponAssaultRifleHpMax !== 1) adjParts.push(['Assault Rifle set, full HP', S.AtkUpWeaponAssaultRifleHpMax]);
  }
  adj = dmgF(adj * wr);
  steps.push({ k: 'adjust', label: 'Decal and situation rates', x: adj, parts: adjParts });
  // StatusRate: GetAttackStr + GetAttackDex
  const strR = dmgF(dmgF(tot.CharaStatus.Str * dmgF(dmgConst('DMG_STR_PER', 7500) / 1000)) / 100 + 1);
  const dexR = dmgF(dmgF(tot.CharaStatus.Dex * dmgF(dmgConst('DMG_DEX_PER', 7500) / 1000)) / 100 + 1);
  const status = dmgF(dmgF(dmgF(ms.str) * strR) + dmgF(dmgF(ms.dex) * dexR));
  steps.push({ k: 'status', label: `STR ${tot.CharaStatus.Str} × ${Math.round(ms.str * 100)}% + DEX ${tot.CharaStatus.Dex} × ${Math.round(ms.dex * 100)}%`, x: status });
  steps.push({ k: 'motion', label: move && move.id ? `Move ${dmgMoveLabel(move.id)}${ms.found ? '' : ' (no row)'}` : 'Move', x: ms.scale });
  const rand = dmgF(1 + (Number(opt.roll) || 0) * 0.001);
  // crit
  const critMul = dmgF(1.5 + S.CriticalAtkUpPer + (opt.arm === 'L' ? S.CriticalAtkUpPerL : S.CriticalAtkUpPerR));
  const crit = opt.crit ? critMul : 1;
  let atk = dmgF(dmgF(dmgF(dmgF(dmgF(ap * adj) * status) * dmgF(ms.scale)) * rand) * crit);
  const trump = Number(cond.trump) || 0;
  if (trump) atk = dmgF(atk * dmgF((100 + trump) / 100));
  atk = Math.trunc(Math.min(atk, 2147483647));
  steps.push({ k: 'atk', label: `Attack power (roll ×${rand.toFixed(3)}${opt.crit ? `, crit ×${critMul.toFixed(2)}` : ''}${trump ? `, trump card ×${(100 + trump) / 100}` : ''})`, v: atk });

  // Step 2: CalcDamage on the target
  const vitR = dmgF(dmgF(dmgF(tgt.vit) * dmgF(dmgConst('DMG_VIT_PER', 4000) / 1000)) / 100 + 1);
  const def = dmgF(dmgF(tgt.def) * vitR);
  const curve = dmgConst('DMG_DEF_CURVE', 500);
  let d = dmgF(atk - dmgF(dmgF(atk * def) / dmgF(curve + def)));
  steps.push({ k: 'def', label: `Defence ${Math.round(tgt.def)} × VIT rate ${vitR.toFixed(2)} = ${Math.round(def)}`, v: d });
  if (opt.back) { d = dmgF(d * dmgF(dmgConst('BACKDMG_INC_PER', 1200) / 1000)); steps.push({ k: 'back', label: 'Hit from behind', x: dmgConst('BACKDMG_INC_PER', 1200) / 1000 }); }
  if (opt.dodging) { d = dmgF(d * dmgF(dmgConst('EVADE_DAMAGE_RATE', 800) / 1000)); steps.push({ k: 'dodge', label: 'Target dodging', x: 0.8 }); }
  if (opt.down) { d = dmgF(d * dmgF(tgt.downRate)); steps.push({ k: 'down', label: 'Target knocked down', x: tgt.downRate }); }
  if (opt.head && pierce) steps.push({ k: 'head', label: 'Headshot (an armour-piercing burst has no hit bone: no bonus)', x: 1 });
  else if (opt.head) {
    const h = dmgHeadshot(att, opt.arm, move, tgt);
    d = dmgF(d * h.rate); steps.push({ k: 'head', label: 'Headshot' + (h.why ? ` (${h.why})` : ` (base ×${h.base} × weapon ${h.weapon}%${h.up !== 1 ? ` × decals ×${h.up.toFixed(2)}` : ''}${h.mode ? ` × ${h.mode} bullet ${h.modePct}%` : ''}${h.rate === 1 && h.mode ? ', raised to ×1' : ''})`), x: h.rate });
  }
  if (tgt.phoenix && tgt.enemy && split[4] > 0) { const r = dmgF(1 - dmgF(tgt.phoenix.vals[2] * DMG_P01)); d = dmgF(d * r); steps.push({ k: 'phoenix', label: 'Target Phoenix decal (fire)', x: r }); }
  // a fighter spinning a flail (BrgAnimNotify_ShotDamageReduction) takes less from shots (DamageRevision, SHOT_DAMAGE_REDUCTION_FLAIL)
  if (opt.flailSpin && (tgt.kind === 'fighter' || tgt.kind === 'screamer') && split[3] > 0) { const r = dmgF(dmgConst('SHOT_DAMAGE_REDUCTION_FLAIL', 500) / 1000); d = dmgF(d * r); steps.push({ k: 'flail', label: 'Target spinning a flail (shots)', x: r }); }
  // CauserDamageRevision: all computed from the same damage and added
  const base = d;
  const adds = [];
  const hpPct = Number(opt.targetHpPct == null ? 100 : opt.targetHpPct) / 100;
  if (S.TargetHpLowAddDamageRate > 0 && hpPct >= S.TargetHpLowAddDamagePer) adds.push(['Target health ≥ ' + Math.round(S.TargetHpLowAddDamagePer * 100) + '%', dmgF(base * S.TargetHpLowAddDamageRate)]);
  if (opt.backstab && S.BackAttackDamageUpRate > 0) adds.push(['Stealth backstab', dmgF(base * S.BackAttackDamageUpRate)]);
  if (opt.stomp && S.DownAttackDamageUpRate > 0) adds.push(['Stomp', dmgF(base * S.DownAttackDamageUpRate)]);
  if (!naked && (a.doubleGrip) && S.DoubleGripAttackDamageUpRate > 0) adds.push(['Two-handed', dmgF(base * S.DoubleGripAttackDamageUpRate)]);
  if (opt.payback > 0) adds.push(['Payback pool', dmgF(opt.payback)]);
  // a flail attack that lands while the target is attacking (MorningStarAtkState + bDamageCounter): + FLAIL_COUNTER_DAMAGE_RATE %
  if (opt.counter && !naked && a.num === 24 && /^ANI_WP_ATK_WP24_/.test((move && move.id) || '')) adds.push(['Flail counter hit', dmgF(base * dmgF(dmgConst('FLAIL_COUNTER_DAMAGE_RATE', 40) / 100))]);
  if (S.ZeroPosAtkUpRate > 0 && a.gun && opt.dist != null) {
    const min = S.ZeroPosDistMin, max = S.ZeroPosDistMax, range = max - min;
    if (range > 0) { const r = dmgF(S.ZeroPosAtkUpRate * Math.max(0, range - Math.max(0, opt.dist * 100 - min)) / range); if (r > 0) adds.push(['Close-range shot', dmgF(base * r)]); }
  }
  for (const [, v] of adds) d = dmgF(d + v);
  if (adds.length) steps.push({ k: 'adds', label: 'Added on the hit', parts: adds.map(([l, v]) => [l, '+' + Math.round(v)]), v: d });
  d = dmgF(d * dmgF(dmgConst('DMG_ADJUST_PER', 900) / 1000));
  steps.push({ k: 'adjust09', label: 'Final adjust', x: dmgConst('DMG_ADJUST_PER', 900) / 1000 });
  if (tgt.damageDown) { d = dmgF(d * dmgF(1 - tgt.damageDown)); steps.push({ k: 'mush', label: 'Target mushroom', x: 1 - tgt.damageDown }); }
  if (d >= 0 && d < 1) d = 1;
  // elements
  let fin = 0;
  const elemParts = [];
  for (let e = 1; e <= 6; e++) if (split[e]) { const part = dmgF(dmgF(dmgF(d * dmgF(split[e] / 100))) * dmgF(tgt.resist[e])); fin = dmgF(fin + part); elemParts.push([`${DMG_ELEMENTS[e]} ${split[e]}% × ${Math.round(tgt.resist[e] * 100)}%`, Math.round(part * 10) / 10]); }
  if (fin > 0 && fin < 1) fin = 1;
  fin = Math.trunc(fin);
  steps.push({ k: 'elem', label: 'Elements (split × target resistance)', parts: elemParts, v: fin });
  // Four Horsemen: hard-damage window, their per-weapon rates, then the soft cap (each × truncates)
  if (tgt.kind === 'ffm') {
    if (opt.hardDamage && tgt.hardRate) { fin = Math.trunc(dmgF(fin * dmgF(tgt.hardRate))); steps.push({ k: 'hard', label: 'Hard-damage window', x: tgt.hardRate }); }
    if (!naked) for (const name of dmgFfmRateNames(a.num, !!(move && move.rage), !(move && move.id))) {
      const v = tgt.ffm[name];
      if (v == null) continue;
      fin = Math.trunc(dmgF(fin * dmgF(v / 100)));
      steps.push({ k: 'ffmrate', label: `${tgt.name}'s rate for this weapon (${name})`, x: v / 100, v: fin });
    }
    if (tgt.ffmType !== 'whitesteel' && fin > 1000) {
      fin = Math.trunc(1000 + (fin - 1000) / (Math.log(fin - 900) / Math.log(100)));
      steps.push({ k: 'softcap', label: 'Soft cap on big hits', v: fin });
    }
  }
  // guard (fighters only; other targets take 0 from a blocked hit)
  let guarded = null;
  if (opt.guard) {
    if (tgt.kind !== 'fighter') guarded = 0;
    else {
      let gb = a.gun && !(move && move.id) ? dmgConst('GUARD_SHOTDMG_REDUCE_PER', 150) / 1000 : dmgConst('GUARD_DMG_REDUCE_PER', 1000) / 1000;
      if (opt.justGuard) gb *= dmgConst('JSTGUARD_DMG_REDUCE_PER', 500) / 1000;
      const ta = tgt.arms || {}, R = ta.R || {}, L = ta.L || {};
      const w = R.doubleGrip ? R.grdscl / 100 : L.doubleGrip ? L.grdscl / 100 : ((R.empty ? 100 : R.grdscl) + (L.empty ? 100 : L.grdscl)) / 200;
      guarded = opt.justGuard ? 0 : Math.trunc(dmgF(dmgF(dmgF(fin * dmgF(gb)) * dmgF(w)) * dmgF(tgt.guardRate || 1)));
    }
  }
  return { atk, damage: fin, guarded, steps, critMul, rage, split, hitId };
}

// Critical chance for this attacker against this target (percent, 0-100).
function dmgCritChance(att, tgt, opt) {
  if (tgt && tgt.noCrit) return 0;
  const L = att.total.CharaStatus.Luk, L2 = L * L;
  let c = dmgF(dmgConst('CRITICAL_PER_MAX', 50) * L2 / (dmgConst('CRITICAL_CURVE', 1200) + L2));
  if (opt.counter) c = dmgF(c * dmgConst('COUNTER_CRITICAL_INC_PER', 1500) / 1000);
  if (opt.tired) c = dmgF(c * dmgConst('STM_RUNOUT_CRITICAL_INC_PER', 2000) / 1000);
  if (opt.blind) c = dmgF(c * dmgConst('BLIND_CRITICAL_INC_PER', 2000) / 1000);
  if (opt.flipped) c = dmgF(c * dmgConst('JSTGUARD_CRITICAL_INC_PER', 2000) / 1000);
  const S = att.S, a = att.arms[opt.arm] || att.arms.R;
  c = dmgF(c + S.CriticalUpPer);
  if (a.num === 33 || a.num === 52) c = dmgF(c + S.CriticalUpPerYoyo);
  if (a.num === 4) c = dmgF(c + S.CriticalUpPerCrossBow);
  if (a.num === 26) c = dmgF(c + S.CriticalUpPerSabre);
  return Math.max(0, Math.min(100, c));
}

// Everything the result panel shows for one attacker, target, arm and move.
function dmgResult(att, tgt, move, opt) {
  const lo = dmgHit(att, tgt, move, Object.assign({}, opt, { roll: 0, crit: false }));
  const hi = dmgHit(att, tgt, move, Object.assign({}, opt, { roll: 49, crit: false }));
  const clo = dmgHit(att, tgt, move, Object.assign({}, opt, { roll: 0, crit: true }));
  const chi = dmgHit(att, tgt, move, Object.assign({}, opt, { roll: 49, crit: true }));
  const chance = dmgCritChance(att, tgt, opt);
  const m = move && move.m;
  const a = att.arms[opt.arm] || att.arms.R;
  const notes = [];
  let hits = 1;
  if (m) {
    if (m.hit && m.hit[0] === 'Every') notes.push(`Hits again every ${m.everySec ? m.everySec[0] : 0.1} s while the move's hit window is open, so the count per move depends on timing.`);
    else hits = m.windows || 1;
  } else if (move && !move.id) notes.push('No move data: the motion rate is 1.0 and STR/DEX 50% / 50%. Gun shots use the projectile\'s own attack ID, which isn\'t read yet.');
  let pellets = 1;
  if (a.num === 21 && !(move && move.id && !move.rage)) { pellets = move && move.rage ? 16 : 8; notes.push(`Shotgun: ${pellets} pellets, each a full hit; how many land depends on range.`); }
  const avg = (lo.damage + hi.damage) / 2, avgC = (clo.damage + chi.damage) / 2;
  const expected = avg * (1 - chance / 100) + avgC * chance / 100;
  const perMove = expected * hits;
  // burn: each tick is FIRE_WEP_DOT_PER (7%) of the attack power of the hit that set it, crit and roll included
  const burn = m && m.burnTicks && m.burnTicks[0] && lo.split[4] > 0 ? m.burnTicks[0] : 0;
  let burnTick = 0, burnTickCrit = 0;
  if (burn) {
    const rate = a.num === 7 ? att.S.FireDmgUpRateFlameRadiation : a.num === 40 ? att.S.FireDmgUpRateFireBaton : 1;
    const vitR = dmgF(dmgF(tgt.vit * dmgF(4)) / 100 + 1), def = dmgF(tgt.def * vitR);
    const tick = atk => { const raw = Math.max(1, Math.trunc(dmgF(dmgF(atk * dmgF(dmgConst('FIRE_WEP_DOT_PER', 70) / 1000)) * dmgF(rate)))); return Math.max(1, Math.trunc(dmgF(dmgF(dmgF(raw - dmgF(raw * def / (500 + def))) * 0.9) * dmgF(tgt.resist[4])))); };
    burnTick = tick(lo.atk); burnTickCrit = tick(chi.atk);
  }
  const kill = tgt.hp > 0 && expected > 0 ? Math.ceil(tgt.hp / (expected * pellets)) : null;
  return { lo, hi, clo, chi, chance, hits, pellets, expected, perMove, burn, burnTick, burnTickCrit, kill, notes };
}
