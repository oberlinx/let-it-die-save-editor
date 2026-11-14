// ==== Skill Decals tab ====
// (Superseded by the second blockSkillDecals definition below; function declarations later in the file win.)
function blockSkillDecals() {
  return `<section class="block">\n    <div class="block-head"><div><div class="eyebrow">Items</div><h2>Skill Decals</h2></div></div>\n    <div class="block-body">\n      <div class="toolbar"><input type="text" id="decal-filter" placeholder="Filter by name..." style="flex:1; max-width:280px; background:var(--bg); border:1px solid var(--panel-border); color:var(--text); padding:7px 8px; font-family:var(--mono);"><div class="count" id="decal-count"></div></div>\n      <div class="listBlock" id="decal-list" style="max-height:360px;"></div>\n    </div>\n  </section>`;
}

// The game itself stores counts up to at least 98 (seen in a real save), so
// the editor allows up to 99.
const DECAL_CAP = 99;

// Which decals the Decals tab and the fighter decal search offer. PlayStation-only decals
// (platform 1) are hidden unless "Include PS-only" is ticked, because PS-only content must not show up
// in PC saves by default. Ones the save already has stay
// listed (tagged) so they can be seen and cleared. Decals with unlock ____SERVICE_IN are
// normal: a genuine, unedited PSN save holds 11 of them with counts from 3 to 16.
// Decal list filter state: includePs shows PlayStation-only decals (platform 1). Kept at file level so the
// choice survives the tab being re-rendered.
// status: missing | owned | max | all. rar: ticked rarity chips (strings). cat / source: dropdown values ('' = any).
// sort: rarity | rarityLow | name | cat | book.
const DECAL_FORM_DEFAULT = { status: 'missing', rar: [], cat: '', source: '', sort: 'rarity' };
const DECAL_FORM = Object.assign({ includePs: false }, DECAL_FORM_DEFAULT, { rar: [] });
// Back to the opening view (what is missing, rarest first); called when a different save is loaded.
function resetDecalForm() { Object.assign(DECAL_FORM, DECAL_FORM_DEFAULT, { rar: [] }); }
// The game's own names for the categories (masters.db master_skill_category), in the game's order.
const DECAL_CAT_LABELS = { SKCTG_ASSIST: 'Quest support', SKCTG_RESOURCE: 'Resource accrual', SKCTG_CONDITION: 'Special strengthening', SKCTG_RESIST: 'Resistance', SKCTG_STATUS: 'Athleticism-related' };
const DECAL_CAT_ORDER = Object.keys(DECAL_CAT_LABELS);
function decalCatLabel(c) { return DECAL_CAT_LABELS[c] || 'Other'; }
function decalCatRank(c) { const i = DECAL_CAT_ORDER.indexOf(c); return i < 0 ? 99 : i; }
// The in-game decal book number: plain numbers (1 to 314) are the main book, and some decals carry a letter in
// front (L02, W05...) which groups them by series. master_skill.display_label holds exactly what the book shows.
function decalBookNo(s) { return String((s && s.display_label) || ''); }
function decalBookLetter(s) { const m = /^[A-Za-z]+/.exec(decalBookNo(s)); return m ? m[0].toUpperCase() : ''; }
// Source: 'collab' = a decal with a letter in its book number (B, G, K, L00, M, N, W...), 'purchase' = the two Ultimate
// Fighter decals (L01, L02), which are bought. Everything else (the plain numbers) only shows under "Any source".
const DECAL_PURCHASE_NOS = ['L01', 'L02'];
function decalSource(s) { const t = decalBookNo(s).toUpperCase(); return DECAL_PURCHASE_NOS.includes(t) ? 'purchase' : decalBookLetter(s) ? 'collab' : ''; }
// Sort key: main book first in number order, then each letter series in order.
function decalBookKey(s) { const t = decalBookNo(s), l = decalBookLetter(s), n = parseInt(t.slice(l.length), 10) || 0; return (l ? 1 + l.charCodeAt(0) : 0) * 10000 + n; }
function decalRarityOf(s) { const n = Number(s.rarity); return isNaN(n) ? 0 : n; }
// Decal name, with '(Premium)' when it is the premium version. Most names exist in both versions, so the
// suffix is what tells the two rows apart in the list.
function decalNameP(id) {
  const r = SKL_INDEX[id];
  if (!r) return id;
  return r.name + (Number(r.premium) ? ' (Premium)' : '');
}
// Decal icons: every icon is a cell in one embedded sprite sheet (the CSS .dicon rule), so they work offline.
// DECAL_ATLAS = { cell, cols, names } where names[i] is the icon in cell i (left to right, top to bottom).
const DECAL_ATLAS = JSON.parse(document.getElementById('decal-atlas-data').textContent);
const DECAL_ICON_AT = Object.fromEntries(DECAL_ATLAS.names.map((n, i) => [n, i]));
// decalIcon(): <span> showing a decal's icon at px size, or '' if it has none. A premium decal
// ("..._P") shares the icon of its normal version.
function decalIcon(id, px) {
  let i = DECAL_ICON_AT[id];
  if (i == null) i = DECAL_ICON_AT[String(id).replace(/_P$/, '')];
  if (i == null) return '';
  const c = DECAL_ATLAS.cols;
  return `<span class="dicon" style="width:${px}px; height:${px}px; background-size:${c * px}px auto; background-position:-${(i % c) * px}px -${Math.floor(i / c) * px}px;"></span>`;
}
// Item icons: materials, mushrooms, beasts, blueprints, currencies, weapons, armour and weapon types, in embedded sprite sheets
// (CSS classes .gicon.s-items / .s-weapons / .s-armor / .s-mastery), so they work offline.
// ICON_ATLAS = { cell: [w, h], sheets: { name: { cols, names, cell? } }, alias: { id: icon name } }; a sheet's own cell
// overrides the common one (the weapon-type icons used for mastery are square). names[i] is the icon in
// cell i (left to right, top to bottom) and alias maps a part with no icon of its own to the one it borrows.
const ICON_ATLAS = JSON.parse(document.getElementById('icon-atlas-data').textContent);
const ICON_AT = {};
for (const [ sheet, s ] of Object.entries(ICON_ATLAS.sheets)) s.names.forEach((n, i) => { ICON_AT[n] = [ sheet, i ]; });
// iconSpan(): <span> showing the named icon h pixels tall, or '' if no sheet has it.
function iconSpan(name, h) {
  const at = ICON_AT[name];
  if (!at) return '';
  const [ cw, ch ] = ICON_ATLAS.sheets[at[0]].cell || ICON_ATLAS.cell, c = ICON_ATLAS.sheets[at[0]].cols, w = Math.round(h * cw / ch);
  return `<span class="gicon s-${at[0]}" style="width:${w}px; height:${h}px; background-size:${c * w}px auto; background-position:-${(at[1] % c) * w}px -${Math.floor(at[1] / c) * h}px;"></span>`;
}
// partIcon(): icon of a weapon or armour piece (its own, or the one it borrows).
function partIcon(ptid, h) { return iconSpan(ICON_ATLAS.alias[ptid] || ptid, h); }
// itemIcon(): icon of a material or other item. An unrevealed blueprint (ITMP_...U) shows the game's unknown-blueprint
// icon for its rarity; a revealed one shows the piece it builds, or the plain blueprint icon if that piece has none.
function itemIcon(itemId, h) {
  const id = String(itemId);
  if (!id.startsWith('ITMP_')) return iconSpan(id, h);
  const rar = Math.min(3, Math.max(1, Number((ITEM_INDEX[id] || {}).rarity) || 1));
  if (id.endsWith('U')) return iconSpan('UN_RMAP_' + rar, h);
  return partIcon(id.replace(/^ITMP_/, 'PT_'), h) || iconSpan('RMAP_' + rar, h);
}
// msrIcon() / bstIcon(): icon of a mushroom or beast; cooked uses the grilled icon when there is one.
function msrIcon(msrid, cooked, h) { return (Number(cooked) ? iconSpan(msrid + '_R', h) : '') || iconSpan(msrid, h); }
function bstIcon(bstid, cooked, h) { return (Number(cooked) ? iconSpan(bstid + '_R', h) : '') || iconSpan(bstid, h); }
// currencyIcon(): icon for a reward that is a currency or pass and has no item id: Kill Coins, Death Metal (a MONEY reward
// whose id says MEDAL), SPLithium, Bloodnium, and the 1-day and 30-day Express passes. '' for any other type.
function currencyIcon(type, rwdid, h) {
  const t = String(type || '');
  const name = t === 'MONEY' ? (/MEDAL/.test(String(rwdid || '')) ? 'DMetal_1' : 'Money_1') : t === 'SPIRIT' ? 'Spirit_1' : t === 'BLOODNIUM' ? 'Blood_1' : t === '1VIP' ? 'VIPticket_1' : t === 'VIP' ? 'VIPticket_2' : '';
  return name ? iconSpan(name, h) : '';
}
// anyIcon(): icon for an id of unknown kind (part, item, mushroom, beast or decal), or ''.
function anyIcon(id, h) {
  if (PT_INDEX[id]) return partIcon(id, h);
  if (ITEM_INDEX[id]) return itemIcon(id, h);
  if (MSR_INDEX[id]) return msrIcon(id, 0, h);
  if (BST_INDEX[id]) return bstIcon(id, 0, h);
  if (SKL_INDEX[id]) return decalIcon(id, h);
  return '';
}
// 'PS-only' for PlayStation-only decals, else ''.
function decalOddTag(id) {
  const r = SKL_INDEX[id];
  if (!r) return '';
  if (Number(r.platform) === 1) return 'PS-only';
  return '';
}
// Whether a decal is listed: normal ones always, PS-only ones only when the checkbox is ticked.
function decalOffered(id) {
  return !decalOddTag(id) || DECAL_FORM.includePs;
}

