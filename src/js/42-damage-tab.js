// ==== Tools > Damage: the damage calculator tab ====
// Works on the loaded save and never writes to it: picking a fighter copies them into DMG.spec (dmgSpecFromChr), and
// every edit here (stats, weapons, decals, conditions) changes only that copy. The maths is in 41-damage-engine.js.
//
// blockDamage()  the tab's section (an empty #dmg-root, filled by renderDamage)
// wireDamage()   one delegated listener set on #dmg-root (re-attached by each renderAll, like the other tabs)
// renderDamage() rebuilds #dmg-root from DMG and the save

const DMG = {
  root: null,            // RAW_SAV_ROOT the state belongs to (a new save starts fresh)
  cid: null,             // fighter cid, or '__custom'
  spec: null,            // the editable copy of the fighter
  cond: null,            // dmgDefaultCond() + the inputs below
  arm: 'R', moveId: null,
  opt: { hardDamage: false, flailSpin: false, armorPiercing: false, back: false, head: false, down: false, dodging: false, backstab: false, stomp: false, guard: false, justGuard: false, counter: false, tired: false, blind: false, flipped: false, targetHpPct: 100, levelDiff: 0, payback: 0, dist: 0 },
  tgt: { kind: 'tuber', beast: 'BST_FROG', tuber: 'ZAKO_SCRATCH', tlvl: 5, ffm: 'blackthunder', flvl: 4, boss: 'MBOSS1', blvl: 10, fcid: '', hkind: 'zombie', floor: '', defScale: null, spec: null, scr: { head: '', body: '', legs: '', plvl: 1, blvl: 1 }, custom: { hp: 10000, def: 1000, vit: 100, level: 1, resist: [0, 100, 100, 100, 100, 100, 100] } },
  share: true
};
const DMG_SEL = 'background:var(--bg); border:1px solid var(--panel-border); color:var(--text); padding:6px 7px; font-family:var(--mono); font-size:12px;';
// Inputs that only appear when an equipped decal needs them: key -> [label, decal types (without SKLTP_)].
const DMG_COND_INPUTS = {
  hpPct: ['Your HP %', ['ATKDEFUP_HPMAX', 'NATURALHEAL_ATKDEFUPHPMAX', 'ATKDEFUP_HPLOW', 'ASSAULT_ATKUP_WOT']],
  floor: ['Floor number', ['TOHEAVEN']],
  totalDied: ['Total deaths', ['ATKUP_DEFUP_D']],
  enemies: ['Enemies targeting you', ['ATKUPSURROUNDENEMY']],
  noDmgKills: ['Kills without taking damage', ['ATKUP_NODMG']],
  bagSpare: ['Empty Death Bag slots', ['EMPTYBAG_PARM_UP']],
  targetHpPct: ['Target health %', ['DMGUP_ELIFELOW', 'DMGUPLIFELOW_STATUP']],
  levelDiff: ['Target level − yours', ['ATKUP_ANTI_HIGHLV']],
  payback: ['Payback pool (damage stored)', ['ATK_CHARGED', 'BATTLEAXE_ABILITY_UP']],
  dist: ['Shot distance (m)', ['ZERO_POSITION_SHOT_WOT', 'REVOLVER_ABILITY_UP', 'ROCKET_LAUNCHER_ABILITY_UP']]
};
const DMG_COND_TOGGLES = {
  justGuarded: ['Just guarded before this hit', ['JUST_GUARD_ATK_UP', 'SPDUP_DODGEUP_NMH', 'SPEAR_ABILITY_UP']],
  provoked: ['Provoked before this hit', ['FINAL_BLOW', 'BEAM_MACHETE_UP_NMH', 'BEAM_MACHETE_ABILITY_UP']],
  dodged: ['Dodged before this hit', ['KNIFE_ABILITY_UP', 'REVOLVER_ABILITY_UP']],
  fort: ['TDM battle', ['ATKUP_GAUGEUP_FORT', 'ASSAULT_ATKUP_WOT', 'DEFUP_RAGEGAUGEUP_FORT', 'ATKUP_FORTGUARD', 'HPUP_FORTGUARD', 'ATKDEFHPUP_FORTGUARD']],
  backstab: ['Stealth backstab', ['LESDMG_STEALTH', 'LESDMGFALL_ATKUPSTEALTH', 'DISCOUNT_ALL_NMH']],
  stomp: ['Stomp on a downed target', ['WDMG_DOWN']]
};
const DMG_STATE_LABEL = { active: 'Active', inactive: 'Inactive', nodmg: 'No effect on damage', enemyonly: 'Enemy fighters only', playeronly: 'Your fighter only', unknown: 'Not modelled' };

function blockDamage() {
  return `<section class="block">
    <div class="block-head"><div><div class="eyebrow">Tools</div><h2>Damage Calculator</h2></div></div>
    <div class="block-body"><div id="dmg-root"></div></div>
  </section>`;
}

