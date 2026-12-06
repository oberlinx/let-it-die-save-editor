// ==== Research tab: "Level known research" (tiers) ====
// One row under the Research toolbar: "Tier: [Pick a tier] [Uncap level] [Level known research]".
//
// TIER = how far along an upgrade chain a part is (Jungle Machete is Tier 1, Jungle Machete E Tier 2, Battle Machete
// Tier 3, Battle Machete E Tier 4, then Uncap). Every normal tier the button reaches goes to that part's own max
// (maxPartLevel: +4 in the stock data, whatever a modded masters.db says otherwise). Only Uncap parts take the level
// picked in the second dropdown.
//
// It only touches KNOWN research: chains with a developed part (FINISHED) or an analyzed blueprint that isn't developed
// yet (research_type 'MAP'). Unknown and unrevealed ('') blueprints are never added; that's what sets it apart from Max
// all, which researches everything shown. Which parts it acts on follows Max all: the parts shown (current sub-tab and
// name filter); the earlier tiers of a shown part are maxed because the game needs them; tiers the filter hides are left
// alone. It never lowers research.
//
// Chains come from the loaded masters.db (nextptid links), so modded or added tiers are picked up: the Tier list runs to
// the longest chain, and the Uncap level list covers the Uncap parts' own ranges.
//
// The first click shows a preview (what happens, with the Funshot / Armor Skin / counter changes and a "Show details"
// list); Confirm applies it. One step of Undo stays until the next research edit or the next save load.

// Picks kept until the page closes (memory only). Both start blank.
let RT_PICK = { tier: '', uncap: '' };
// The open preview ({ key, plan, details }) or null. Any change to the picks, sub-tab, filter or PS box closes it.
let RT_PREVIEW = null;
// One-step undo: snapshot taken right before Confirm, plus a fingerprint of what Confirm left. Dropped when the
// fingerprint no longer matches (any research edit since) or another save is loaded.
let RT_UNDO = null;
// Chain cache for the loaded masters.db: { ap, byPart: Map ptid -> chain info, maxTiers, uncapMin, uncapMax }.
let RT_CHAIN_CACHE = null;

// rtChains(): builds (once per masters.db) the upgrade chain of every researchable part.
// A chain stops at the first part missing from master_part or master_part_research (a dangling nextptid, e.g. the
// stock Landmine) and never loops. Chain info: { root, ids, normals, uncaps, unusual }. unusual = more than one Uncap
// part, or a normal part after an Uncap part (only possible in modded data); such chains are left alone.
function rtChains() {
  if (RT_CHAIN_CACHE && RT_CHAIN_CACHE.ap === AP) return RT_CHAIN_CACHE;
  const researchable = new Set(arr(AP && AP.partresearch).map(r => r.ptid));
  const ok = id => !!id && !!PT_INDEX[id] && researchable.has(id);
  const parent = new Map();
  for (const id of researchable) { const n = PT_INDEX[id] && PT_INDEX[id].nextptid; if (ok(id) && ok(n) && !parent.has(n)) parent.set(n, id); }
  const byPart = new Map();
  let maxTiers = 0, uncapMin = Infinity, uncapMax = 0;
  for (const id of researchable) {
    if (!ok(id) || byPart.has(id)) continue;
    // walk back to the root
    let root = id;
    const seenBack = new Set([ root ]);
    while (parent.has(root) && !seenBack.has(parent.get(root))) { root = parent.get(root); seenBack.add(root); }
    // then forward, stopping at a missing part or a loop
    const ids = [];
    const seen = new Set();
    for (let cur = root; ok(cur) && !seen.has(cur) && ids.length < 50; cur = PT_INDEX[cur].nextptid) { seen.add(cur); ids.push(cur); }
    const normals = ids.filter(x => !PT_INDEX[x].is_limitbreak), uncaps = ids.filter(x => PT_INDEX[x].is_limitbreak);
    const firstUncap = ids.findIndex(x => PT_INDEX[x].is_limitbreak);
    const unusual = uncaps.length > 1 || (firstUncap >= 0 && ids.slice(firstUncap).some(x => !PT_INDEX[x].is_limitbreak));
    const info = { root, ids, normals, uncaps, unusual };
    for (const x of ids) byPart.set(x, info);
    if (!byPart.has(id)) byPart.set(id, info);
    if (!unusual) {
      maxTiers = Math.max(maxTiers, normals.length);
      for (const u of uncaps) { uncapMin = Math.min(uncapMin, minDisplayLevel(PT_INDEX[u])); uncapMax = Math.max(uncapMax, maxDisplayLevel(PT_INDEX[u])); }
    }
  }
  if (!(uncapMax >= uncapMin)) { uncapMin = 0; uncapMax = 0; }
  RT_CHAIN_CACHE = { ap: AP, byPart, maxTiers, uncapMin, uncapMax };
  return RT_CHAIN_CACHE;
}

