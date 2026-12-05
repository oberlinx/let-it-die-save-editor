// ==== Items > R&D Materials tab ====
// How many of each material is still needed to finish research, against what the account has, the next steps that can
// be done now or soon, spare materials and pinned parts. The sums are in 43-rnd-costs.js; the edits to the save
// (sending materials, researching) are the Reward Box send below and 45-rnd-actions.js. Pins (parts to make a shopping
// list for, ranked, also set from the Research tab) are kept in the browser, per account.

// UI state, kept across re-renders. ps null = follow the save's platform. open: materials with their part list shown.
// view: Next steps shows what is ready (0) or short by 1..view materials. sel: parts ticked there. pins keeps rank order.
const RND_UI = { root: null, scope: 'chains', uncap: true, unrevealed: true, ps: null, kind: '', maker: '', missingOnly: false, sort: 'missing', filter: '', open: new Set(), boxes: new Set(), pinQuery: '', pins: {}, pinKey: null, sendCap: 20, dest: 'reward', view: 0, nextQuery: '', nextSort: 'name', afford: false, showAll: false, sel: new Set(), spareScope: 'all', lastScope: null };
const RND_VIEWS = [ [ 0, 'Ready now' ], [ 2, 'Almost: short 1-2 materials' ], [ 5, 'Almost: short 1-5 materials' ], [ 10, 'Almost: short 1-10 materials' ] ];
const RND_NEXT_SORTS = [ [ 'name', 'Name' ], [ 'cheap', 'Cheapest SPLithium' ], [ 'dear', 'Most SPLithium' ], [ 'short', 'Fewest materials short' ] ];
const RND_SORTS = [ [ 'missing', 'Most missing' ], [ 'need', 'Most needed' ], [ 'name', 'Name' ], [ 'family', 'Material family' ] ];
// the most rows a list shows before it says how many more there are
const RND_LIST_MAX = 100;

function blockRnd() {
  return `<section class="block">
    <div class="block-head"><div><div class="eyebrow">Chokufunsha</div><h2>R&amp;D Materials</h2></div></div>
    <div class="block-body"><div id="rnd-root"></div></div>
  </section>`;
}
function wireRnd() { if (activeTab === 'materials') renderRnd(); }

// ---- pins ----
const rndPinKey = () => 'lid.rndPins.' + (RAW_SAV_MAIN_UID || (SAVE.soul && SAVE.soul.uid) || '');
function rndLoadPins() {
  if (RND_UI.pinKey === rndPinKey()) return;   // already loaded for this account
  RND_UI.pinKey = rndPinKey();
  let o = [];
  try { o = JSON.parse(window.localStorage.getItem(rndPinKey()) || '[]') || []; } catch (e) { /* storage blocked or bad: no pins */ }
  // a list of [ptid, level] in rank order; the first version kept a plain { ptid: level } object
  const list = Array.isArray(o) ? o.filter(Array.isArray) : typeof o === 'object' ? Object.entries(o) : [];
  RND_UI.pins = Object.fromEntries(list);
}
function rndSavePins() {
  try { window.localStorage.setItem(rndPinKey(), JSON.stringify(Object.entries(RND_UI.pins))); } catch (e) { /* storage blocked: pins last until reload */ }
}
function rndSetPin(ptid, raw) {
  if (raw) RND_UI.pins[ptid] = raw; else delete RND_UI.pins[ptid];
  rndSavePins();
}
// rndMovePin(): one place up (-1) or down (+1) the ranking.
function rndMovePin(ptid, by) {
  const list = Object.entries(RND_UI.pins), i = list.findIndex(x => x[0] === ptid), j = i + by;
  if (i < 0 || j < 0 || j >= list.length) return;
  [ list[i], list[j] ] = [ list[j], list[i] ];
  RND_UI.pins = Object.fromEntries(list);
  rndSavePins();
}

// The Research tab's Pin button: nothing for a maxed part (unless it is still pinned) or one R&D Materials can't count.
function rndResearchPin(ptid, maxed) {
  rndLoadPins();
  const on = ptid in RND_UI.pins;
  if (!on && (maxed || !rndPartAllowed(ptid, true))) return '';
  return `<button class="subtle" data-bp-pin="${ptid}" aria-pressed="${on}" title="${on ? 'Take this part off the R&amp;D Materials pinned list' : 'Pin to R&amp;D Materials: a shopping list up to its top level'}">${on ? 'Unpin' : 'Pin'}</button>`;
}
function wireResearchPins(redraw) {
  document.querySelectorAll('[data-bp-pin]').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.bpPin;
    rndSetPin(id, id in RND_UI.pins ? 0 : maxPartLevel(PT_INDEX[id]) || 1);
    redraw();
    toast(`${rndPartName(id)} ${id in RND_UI.pins ? 'pinned: see Shopping list on R&D Materials' : 'unpinned'}`);
  }));
}

