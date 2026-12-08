// Tab tests: one edit per tab, made in a real browser by clicking the tab's own buttons (or calling the function the
// button calls, where it opens a search box), then downloaded, read back and loaded again (see PAGE_HELPERS in
// browser.js). Each scenario:
//   tab       the tab to open first
//   applies() whether the edit makes sense on this save
//   apply()   makes the edit; returns { label, skip?, pending?, allow? } (pending: the edit is only written at download, so
//             there's nothing to read back before it; check() does the checking. allow: text of a new Save check
//             finding the edit is expected to cause, which then doesn't count)
//   probe()   reads what the edit is about from the editor; it must change with the edit and read the same after
//             the download is loaded back
//   check()   optional extra check after the reload; returns an error message or ''
// Every scenario also fails if the edited save has a Save check problem or warning the save didn't have before.
//
// The functions below run INSIDE THE PAGE (they're sent as source text), so they can only use the page's own globals.

const SCENARIOS = [
  {
    name: 'Research: Max all, every slot',
    tab: 'research',
    applies: () => !!SAVE,
    apply: async () => {
      const tabs = [ ...document.querySelectorAll('[data-bp-subtab]') ].map(b => b.dataset.bpSubtab);
      for (const t of tabs) {
        const b = document.querySelector(`[data-bp-subtab="${t}"]`); if (b) b.click();
        await __T.sleep(10);
        document.getElementById('bp-max-all').click();
      }
      return { label: `${tabs.length} slot${tabs.length === 1 ? '' : 's'}` };
    },
    probe: () => { const m = {}; for (const r of arr(SAVE.user_research)) if (r.research_type === 'FINISHED') m[r.ptid] = Math.max(m[r.ptid] || 0, Number(r.lvl) || 0); return m; }
  },
  {
    // the tier row: picks, preview, Show details, Confirm, Undo (back to exactly before), then Undo gone after another research edit
    name: 'Research: Level known research (Include, Uncap +12, Undo, then Tier 2)',
    tab: 'research',
    applies: () => !!SAVE && !!document.getElementById('rt-tier'),
    apply: async () => {
      const $ = id => document.getElementById(id);
      const pick = async (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('change')); await __T.sleep(10); };
      const shown = el => !!el && el.style.display !== 'none';
      if ($('bp-include-ps').checked !== isPsSave()) throw new Error('Include PS-only is ' + ($('bp-include-ps').checked ? 'ticked' : 'unticked') + ' on a ' + (isPsSave() ? 'PlayStation' : 'PC') + ' save');
      const w = document.querySelector('[data-bp-subtab="Weapon"]'); if (w) w.click(); await __T.sleep(10);
      // the picks are kept until the page closes (an earlier save may have left one), so start from a blank tier
      await pick('rt-tier', '');
      if (!$('rt-go').disabled || $('rt-why').textContent !== 'Pick a tier first') throw new Error('the button should start disabled with "Pick a tier first"');
      await pick('rt-tier', 'U');
      if (!shown($('rt-uncap'))) throw new Error('the Uncap level list did not appear for Uncap');
      await pick('rt-uncap', '');
      if ($('rt-why').textContent !== 'Pick an Uncap level') throw new Error('expected "Pick an Uncap level", got "' + $('rt-why').textContent + '"');
      await pick('rt-uncap', '12');
      // Include: "Skip single-tier gear"; the line under the row and the preview must agree on what's left out
      await pick('rt-len', '2');
      const note = $('rt-len-note').textContent, left = (note.match(/^Leaves out (\d+) /) || [])[1];
      if (!left && !/^No known /.test(note)) throw new Error('unexpected Include note: ' + note);
      if (!$('rt-go').disabled) {
        $('rt-go').click(); await __T.sleep(10);
        const t = $('rt-preview').textContent;
        if (left && !t.includes(left + ' weapon' + (left === '1' ? '' : 's') + ' left out (single-tier)')) throw new Error('the preview does not say the ' + left + ' left out: ' + t.slice(0, 200));
        if (!left && /left out \(single-tier\)/.test(t)) throw new Error('the preview lists single-tier gear the note says is not there');
        // changing Include closes the preview
        await pick('rt-len', '1');
        if (shown($('rt-preview'))) throw new Error('the preview stayed open after Include changed');
      } else await pick('rt-len', '1');
      if (!/^Includes every /.test($('rt-len-note').textContent)) throw new Error('Include "All" note: ' + $('rt-len-note').textContent);
      if ($('rt-go').disabled) return { skip: 'nothing to level on the Weapon list: ' + $('rt-why').textContent };
      const keep = JSON.stringify([ SAVE.user_research, SAVE.soul.researchstamp, SAVE.playlog && SAVE.playlog[0] && SAVE.playlog[0].base ]);
      $('rt-go').click(); await __T.sleep(10);
      if (!shown($('rt-preview')) || !/Uncap \+12/.test($('rt-preview').textContent)) throw new Error('no preview for Uncap +12');
      if (JSON.stringify([ SAVE.user_research, SAVE.soul.researchstamp, SAVE.playlog && SAVE.playlog[0] && SAVE.playlog[0].base ]) !== keep) throw new Error('the preview changed the save');
      $('rt-det').click(); await __T.sleep(10);
      if (!document.querySelector('#rt-preview .rtDetails, #rt-preview .rtGroups .grp')) throw new Error('Show details showed nothing');
      $('rt-det').click(); await __T.sleep(10);
      if (document.querySelector('#rt-preview .rtDetails')) throw new Error('Hide details did not hide them');
      $('rt-ok').click(); await __T.sleep(20);
      if (shown($('rt-preview'))) throw new Error('the preview stayed open after Confirm');
      if (!shown($('rt-undo'))) throw new Error('no Undo button after Confirm');
      if (JSON.stringify(SAVE.user_research) === JSON.parse(keep).map(x => JSON.stringify(x))[0]) throw new Error('Confirm changed nothing');
      $('rt-undo').click(); await __T.sleep(20);
      if (JSON.stringify([ SAVE.user_research, SAVE.soul.researchstamp, SAVE.playlog && SAVE.playlog[0] && SAVE.playlog[0].base ]) !== keep) throw new Error('Undo did not put research, Funshots and counters back exactly');
      if (shown($('rt-undo'))) throw new Error('Undo still shown after use');
      // the picks are remembered; now Tier 2, and Undo must go once something else edits research
      if ($('rt-tier').value !== 'U' || $('rt-uncap').value !== '12' || $('rt-len').value !== '1') throw new Error('the picks were not kept');
      await pick('rt-tier', '2');
      if (shown($('rt-uncap'))) throw new Error('the Uncap level list stayed for Tier 2');
      if ($('rt-go').disabled) return { label: 'Uncap +12 applied and undone (Tier 2: ' + $('rt-why').textContent + ')' };
      $('rt-go').click(); await __T.sleep(10); $('rt-ok').click(); await __T.sleep(20);
      if (!shown($('rt-undo'))) throw new Error('no Undo button after the Tier 2 Confirm');
      // another research edit (tick a part that isn't researched) ends the Undo
      const box = document.querySelector('#bp-slot-content input[data-bp]:not(:checked)');
      if (box) {
        box.click(); await __T.sleep(20);
        if (shown($('rt-undo'))) throw new Error('Undo still offered after another research edit');
      }
      return { label: `Include note "${note.slice(0, 40)}…", Uncap +12 applied and undone, then Tier 2` };
    },
    probe: () => { const m = {}; for (const r of arr(SAVE.user_research)) if (r.research_type === 'FINISHED') m[r.ptid] = Math.max(m[r.ptid] || 0, Number(r.lvl) || 0); return m; }
  },
  {
    name: 'Decals: Max all',
    tab: 'decals',
    applies: () => !!SAVE,
    apply: async () => { document.getElementById('decal-max-all').click(); return { label: 'every decal to the cap' }; },
    probe: () => { const m = {}; for (const s of arr(SAVE.soul.psskls)) if (s && s.id) m[s.id] = Number(s.cnt) || 0; return m; }
  },
  {
    name: 'Decals: give the missing rare decals (Missing view, r4 and up)',
    tab: 'decals',
    applies: () => !!SAVE && !!document.getElementById('decal-rar-top'),
    apply: async () => {
      window.confirm = () => true; // Apply asks when it would change 20 or more decals
      document.querySelector('[data-decal-status="missing"]').click();
      document.getElementById('decal-rar-top').click();
      const rows = [ ...document.querySelectorAll('#decal-list .id') ].map(e => e.textContent.trim());
      if (!rows.length) return { skip: 'no missing r4/r5 decals in this list' };
      for (const id of rows) { const r = SKL_INDEX[id]; if (!r || Number(r.rarity) < 4) throw new Error('the r4 and up filter listed ' + id + ' (r' + (r && r.rarity) + ')'); }
      document.getElementById('decal-apply-val').value = '3';
      document.getElementById('decal-apply-all').click();
      await __T.sleep(10);
      const left = document.querySelectorAll('#decal-list .id').length;
      if (left) throw new Error(left + ' of the missing decals were still listed after Apply');
      return { label: rows.length + ' decal' + (rows.length === 1 ? '' : 's') + ' set to 3' };
    },
    probe: () => { const m = {}; for (const s of arr(SAVE.soul.psskls)) if (s && s.id) m[s.id] = Number(s.cnt) || 0; return m; }
  },
  {
    name: 'Storage: deposit a weapon',
    tab: 'storage',
    applies: () => !!(SAVE && SAVE.cl),
    apply: async () => {
      if (storageFreeSlotIndex() < 0) { document.getElementById('sb-max').click(); await __T.sleep(10); }
      if (storageFreeSlotIndex() < 0) return { skip: 'the Storage Box is full at its largest size' };
      const rec = Object.values(PT_INDEX).find(p => /^PTTP_ARM/.test(p.type || '') && isPartObtainable(p.id) && !isPsOnlyPart(p.id));
      if (!rec) return { skip: 'no weapon to deposit' };
      sbCategory = 'pt';
      const q = document.getElementById('sb-qty'); if (q) q.value = '1';
      depositToStorage(rec); renderAll();
      return { label: rec.name || rec.id };
    },
    probe: () => {
      const cl = SAVE.cl || {}, by = (L, k) => Object.fromEntries(arr(L).map(x => [ x[k], x ]));
      const pts = by(cl.pts, 'eptid'), msrs = by(cl.msrs, 'emsrid'), bsts = by(cl.bsts, 'ebstid'), items = by(cl.items, 'eitemid');
      return arr(cl.slots).map(s => s.eptid && s.eptid !== '-1' ? 'pt:' + (pts[s.eptid] || {}).ptid + ':' + (pts[s.eptid] || {}).lvl
        : s.emsrid && s.emsrid !== '-1' ? 'msr:' + (msrs[s.emsrid] || {}).msrid : s.ebstid && s.ebstid !== '-1' ? 'bst:' + (bsts[s.ebstid] || {}).bstid
        : s.eitemid && s.eitemid !== '-1' ? 'item:' + (items[s.eitemid] || {}).itemId : '');
    }
  },
  {
    name: 'Storage: clear the box',
    tab: 'storage',
    applies: () => !!(SAVE && SAVE.cl) && arr(SAVE.cl.slots).some(s => [ s.eptid, s.emsrid, s.ebstid, s.eitemid ].some(e => e && e !== '-1')),
    apply: async () => { const n = arr(SAVE.cl.slots).filter(s => [ s.eptid, s.emsrid, s.ebstid, s.eitemid ].some(e => e && e !== '-1')).length; document.getElementById('sb-clear-all').click(); return { label: `${n} item${n === 1 ? '' : 's'}` }; },
    probe: () => arr((SAVE.cl || {}).slots).filter(s => [ s.eptid, s.emsrid, s.ebstid, s.eitemid ].some(e => e && e !== '-1')).length,
    check: () => { const left = arr(RAW_SAV_ROOT.part && RAW_SAV_ROOT.part.pts && RAW_SAV_ROOT.part.pts[RAW_SAV_MAIN_UID]).filter(p => p.owner === 'COIN_LOCKER').length; return left ? `${left} part${left === 1 ? ' is' : 's are'} still owned by the Storage Box with no slot` : ''; }
  },
  {
    name: 'Rewards: send a weapon',
    tab: 'rewards',
    applies: () => !!SAVE,
    apply: async () => {
      const rec = Object.values(PT_INDEX).find(p => /^PTTP_ARM/.test(p.type || '') && isPartObtainable(p.id) && !isPsOnlyPart(p.id));
      if (!rec) return { skip: 'no weapon to send' };
      addPresent(rec.type || 'PTTP_ARM', 1, rec.id, 0); presentPartFull(SAVE.presents[SAVE.presents.length - 1]); renderAll();
      return { label: rec.name || rec.id };
    },
    probe: () => arr(SAVE.presents).map(p => [ p.pid, p.type, p.val0, String(p.num), String(p.val1), String(p.val2), String(p.val3), String(p.val4) ].join('|')).sort(),
    check: () => { const p = arr(SAVE.presents).filter(isPartPresent).find(presentPartEmpty); return p ? `a weapon reward arrives empty (${p.val0})` : ''; }
  },
  {
    name: 'Rewards: send 3 of a decal (one entry each)',
    tab: 'rewards',
    applies: () => !!SAVE && decalPresentRoom() >= 3 && Object.values(SKL_INDEX).some(s => decalOffered(s.id)),
    apply: async () => {
      const rec = Object.values(SKL_INDEX).find(s => decalOffered(s.id));
      const before = arr(SAVE.presents).length;
      addDecalPresents(rec.id, 3);
      const mine = arr(SAVE.presents).slice(before);
      if (mine.length !== 3 || mine.some(p => p.type !== 'SKILL' || Number(p.num) !== 1 || p.val0 !== rec.id)) throw new Error('3 decals did not become 3 entries of one each');
      return { label: `3 x ${rec.name || rec.id}` };
    },
    probe: () => arr(SAVE.presents).map(p => [ p.pid, p.type, p.val0, String(p.num) ].join('|')).sort(),
    check: () => arr(SAVE.presents).some(p => p.type === 'SKILL' && Number(p.num) > 1) ? 'a decal reward kept a quantity above 1' : ''
  },
  {
    name: 'Rewards: send a Lost Bag',
    tab: 'rewards',
    applies: () => !!SAVE && BAG_RARITIES.some(r => bagPool(r).length),
    apply: async () => {
      const r = BAG_RARITIES.find(x => bagPool(x).length), pool = bagPool(r);
      const p = addLostBagPresent(r, pool[0].id); renderAll();
      return p ? { label: `${bagTitle(r)} Lost Bag` } : { skip: 'no Lost Bag content to send' };
    },
    probe: () => arr(SAVE.presents).map(p => [ p.pid, p.type, p.kind, p.val0, String(p.num) ].join('|')).sort()
  },
  {
    name: 'Quests: take, complete and drop',
    tab: 'quests',
    applies: () => { if (!questData()) return false; QUEST_FORM.open = 'add'; renderQuests(); return !!document.querySelector('[data-q-take]'); },
    apply: async () => {
      const view = v => { QUEST_FORM.open = v; renderQuests(); };
      const take = () => { view('add'); const b = document.querySelector('[data-q-take]'); if (b) { b.click(); return b.dataset.qTake; } return ''; };
      const a = take();
      view('active'); const c = [ ...document.querySelectorAll('[data-q-complete]:not([disabled])') ].pop(); if (c) c.click();
      const b = take();
      view('active'); const d = [ ...document.querySelectorAll('[data-q-drop]') ].pop(); if (d) d.click();
      return { label: [ a && 'took and completed ' + questName(a), b && 'took and dropped ' + questName(b) ].filter(Boolean).join(', ') };
    },
    probe: () => { const q = questData(); return q ? JSON.parse(JSON.stringify({ ord: q.ord, user: q.user })) : null; }
  },
  {
    name: 'Stamp Rally: a section all perfect',
    tab: 'rally',
    applies: () => !!document.querySelector('[data-rally-sec-perfect]'),
    apply: async () => { const b = document.querySelector('[data-rally-sec-perfect]'); b.click(); return { label: `from ${Number(b.dataset.rallySecPerfect) + 1}F` }; },
    probe: () => { rallySync(); return { stamps: RALLY.stamps, bonus: RALLY.bonus }; }
  },
  {
    name: 'Jackals: reroll all',
    tab: 'jackals',
    applies: () => !!document.getElementById('jkl-reroll-all'),
    apply: async () => { document.getElementById('jkl-reroll-all').click(); return { label: `${Object.keys(JKL.edits).length} Jackal${Object.keys(JKL.edits).length === 1 ? '' : 's'}` }; },
    probe: () => { jklSync(); return arr(RAW_SAV_ROOT.floor && RAW_SAV_ROOT.floor.jkls).map(j => j.type + '=' + jklLootKey(JKL.edits[j.type] || jklCurrent(j))); }
  },
  {
    name: 'Dates: fix all',
    tab: 'dates',
    applies: () => !!document.getElementById('dt-fix-all') && HEALTH.items.some(it => /time jumping/.test(it.text)),
    apply: async () => { document.getElementById('dt-fix-all').click(); return { label: 'every date the Save check flags', pending: true }; },
    check: () => HEALTH.items.some(it => /time jumping/.test(it.text)) ? 'dates left by time jumping are still reported' : ''
  },
  {
    name: 'VIP: 30-day Express Pass',
    tab: 'vip',
    applies: () => !!document.getElementById('vip-plan'),
    apply: async () => { const s = document.getElementById('vip-plan'); s.value = 'month'; s.dispatchEvent(new Event('change')); return { label: 'started' }; },
    probe: () => { const v = SAVE.soul.vip || {}; return { type: v.vip_type, expires: v.expired_time, plan: vipPlanOf(v) }; }
  },
  {
    name: 'VIP: free continues to the most',
    tab: 'vip',
    applies: () => !!document.getElementById('fc-on'),
    apply: async () => {
      const on = document.getElementById('fc-on'); on.checked = true; on.dispatchEvent(new Event('change')); await __T.sleep(20);
      document.getElementById('fc-max').click(); await __T.sleep(20);
      return { label: `${FREE_CONT_MAX} a day`, pending: true };
    },
    check: () => { const s = RAW_SAV_ROOT.soul; return Number(s.free_continue_max_count) === FREE_CONT_MAX && Number(s.free_continue_count) === FREE_CONT_MAX ? '' : `free continues are ${s.free_continue_count} of ${s.free_continue_max_count} a day after the download`; }
  },
  {
    name: 'Current Run: carried Kill Coins, SPLithium and Bloodnium',
    tab: 'run',
    // only on a save in a run that can be edited (a proper saved run); a crashed run or the Waiting Room has no boxes
    applies: () => !!document.querySelector('[data-run-carry="money"]'),
    apply: async () => {
      const want = { money: '1,234,567', spirit: '4,321', bloodnium: '555' };
      for (const k of Object.keys(want)) {
        const box = document.querySelector(`[data-run-carry="${k}"]`);
        box.value = want[k]; box.dispatchEvent(new Event('change')); await __T.sleep(40);
      }
      return { label: 'Kill Coins 1,234,567, SPLithium 4,321, Bloodnium 555', pending: true, allow: 'carrying more than the bank can hold' };
    },
    check: () => {
      const c = runFighterOf(RAW_SAV_ROOT);
      return c && Number(c.money) === 1234567 && Number(c.spirit) === 4321 && Number(c.bloodnium) === Math.min(555, bloodniumMax()) ? '' : `the fighter carries ${c && c.money} Kill Coins, ${c && c.spirit} SPLithium and ${c && c.bloodnium} Bloodnium after the download`;
    }
  },
  {
    name: 'Current Run: refill the store purchases',
    tab: 'run',
    // only on a run whose store has purchases used (the box is a button only below 3 of 3)
    applies: () => !!document.querySelector('[data-run-store-refill]'),
    apply: async () => { document.querySelector('[data-run-store-refill]').click(); await __T.sleep(40); return { label: 'store refilled to 3', pending: true }; },
    check: () => storeLeft(RAW_SAV_ROOT) === 3 ? '' : `the store shows ${storeLeft(RAW_SAV_ROOT)} purchases left after the download`
  },
  {
    name: 'Stews: stack the rarity',
    tab: 'stews',
    applies: () => !!document.querySelector('[data-stew="stack"]') && arr(AP.stewOdds).length > 0,
    apply: async () => { document.querySelector('[data-stew="stack"]').click(); return { label: `rarity ${STEW_FORM.rarity}` }; },
    probe: () => stewQueue()
  },
  {
    name: 'Layouts: copy a fighter\'s loadout onto another',
    tab: 'layouts',
    applies: () => { const f = arr(SAVE.soul.chrs).filter(c => c && c.state !== 'ENEMY' && c.state !== 'DUMMY' && !c.abid); return f.length >= 2 && f.some(c => arr(c.pspts).length); },
    apply: async () => {
      const f = arr(SAVE.soul.chrs).filter(c => c && c.state !== 'ENEMY' && c.state !== 'DUMMY' && !c.abid);
      const from = f.find(c => arr(c.pspts).length && Object.values(c.armslots || {}).some(e => e && e !== '-1'));
      const to = f.find(c => c !== from && !layFighterBlock(c) && c.state !== 'USE' && c.state !== 'GUARD');
      if (!from || !to) return { skip: 'no pair of fighters to copy between' };
      const L = layCapture(from, 'test loadout'); LAY.list.push(L); LAY.sel = L.id;
      Object.assign(LAY_UI, { fighter: to.cid, gearMode: 'create', decalMode: 'create', replaceDecals: true, report: null });
      layPreview(); layDoApply();
      window.__layTo = to.cid;
      // gear the fighter already wore can fall below its requirements when a decal comes off; the layout's own report
      // warns about it and leaves it on, so the Save check's matching warning is expected then
      const warned = arr(LAY_UI.report && LAY_UI.report.steps).filter(x => x.status === 'warn').length;
      return { label: `${from.name} onto ${to.name}${warned ? ` (report warned about ${warned} piece${warned === 1 ? '' : 's'} of gear)` : ''}`, allow: warned ? "gear equipped that the game wouldn't allow" : '' };
    },
    probe: () => {
      const c = arr(SAVE.soul.chrs).find(x => x.cid === window.__layTo); if (!c) return null;
      const by = Object.fromEntries(arr(c.pspts).map(p => [ p.eptid, p ]));
      return { weapons: Object.keys(c.armslots || {}).sort().map(k => (by[c.armslots[k]] || {}).ptid || ''), armor: arr(c.eqpts).map(e => e.site + '=' + (by[e.eptid] || {}).ptid).sort(), decals: arr(c.eqskls).map(s => s.id || s.sklid).sort() };
    }
  },
  {
    name: 'Fighters: add a fighter',
    tab: 'fighters',
    applies: () => typeof freeHangers === 'function' && freeHangers().length > 0,
    apply: async () => { document.getElementById('btn-add-char').click(); return { label: 'into the first empty hanger' }; },
    probe: () => arr(SAVE.soul.chrs).filter(c => c && c.state !== 'DUMMY').map(c => [ c.cid, c.name, c.state, c.type, c.grade, c.limit_break, c.body ].join('|')).sort()
  },
  {
    name: 'Fighters: delete a fighter',
    tab: 'fighters',
    applies: () => arr(SAVE.soul.chrs).some(c => c && c.state === 'FREE' && !fighterDeleteBlock(c)),
    apply: async () => {
      const c = arr(SAVE.soul.chrs).find(x => x && x.state === 'FREE' && !fighterDeleteBlock(x));
      activeCharIdx = SAVE.soul.chrs.indexOf(c); renderAll(); __T.tidy();
      document.getElementById('btn-del-char').click();
      return { label: c.name || c.cid };
    },
    probe: () => arr(SAVE.soul.chrs).filter(c => c && c.state !== 'DUMMY').map(c => [ c.cid, c.name, c.state ].join('|')).sort()
  }
];

// The scenarios as page source: each function's own source text, so they run in the page's scope.
function scenarioSource() {
  const f = x => x ? x.toString() : 'null';
  return 'window.__S = [' + SCENARIOS.map(s => `{ name: ${JSON.stringify(s.name)}, tab: ${JSON.stringify(s.tab)}, applies: ${f(s.applies)}, apply: ${f(s.apply)}, probe: ${f(s.probe)}, check: ${f(s.check)} }`).join(',\n') + ']; true';
}

module.exports = { SCENARIOS, scenarioSource };