// rtState(research): one pass over the research list: { top: Map ptid -> highest FINISHED raw level,
// analyzed: Set of ptids with an analyzed blueprint entry ('MAP') }. A part counts as analyzed only while it isn't developed.
function rtState(research) {
  const top = new Map(), map = new Set();
  for (const r of arr(research)) {
    if (!r) continue;
    if (r.research_type === 'FINISHED') { if (!(top.get(r.ptid) >= r.lvl)) top.set(r.ptid, r.lvl); }
    else if (r.research_type === 'MAP') map.add(r.ptid);
  }
  for (const id of top.keys()) map.delete(id);
  return { top, analyzed: map };
}
// rtKnownChain(st, info): a chain is known when any of its parts is developed or analyzed.
function rtKnownChain(st, info) { return info.ids.some(id => st.top.get(id) > 0 || st.analyzed.has(id)); }

// rtPickValid(): the picks with anything this masters.db no longer offers blanked out.
function rtPickValid() {
  const c = rtChains();
  if (RT_PICK.tier && RT_PICK.tier !== 'U' && !(Number(RT_PICK.tier) >= 1 && Number(RT_PICK.tier) <= c.maxTiers)) RT_PICK.tier = '';
  if (RT_PICK.tier === 'U' && !c.uncapMax) RT_PICK.tier = '';
  if (RT_PICK.uncap && !(Number(RT_PICK.uncap) >= c.uncapMin && Number(RT_PICK.uncap) <= c.uncapMax)) RT_PICK.uncap = '';
  return RT_PICK;
}
// rtTargetLabel(): "Tier 2" / "Uncap +12" for the current picks ('' when incomplete).
function rtTargetLabel() {
  const p = rtPickValid();
  if (p.tier === 'U') return p.uncap ? `Uncap +${p.uncap}` : '';
  return p.tier ? `Tier ${p.tier}` : '';
}