// ---- small pieces ----
const rndNum = n => Number(n).toLocaleString('en-US');
const rndMatName = id => (ITEM_INDEX[id] || MSR_INDEX[id] || {}).name || id;
const rndPartName = ptid => (PT_INDEX[ptid] || {}).name || ptid;
const rndPs = () => RND_UI.ps == null ? isPsSave() : RND_UI.ps;
const rndOpts = () => {
  const pins = RND_UI.scope === 'pins';
  return { scope: RND_UI.scope, uncap: RND_UI.uncap, unrevealed: RND_UI.unrevealed, ps: rndPs(), kind: pins ? '' : RND_UI.kind, maker: pins ? '' : RND_UI.maker, pins: RND_UI.pins };
};
const rndMatList = (list, max) => list.slice(0, max || list.length).map(([ id, n ]) => `${n} ${escapeHtml(rndMatName(id))}`).join(', ') + (max && list.length > max ? ` and ${list.length - max} more` : '');
const rndSelect = (id, list, value, label) => `<label style="font-size:11.5px;">${label} <select id="${id}">${list.map(([ v, l ]) => `<option value="${v}" ${String(value) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
// "+n" a raw level shows as in game
const rndPlus = (ptid, raw) => '+' + displayFromRaw(PT_INDEX[ptid], raw);
function rndPartBadges(ptid, unrevealed) {
  const p = PT_INDEX[ptid];
  return `<span class="badge">${escapeHtml(partSlotLabel(p))}</span>${p.is_limitbreak ? ' <span class="badge lb">Uncap</span>' : ''}${isPsOnlyPart(ptid) ? ' <span class="badge">PS only</span>' : ''}${unrevealed ? ' <span class="badge">unrevealed blueprint</span>' : ''}`;
}
function rndPinButton(ptid) {
  const on = ptid in RND_UI.pins;
  return `<button class="subtle" data-rnd-pin="${ptid}" aria-pressed="${on}" title="${on ? 'Take this part off the Pinned parts list' : 'Add this part to the Pinned parts list, up to its top level'}">${on ? 'Unpin' : 'Pin'}</button>`;
}
function rndMore(n) { return n > RND_LIST_MAX ? `<div class="capNote" style="margin:6px 10px;">${rndNum(n - RND_LIST_MAX)} more not shown.</div>` : ''; }

// ---- the material table ----
function rndRows(totals, onHand) {
  const q = norm(RND_UI.filter);
  const rows = rndMaterialRows(totals, onHand);
  const by = {
    missing: (a, b) => b.missing - a.missing || b.need - a.need,
    need: (a, b) => b.need - a.need,
    name: (a, b) => a.name.localeCompare(b.name),
    family: (a, b) => a.id.localeCompare(b.id, 'en', { numeric: true })
  }[RND_UI.sort];
  return { all: rows, shown: rows.filter(r => (!RND_UI.missingOnly || r.missing) && (!q || norm(r.name).includes(q))).sort(by) };
}
function rndUsersHtml(m) {
  const plan = rndDestPlan([ m ])[0];
  const send = plan ? `<div class="rndSendRow"><button class="subtle" data-rnd-send="${m.id}">Send ${rndNum(plan.num)} to ${rndDestName()}</button></div>` : '';
  const users = m.users.slice().sort((a, b) => b.total - a.total || rndPartName(a.ptid).localeCompare(rndPartName(b.ptid)));
  return `${send}<div class="listBlock">${users.slice(0, RND_LIST_MAX).map(u => `<div class="listRow rndUse">
      <div class="name">${partIcon(u.ptid, 26)} ${escapeHtml(rndPartName(u.ptid))} ${rndPartBadges(u.ptid)}
        <div class="rndLevels">${u.levels.map(([ l, n ]) => `${rndPlus(u.ptid, l)}: ${n}`).join(' · ')}</div>
        <div class="rndLevels" title="SPLithium for these levels of the part, all materials together">${rndNum(u.spirit)} SPLithium</div></div>
      <b>${rndNum(u.total)}</b> ${rndPinButton(u.ptid)}
    </div>`).join('')}${rndMore(users.length)}</div>`;
}
function rndTableHtml(rows) {
  if (!rows.length) return '<div class="capNote" style="margin-top:0;">No materials match.</div>';
  return `<table class="stewTable rndTable"><thead><tr><th>Material</th><th class="num">Needed</th><th class="num rndOpt">Normal</th><th class="num rndOpt">Uncap</th><th class="num">Storage</th><th class="num" title="The Death Bag of the fighter being played">Bag</th><th class="num">Missing</th></tr></thead><tbody>${rows.map(r => {
    const open = RND_UI.open.has(r.id);
    const elsewhere = [ r.others ? `${rndNum(r.others)} in other fighters' bags` : '', r.reward ? `${rndNum(r.reward)} in the Reward Box` : '' ].filter(Boolean).join(', ');
    return `<tr><td><button class="rndMat" data-rnd-open="${r.id}" aria-expanded="${open}">${open ? '▾' : '▸'} ${anyIcon(r.id, 26)} ${escapeHtml(r.name)}</button>${elsewhere ? `<div class="rndElse">also ${elsewhere}</div>` : ''}</td>
      <td class="num">${rndNum(r.need)}</td><td class="num rndOpt">${r.normal ? rndNum(r.normal) : '·'}</td><td class="num rndOpt">${r.uncap ? rndNum(r.uncap) : '·'}</td>
      <td class="num">${rndNum(r.storage)}</td><td class="num">${rndNum(r.bag)}</td><td class="num ${r.missing ? 'rndShort' : 'rndOk'}">${r.missing ? rndNum(r.missing) : 'enough'}</td></tr>${open ? `<tr class="rndOpen"><td colspan="7">${rndUsersHtml(r)}</td></tr>` : ''}`;
  }).join('')}</tbody></table>`;
}

// ---- next steps: what can be researched now, or soon ----
// every next step, whatever the page's filters say: what the ticked ones are picked from
const rndAllNext = onHand => rndNextSteps(SAVE.user_research, { uncap: true, unrevealed: true, ps: true }, onHand);
function rndNextShown(steps) {
  const q = norm(RND_UI.nextQuery), tank = Number(SAVE.soul.spirit) || 0, view = RND_UI.view;
  const byName = (a, b) => rndPartName(a.ptid).localeCompare(rndPartName(b.ptid));
  const by = { name: byName, cheap: (a, b) => a.spirit - b.spirit || byName(a, b), dear: (a, b) => b.spirit - a.spirit || byName(a, b), short: (a, b) => a.shortUnits - b.shortUnits || byName(a, b) }[RND_UI.nextSort];
  return steps.filter(s => (view ? s.shortUnits > 0 && s.shortUnits <= view : !s.shortUnits) && (!RND_UI.afford || s.spirit <= tank) && (!q || norm(rndPartName(s.ptid)).includes(q))).sort(by);
}
const rndStepText = s => `${s.lvl <= 1 ? 'develop' : 'to ' + rndPlus(s.ptid, s.lvl)}: ${rndMatList(s.materials) || 'no materials'}`;
function rndSelectedHtml(onHand) {
  const all = rndAllNext(onHand);
  // a ticked part whose step is gone (researched or edited elsewhere) drops out
  for (const id of RND_UI.sel) if (!all.some(s => s.ptid === id)) RND_UI.sel.delete(id);
  if (!RND_UI.sel.size) return '<div class="capNote" style="margin:0 0 8px;">Tick steps to see whether your materials cover them all together.</div>';
  const c = rndResearchCheck([ ...RND_UI.sel ]), short = rndAllocate([ rndSum(c.steps) ], onHand)[0].short;
  return `<div class="warnNote rndSel"><b>${c.steps.length} step${c.steps.length === 1 ? '' : 's'} ticked</b> · ${rndNum(c.spirit)} SPLithium of ${rndNum(c.tank)} in the tank${c.spirit > c.tank ? ' <span class="badge lb">not enough</span>' : ''}
    <div class="rndLevels">Together: ${rndMatList(c.materials.map(m => [ m.id, m.num ])) || 'no materials'}</div>
    <div class="rndLevels">${short.length ? `<span class="rndShort">Short: ${rndMatList(short)}</span>` : '<span class="rndOk">All materials on hand.</span>'}</div>
    <div class="rndSendRow"><button class="subtle" id="rnd-sel-research" ${c.problem ? 'disabled' : ''}>Research the ticked steps</button> <button class="subtle" id="rnd-sel-clear">Untick all</button></div></div>`;
}
function rndNextListHtml(steps, onHand) {
  const shown = rndNextShown(steps), tank = Number(SAVE.soul.spirit) || 0;
  const limit = RND_UI.showAll ? shown.length : RND_LIST_MAX;
  const rows = shown.slice(0, limit).map(s => `<div class="listRow rndUse">
      <input type="checkbox" data-rnd-sel="${s.ptid}" ${RND_UI.sel.has(s.ptid) ? 'checked' : ''} aria-label="Tick ${escapeHtml(rndPartName(s.ptid))}">
      <div class="name">${partIcon(s.ptid, 26)} ${escapeHtml(rndPartName(s.ptid))} ${rndPartBadges(s.ptid)}
        <div class="rndLevels">${rndStepText(s)}</div>${s.shortUnits ? `<div class="rndLevels rndShort">short: ${rndMatList(s.short)}</div>` : ''}</div>
      <span title="SPLithium price">${rndNum(s.spirit)} SPL${s.spirit > tank ? ' <span class="badge lb">more than the tank holds</span>' : ''}</span>
      ${s.shortUnits ? '' : `<button class="subtle" data-rnd-research="${s.ptid}" ${s.spirit > tank || rndMidRun() ? 'disabled' : ''} title="Finish this step in your save, paying its materials and SPLithium">Research</button>`} ${rndPinButton(s.ptid)}
    </div>`).join('');
  const more = shown.length > limit ? `<button class="subtle" id="rnd-show-all" style="margin:6px 10px;">Show all ${rndNum(shown.length)}</button>` : '';
  const none = RND_UI.view ? 'No next step is that close.' : 'No next step has all its materials on hand.';
  return `${rndSelectedHtml(onHand)}<div class="capNote" style="margin:0 0 6px;">${rndNum(shown.length)} step${shown.length === 1 ? '' : 's'} shown</div>${shown.length ? `<div class="listBlock">${rows}${more}</div>` : `<div class="capNote" style="margin:0;">${none}</div>`}`;
}
function rndNextHtml(steps, onHand) {
  const ready = steps.filter(s => !s.shortUnits).length, near = steps.filter(s => s.shortUnits > 0 && s.shortUnits <= 5).length;
  return `<details class="subDetails" id="rnd-next"><summary>Next steps: ${rndNum(ready)} ready to research, ${rndNum(near)} short by 5 materials or fewer</summary><div class="subDetailsBody">
    <div class="capNote" style="margin-top:0;">The next step of each blueprint, following the Part and Maker filters. Each is checked on its own against your Storage Box and Death Bag; tick several to check them together. Research edits your save.</div>
    ${rndMidRun() ? `<div class="warnNote" style="margin:0 0 8px;">${RND_MID_RUN}</div>` : ''}
    <div class="toolbar">${rndSelect('rnd-view', RND_VIEWS, RND_UI.view, 'Show')}
      <input type="text" id="rnd-next-search" placeholder="Search parts..." value="${escapeHtml(RND_UI.nextQuery)}" aria-label="Search next steps" style="flex:1; max-width:220px;">
      ${rndSelect('rnd-next-sort', RND_NEXT_SORTS, RND_UI.nextSort, 'Sort')}
      <label style="display:flex; align-items:center; gap:4px; font-size:11.5px;" title="Only steps the SPLithium in your tank pays for"><input type="checkbox" id="rnd-afford" ${RND_UI.afford ? 'checked' : ''}> Affordable SPLithium</label></div>
    <div id="rnd-next-list">${rndNextListHtml(steps, onHand)}</div></div></details>`;
}

// ---- spare materials ----
function rndSpareHtml(onHand) {
  const rows = rndSpare(SAVE.user_research, RND_UI.spareScope, rndPs(), onHand);
  const units = rows.reduce((a, r) => a + r.spare, 0);
  return `<details class="subDetails" id="rnd-spare"><summary>Spare materials: ${rndNum(units)} beyond what research needs, in ${rndNum(rows.length)} kind${rows.length === 1 ? '' : 's'}</summary><div class="subDetailsBody">
    <div class="capNote" style="margin-top:0;">Held in your Storage Box and Death Bag beyond everything left to research, Uncap included. Only research is counted: quests may still ask for materials. Skill mushrooms are left out, since skills use them too.</div>
    <div class="toolbar">${rndSelect('rnd-spare-scope', [ [ 'all', 'Everything, found or not' ], [ 'chains', 'Known chains only' ] ], RND_UI.spareScope, 'Keep enough for')}</div>
    ${rows.length ? `<div class="listBlock">${rows.map(r => `<div class="listRow rndUse"><div class="name">${anyIcon(r.id, 26)} ${escapeHtml(r.name)}
        <div class="rndLevels">Storage ${rndNum(r.storage)}, bag ${rndNum(r.bag)} · research still needs ${rndNum(r.need)}</div></div><b>${rndNum(r.spare)} spare</b></div>`).join('')}</div>` : '<div class="capNote" style="margin:0;">Nothing spare.</div>'}</div></details>`;
}

// ---- pinned parts ----
function rndPinSearchHtml() {
  const q = norm(RND_UI.pinQuery);
  if (q.length < 2) return '';
  const ps = rndOpts().ps;
  const hits = Object.keys(PT_INDEX).filter(id => norm(rndPartName(id)).includes(q) && rndPartAllowed(id, ps)).sort((a, b) => rndPartName(a).localeCompare(rndPartName(b)));
  if (!hits.length) return '<div class="capNote" style="margin:0 0 8px;">No researchable part has that name.</div>';
  return `<div class="listBlock" style="margin-bottom:10px;">${hits.slice(0, 30).map(id => `<div class="listRow rndUse"><div class="name">${partIcon(id, 26)} ${escapeHtml(rndPartName(id))} ${rndPartBadges(id)} <span class="badge">to +${maxDisplayLevel(PT_INDEX[id])}</span></div>${rndPinButton(id)}</div>`).join('')}${hits.length > 30 ? `<div class="capNote" style="margin:6px 10px;">${hits.length - 30} more: type more of the name.</div>` : ''}</div>`;
}
function rndPinsHtml(onHand) {
  const plan = rndPinPlan(SAVE.user_research, RND_UI.pins, onHand);
  const state = rndState(SAVE.user_research), tank = Number(SAVE.soul.spirit) || 0;
  const list = plan.length ? `<div class="listBlock">${plan.map((x, i) => {
    const id = x.ptid, p = PT_INDEX[id], top = state.top.get(id) || 0, to = Math.min(RND_UI.pins[id], maxPartLevel(p) || 1);
    const earlier = rndChain(id).slice(0, rndChain(id).indexOf(id)).filter(b => (state.top.get(b) || 0) < (maxPartLevel(PT_INDEX[b]) || 1)).length;
    const status = !x.levels ? (top >= to ? 'done' : 'counted under the pins above')
      : x.shortUnits ? `<span class="rndShort">short ${rndNum(x.shortUnits)}: ${rndMatList(x.short, 4)}</span>` : '<span class="rndOk">all materials on hand</span>';
    return `<div class="listRow rndUse"><b>${i + 1}.</b><div class="name">${partIcon(id, 26)} ${escapeHtml(rndPartName(id))} ${rndPartBadges(id)}
        <div class="rndLevels">${top ? 'now ' + rndPlus(id, top) : 'not developed'}${earlier ? ` · includes maxing ${earlier} earlier part${earlier === 1 ? '' : 's'} in its chain` : ''}${x.levels ? ` · ${x.levels} level${x.levels === 1 ? '' : 's'}, ${rndNum(x.spirit)} SPLithium${x.spirit > tank ? ` (tank has ${rndNum(tank)})` : ''}` : ''}</div>
        <div class="rndLevels">${status}</div></div>
      <span class="rndPinCtl"><button class="subtle" data-rnd-move="${id}" data-by="-1" ${i ? '' : 'disabled'} aria-label="Move ${escapeHtml(rndPartName(id))} up" title="Rank higher">▲</button>
      <button class="subtle" data-rnd-move="${id}" data-by="1" ${i < plan.length - 1 ? '' : 'disabled'} aria-label="Move ${escapeHtml(rndPartName(id))} down" title="Rank lower">▼</button>
      <label>up to +<input type="number" data-rnd-target="${id}" min="${Math.max(minDisplayLevel(p), 0)}" max="${maxDisplayLevel(p)}" value="${displayFromRaw(p, to)}" style="width:60px;" aria-label="Target level for ${escapeHtml(rndPartName(id))}"></label> ${rndPinButton(id)}</span></div>`;
  }).join('')}</div>` : '<div class="capNote" style="margin:0;">Nothing pinned yet. Search below, or use the Pin buttons elsewhere on this tab or on Research.</div>';
  return `<details class="subDetails" id="rnd-pins" ${RND_UI.scope === 'pins' ? 'open' : ''}><summary>Pinned parts: ${plan.length}</summary><div class="subDetailsBody">
    <div class="capNote" style="margin-top:0;">A shopping list for just the parts you pick, most wanted first: what you have goes to the top pin, then the next. The Shopping list button at the top shows their materials together. Pins are kept in this browser, not in the save.</div>
    <input type="text" id="rnd-pin-search" placeholder="Search a part to pin..." value="${escapeHtml(RND_UI.pinQuery)}" aria-label="Search a part to pin" style="width:100%; max-width:360px; margin-bottom:8px;">
    <div id="rnd-pin-hits">${rndPinSearchHtml()}</div>${list}
    ${plan.length ? '<button class="subtle" id="rnd-pin-clear" style="margin-top:8px;">Unpin all</button>' : ''}</div></details>`;
}

// the button above the filters: it switches the tab to the pinned parts' materials, and back
function rndShopButton() {
  if (RND_UI.scope === 'pins') return `<button class="action" id="rnd-shop" aria-pressed="true">Close shopping list</button>`;
  const n = Object.keys(RND_UI.pins).filter(id => PT_INDEX[id]).length;
  return `<button class="action" id="rnd-shop" aria-pressed="false" title="The materials for your pinned parts, most wanted first">Shopping list: ${n ? `${n} part${n === 1 ? '' : 's'} pinned` : 'pin parts'}</button>`;
}
function rndToggleShop() {
  const open = RND_UI.scope !== 'pins';
  if (open) { RND_UI.lastScope = RND_UI.scope; RND_UI.scope = 'pins'; RND_UI.boxes.add('rnd-pins'); }
  else { RND_UI.scope = RND_UI.lastScope || 'chains'; RND_UI.boxes.delete('rnd-pins'); }
  renderRnd();
  const button = document.getElementById('rnd-shop'), search = document.getElementById('rnd-pin-search');
  // with nothing pinned yet, the next thing to do is search for a part
  if (open && search && !Object.keys(RND_UI.pins).length) search.focus({ preventScroll: true });
  else if (button) button.focus({ preventScroll: true });
}

// ---- send missing materials to the Reward Box or Storage Box (edits the save) ----
const rndBoxLimit = () => constIntOf('PRESENT_BOX_LIMIT', 50) || 50;
const rndFreeSlots = () => arr(SAVE.cl && SAVE.cl.slots).filter(s => [ s.eptid, s.emsrid, s.ebstid, s.eitemid ].every(v => !v || v === '-1')).length;
// rndAddPresents(): one Reward Box entry per material of a rndSendPlan(), shaped like the Rewards tab's. Returns how many.
function rndAddPresents(plan) {
  const now = Math.floor(Date.now() / 1e3);
  for (const p of plan) SAVE.presents.push({
    pid: presentUuid(), from: 'LOGIN', type: MSR_INDEX[p.id] ? 'MUSHROOM' : boxGameType('ITEM', p.id), created: now,
    num: p.num, fromval: '', kind: '', val0: p.id, val1: '0', val2: '0', val3: '0', val4: '0'
  });
  return plan.length;
}
function rndSendSummary(plan) {
  const units = plan.reduce((a, p) => a + p.num, 0), after = SAVE.presents.length + plan.length;
  return { units, after, free: rndFreeSlots(), blocks: after > rndBoxLimit() };
}
const rndDestName = () => RND_UI.dest === 'storage' ? 'Storage Box' : 'Reward Box';
// what the Send buttons would send to the chosen place
function rndDestPlan(rows) {
  const plan = rndSendPlan(rows, RND_UI.sendCap);
  return RND_UI.dest === 'storage' ? rndFitPlan(plan, rndFreeSlots()) : plan;
}
function rndSend(rows) {
  const plan = rndDestPlan(rows), store = RND_UI.dest === 'storage';
  if (!plan.length) { toast(store && !rndFreeSlots() ? 'The Storage Box is full' : 'Nothing to send: nothing shown is missing beyond what is already in the Reward Box', true); return; }
  const s = rndSendSummary(plan), n = `${rndNum(s.units)} item${s.units === 1 ? '' : 's'}`;
  let question;
  if (store) {
    const wanted = rndSendPlan(rows, RND_UI.sendCap).reduce((a, p) => a + p.num, 0);
    question = `Put ${n} straight into the Storage Box (${rndNum(s.free)} free slots)?${wanted > s.units ? `\n\nOnly ${rndNum(s.units)} of ${rndNum(wanted)} fit.` : ''}`;
  } else {
    const warn = [
      s.blocks ? `The Reward Box will hold ${s.after} entries. With more than ${rndBoxLimit()} the game blocks leaving the Waiting Room until you claim down to ${rndBoxLimit()}.` : '',
      s.units > s.free ? `You have ${rndNum(s.free)} free Storage Box slots for ${n}, so they can't all be stored at once.` : ''
    ].filter(Boolean);
    question = `Send ${n} to the Reward Box as ${plan.length} entr${plan.length === 1 ? 'y' : 'ies'}?${warn.length ? '\n\n' + warn.join('\n\n') : ''}`;
  }
  if (!confirm(question)) return;
  if (store) rndAddToStorage(plan); else rndAddPresents(plan);
  renderAll();
  toast(`${store ? 'Put' : 'Sent'} ${n} ${store ? 'into the Storage Box' : 'to the Reward Box'}. Download the save to keep them.`);
}
function rndSendHtml(shown) {
  const plan = rndDestPlan(shown), s = rndSendSummary(plan), n = `${rndNum(s.units)} item${s.units === 1 ? '' : 's'}`;
  const text = !plan.length ? (RND_UI.dest === 'storage' && !s.free ? 'The Storage Box is full.' : 'Nothing to send for the materials shown.')
    : RND_UI.dest === 'storage' ? `${n} into ${rndNum(s.free)} free Storage Box slots`
      : `${n} as ${plan.length} Reward Box entr${plan.length === 1 ? 'y' : 'ies'} (the box would hold ${s.after}; ${rndNum(s.free)} free Storage Box slots)${s.blocks ? ` <span class="badge lb">more than ${rndBoxLimit()} entries blocks leaving the Waiting Room</span>` : ''}`;
  return `<button class="subtle" id="rnd-send" ${plan.length ? '' : 'disabled'}>Send missing to ${rndDestName()}</button><span class="capNote" style="margin:0;">${text}</span>`;
}
function rndSendBoxHtml(shown) {
  return `<details class="subDetails" id="rnd-sendbox"><summary>Send missing materials (edits your save)</summary><div class="subDetailsBody">
    <div class="capNote" style="margin-top:0;">Sends the materials shown in the table below, so narrow it with Count and the filters: what is missing, less what already waits in the Reward Box, up to the number here. In the Reward Box each material is one entry. In the Storage Box each unit takes a slot, filled in the table's order until the box is full. Keep a backup of your save.</div>
    <div class="toolbar" style="margin-bottom:0;">${rndSelect('rnd-dest', [ [ 'reward', 'Reward Box' ], [ 'storage', 'Storage Box' ] ], RND_UI.dest, 'To')}<label style="font-size:11.5px;">At most <input type="number" id="rnd-cap" min="1" max="${RB_NUM_MAX}" value="${RND_UI.sendCap}" style="width:80px;"> of each</label><span id="rnd-sendline" style="display:contents;">${rndSendHtml(shown)}</span></div></div></details>`;
}