// ---- state ----
function dmgChrs() { return arr(SAVE && SAVE.soul && SAVE.soul.chrs).filter(c => c && c.state !== 'DUMMY'); }
function dmgEnsureState() {
  if (DMG.root !== RAW_SAV_ROOT) {
    DMG.root = RAW_SAV_ROOT;
    DMG.cid = null; DMG.spec = null; DMG.tgt.spec = null; DMG.tgt.fcid = ''; DMG.tgt.floor = '';
    DMG.cond = dmgDefaultCond();
    const f = SAVE && SAVE.soul && dmgIdx().floors[SAVE.soul.flrid];
    if (f) { DMG.tgt.floor = f.id; if (f.stgid === 'S_HVN') DMG.cond.floor = Number(f.no) || 0; }
  }
  if (!DMG.spec) {
    const list = dmgChrs();
    const pick = list.find(c => c.cid === SAVE.soul.crntcid) || list.find(c => arr(c.eqpts).length) || list[0];
    dmgPickFighter(pick ? pick.cid : '__custom');
  }
}
function dmgPickFighter(cid) {
  DMG.cid = cid;
  if (cid === '__custom') DMG.spec = dmgBlankSpec('BAL', gradeMax(), maxLimitBreakFor('BAL', gradeMax()));
  else { const c = dmgChrs().find(x => x.cid === cid); DMG.spec = c ? dmgSpecFromChr(c) : dmgBlankSpec('BAL', 1, 0); }
  DMG.arm = DMG.spec.arms.R ? 'R' : DMG.spec.arms.L ? 'L' : 'R';
  DMG.moveId = null;
}
// The decals the account has: a count above 0 in the stock, or equipped on the fighter being used (equipped ones leave the stock).
function dmgOwnedDecal(id) {
  if (!decalOffered(id)) return false;
  const st = arr(SAVE && SAVE.soul && SAVE.soul.psskls).find(s => s && s.id === id);
  if (st && Number(st.cnt) > 0) return true;
  const c = dmgChrs().find(x => x.cid === DMG.cid);
  return !!(c && arr(c.eqskls).some(s => (s.sklid || s.id) === id));
}
function dmgNeeds(spec, types) { return arr(spec.decals).some(id => { const r = SKL_INDEX[id]; return r && types.includes(String(r.type).replace(/^SKLTP_/, '')); }); }

// ---- the target ----
function dmgBuildTarget() {
  const T = DMG.tgt;
  if (T.kind === 'boss') return dmgTargetBoss(T.boss, Number(T.blvl));
  if (T.kind === 'ffm') return dmgTargetFfm(T.ffm, Number(T.flvl));
  if (T.kind === 'custom') return dmgTargetCustom(T.custom);
  if (T.kind === 'beast') return dmgTargetBeast(T.beast);
  if (T.kind === 'screamer') {
    const sc = dmgFloorScale(T.floor, 'zombie');
    return dmgTargetScreamer({ head: T.scr.head, body: T.scr.body, legs: T.scr.legs, partLvl: T.scr.plvl, bodyLvl: T.scr.blvl }, T.defScale != null && T.defScale !== '' ? Number(T.defScale) : sc.def);
  }
  if (T.kind === 'fighter') {
    if (!T.spec || T.spec.cid !== T.fcid) { const c = dmgChrs().find(x => x.cid === T.fcid) || dmgChrs()[0]; if (!c) return dmgTargetCustom(T.custom); T.fcid = c.cid; T.spec = dmgSpecFromChr(c); }
    T.spec.enemy = T.hkind !== 'own';
    const sc = T.hkind === 'own' ? { atk: 1, def: 1 } : dmgFloorScale(T.floor, T.hkind === 'player' ? 'player' : 'zombie');
    const defScale = T.defScale != null && T.defScale !== '' ? Number(T.defScale) : sc.def;
    const b = dmgBuild(T.spec, { hpPct: 100, mush: 'none', targetMush: DMG.cond.targetMush, fort: DMG.cond.fort });
    return dmgTargetFighter(b, defScale, T.spec.name + (T.hkind === 'own' ? '' : ' (as a Hater)'));
  }
  return dmgTargetTuber(T.tuber, Number(T.tlvl));
}

// ---- render ----
function renderDamage() {
  const root = document.getElementById('dmg-root');
  if (!root) return;
  if (!AP || !arr(AP.pts).length) { root.innerHTML = '<div class="capNote" style="margin-top:0;">Load masters.db first: the calculator reads weapons, decals and enemies from it.</div>'; return; }
  if (!SAVE || !SAVE.soul) { root.innerHTML = '<div class="capNote" style="margin-top:0;">Load a save first. The calculator uses your fighters, their gear and the decals your account has.</div>'; return; }
  const missing = dmgMissingTables();
  if (missing.length) { root.innerHTML = `<div class="warnNote">This masters.db is missing tables the calculator needs (${escapeHtml(missing.join(', '))}). Use the one from the game's Content folder.</div>`; return; }
  dmgEnsureState();
  let att, tgt, res, err = '';
  try {
    att = dmgBuild(DMG.spec, Object.assign({}, DMG.cond, { targetMush: 'none' }));
    if (att.arms[DMG.arm].empty && !att.arms[DMG.arm === 'R' ? 'L' : 'R'].empty) DMG.arm = DMG.arm === 'R' ? 'L' : 'R';
    tgt = dmgBuildTarget();
    const moves = dmgMovesFor(att.arms[DMG.arm].num);
    let move = moves.find(m => m.id === DMG.moveId) || moves[0];
    DMG.moveId = move.id;
    res = { moves, move, r: dmgResult(att, tgt, move, Object.assign({}, DMG.opt, { arm: DMG.arm })) };
  } catch (e) { err = e && e.stack || String(e); console.error(e); }
  if (err) { root.innerHTML = `<div class="warnNote">The calculator hit an error: ${escapeHtml(err.split('\n')[0])}</div>`; return; }
  const scroll = window.scrollY;
  root.innerHTML = `
    <div class="capNote" style="margin-top:0;">Works out the damage a hit does, the way the game does (read from the game's own code: see docs/damage-formula.md in the project). Everything here is a what-if: changing a fighter, gear or decals in this tab doesn't touch your save. Numbers marked <i>estimate</i> rest on parts that weren't fully read.</div>
    <div class="dmgGrid">
      <div class="dmgCard">${dmgAttackerHtml(att, res)}</div>
      <div class="dmgCard">${dmgTargetHtml(tgt)}</div>
    </div>
    <div class="dmgCard" style="margin-top:12px;">${dmgSituationHtml(att, tgt, res)}</div>
    <div class="dmgCard dmgResult" style="margin-top:12px;">${dmgResultHtml(att, tgt, res)}</div>`;
  window.scrollTo(0, scroll);
  const input = document.getElementById('dmg-decal-search');
  if (input) wireAutocomplete(input, document.getElementById('dmg-decal-drop'), 'skl', rec => {
    if (DMG.spec.decals.includes(rec.id)) { toast(`"${rec.name}" is already in a slot`, true); return; }
    if (DMG.spec.decals.length >= DMG.spec.slots) { toast(`All ${DMG.spec.slots} decal slots are full`, true); return; }
    DMG.spec.decals.push(rec.id);
    renderDamage();
  }, null, null, dmgOwnedDecal);
}