// rtPlan(research, shown, tier, uncapLvl): what the button would do for the parts shown.
// PS-only parts follow the Research tab's "Include PS-only" box (RESEARCH_FORM.includePs), as Max all does.
//   tier: 1..n, or 'U' for Uncap (uncapLvl = the in-game +N for Uncap parts).
// Returns { changes: [{ptid, from, to, analyzed, uncap}], already: [ptid], skipped: [{ptid, why}], unusual: [root],
//           counts: { developed, raised, uncap, already, skipped, unusual } }.
// from / to are raw levels (from 0 = not developed). Nothing is changed.
function rtPlan(research, shown, tier, uncapLvl) {
  const c = rtChains(), st = rtState(research);
  const targets = new Map(); // ptid -> raw target
  const already = new Set(), skipped = new Map(), unusual = new Set();
  const allowed = isResearchBulkAllowed;
  const whyNot = id => isPsOnlyPart(id) && !RESEARCH_FORM.includePs ? 'PS-only' : 'no blueprint';
  const want = (id, raw) => { if (!targets.has(id) || targets.get(id) < raw) targets.set(id, raw); };
  for (const p of shown) {
    const info = c.byPart.get(p.id);
    if (!info || !rtKnownChain(st, info)) continue;
    if (info.unusual) { unusual.add(info.root); continue; }
    if (!isResearchBulkAllowed(p.id)) { skipped.set(p.id, whyNot(p.id)); continue; }
    const isUnc = info.uncaps.includes(p.id);
    let upTo; // normal parts to max (index, inclusive)
    if (tier === 'U') upTo = isUnc ? info.normals.length - 1 : info.normals.indexOf(p.id);
    else {
      if (isUnc) continue;
      const pos = info.normals.indexOf(p.id);
      if (pos + 1 > Number(tier)) continue;
      upTo = pos;
    }
    for (let i = 0; i <= upTo; i++) {
      const id = info.normals[i];
      if (!allowed(id)) { if (id === p.id || !skipped.has(id)) skipped.set(id, whyNot(id)); continue; }
      want(id, maxPartLevel(PT_INDEX[id]) || 1);
    }
    if (isUnc) want(p.id, rawFromDisplay(PT_INDEX[p.id], uncapLvl));
  }
  const changes = [];
  for (const [ id, raw ] of targets) {
    const from = st.top.get(id) || 0;
    if (from >= raw) { already.add(id); continue; }
    changes.push({ ptid: id, from, to: raw, analyzed: from === 0 && st.analyzed.has(id), uncap: !!PT_INDEX[id].is_limitbreak });
  }
  for (const id of targets.keys()) skipped.delete(id);
  const counts = {
    developed: changes.filter(x => x.analyzed).length,
    raised: changes.filter(x => !x.analyzed && !x.uncap).length,
    uncap: changes.filter(x => x.uncap).length,
    already: already.size, skipped: skipped.size, unusual: unusual.size
  };
  return { changes, already: [ ...already ], skipped: [ ...skipped ].map(([ ptid, why ]) => ({ ptid, why })), unusual: [ ...unusual ], counts };
}

// rtApplyChanges(research, changes): writes each change as the game's FINISHED ladder (replacing the part's entries,
// analyzed blueprint included), then rebuilds the next-step markers. Mutates research in place.
function rtApplyChanges(research, changes) {
  for (const ch of changes) {
    for (let i = research.length - 1; i >= 0; i--) if (research[i].ptid === ch.ptid) research.splice(i, 1);
    for (let l = 1; l <= ch.to; l++) research.push(researchEntry(ch.ptid, l, l === ch.to));
  }
  normalizeResearchMarkers(research);
}

// rtSideEffects(research, changes): dry run on a copy: Funshot change per type, Armor Skins newly unlocked, and how
// much "Research done" (finished levels) and the developed-parts count would go up. Nothing in the save changes.
function rtSideEffects(research, changes) {
  const copy = JSON.parse(JSON.stringify(research));
  rtApplyChanges(copy, changes);
  const real = SAVE.user_research;
  let stampsBefore, stampsAfter, countsBefore, countsAfter;
  try {
    stampsBefore = stampTotalsNow(); countsBefore = researchCountsNow();
    SAVE.user_research = copy;
    stampsAfter = stampTotalsNow(); countsAfter = researchCountsNow();
  } finally { SAVE.user_research = real; }
  const funshots = [];
  if (stampsBefore && stampsAfter) for (const t of RESEARCH_STAMP_TYPES) {
    const d = Math.round(((stampsAfter[t] || 0) - (stampsBefore[t] || 0)) * 10) / 10;
    if (d) funshots.push([ t, d ]);
  }
  const skinsBefore = armorSkinsUnlocked(research), skinsAfter = armorSkinsUnlocked(copy);
  const base = SAVE.playlog && SAVE.playlog[0] && SAVE.playlog[0].base;
  return {
    funshots,
    skins: [ ...skinsAfter ].filter(id => !skinsBefore.has(id)).length,
    done: base && ('total_research_cnt' in base) ? countsAfter.levels - countsBefore.levels : null
  };
}

// rtFingerprint(): what Undo would overwrite: research, Funshots, the two research counters and quest progress.
function rtFingerprint() {
  const base = SAVE.playlog && SAVE.playlog[0] && SAVE.playlog[0].base;
  const q = questData();
  return JSON.stringify([ SAVE.user_research, SAVE.soul && SAVE.soul.researchstamp, base ? [ base.total_research_cnt, base.shop_enable_equip_kind ] : null, q ? q.ord.map(o => o.prgnow) : null ]);
}
// rtUndoReady(): the undo snapshot still applies (same save, nothing in it changed since Confirm).
function rtUndoReady() {
  if (!RT_UNDO) return false;
  if (RT_UNDO.root !== RAW_SAV_ROOT || RT_UNDO.save !== SAVE || RT_UNDO.after !== rtFingerprint()) { RT_UNDO = null; return false; }
  return true;
}