// ---- research from this tab (edits the save) ----
function rndDoResearch(ids) {
  const c = rndResearchCheck(ids);
  if (c.problem) { toast(c.problem, true); return; }
  const n = c.steps.length;
  const parts = c.steps.slice(0, 10).map(s => `${rndPartName(s.ptid)}: ${s.lvl <= 1 ? 'develop' : 'to ' + rndPlus(s.ptid, s.lvl)}`).join('\n') + (n > 10 ? `\nand ${n - 10} more` : '');
  const uses = c.materials.map(m => `${m.num} ${rndMatName(m.id)}${m.bag ? ` (${m.bag} from the Death Bag)` : ''}`).join(', ');
  if (!confirm(`Research ${n} step${n === 1 ? '' : 's'}?\n\n${parts}\n\nUses: ${uses || 'no materials'}\nSPLithium: ${rndNum(c.spirit)} of ${rndNum(c.tank)}\n\nResearching from the editor hasn't been tried in game yet, so keep a backup of your save.`)) return;
  const done = rndResearch(ids);
  for (const id of ids) RND_UI.sel.delete(id);
  renderAll();
  const quests = arr(done.quests).map(q => ` Quest "${questName(q.qid)}": ${q.to} of ${q.max}.`).join('');
  toast(`Researched ${n} step${n === 1 ? '' : 's'}.${quests} Download the save to keep ${n === 1 ? 'it' : 'them'}.`);
}