// Section shell for the Skill Decals tab (this later definition replaces the simpler one above).
function blockSkillDecals() {
  const fld = 'background:var(--bg); border:1px solid var(--panel-border); color:var(--text); padding:7px 8px; font-family:var(--mono);';
  const catVals = [...new Set(Object.values(SKL_INDEX).map(s => s.skctg))].filter(Boolean).sort((a, b) => decalCatRank(a) - decalCatRank(b));
  const seg = [['missing', 'Missing'], ['owned', 'Owned'], ['max', 'At max'], ['all', 'All']];
  return `<section class="block">
    <div class="block-head"><div><div class="eyebrow">Items</div><h2>Skill Decals</h2></div></div>
    <div class="block-body">
      <div class="decalSummary" id="decal-summary"></div>
      <div class="toolbar decalBar">
        <div class="decalSeg" role="group" aria-label="Show">${seg.map(([v, l]) => `<button type="button" data-decal-status="${v}" class="${DECAL_FORM.status === v ? 'on' : ''}">${l}</button>`).join('')}</div>
        <input type="text" id="decal-filter" placeholder="Filter by name..." style="flex:1; min-width:160px; max-width:260px; ${fld}">
        <select id="decal-sort" title="Sort the list" style="${fld}">
          <option value="rarity">Rarest first</option><option value="rarityLow">Most common first</option><option value="name">A to Z</option><option value="cat">Category</option><option value="book">Book number</option>
        </select>
        <select id="decal-cat" title="Category" style="${fld}"><option value="">Any category</option>${catVals.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(decalCatLabel(c))}</option>`).join('')}</select>
        <select id="decal-source" title="Where the decal comes from" style="${fld}"><option value="">Any source</option><option value="collab">Collab</option><option value="purchase">Purchase</option></select>
      </div>
      <div class="stewHlBar decalRar" style="margin:0 0 10px;"><span class="lbl">Rarity:</span><span id="decal-rar-chips"></span>
        <button type="button" class="subtle" id="decal-rar-top" title="Tick r4 and r5">r4 and up</button>
        <button type="button" class="subtle" id="decal-rar-clear">Clear</button>
      </div>
      <div class="toolbar decalBar">
        <button class="subtle" id="decal-max-all">Max all (${DECAL_CAP})</button>
        <input type="number" id="decal-apply-val" min="0" max="${DECAL_CAP}" value="${DECAL_CAP}" style="width:64px; ${fld}">
        <button class="subtle" id="decal-apply-all" title="Sets every decal the list shows to this number">Apply to all shown</button>
        <label class="stewHlOnly" title="PlayStation-only decals only work in PC games that were modded to have them"><input type="checkbox" id="decal-ps" ${DECAL_FORM.includePs ? 'checked' : ''}> Include PS-only ${psLabelNote()}</label>
        <div class="count" id="decal-count"></div>
      </div>
      <div id="decal-odd"></div>
      <div class="listBlock" id="decal-list" style="max-height:360px;"></div>
    </div>
  </section>`;
}

// Wire the Decals tab: list, filter, per-decal count, Max, bulk apply, PS-only toggle. Edits go straight
// to SAVE.soul.psskls ({id, lvl, cnt, is_checked}); counts are clamped to 0..DECAL_CAP so a typo can't
// write a count above what the game is known to store.
function wireSkillDecals() {
  const soul = SAVE.soul;
  soul.psskls = arr(soul.psskls);
  // find an owned decal entry by id
  function entryFor(id) {
    return soul.psskls.find(s => s.id === id);
  }
  // set a decal's count (clamped), creating the entry if missing; returns the clamped value so the input
  // box can be rewritten with what was really stored
  function setCnt(id, v) {
    v = Math.min(Math.max(v, 0), DECAL_CAP);
    let e = entryFor(id);
    if (!e) {
      e = {
        id: id,
        lvl: 1,
        cnt: v,
        is_checked: 1
      };
      soul.psskls.push(e);
    } else {
      e.cnt = v;
    }
    return v;
  }
  let currentFilter = '';
  // re-render the visible list; keeps decals already owned even if otherwise hidden (PS-only)
  // What the list shows. Everything is worked out here so the list, the summary, the chip counts and
  // "Apply to all shown" always agree. Owned decals stay in the pool even when PS-only is unticked.
  const ownedNow = id => { const e = entryFor(id); return !!(e && e.cnt > 0); };
  const countOf = id => { const e = entryFor(id); return e ? Math.min(Math.max(e.cnt || 0, 0), DECAL_CAP) : 0; };
  const statusOk = c => DECAL_FORM.status === 'all' || (DECAL_FORM.status === 'missing' ? c === 0 : DECAL_FORM.status === 'owned' ? c > 0 : c >= DECAL_CAP);
  function decalPool() { return Object.values(SKL_INDEX).filter(s => decalOffered(s.id) || ownedNow(s.id)); }
  // withRarity=false leaves the rarity chips out, so each chip can show how many it would give
  function decalShown(filter, withRarity) {
    const rar = new Set(DECAL_FORM.rar.map(String));
    return decalPool().filter(s => (!filter || norm(s.name).includes(norm(filter))) && statusOk(countOf(s.id)) &&
      (!DECAL_FORM.cat || s.skctg === DECAL_FORM.cat) && (!DECAL_FORM.source || DECAL_FORM.source === decalSource(s)) &&
      (withRarity === false || !rar.size || rar.has(String(decalRarityOf(s)))));
  }
  const byName = (a, b) => a.name.localeCompare(b.name);
  const SORTERS = {
    rarity: (a, b) => decalRarityOf(b) - decalRarityOf(a) || byName(a, b),
    rarityLow: (a, b) => decalRarityOf(a) - decalRarityOf(b) || byName(a, b),
    name: byName,
    cat: (a, b) => decalCatRank(a.skctg) - decalCatRank(b.skctg) || decalRarityOf(b) - decalRarityOf(a) || byName(a, b),
    book: (a, b) => decalBookKey(a) - decalBookKey(b) || byName(a, b)
  };
  // The line above the list: what is missing, by rarity. Independent of the other filters on purpose, so it
  // always answers "what don't I have".
  function renderDecalSummary() {
    const el = document.getElementById('decal-summary');
    if (!el) return;
    const pool = decalPool(), miss = pool.filter(s => countOf(s.id) === 0), by = {};
    for (const s of miss) { const k = decalRarityOf(s); by[k] = (by[k] || 0) + 1; }
    const keys = Object.keys(by).sort((a, b) => Number(b) - Number(a));
    const left = Object.values(SKL_INDEX).filter(s => !decalOffered(s.id) && !ownedNow(s.id)).length;
    el.innerHTML = miss.length
      ? `<b>${miss.length}</b> of ${pool.length} decals missing${keys.length ? ': ' + keys.map(k => `${by[k]} at r${k}`).join(' · ') : ''}`
      : `<b>You have every decal in this list.</b>`;
    if (left) el.innerHTML += `<span class="note"> ${left} PS-only decal${left === 1 ? '' : 's'} left out${isPsSave() ? '' : ' (a PC game does not have them)'}.</span>`;
  }
  function renderRarityChips() {
    const el = document.getElementById('decal-rar-chips');
    if (!el) return;
    const base = decalShown(currentFilter, false), n = {};
    for (const s of base) { const k = decalRarityOf(s); n[k] = (n[k] || 0) + 1; }
    const on = new Set(DECAL_FORM.rar.map(String));
    el.innerHTML = [5, 4, 3, 2, 1].map(k => `<button type="button" class="stewHlChip ${on.has(String(k)) ? 'on' : ''}" data-decal-rar="${k}" style="--rc:${stewRarColor(k)}">r${k} <span>${n[k] || 0}</span></button>`).join('');
    el.querySelectorAll('[data-decal-rar]').forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.decalRar, set = new Set(DECAL_FORM.rar.map(String));
      if (set.has(k)) set.delete(k); else set.add(k);
      DECAL_FORM.rar = [...set];
      renderList(currentFilter);
    }));
  }
  function renderList(filter) {
    currentFilter = filter;
    const all = decalPool();
    const shown = decalShown(filter).sort(SORTERS[DECAL_FORM.sort] || SORTERS.rarity);
    document.getElementById('decal-count').textContent = `${shown.length} shown / ${all.length} total`;
    const applyBtn = document.getElementById('decal-apply-all');
    if (applyBtn) applyBtn.textContent = `Apply to ${shown.filter(s => decalOffered(s.id)).length} shown`;
    document.querySelectorAll('[data-decal-status]').forEach(b => b.classList.toggle('on', b.dataset.decalStatus === DECAL_FORM.status));
    renderDecalSummary();
    renderRarityChips();
    // On a PlayStation save PS-only decals are normal, so only warn for PC saves.
    const odd = isPsSave() ? [] : soul.psskls.filter(e => e.cnt > 0 && !decalOffered(e.id));
    const oddEl = document.getElementById('decal-odd');
    if (oddEl) oddEl.innerHTML = odd.length ? `<div class="warnNote" style="margin:6px 0;">This save holds ${odd.length} PS-only decal${odd.length === 1 ? '' : 's'}, marked below. A normal PC game doesn't have them (fine on PlayStation or a modded PC game). <button class="subtle" id="decal-clear-odd">Set them to 0</button></div>` : '';
    document.getElementById('decal-list').innerHTML = shown.map(s => {
      const e = entryFor(s.id);
      // clamp the displayed value too, in case the save holds a count above DECAL_CAP
      const cnt = e ? Math.min(Math.max(e.cnt || 0, 0), DECAL_CAP) : 0;
      const tag = decalOddTag(s.id);
      return `<div class="listRow"><a class="diconLink" href="${MODEL_VIEWER_URL}decals.html#${encodeURIComponent(s.id)}" target="_blank" rel="noopener" title="Open in the decal catalogue (needs internet)">${decalIcon(s.id, 32)}</a><div class="name"><span class="bookNo" title="Number in the decal book">${escapeHtml(decalBookNo(s))}</span>${escapeHtml(s.name)}${Number(s.premium) ? ' <span class="badge" style="margin-left:4px;" title="Kept when the fighter dies or the decal is taken off">Premium</span>' : ''}${tag ? ` <span class="badge" style="margin-left:4px;">${tag}</span>` : ''}</div><div class="id">${s.id}</div>\n        <input type="number" class="decal-cnt" data-decal="${s.id}" min="0" max="${DECAL_CAP}" value="${cnt}" style="width:55px;">\n        <button class="subtle" data-decal-max="${s.id}">Max</button>\n      </div>`;
    }).join('') || `<div style="padding:10px; color:var(--text-faint); font-size:12px;">${DECAL_FORM.status === 'missing' && !filter && !DECAL_FORM.rar.length && !DECAL_FORM.cat && !DECAL_FORM.source ? 'Nothing missing: you have every decal in this list.' : 'No matches.'}</div>`;
    document.querySelectorAll('.decal-cnt').forEach(inp => {
      inp.addEventListener('change', () => {
        let v = parseInt(inp.value, 10) || 0;
        if (v > DECAL_CAP) toast(`Clamped to ${DECAL_CAP}`);
        inp.value = setCnt(inp.dataset.decal, v);
      });
    });
    const clr = document.getElementById('decal-clear-odd');
    if (clr) clr.addEventListener('click', () => {
      // set to 0 rather than remove the entry, so nothing else on the record is lost
      for (const e of odd) e.cnt = 0;
      renderList(currentFilter);
      toast(`Set ${odd.length} decal${odd.length === 1 ? '' : 's'} to 0`);
    });
    document.querySelectorAll('[data-decal-max]').forEach(btn => {
      btn.addEventListener('click', () => {
        setCnt(btn.dataset.decalMax, DECAL_CAP);
        renderList(currentFilter);
      });
    });
  }
  renderList('');
  // put the saved choices back on the controls (the tab is rebuilt whenever it is opened)
  document.getElementById('decal-sort').value = DECAL_FORM.sort;
  document.getElementById('decal-cat').value = DECAL_FORM.cat;
  document.getElementById('decal-source').value = DECAL_FORM.source;
  document.querySelectorAll('[data-decal-status]').forEach(b => b.addEventListener('click', () => { DECAL_FORM.status = b.dataset.decalStatus; renderList(currentFilter); }));
  document.getElementById('decal-sort').addEventListener('change', e => { DECAL_FORM.sort = e.target.value; renderList(currentFilter); });
  document.getElementById('decal-cat').addEventListener('change', e => { DECAL_FORM.cat = e.target.value; renderList(currentFilter); });
  document.getElementById('decal-source').addEventListener('change', e => { DECAL_FORM.source = e.target.value; renderList(currentFilter); });
  document.getElementById('decal-rar-top').addEventListener('click', () => { DECAL_FORM.rar = ['5', '4']; renderList(currentFilter); });
  document.getElementById('decal-rar-clear').addEventListener('click', () => { DECAL_FORM.rar = []; renderList(currentFilter); });
  document.getElementById('decal-filter').addEventListener('input', e => renderList(e.target.value));
  document.getElementById('decal-ps').addEventListener('change', e => {
    DECAL_FORM.includePs = e.target.checked;
    renderList(currentFilter);
    toast(e.target.checked ? `PS-only decals now listed${isPsSave() ? '' : ' (only for PC games modded to have them)'}` : 'PS-only decals hidden');
  });
  document.getElementById('decal-max-all').addEventListener('click', () => {
    // only decals currently offered, so Max all never adds hidden PS-only decals to a PC save
    for (const s of Object.values(SKL_INDEX)) if (decalOffered(s.id)) setCnt(s.id, DECAL_CAP);
    renderList(currentFilter);
    toast(`All decals set to ${DECAL_CAP}`);
  });
  document.getElementById('decal-apply-all').addEventListener('click', () => {
    let v = parseInt((document.getElementById('decal-apply-val') || {}).value, 10) || 0;
    if (v > DECAL_CAP) {
      v = DECAL_CAP;
      toast(`Clamped to ${DECAL_CAP}`);
    }
    // 'shown' means what the list shows now, minus PS-only decals that are hidden (so a PC save never gains them)
    const all = decalShown(currentFilter).filter(s => decalOffered(s.id));
    if (all.length >= 20 && !confirm(`Set ${all.length} decals to ${v}?`)) return;
    for (const s of all) setCnt(s.id, v);
    renderList(currentFilter);
    toast(`Set ${all.length} shown decal${all.length === 1 ? '' : 's'} to ${v}`);
  });
}