// rtRowHtml(): the row's controls for the current picks.
function rtRowHtml() {
  const c = rtChains(), p = rtPickValid();
  const tiers = Array.from({ length: c.maxTiers }, (_, i) => i + 1);
  const unc = c.uncapMax ? Array.from({ length: c.uncapMax - c.uncapMin + 1 }, (_, i) => c.uncapMin + i) : [];
  const tip = "Levels only research you already know: blueprints you've developed or analyzed. Unknown and unrevealed blueprints are never added (Max all, by contrast, researches everything shown). Tier = how far along the upgrade chain a part is (Jungle Machete is Tier 1, Jungle Machete E Tier 2, Battle Machete Tier 3, Battle Machete E Tier 4, then Uncap). Every tier reached goes to its max (+4); Uncap goes to the level you pick. Works on the list shown: earlier tiers of a shown part are maxed, tiers the filter hides are left alone.";
  return `<label for="rt-tier">Tier:</label>
      <select id="rt-tier" class="rtSel" title="${escapeHtml(tip)}"><option value="">Pick a tier</option>${tiers.map(n => `<option value="${n}" ${String(n) === p.tier ? 'selected' : ''}>Tier ${n}</option>`).join('')}${unc.length ? `<option value="U" ${p.tier === 'U' ? 'selected' : ''}>Uncap</option>` : ''}</select>
      <select id="rt-uncap" class="rtSel" style="display:${p.tier === 'U' ? '' : 'none'};" title="Upgrade level for Uncap parts"><option value="">Uncap level</option>${unc.map(n => `<option value="${n}" ${String(n) === p.uncap ? 'selected' : ''}>+${n}</option>`).join('')}</select>
      <span id="rt-go-wrap"><button class="subtle" id="rt-go" title="${escapeHtml(tip)}">Level known research</button></span>
      <button class="subtle" id="rt-undo" style="display:none;">Undo level up</button>
      <span id="rt-why" class="rtWhy"></span>`;
}