function dmgOpts(list, cur) { return list.map(([v, l]) => `<option value="${escapeHtml(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${escapeHtml(l)}</option>`).join(''); }
// Decal name without "(Premium)": the premium and normal versions have the same values, so the label adds nothing here.
function dmgDecalName(id) { const r = SKL_INDEX[id]; return (r && r.name) || id; }
function dmgNum(n, d) { if (n == null || !Number.isFinite(n)) return '—'; return d ? n.toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d }) : Math.round(n).toLocaleString(); }
function dmgField(label, inner, wide) { return `<div class="field${wide ? ' dmgWide' : ''}"><label>${label}</label>${inner}</div>`; }
function dmgInput(key, val, attrs) { return `<input type="number" data-dmg="${key}" value="${escapeHtml(val)}" ${attrs || ''} style="width:100%; ${DMG_SEL}">`; }

function dmgAttackerHtml(att, res) {
  const spec = DMG.spec, cur = SAVE.soul.crntcid;
  const fighters = dmgChrs().map(c => [c.cid, `${c.cid === cur ? '★ ' : ''}${c.state === 'ENEMY' ? '☠ ' : ''}${c.abid ? '(kidnapped) ' : ''}${c.name || '?'} · Lv${c.lvl != null ? c.lvl : '?'}`]).concat([['__custom', 'Custom fighter']]);
  const R = fighterRanges(spec.type, spec.grade, spec.lb);
  const tot = att.total.CharaStatus;
  const custom = DMG.cid === '__custom';
  const handHtml = hand => {
    const a = att.arms[hand], quick = spec.quick[hand] || [], curP = spec.arms[hand];
    const idx = curP ? quick.findIndex(q => q === curP || (q.ptid === curP.ptid && q.lvl === curP.lvl)) : -1;
    const opts = [['-1', 'Bare hands']].concat(quick.map((q, i) => [String(i), (PT_INDEX[q.ptid] || {}).name || q.ptid]));
    const rec = curP && PT_INDEX[curP.ptid];
    const detail = a.empty ? `<span class="id">Fist attack ${dmgNum(a.base)}${a.research ? ` + research ${dmgNum(a.research)}` : ''} × mastery ${(1 + a.masteryAtk / 100).toFixed(2)} = ${dmgNum(a.attack)} · with decals ${dmgNum(hand === 'L' ? att.total.ArmLAttackPower : att.total.ArmRAttackPower)} · kicks and jump attacks use ${dmgNum(att.total.NakedAtkPower)}</span>` :
      `<span class="id">+${displayFromRaw(rec, curP.lvl)} · attack ${dmgNum(a.base)}${a.research ? ` + research ${dmgNum(a.research)}` : ''} × mastery ${(1 + a.masteryAtk / 100).toFixed(2)} = ${dmgNum(a.attack)} · ${a.split.map((v, e) => v ? `${DMG_ELEMENTS[e]} ${v}%` : '').filter(Boolean).join(', ')}${a.doubleGrip ? ' · two-handed' : ''}</span>`;
    return `<div class="dmgHand ${DMG.arm === hand ? 'on' : ''}">
      <label class="dmgRadio"><input type="radio" name="dmg-arm" value="${hand}" ${DMG.arm === hand ? 'checked' : ''}> ${hand === 'R' ? 'Right hand' : 'Left hand'}</label>
      <div style="display:flex; gap:6px; align-items:center;">${curP ? partIcon(curP.ptid, 26) : ''}<select data-dmg-weapon="${hand}" style="flex:1; min-width:0; ${DMG_SEL}">${dmgOpts(opts, String(idx))}</select>
      ${curP ? `<span class="id">+</span><input type="number" data-dmg-wlvl="${hand}" value="${displayFromRaw(rec, curP.lvl)}" min="${minDisplayLevel(rec)}" max="${maxDisplayLevel(rec)}" style="width:52px; ${DMG_SEL}" title="Upgrade level"><input type="number" data-dmg-wdur="${hand}" value="${Math.round(a.durRate * 100)}" min="0" max="100" style="width:56px; ${DMG_SEL}" title="Durability %"><span class="id">%</span>` : ''}</div>
      <div style="margin-top:4px; font-size:11px;">${detail}</div></div>`;
  };
  const condInputs = Object.entries(DMG_COND_INPUTS).filter(([, [, t]]) => dmgNeeds(spec, t)).map(([k, [l]]) => {
    const v = k === 'totalDied' ? spec.totalDied : (k in DMG.opt ? DMG.opt[k] : DMG.cond[k]);
    return dmgField(escapeHtml(l), dmgInput('cond:' + k, v, 'min="0"'));
  });
  const condToggles = Object.entries(DMG_COND_TOGGLES).filter(([, [, t]]) => dmgNeeds(spec, t)).map(([k, [l]]) => `<label class="dmgCheck"><input type="checkbox" data-dmg-check="cond:${k}" ${(k in DMG.opt ? DMG.opt[k] : DMG.cond[k]) ? 'checked' : ''}> ${escapeHtml(l)}</label>`);
  const moveOpts = res.moves.map(m => [m.id, (m.rage ? 'Rage: ' : m.generic ? 'Any weapon: ' : '') + m.label]);
  return `
    <div class="eyebrow" style="margin-bottom:8px;">Your fighter</div>
    <div class="grid dmgTight">
      ${dmgField('Fighter', `<select data-dmg-fighter style="width:100%; ${DMG_SEL}">${dmgOpts(fighters, DMG.cid)}</select>`, true)}
      ${custom ? dmgField('Class', `<select data-dmg-spec="type" style="width:100%; ${DMG_SEL}">${dmgOpts(Object.keys(CLASS_NAMES).filter(k => k !== 'OLD').map(k => [k, CLASS_NAMES[k]]), spec.type)}</select>`) + dmgField('Grade', `<select data-dmg-spec="grade" style="width:100%; ${DMG_SEL}">${dmgOpts(Array.from({ length: gradeMax() }, (_, i) => [i + 1, 'Grade ' + (i + 1)]), spec.grade)}</select>`) + dmgField('Limit Break', `<select data-dmg-spec="lb" style="width:100%; ${DMG_SEL}">${dmgOpts(Array.from({ length: maxLimitBreakFor(spec.type, spec.grade) + 1 }, (_, i) => [i, i ? 'LB ' + i : 'None']), spec.lb)}</select>`) : ''}
    </div>
    ${spec.decalsCut && spec.decalsCut.length ? `<div class="warnNote">This fighter has more decals than slots in the save. Only the first ${spec.slots} are used here; left out: ${spec.decalsCut.map(id => escapeHtml(dmgDecalName(id))).join(', ')}.</div>` : ''}
    <div class="dmgStats">${DMG_STATS.map(([k, K]) => `<div class="dmgStat"><label>${k.toUpperCase()}</label><input type="number" data-dmg-stat="${k}" value="${spec.stat[k]}" min="1" max="${R.statCap}" title="Stat level (1 to ${R.statCap})" style="${DMG_SEL}"><b>${dmgNum(tot[K])}</b></div>`).join('')}</div>
    <div class="id" style="font-size:10.5px; margin:-2px 0 10px;">Stat levels above, totals with gear and decals in bold. HP ${dmgNum(att.healthMax)} · defence ${dmgNum(att.total.DefencePower)} · crit chance ${dmgNum(dmgCritChance(att, null, { arm: DMG.arm }), 1)}%</div>
    <div class="eyebrow" style="margin:6px 0;">Weapons <span class="id" style="text-transform:none; letter-spacing:0;">(pick the hand that hits)</span></div>
    ${handHtml('R')}${handHtml('L')}
    ${dmgField('Move', `<select data-dmg-move style="width:100%; ${DMG_SEL}">${dmgOpts(moveOpts, DMG.moveId)}</select>`, true)}
    <div class="eyebrow" style="margin:12px 0 6px;">Armour</div>
    <div class="dmgArmor">${DMG_ARMOR_SITES.map(([k]) => { const a = att.armor[k]; return a ? `<div>${partIcon(a.part.ptid, 22)}<span>${escapeHtml((PT_INDEX[a.part.ptid] || {}).name || a.part.ptid)} <span class="id">+${displayFromRaw(PT_INDEX[a.part.ptid], a.part.lvl)} · def ${dmgNum(a.defence)}${a.faction ? ' · ' + DMG_FACTION_LABEL[a.faction] : ''}</span></span></div>` : `<div class="id">No ${k.toLowerCase()} armour</div>`; }).join('')}</div>
    <div class="eyebrow" style="margin:12px 0 6px;">Decal slots <span class="id" style="text-transform:none; letter-spacing:0;">${spec.decals.length} / ${spec.slots} used</span></div>
    <div class="chipRow" style="margin-top:0;">${spec.decals.map((id, i) => { const st = (att.states.find(s => s.id === id) || {}).state || 'unknown'; return `<div class="chip dmgChip st-${st}" title="${escapeHtml(SKL_INDEX[id] ? SKL_INDEX[id].type : id)}">${decalIcon(id, 22)}<span>${escapeHtml(dmgDecalName(id))}<br><span class="dmgSt">${DMG_STATE_LABEL[st]}</span></span><button data-dmg-rmdecal="${i}" title="Remove from this what-if">✕</button></div>`; }).join('') || '<span class="id">No decals.</span>'}</div>
    ${spec.decals.length < spec.slots ? `<div class="searchwrap" style="margin-top:8px;"><input type="text" id="dmg-decal-search" placeholder="Add a decal your account has..." style="${DMG_SEL}"><div class="acdrop" id="dmg-decal-drop"></div></div>` : `<div class="id" style="margin-top:6px;">All ${spec.slots} decal slots are full.</div>`}
    ${condInputs.length || condToggles.length ? `<div class="eyebrow" style="margin:12px 0 6px;">Decal conditions</div><div class="grid dmgTight">${condInputs.join('')}</div><div class="dmgChecks">${condToggles.join('')}</div>` : ''}
    <div class="eyebrow" style="margin:12px 0 6px;">Mushrooms</div>
    <div class="grid dmgTight">
      ${dmgField('Attack mushroom', `<select data-dmg-cond="mush" style="width:100%; ${DMG_SEL}">${dmgOpts(Object.entries(DMG_MUSH_ATTACK).map(([k, v]) => [k, v ? v.label : 'None']), DMG.cond.mush)}</select>`)}
      ${dmgField('Next-hit mushroom', `<select data-dmg-cond="trump" style="width:100%; ${DMG_SEL}">${dmgOpts(Object.entries(DMG_MUSH_TRUMP), DMG.cond.trump)}</select>`)}
    </div>`;
}