// ---- CSV ----
function rndCsvName(what) {
  const t = new Date(), p = n => String(n).padStart(2, '0');
  return `${what}_${String((SAVE.user && SAVE.user.nm) || 'save').replace(/[^\w-]+/g, '_')}_${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}_${p(t.getHours())}${p(t.getMinutes())}.csv`;
}
function rndDownloadCsv() {
  const opt = rndOpts();
  const scope = RND_SCOPES.find(x => x[0] === opt.scope)[1];
  triggerDownload(rndCsv(rndParts(SAVE.user_research, opt), rndOnHand(), scope), rndCsvName('rnd_materials'), 'text/csv;charset=utf-8');
}
// the pinned parts' materials, whatever the tab is showing
function rndDownloadShopCsv() {
  triggerDownload(rndShopCsv(SAVE.user_research, RND_UI.pins, rndOnHand()), rndCsvName('rnd_shopping_list'), 'text/csv;charset=utf-8');
}

// ---- render ----
function renderRnd() {
  const root = document.getElementById('rnd-root');
  if (!root) return;
  if (!AP || !arr(AP.partresearch).length || !SAVE || !SAVE.soul) { root.innerHTML = '<div class="capNote" style="margin-top:0;">Load masters.db and a save first.</div>'; return; }
  if (RND_UI.root !== RAW_SAV_ROOT) { Object.assign(RND_UI, { root: RAW_SAV_ROOT, ps: null, open: new Set(), boxes: new Set(), sel: new Set(), pinQuery: '', nextQuery: '', showAll: false }); }
  rndLoadPins();
  const pageY = window.scrollY;
  const opt = rndOpts(), onHand = rndOnHand();
  const totals = rndTotals(rndParts(SAVE.user_research, opt));
  const rows = rndRows(totals, onHand);
  const missing = rows.all.reduce((a, r) => a + r.missing, 0), short = rows.all.filter(r => r.missing).length;
  const played = rndPlayedFighter();
  const pins = opt.scope === 'pins';
  const check = (id, on, label, title, disabled) => `<label style="display:flex; align-items:center; gap:4px; font-size:11.5px;" title="${title}"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} ${disabled ? 'disabled' : ''}> ${label}</label>`;
  root.innerHTML = `
    <div class="capNote" style="margin-top:0;">What it takes to finish research, worked out with the game's own formulas (docs/rnd-costs.md). Only sending materials and Research change your save.</div>
    <div class="toolbar">
      ${rndShopButton()}
      <button class="subtle" id="rnd-shop-csv" title="A CSV of just the materials your pinned parts need, with what you have and what is missing" ${rndParts(SAVE.user_research, { scope: 'pins', pins: RND_UI.pins }).length ? '' : 'disabled'}>Export shopping list</button>
      <label style="font-size:11.5px;">Count <select id="rnd-scope">${RND_SCOPES.map(([ v, l ]) => `<option value="${v}" ${opt.scope === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      ${rndSelect('rnd-kind', [ [ '', 'All' ] ].concat(RND_KINDS.map(k => [ k, k ])), opt.kind, 'Part')}
      ${rndSelect('rnd-maker', [ [ '', 'All' ] ].concat(RND_MAKERS), opt.maker, 'Maker')}
      ${check('rnd-uncap', opt.uncap, 'Include Uncap', 'Uncap parts have 20 levels each', pins)}
      ${check('rnd-unrevealed', opt.unrevealed, 'Include unrevealed blueprints', 'Blueprints picked up but not analysed yet', pins)}
      ${check('rnd-ps', opt.ps, `Include PS-only ${psLabelNote()}`, 'PlayStation-only blueprints', pins)}
    </div>
    <div class="capNote" style="margin-top:0;">${{ next: 'Only the step the R&amp;D screen offers now for each blueprint you have.', known: 'Every level left on each part you have a research entry for.', chains: 'Every level left on your parts and the later tiers of their upgrade chains.', all: 'Every level left on every researchable part, including blueprints you have not found.', pins: 'Your pinned parts up to the level you chose, with any earlier tiers they need.' }[opt.scope]}</div>
    <div class="fsumLine"><b>${rndNum(totals.parts)}</b> part${totals.parts === 1 ? '' : 's'}, <b>${rndNum(totals.levels)}</b> level${totals.levels === 1 ? '' : 's'} left · <b>${rndNum(totals.units)}</b> materials needed, <b>${rndNum(missing)}</b> missing across <b>${short}</b> kind${short === 1 ? '' : 's'} · <b>${rndNum(totals.spirit)}</b> SPLithium</div>
    ${pins ? rndPinsHtml(onHand) : ''}
    ${rndNextHtml(rndNextSteps(SAVE.user_research, opt, onHand), onHand)}
    ${pins ? '' : rndPinsHtml(onHand)}
    ${rndSpareHtml(onHand)}
    ${rndSendBoxHtml(rows.shown)}
    <div class="toolbar">
      <input type="text" id="rnd-filter" placeholder="Filter materials..." value="${escapeHtml(RND_UI.filter)}" aria-label="Filter materials" style="flex:1; max-width:280px;">
      <label style="font-size:11.5px;">Sort <select id="rnd-sort">${RND_SORTS.map(([ v, l ]) => `<option value="${v}" ${RND_UI.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      ${check('rnd-missing', RND_UI.missingOnly, 'Missing only', 'Hide materials you already have enough of')}
      <button class="subtle" id="rnd-csv" title="Every material for the chosen Count, Part and Maker (the name filter is ignored), then each part level's SPLithium and who needs what" ${rows.all.length ? '' : 'disabled'}>Export to CSV</button>
      <div class="count" id="rnd-count">${rows.shown.length} shown / ${rows.all.length} materials</div>
    </div>
    <div id="rnd-table">${rows.all.length ? rndTableHtml(rows.shown) : `<div class="capNote" style="margin-top:0;">${pins && !Object.keys(RND_UI.pins).length ? 'Pin some parts above to see their materials.' : 'Nothing left to research here.'}</div>`}</div>
    <div class="capNote">On hand is what the R&amp;D screen counts: the Storage Box and the Death Bag of the fighter being played${played ? ` (${escapeHtml(played.name || '')})` : ''}.</div>`;
  // which sections are open is kept across rebuilds (a send rebuilds the whole page)
  for (const d of root.querySelectorAll('details')) {
    if (RND_UI.boxes.has(d.id)) d.open = true;
    d.addEventListener('toggle', () => { if (d.open) RND_UI.boxes.add(d.id); else RND_UI.boxes.delete(d.id); });
  }
  if (pins) for (const id of [ 'rnd-kind', 'rnd-maker' ]) { const el = root.querySelector('#' + id); if (el) el.disabled = true; }
  window.scrollTo(0, pageY);
  wireRndControls(root, rows);
}

function wireRndControls(root, rows) {
  const on = (sel, ev, fn) => root.querySelectorAll(sel).forEach(el => el.addEventListener(ev, () => fn(el)));
  on('#rnd-shop', 'click', rndToggleShop);
  on('#rnd-shop-csv', 'click', rndDownloadShopCsv);
  on('#rnd-scope', 'change', el => {
    if (el.value === 'pins' && RND_UI.scope !== 'pins') RND_UI.lastScope = RND_UI.scope;
    RND_UI.scope = el.value;
    renderRnd();
  });
  on('#rnd-uncap', 'change', el => { RND_UI.uncap = el.checked; renderRnd(); });
  on('#rnd-unrevealed', 'change', el => { RND_UI.unrevealed = el.checked; renderRnd(); });
  on('#rnd-ps', 'change', el => { RND_UI.ps = el.checked; renderRnd(); });
  on('#rnd-kind', 'change', el => { RND_UI.kind = el.value; renderRnd(); });
  on('#rnd-maker', 'change', el => { RND_UI.maker = el.value; renderRnd(); });
  on('#rnd-view', 'change', el => { RND_UI.view = Number(el.value); RND_UI.showAll = false; renderRndNext(); });
  on('#rnd-next-sort', 'change', el => { RND_UI.nextSort = el.value; renderRndNext(); });
  on('#rnd-afford', 'change', el => { RND_UI.afford = el.checked; renderRndNext(); });
  on('#rnd-next-search', 'input', el => { RND_UI.nextQuery = el.value; renderRndNext(); });
  on('#rnd-spare-scope', 'change', el => { RND_UI.spareScope = el.value; renderRnd(); });
  on('#rnd-dest', 'change', el => { RND_UI.dest = el.value; renderRnd(); });
  on('[data-rnd-move]', 'click', el => {
    rndMovePin(el.dataset.rndMove, Number(el.dataset.by));
    renderRnd();
  });
  wireRndNext(document.getElementById('rnd-next-list'));
  on('#rnd-sort', 'change', el => { RND_UI.sort = el.value; renderRnd(); });
  on('#rnd-missing', 'change', el => { RND_UI.missingOnly = el.checked; renderRnd(); });
  // the two search boxes redraw only their own results, so they keep the focus
  on('#rnd-filter', 'input', el => {
    RND_UI.filter = el.value;
    renderRndTable();
  });
  on('#rnd-pin-search', 'input', el => {
    RND_UI.pinQuery = el.value;
    const box = document.getElementById('rnd-pin-hits');
    box.innerHTML = rndPinSearchHtml();
    wireRndPins(box);
  });
  on('#rnd-pin-clear', 'click', () => { for (const id of Object.keys(RND_UI.pins)) rndSetPin(id, 0); renderRnd(); });
  on('[data-rnd-target]', 'change', el => {
    const id = el.dataset.rndTarget;
    rndSetPin(id, rawFromDisplay(PT_INDEX[id], el.value));
    renderRnd();
  });
  on('#rnd-csv', 'click', rndDownloadCsv);
  on('#rnd-cap', 'change', el => { RND_UI.sendCap = Math.max(1, Math.min(RB_NUM_MAX, parseInt(el.value, 10) || 1)); el.value = RND_UI.sendCap; renderRndTable(); });
  wireRndSend(root);
  wireRndPins(root);
  wireRndOpen(root);
}
function wireRndNext(box) {
  if (!box) return;
  box.querySelectorAll('[data-rnd-sel]').forEach(el => el.addEventListener('change', () => {
    const id = el.dataset.rndSel;
    if (el.checked) RND_UI.sel.add(id); else RND_UI.sel.delete(id);
    renderRndNext();
    const again = document.querySelector(`[data-rnd-sel="${id}"]`);
    if (again) again.focus({ preventScroll: true });
  }));
  box.querySelectorAll('[data-rnd-research]').forEach(b => b.addEventListener('click', () => rndDoResearch([ b.dataset.rndResearch ])));
  const go = box.querySelector('#rnd-sel-research'), clear = box.querySelector('#rnd-sel-clear'), all = box.querySelector('#rnd-show-all');
  if (go) go.addEventListener('click', () => rndDoResearch([ ...RND_UI.sel ]));
  if (clear) clear.addEventListener('click', () => { RND_UI.sel.clear(); renderRndNext(); });
  if (all) all.addEventListener('click', () => { RND_UI.showAll = true; renderRndNext(); });
}
// only the list is redrawn, so the search box keeps the focus
function renderRndNext() {
  const box = document.getElementById('rnd-next-list');
  if (!box) return;
  const onHand = rndOnHand();
  box.innerHTML = rndNextListHtml(rndNextSteps(SAVE.user_research, rndOpts(), onHand), onHand);
  wireRndNext(box);
  wireRndPins(box);
}
function wireRndSend(root) {
  root.querySelectorAll('#rnd-send, [data-rnd-send]').forEach(b => b.addEventListener('click', () => {
    const rows = rndRows(rndTotals(rndParts(SAVE.user_research, rndOpts())), rndOnHand());
    rndSend(b.dataset.rndSend ? rows.all.filter(r => r.id === b.dataset.rndSend) : rows.shown);
  }));
}
function wireRndPins(root) {
  root.querySelectorAll('[data-rnd-pin]').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.rndPin;
    rndSetPin(id, id in RND_UI.pins ? 0 : maxPartLevel(PT_INDEX[id]) || 1);
    renderRnd();
  }));
}
function wireRndOpen(root) {
  root.querySelectorAll('[data-rnd-open]').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.rndOpen;
    if (!RND_UI.open.delete(id)) RND_UI.open.add(id);
    renderRndTable();
    const again = document.querySelector(`[data-rnd-open="${id}"]`);
    if (again) again.focus({ preventScroll: true });
  }));
}
function renderRndTable() {
  const rows = rndRows(rndTotals(rndParts(SAVE.user_research, rndOpts())), rndOnHand());
  const box = document.getElementById('rnd-table');
  if (!box || !rows.all.length) return;
  box.innerHTML = rndTableHtml(rows.shown);
  const line = document.getElementById('rnd-sendline');
  if (line) { line.innerHTML = rndSendHtml(rows.shown); wireRndSend(line); }
  document.getElementById('rnd-count').textContent = `${rows.shown.length} shown / ${rows.all.length} materials`;
  wireRndSend(box);
  wireRndPins(box);
  wireRndOpen(box);
}