// rtPreviewHtml(plan, fx, slot, target, showDetails): the preview box (counts, side effects, details, Confirm / Cancel).
function rtPreviewHtml(plan, fx, slot, target, showDetails) {
  const n = plan.counts, name = id => escapeHtml((PT_INDEX[id] || {}).name || id), plus = (id, raw) => '+' + displayFromRaw(PT_INDEX[id], raw);
  const li = [];
  if (n.developed) li.push(`${n.developed} analyzed blueprint${n.developed === 1 ? '' : 's'} developed`);
  if (n.raised) li.push(`${n.raised} part${n.raised === 1 ? '' : 's'} raised to max`);
  if (n.uncap) li.push(`${n.uncap} Uncap part${n.uncap === 1 ? '' : 's'} set to +${escapeHtml(RT_PICK.uncap)}`);
  if (n.already) li.push(`${n.already} already at or past ${escapeHtml(target)}, left alone`);
  if (n.skipped) {
    const ps = plan.skipped.filter(s => s.why === 'PS-only').length, nb = n.skipped - ps;
    li.push(`${n.skipped} skipped (${ps && nb ? `${ps} PS-only, ${nb} no blueprint` : ps ? 'PS-only' : 'no blueprint'})`);
  }
  if (n.unusual) li.push(`${n.unusual} unusual chain${n.unusual === 1 ? '' : 's'} left alone (see details)`);
  const also = [];
  if (fx.funshots.length) also.push('Funshots ' + fx.funshots.map(([ t, d ]) => `${STAMP_LABELS[t]} ${d > 0 ? '+' : ''}${d.toFixed(1)}`).join(', '));
  if (fx.skins) also.push(`${fx.skins} Armor Skin${fx.skins === 1 ? '' : 's'} unlocked`);
  if (fx.done) also.push(`Research done +${fx.done}`);
  let details = '';
  if (showDetails) {
    // one block per chain in the game's upgrade-chain order, only the parts that change
    const byRoot = new Map();
    const c = rtChains();
    for (const ch of plan.changes) { const r = c.byPart.get(ch.ptid).root; (byRoot.get(r) || byRoot.set(r, []).get(r)).push(ch); }
    const roots = sortByChainOrder([ ...byRoot.keys() ].map(id => PT_INDEX[id])).map(p => p.id);
    const rows = roots.map(r => {
      const order = c.byPart.get(r).ids;
      const chs = byRoot.get(r).sort((a, b) => order.indexOf(a.ptid) - order.indexOf(b.ptid));
      return `<div class="chain">${name(r)}</div>${chs.map(ch => `<div class="listRow"><div class="name">${name(ch.ptid)}${ch.uncap ? ' (Uncap)' : ''}${ch.analyzed ? ' (analyzed)' : ''}</div><span class="to">${ch.from ? plus(ch.ptid, ch.from) + ' → ' : '→ '}${plus(ch.ptid, ch.to)}</span></div>`).join('')}`;
    }).join('');
    const grp = (label, ids) => ids.length ? `<div class="grp"><b>${label}:</b> ${ids.map(name).join(', ')}</div>` : '';
    details = `${rows ? `<div class="listBlock rtDetails">${rows}</div>` : ''}<div class="rtGroups">${grp(`Already at or past ${escapeHtml(target)}`, plan.already)}${grp('Skipped (PS-only)', plan.skipped.filter(s => s.why === 'PS-only').map(s => s.ptid))}${grp('Skipped (no blueprint)', plan.skipped.filter(s => s.why !== 'PS-only').map(s => s.ptid))}${grp('Unusual chains left alone (modded data)', plan.unusual)}</div>`;
  }
  return `<h3>Level known ${escapeHtml(slot)} research shown to ${escapeHtml(target)}:</h3>
    <ul>${li.map(x => `<li>${x}</li>`).join('')}</ul>
    ${also.length ? `<div class="also">Also: ${also.join(' · ')}</div>` : ''}
    <div class="acts"><button class="subtle" id="rt-det">${showDetails ? 'Hide details' : 'Show details'}</button><span class="sp"></span><button class="subtle confirm" id="rt-ok">Confirm</button><button class="subtle" id="rt-cancel">Cancel</button></div>
    ${details}`;
}