function dmgTargetHtml(tgt) {
  const T = DMG.tgt;
  const kinds = [['tuber', 'Tuber'], ['boss', 'Mid-boss or stage boss'], ['ffm', 'Four Horsemen'], ['screamer', 'Screamer'], ['fighter', 'Fighter (Hater)'], ['beast', 'Animal'], ['custom', 'Custom numbers']];
  let pick = '';
  if (T.kind === 'tuber') {
    const list = dmgTubers(), cur = list.find(x => x.type === T.tuber) || list[0];
    pick = dmgField('Tuber', `<select data-dmg-tgt="tuber" style="width:100%; ${DMG_SEL}">${dmgOpts(list.map(x => [x.type, x.name]), T.tuber)}</select>`) + dmgField('Table level', `<select data-dmg-tgt="tlvl" style="width:100%; ${DMG_SEL}">${dmgOpts((cur ? cur.levels : []).map(l => [l, 'Level ' + l]), T.tlvl)}</select>`);
  } else if (T.kind === 'boss') {
    const list = dmgBossList(), cur = list.find(x => x.type === T.boss) || list[0];
    pick = dmgField('Boss', `<select data-dmg-tgt="boss" style="width:100%; ${DMG_SEL}">${dmgOpts(list.map(x => [x.type, x.name]), T.boss)}</select>`) + dmgField('Level', `<select data-dmg-tgt="blvl" style="width:100%; ${DMG_SEL}">${dmgOpts((cur ? cur.levels : []).map(l => [l, 'Level ' + l]), T.blvl)}</select>`);
  } else if (T.kind === 'ffm') {
    const list = dmgFfmList(), cur = list.find(x => x.type === T.ffm) || list[0];
    pick = dmgField('Horseman', `<select data-dmg-tgt="ffm" style="width:100%; ${DMG_SEL}">${dmgOpts(list.map(x => [x.type, x.name]), T.ffm)}</select>`) + dmgField('Difficulty', `<select data-dmg-tgt="flvl" style="width:100%; ${DMG_SEL}">${dmgOpts((cur ? cur.levels : []).map(l => [l, DMG_FFM_LEVELS[l] || 'Level ' + l]), T.flvl)}</select>`);
  } else if (T.kind === 'beast') {
    pick = dmgField('Animal', `<select data-dmg-tgt="beast" style="width:100%; ${DMG_SEL}">${dmgOpts(dmgBeastList().map(x => [x.type, x.name]), T.beast)}</select>`);
  } else if (T.kind === 'screamer') {
    const floors = arr(AP.dmgFloors).filter((f, i, a) => a.findIndex(x => x.id === f.id) === i);
    const stg = { S_MET: 'Metro', S_ARC: 'Arcade', S_AMS: 'Amusement', S_RFT: 'Rooftop', S_HZM: 'Between', S_HVN: 'Tower', S_LAS: 'Top' };
    const sc = dmgFloorScale(T.floor, 'zombie');
    const gear = (k, label, site) => dmgField(label, `<select data-dmg-scr="${k}" style="width:100%; ${DMG_SEL}">${dmgOpts([['', '(none)']].concat(dmgArmourParts(site).map(id => [id, (PT_INDEX[id] || {}).name || id])), T.scr[k])}</select>`);
    pick = gear('head', 'Head', 'HEAD') + gear('body', 'Body', 'BODY') + gear('legs', 'Legs', 'LEGS')
      + dmgField('Gear level (+)', `<input type="number" data-dmg-scr="plvl" value="${T.scr.plvl - 1}" min="0" max="40" style="width:100%; ${DMG_SEL}">`)
      + dmgField('Stat level (all six)', `<input type="number" data-dmg-scr="blvl" value="${T.scr.blvl}" min="1" max="99" style="width:100%; ${DMG_SEL}">`)
      + dmgField('Floor', `<select data-dmg-tgt="floor" style="width:100%; ${DMG_SEL}">${dmgOpts([['', '(no floor: ×1.0)']].concat(floors.map(f => [f.id, `${stg[f.stgid] || f.stgid} ${f.sname || ''} · ${f.id}`])), T.floor)}</select>`)
      + dmgField(`Defence scale <span class="id">(floor: ×${sc.def.toFixed(2)})</span>`, dmgInput('tgt:defScale', T.defScale == null ? '' : T.defScale, 'step="0.01" min="0" placeholder="' + sc.def.toFixed(2) + '"'));
  } else if (T.kind === 'fighter') {
    const floors = arr(AP.dmgFloors).filter((f, i, a) => a.findIndex(x => x.id === f.id) === i);
    const stg = { S_MET: 'Metro', S_ARC: 'Arcade', S_AMS: 'Amusement', S_RFT: 'Rooftop', S_HZM: 'Between', S_HVN: 'Tower', S_LAS: 'Top' };
    const sc = T.hkind === 'own' ? null : dmgFloorScale(T.floor, T.hkind === 'player' ? 'player' : 'zombie');
    pick = dmgField('Fighter', `<select data-dmg-tgt="fcid" style="width:100%; ${DMG_SEL}">${dmgOpts(dmgChrs().map(c => [c.cid, `${c.name || '?'} · Lv${c.lvl != null ? c.lvl : '?'}`]), T.fcid)}</select>`)
      + dmgField('As', `<select data-dmg-tgt="hkind" style="width:100%; ${DMG_SEL}">${dmgOpts([['zombie', 'Generated Hater on a floor'], ['player', 'Another player\'s fighter on a floor'], ['own', 'Your own fighter (no scaling)']], T.hkind)}</select>`)
      + (sc ? dmgField('Floor', `<select data-dmg-tgt="floor" style="width:100%; ${DMG_SEL}">${dmgOpts([['', '(no floor: ×1.0)']].concat(floors.map(f => [f.id, `${stg[f.stgid] || f.stgid} ${f.sname || ''} · ${f.id}`])), T.floor)}</select>`) + dmgField(`Defence scale <span class="id">(floor: ×${sc.def.toFixed(2)})</span>`, dmgInput('tgt:defScale', T.defScale == null ? '' : T.defScale, 'step="0.01" min="0" placeholder="from the floor"')) : '')
      + dmgField('Mushroom', `<select data-dmg-cond="targetMush" style="width:100%; ${DMG_SEL}">${dmgOpts(Object.entries(DMG_MUSH_TARGET).map(([k, v]) => [k, v.label]), DMG.cond.targetMush)}</select>`);
  } else {
    const c = T.custom;
    pick = dmgField('HP', dmgInput('cust:hp', c.hp, 'min="0"')) + dmgField('Defence', dmgInput('cust:def', c.def, 'min="0"')) + dmgField('VIT', dmgInput('cust:vit', c.vit, 'min="0"'))
      + [1, 2, 3, 4, 5, 6].map(e => dmgField(`${DMG_ELEMENTS[e]} taken %`, dmgInput('cust:r' + e, c.resist[e], 'min="0"'))).join('');
  }
  const b = tgt.build;
  const decals = b ? `<div class="eyebrow" style="margin:12px 0 6px;">Its decals <span class="id" style="text-transform:none; letter-spacing:0;">(only defence, resistance and the other defender-side effects change the damage you deal)</span></div>
    <div class="chipRow" style="margin-top:0;">${b.spec.decals.map(id => { const st = (b.states.find(s => s.id === id) || {}).state || 'unknown'; return `<div class="chip dmgChip st-${st}">${decalIcon(id, 22)}<span>${escapeHtml(dmgDecalName(id))}<br><span class="dmgSt">${DMG_STATE_LABEL[st]}</span></span></div>`; }).join('') || '<span class="id">No decals.</span>'}</div>` : '';
  return `
    <div class="eyebrow" style="margin-bottom:8px;">Target</div>
    <div class="grid dmgTight">${dmgField('Kind', `<select data-dmg-tgt="kind" style="width:100%; ${DMG_SEL}">${dmgOpts(kinds, T.kind)}</select>`, true)}${pick}</div>
    <div class="dmgTstats">
      <div><label>HP</label><b>${dmgNum(tgt.hp)}${tgt.hpMin ? ` <span class="id">(${dmgNum(tgt.hpMin)} to ${dmgNum(tgt.hp)})</span>` : ''}</b></div>
      <div><label>Defence</label><b>${dmgNum(tgt.def)}</b>${tgt.defScale && tgt.defScale !== 1 ? ` <span class="id">${dmgNum(tgt.defRaw)} × ${tgt.defScale.toFixed(2)}</span>` : ''}</div>
      <div><label>VIT</label><b>${dmgNum(tgt.vit)}</b></div>
      <div><label>Takes</label><b style="font-weight:normal; font-size:11.5px;">${[1, 2, 3, 4, 5, 6].map(e => `${DMG_ELEMENTS[e]} ${Math.round(tgt.resist[e] * 100)}%`).join(' · ')}</b></div>
    </div>
    ${tgt.noCrit ? '<div class="capNote">This fighter can\'t be crit (No Critical decal).</div>' : ''}
    ${T.kind === 'fighter' && T.hkind !== 'own' ? '<div class="capNote">A Hater uses the same fighter maths, with its defence × the floor\'s scale.</div>' : ''}
    ${T.kind === 'beast' ? '<div class="capNote">Animals have 2 HP, so any hit that deals 2 or more kills them (the game shows no damage number). Fire doesn\'t damage them: it roasts them into the cooked version. Hitting one you\'re holding kills it, so it can no longer be caught. Logged for a frog and a lizard; the other animals are assumed to be the same.</div>' : ''}
    ${T.kind === 'screamer' ? '<div class="capNote">A Screamer is a generated zombie: no weapon, no decals, its defence from its gear × the scale of its floor (floors 1-3 are about ×0.05). Its gear sets its resistances, and some armour has negative resistance (each D.O.D. ARMS piece takes 5% more from shots). The tab cannot see which gear a Screamer wears, so pick what you think it has, or work backwards from a hit.</div>' : ''}
    ${T.kind === 'ffm' ? `<div class="capNote">Built like a Hater with no decals: fixed gear at level 1, defence × ${tgt.defScale.toFixed(2)}. After the normal formula, the damage goes through ${escapeHtml(tgt.name)}'s own rate for your weapon${tgt.ffmType === 'whitesteel' ? '' : ' and a soft cap on hits over 1,000'}${tgt.hardRate ? `, and × ${tgt.hardRate} while the hard-damage window is open` : ''}. Thunder Rod and Fire Rod rates only count for HQ level 3+ rods.</div>` : ''}
    ${decals}`;
}

function dmgSituationHtml(att, tgt, res) {
  const o = DMG.opt;
  const ck = (k, l, t) => `<label class="dmgCheck" ${t ? `title="${escapeHtml(t)}"` : ''}><input type="checkbox" data-dmg-check="opt:${k}" ${o[k] ? 'checked' : ''}> ${escapeHtml(l)}</label>`;
  return `<div class="eyebrow" style="margin-bottom:6px;">Situation</div>
    <div class="dmgChecks">
      ${ck('back', 'Hit from behind (×1.2)')}${ck('head', `Headshot (×${+dmgHeadshot(att, DMG.arm, res && res.move, tgt).rate.toFixed(2)})`, 'Only shots from weapons with a headshot rating get a bonus: ×4 × the rating × headshot decals. Ratings: Bow 700%, M2G-87 100%, Sniper Rifle 65%, Assault Rifle 40%, Revolver 35%, Rocket Launcher 30%. The M2G-87 then scales it by its bullet: rifle 33%, knife 40%, fireworks 34%, shotgun, grenade and rocket 0 (×1). Melee hits, the M2G-87 rage move and every other weapon get ×1.')}${ck('down', 'Target knocked down')}${ck('dodging', 'Target dodging (×0.8)')}
      ${ck('counter', 'Target attacking (crit ×1.5' + (att.arms[DMG.arm] && att.arms[DMG.arm].num === 24 ? ', flail +' + dmgConst('FLAIL_COUNTER_DAMAGE_RATE', 40) + '%' : '') + ')')}${ck('tired', 'Target out of stamina (crit ×2)')}${ck('blind', 'Target blinded (crit ×2)')}${ck('flipped', 'Target just-guarded off (crit ×2)')}
      ${dmgCanArmorPierce(att, DMG.arm, res && res.move) ? ck('armorPiercing', `Armour-piercing shot (×${+att.S.ArmorPiercingShotAtkUpRate.toFixed(2)})`, `Female Gunman: after ${+att.S.ArmorPiercingShotTime.toFixed(1)} s holding a Military gun, the next shot bursts and hits everything nearby with ×${+att.S.ArmorPiercingShotAtkUpRate.toFixed(2)} attack. A burst never headshots.`) : ''}
      ${tgt.kind === 'ffm' && tgt.hardRate ? ck('hardDamage', `Hard-damage window open (×${tgt.hardRate})`) : ''}
      ${(tgt.kind === 'fighter' || tgt.kind === 'screamer') ? ck('flailSpin', 'Target spinning a flail (shots ×' + dmgConst('SHOT_DAMAGE_REDUCTION_FLAIL', 500) / 1000 + ')', 'While a fighter spins a flail, hits with a shot element do less. Only counts if your hit has a shot element.') : ''}
      ${tgt.kind === 'fighter' ? ck('guard', 'Target guards', 'Blocked hits shrink by its weapon guard rate') + (o.guard ? ck('justGuard', 'Just guard') : '') : ''}
    </div>`;
}

function dmgResultHtml(att, tgt, res) {
  const r = res.r, lo = r.lo;
  const range = (a, b) => a === b ? dmgNum(a) : `${dmgNum(a)} – ${dmgNum(b)}`;
  const stepRow = s => `<div class="dmgStep"><span>${escapeHtml(s.label)}${s.parts && s.parts.length ? `<span class="id">${s.parts.map(([l, v]) => ` · ${escapeHtml(l)} ${typeof v === 'number' ? (s.k === 'elem' ? dmgNum(v, 1) : '×' + Number(v).toFixed(3)) : escapeHtml(v)}`).join('')}</span>` : ''}</span><b>${s.v != null ? dmgNum(s.v) : '×' + Number(s.x).toFixed(3)}</b></div>`;
  const guard = lo.guarded != null ? `<div class="dmgBig"><label>If blocked</label><b>${range(r.lo.guarded, r.hi.guarded)}</b></div>` : '';
  let share = '';
  if (DMG.share && DMG.spec.decals.length) {
    const rows = [];
    for (const st of att.states) {
      if (st.state !== 'active') continue;
      const spec2 = Object.assign({}, DMG.spec, { decals: DMG.spec.decals.filter(x => x !== st.id) });
      try {
        const a2 = dmgBuild(spec2, Object.assign({}, DMG.cond, { targetMush: 'none' }));
        const r2 = dmgResult(a2, tgt, res.move, Object.assign({}, DMG.opt, { arm: DMG.arm }));
        rows.push([st.id, r.expected - r2.expected, r2.expected]);
      } catch (e) { /* a decal that can't be taken out on its own: leave it out of the list */ }
    }
    share = `<div class="eyebrow" style="margin:14px 0 6px;">What each active decal adds <span class="id" style="text-transform:none; letter-spacing:0;">(average hit with it, minus without it)</span></div>
      <div class="dmgShare">${rows.map(([id, d, w]) => `<div>${decalIcon(id, 20)}<span>${escapeHtml(dmgDecalName(id))}</span><b>${d >= 0 ? '+' : ''}${dmgNum(d)}</b><span class="id">${w > 0 ? (d >= 0 ? '+' : '') + dmgNum(d / w * 100, 1) + '%' : ''}</span></div>`).join('') || '<span class="id">No active decal changes this hit.</span>'}</div>`;
  }
  const estimates = [];
  if (!res.move.id) estimates.push('no move data');
  if (res.move.id && !dmgMoveScale(res.move.id).found) estimates.push('this move has no attack-scale row');
  if (/Throw|BackDrop|Back_0/.test(res.move.id || '')) estimates.push('throws and finishers may set their attack ID in code');
  return `<div class="eyebrow" style="margin-bottom:8px;">Result <span class="id" style="text-transform:none; letter-spacing:0;">${escapeHtml(res.move.label)} on ${escapeHtml(tgt.name)}${tgt.sub ? ' ' + escapeHtml(tgt.sub) : ''}</span></div>
    <div class="dmgBigs">
      <div class="dmgBig main"><label>Damage per hit</label><b>${range(r.lo.damage, r.hi.damage)}</b><span class="id">random roll ×1.000 to ×1.049</span></div>
      <div class="dmgBig"><label>Critical hit</label><b>${range(r.clo.damage, r.chi.damage)}</b><span class="id">${dmgNum(r.chance, 1)}% chance · ×${lo.critMul.toFixed(2)}</span></div>
      <div class="dmgBig"><label>Average per hit</label><b>${dmgNum(r.expected)}</b><span class="id">crits counted in</span></div>
      <div class="dmgBig"><label>Hits per move</label><b>${r.hits}${r.pellets > 1 ? ` × ${r.pellets}` : ''}</b><span class="id">${r.hits > 1 ? 'hit windows in the move' : res.move.m && res.move.m.hit && res.move.m.hit[0] === 'Every' ? 'repeats while held' : ''}</span></div>
      <div class="dmgBig"><label>Hits to kill</label><b>${r.kill != null ? dmgNum(r.kill) : '—'}</b><span class="id">${tgt.hp ? 'at ' + dmgNum(tgt.hp) + ' HP, average hits' : ''}</span></div>
      ${r.burn ? `<div class="dmgBig"><label>Burn</label><b>${range(r.burnTick, r.burnTickCrit)} × ${r.burn}</b><span class="id">per second; 7% of the hit's attack, so a crit burns harder</span></div>` : ''}
      ${guard}
    </div>
    ${r.notes.length || estimates.length ? `<div class="capNote">${r.notes.map(escapeHtml).join(' ')}${estimates.length ? ` <i>Estimate:</i> ${escapeHtml(estimates.join('; '))}.` : ''}</div>` : ''}
    <div class="eyebrow" style="margin:14px 0 6px;">Steps <span class="id" style="text-transform:none; letter-spacing:0;">(lowest roll, no crit)</span></div>
    <div class="dmgSteps">${lo.steps.map(stepRow).join('')}</div>
    ${share}`;
}

// ---- wiring ----
function wireDamage() {
  const root = document.getElementById('dmg-root');
  if (!root) return;
  const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  root.addEventListener('change', e => {
    const el = e.target;
    if (el.matches('[data-dmg-fighter]')) { dmgPickFighter(el.value); return renderDamage(); }
    if (el.name === 'dmg-arm') { DMG.arm = el.value; DMG.moveId = null; return renderDamage(); }
    if (el.matches('[data-dmg-move]')) { DMG.moveId = el.value; return renderDamage(); }
    if (el.dataset.dmgSpec) {
      const s = DMG.spec, k = el.dataset.dmgSpec;
      s[k] = k === 'type' ? el.value : num(el.value);
      if (k !== 'lb') s.lb = Math.min(s.lb, maxLimitBreakFor(s.type, s.grade));
      const blank = dmgBlankSpec(s.type, s.grade, s.lb);
      s.stat = blank.stat; s.slots = blank.slots; s.decals = s.decals.slice(0, s.slots);
      return renderDamage();
    }
    if (el.dataset.dmgStat) { const R = fighterRanges(DMG.spec.type, DMG.spec.grade, DMG.spec.lb); DMG.spec.stat[el.dataset.dmgStat] = Math.max(1, Math.min(R.statCap, Math.round(num(el.value)) || 1)); return renderDamage(); }
    if (el.dataset.dmgWeapon) {
      const h = el.dataset.dmgWeapon, i = Number(el.value);
      DMG.spec.arms[h] = i < 0 ? null : DMG.spec.quick[h][i];
      DMG.moveId = null;
      return renderDamage();
    }
    if (el.dataset.dmgWlvl) { const h = el.dataset.dmgWlvl, p = DMG.spec.arms[h]; if (p) { const q = Object.assign({}, p, { lvl: rawFromDisplay(PT_INDEX[p.ptid], el.value) }); const st0 = dmgPartStatus(p); const st1 = dmgPartStatus(q); if (st0 && st1) q.dur = Math.round(st1.maxDur * st0.durRate); dmgReplaceArm(h, p, q); } return renderDamage(); }
    if (el.dataset.dmgWdur) { const h = el.dataset.dmgWdur, p = DMG.spec.arms[h]; if (p) { const st = dmgPartStatus(p); dmgReplaceArm(h, p, Object.assign({}, p, { dur: Math.round(st.maxDur * Math.max(0, Math.min(100, num(el.value))) / 100) })); } return renderDamage(); }
    if (el.dataset.dmgCond) { const k = el.dataset.dmgCond; DMG.cond[k] = k === 'trump' ? num(el.value) : el.value; return renderDamage(); }
    if (el.dataset.dmgScr) { const k = el.dataset.dmgScr; DMG.tgt.scr[k] = k === 'plvl' ? Math.max(0, Math.round(num(el.value))) + 1 : k === 'blvl' ? Math.max(1, Math.round(num(el.value)) || 1) : el.value; return renderDamage(); }
    if (el.dataset.dmgTgt) {
      const k = el.dataset.dmgTgt, T = DMG.tgt;
      T[k] = el.value;
      if (k === 'tuber') { const t = dmgTubers().find(x => x.type === el.value); if (t && !t.levels.includes(Number(T.tlvl))) T.tlvl = t.levels[t.levels.length - 1]; }
      if (k === 'ffm') { const t = dmgFfmList().find(x => x.type === el.value); if (t && !t.levels.includes(Number(T.flvl))) T.flvl = t.levels[0]; }
      if (k === 'boss') { const t = dmgBossList().find(x => x.type === el.value); if (t && !t.levels.includes(Number(T.blvl))) T.blvl = t.levels[0]; }
      if (k === 'fcid') T.spec = null;
      if (k === 'kind' && el.value === 'screamer' && !T.floor) { T.floor = 'MET_FLR_01'; T.defScale = null; }
      if (k === 'floor' || k === 'hkind') T.defScale = null;
      if (k === 'kind' && el.value === 'fighter' && !T.fcid) { const c = dmgChrs().find(x => x.cid !== DMG.cid) || dmgChrs()[0]; T.fcid = c ? c.cid : ''; }
      return renderDamage();
    }
    if (el.dataset.dmg) {
      const [scope, k] = el.dataset.dmg.split(':');
      if (scope === 'cond') { if (k === 'totalDied') DMG.spec.totalDied = num(el.value); else if (k in DMG.opt) DMG.opt[k] = num(el.value); else DMG.cond[k] = num(el.value); }
      else if (scope === 'tgt') DMG.tgt[k] = el.value === '' ? null : num(el.value);
      else if (scope === 'cust') { if (/^r\d$/.test(k)) DMG.tgt.custom.resist[Number(k[1])] = num(el.value); else DMG.tgt.custom[k] = num(el.value); }
      return renderDamage();
    }
    if (el.dataset.dmgCheck) {
      const [scope, k] = el.dataset.dmgCheck.split(':');
      if (scope === 'opt') DMG.opt[k] = el.checked;
      else if (k in DMG.opt) DMG.opt[k] = el.checked; else DMG.cond[k] = el.checked;
      return renderDamage();
    }
  });
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-dmg-rmdecal]');
    if (b) { DMG.spec.decals.splice(Number(b.dataset.dmgRmdecal), 1); renderDamage(); }
  });
  if (activeTab === 'damage') renderDamage();
}
// Swap the held weapon for an edited copy, in the quick-slot list too, so the picker keeps finding it.
function dmgReplaceArm(hand, oldP, newP) {
  const q = DMG.spec.quick[hand], i = q.indexOf(oldP);
  if (i >= 0) q[i] = newP;
  DMG.spec.arms[hand] = newP;
}