// wireResearchTiers(ctx): hooks the row into the Research tab. ctx = { research, rerender(), shown(), slot() } from
// wireBlueprints: research is the array the tab edits, rerender redraws the list, shown() lists the parts shown now,
// slot() names the open sub-tab. Returns refresh(), which wireBlueprints calls after every redraw.
function wireResearchTiers(ctx) {
  const row = document.getElementById('rt-row'), box = document.getElementById('rt-preview');
  if (!row || !box) return () => {};
  let showDetails = false;
  const plan = () => rtPlan(ctx.research, ctx.shown(), RT_PICK.tier, Number(RT_PICK.uncap));
  const key = () => JSON.stringify([ RT_PICK, ctx.slot(), ctx.shown().map(p => p.id), RESEARCH_FORM.includePs, ctx.research.length ]);
  function refresh() {
    row.innerHTML = rtRowHtml();
    const go = document.getElementById('rt-go'), why = document.getElementById('rt-why');
    const target = rtTargetLabel();
    let reason = '';
    if (!RT_PICK.tier) reason = 'Pick a tier first';
    else if (RT_PICK.tier === 'U' && !RT_PICK.uncap) reason = 'Pick an Uncap level';
    let p = null;
    if (!reason) {
      p = plan();
      if (!p.changes.length) reason = p.counts.already ? `Nothing to level: every known part shown is already at ${target}` : 'Nothing to level: no developed or analyzed research is shown';
    }
    go.disabled = !!reason;
    why.textContent = reason;
    if (reason) document.getElementById('rt-go-wrap').title = reason;
    const undo = document.getElementById('rt-undo');
    undo.style.display = rtUndoReady() ? '' : 'none';
    // an open preview only survives a redraw when nothing it was made from has changed
    if (RT_PREVIEW && (reason || RT_PREVIEW.key !== key())) RT_PREVIEW = null;
    if (RT_PREVIEW) { RT_PREVIEW.plan = p; drawPreview(); } else { box.style.display = 'none'; box.innerHTML = ''; }
    document.getElementById('rt-tier').addEventListener('change', e => { RT_PICK.tier = e.target.value; RT_PREVIEW = null; refresh(); });
    document.getElementById('rt-uncap').addEventListener('change', e => { RT_PICK.uncap = e.target.value; RT_PREVIEW = null; refresh(); });
    go.addEventListener('click', () => { if (go.disabled) return; showDetails = false; RT_PREVIEW = { key: key(), plan: plan() }; drawPreview(); });
    undo.addEventListener('click', doUndo);
  }
  function drawPreview() {
    const p = RT_PREVIEW.plan, target = rtTargetLabel();
    box.innerHTML = rtPreviewHtml(p, rtSideEffects(ctx.research, p.changes), ctx.slot(), target, showDetails);
    box.style.display = '';
    document.getElementById('rt-det').addEventListener('click', () => { showDetails = !showDetails; drawPreview(); });
    document.getElementById('rt-cancel').addEventListener('click', () => { RT_PREVIEW = null; refresh(); });
    document.getElementById('rt-ok').addEventListener('click', doConfirm);
  }
  function doConfirm() {
    if (!RT_PREVIEW) return;
    const p = plan(), target = rtTargetLabel(), slot = ctx.slot();
    RT_PREVIEW = null;
    if (!p.changes.length) { refresh(); return; }
    const base = SAVE.playlog && SAVE.playlog[0] && SAVE.playlog[0].base, q = questData();
    const snap = {
      root: RAW_SAV_ROOT, save: SAVE,
      research: JSON.parse(JSON.stringify(ctx.research)),
      hadStamp: !!SAVE.soul && 'researchstamp' in SAVE.soul,
      stamp: SAVE.soul && SAVE.soul.researchstamp !== undefined ? JSON.parse(JSON.stringify(SAVE.soul.researchstamp)) : undefined,
      stampMark: Object.assign({}, STAMP_MARK),
      counters: base ? [ 'total_research_cnt', 'shop_enable_equip_kind' ].map(k => [ k, k in base, base[k] ]) : [],
      quests: q ? q.ord.map(o => [ o, o.prgnow ]) : []
    };
    const before = stampTotalsNow(), doneBefore = researchCountsNow();
    rtApplyChanges(ctx.research, p.changes);
    adjustStampFromResearch(before);
    adjustResearchDone(doneBefore);
    rndCreditQuests();
    snap.after = rtFingerprint();
    RT_UNDO = snap;
    toast(`Leveled ${p.changes.length} known ${slot} research part${p.changes.length === 1 ? '' : 's'} to ${target}${p.counts.developed ? ` (${p.counts.developed} analyzed blueprint${p.counts.developed === 1 ? '' : 's'} developed)` : ''}. Undo is there until your next research edit.`);
    ctx.rerender();
  }
  function doUndo() {
    if (!rtUndoReady()) { refresh(); return; }
    const s = RT_UNDO;
    RT_UNDO = null;
    ctx.research.length = 0;
    for (const r of s.research) ctx.research.push(r);
    if (SAVE.soul) { if (s.hadStamp) SAVE.soul.researchstamp = s.stamp; else delete SAVE.soul.researchstamp; }
    STAMP_MARK = s.stampMark;
    const base = SAVE.playlog && SAVE.playlog[0] && SAVE.playlog[0].base;
    if (base) for (const [ k, had, v ] of s.counters) { if (had) base[k] = v; else delete base[k]; }
    for (const [ o, v ] of s.quests) o.prgnow = v;
    if (REFRESH_STAMP_GRID) REFRESH_STAMP_GRID();
    toast('Research put back as it was before the level up.');
    ctx.rerender();
  }
  return refresh;
}
