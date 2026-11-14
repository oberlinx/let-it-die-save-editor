// ==== Account tab: account name, team and favorite team ====
//
// Confirmed in game (2026-11-14): the game shows and keeps the account name, team and favorite team the save holds, and a
// TDM attack works after a team change.
//
// Where the save keeps them:
// - Account name: user.nm. Copies: the player's own zombies (zombie.zmbs[*][].name where zuid = the account uid) and, on
//   PlayStation saves, user.olid (the PSN online id, equal to nm). The download renames those copies (04-save-writeback.js).
// - Team: soul.team_id (a string, "85") and the top-level teammember {tid (number), created (join time), modified}. The two
//   always agree in game-written saves. A save with no team has team_id '' and teammember {tid 0, created 0, modified 0}.
// - Favorite team: soul.favorite_team (a team id string, or '' for none). The game never has it equal to the player's team.
// - Kidnap records (root.abduct[], v = victim, c = captor): the player's own kidnapped fighters (vuid = the account, state
//   CONCILIATE) hold the player's team in vtid and the kidnapper's team in ctid. Restroom prisoners (cuid = the account)
//   hold the prisoner's team in vtid; ctid is always -1 (the game never stores the player's team on them).
//
// Changing team (teamChange):
// 1. team_id and teammember are set; teammember gets created = modified = now (back to the loaded record when the team
//    is changed back to the loaded one).
// 2. The player's open kidnappings follow the new team (vtid); one held by the new team is moved to another team (ctid).
// 3. A Restroom prisoner from the new team is moved to another team (vtid).
// 4. A favorite team equal to the new team becomes the old team.
// Kidnap record edits live in SAVE.abductTeam {abid: {vtid?, ctid?}} (relative to the loaded save, rebuilt from scratch on
// every change) and are applied by the download; the loaded records are never edited in place.

// Account names: 1-16 characters (the PSN id limit; the game's screens are sized for it), letters, numbers, space, - _ .
const ACCOUNT_NAME_MAX = 16;
const ACCOUNT_NAME_RE = /^[A-Za-z0-9 _.\-]+$/;
// Kidnap states that are over; any other state (CONCILIATE) is a fighter still held.
const ABDUCT_CLOSED = new Set([ 'RESOLVE', 'TIMEOVER', 'DISPOSED', 'PAYRANSOM' ]);

const acctUid = () => String(RAW_SAV_MAIN_UID || (RAW_SAV_ROOT && RAW_SAV_ROOT.user && RAW_SAV_ROOT.user.uid) || '');
const acctClone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));

// teamLabel(tid): "Costa Rica" from masters.db (master_team; a text key is resolved), else "Team 58"; '—' for no team.
function teamLabel(tid) {
  if (tid === undefined || tid === null || tid === '' || Number(tid) <= 0) return '—';
  const n = teamName(tid);
  return (n && (resolveName(n) || n)) || `Team ${tid}`;
}

// teamChoices(): every team a player can be in, sorted by name: the teams in the save's world list (root.team) that
// masters.db also knows; without masters.db (or when it lists none of them) the save's list alone. [{tid: '58', name}]
function teamChoices() {
  const world = arr(SAVE && SAVE.teams).map(t => String(t && (t.tid != null ? t.tid : t.team && t.team.tid))).filter(t => Number(t) > 0);
  const known = new Set(arr(AP && AP.teams).map(t => String(t.tid)));
  let ids = [ ...new Set(world) ];
  if (known.size && ids.some(t => known.has(t))) ids = ids.filter(t => known.has(t));
  if (!ids.length) ids = [ ...known ].filter(t => Number(t) > 0);
  return ids.map(tid => ({ tid, name: teamLabel(tid) })).sort((a, b) => a.name.localeCompare(b.name) || Number(a.tid) - Number(b.tid));
}

// teamOtherThan(avoid[]): a random team id (string) from teamChoices() that is not in avoid; '' if there is none.
function teamOtherThan(avoid) {
  const no = new Set(avoid.map(String));
  const pool = teamChoices().filter(t => !no.has(t.tid));
  return pool.length ? pool[Math.floor(Math.random() * pool.length)].tid : '';
}

// cleanAccountName(v) -> { name } or { error } (trimmed; 1-16 of letters, numbers, space, - _ .).
function cleanAccountName(v) {
  const s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  if (!s) return { error: 'The account name can\'t be empty.' };
  if (s.length > ACCOUNT_NAME_MAX) return { error: `The account name can be at most ${ACCOUNT_NAME_MAX} characters.` };
  if (!ACCOUNT_NAME_RE.test(s)) return { error: 'Use letters, numbers, spaces and - _ . only.' };
  return { name: s };
}

const ACCT_SELECT_STYLE = 'width:100%; background:var(--bg); border:1px solid var(--panel-border); color:var(--text); padding:7px 8px; font-family:var(--mono);';

// accountNameFieldHtml(): the Account Name box (Account Details).
function accountNameFieldHtml() {
  const nm = SAVE.user.nm != null ? String(SAVE.user.nm) : '';
  const ps = savePlatform(RAW_SAV_ROOT) === 'PS';
  return `<div class="field"><label>Account Name</label><input type="text" id="acc-name" maxlength="${ACCOUNT_NAME_MAX}" spellcheck="false" autocomplete="off" title="Your own zombies${ps ? ' and your PSN online id in the save' : ''} take the new name too" value="${escapeHtml(nm)}"><div class="capNote" style="margin:4px 0 0;">Up to ${ACCOUNT_NAME_MAX} characters</div></div>`;
}

// accountTeamFieldsHtml(): the Team and Favorite team dropdowns (Account Details).
function accountTeamFieldsHtml() {
  const soul = SAVE.soul, cur = String(soul.team_id || ''), fav = String(soul.favorite_team || '');
  const list = teamChoices();
  const opt = (t, sel) => `<option value="${escapeHtml(t.tid)}"${sel ? ' selected' : ''}>${escapeHtml(t.name)}</option>`;
  // a team the list doesn't have (unknown id) is still shown, so the dropdown never claims a different team
  const withCur = (ids, v) => v && Number(v) > 0 && !ids.some(t => t.tid === v) ? ids.concat([ { tid: v, name: teamLabel(v) } ]) : ids;
  const teamOpts = (cur && Number(cur) > 0 ? '' : '<option value="" selected>No team</option>') + withCur(list, cur).map(t => opt(t, t.tid === cur)).join('');
  const favOpts = `<option value=""${fav ? '' : ' selected'}>None</option>` + withCur(list.filter(t => t.tid !== cur), fav).map(t => opt(t, t.tid === fav)).join('');
  const tm = SAVE.teammember || {};
  const since = Number(tm.created) > 0 && String(tm.tid) === cur ? `Member since ${dtFmt(Number(tm.created))}` : '';
  const off = !list.length ? ' disabled title="Load masters.db (or a save with a team list) to pick a team"' : '';
  return `<div class="field"><label>Team</label><select id="acc-team" style="${ACCT_SELECT_STYLE}"${off}>${teamOpts}</select><div class="capNote">${since ? escapeHtml(since) : 'Your TDM team'}</div></div>
        <div class="field"><label>Favorite Team</label><select id="acc-fav-team" style="${ACCT_SELECT_STYLE}"${off}>${favOpts}</select><div class="capNote">Never your own team</div></div>`;
}

// wireAccountTeam(): listeners for the name box and the two team dropdowns.
function wireAccountTeam() {
  const nm = document.getElementById('acc-name');
  if (nm) nm.addEventListener('change', () => {
    const r = cleanAccountName(nm.value);
    if (r.error) { nm.value = SAVE.user.nm != null ? String(SAVE.user.nm) : ''; toast(r.error + ' Name unchanged.', true); return; }
    nm.value = r.name;
    if (r.name === SAVE.user.nm) return;
    SAVE.user.nm = r.name;
    toast(`Account name set to ${r.name}`);
  });
  const tm = document.getElementById('acc-team');
  if (tm) tm.addEventListener('change', () => {
    const msg = teamChange(tm.value);
    renderAll();
    if (msg) toast(msg);
  });
  const fv = document.getElementById('acc-fav-team');
  if (fv) fv.addEventListener('change', () => {
    const v = String(fv.value || '');
    if (v && v === String(SAVE.soul.team_id || '')) { toast('Your favorite can\'t be your own team.', true); renderAll(); return; }
    SAVE.soul.favorite_team = v;
    toast(v ? `Favorite team set to ${teamLabel(v)}` : 'Favorite team cleared');
  });
}

// teamAbductPlan(newTid, oldTid): the kidnap record edits a move to newTid needs, worked out from the loaded records:
// {abid: {vtid?, ctid?}} plus readable notes. Prisoners are the ones still in the Restroom (SAVE.prison).
function teamAbductPlan(newTid, oldTid) {
  const uid = acctUid(), nw = String(newTid), edits = {}, notes = [];
  const prisonAbids = new Set(arr(SAVE.prison).map(p => p && p.abid).filter(Boolean));
  const keep = (SAVE.abductTeam || {});
  for (const a of arr(RAW_SAV_ROOT && RAW_SAV_ROOT.abduct)) {
    if (!a || !a.abid) continue;
    const e = {};
    if (String(a.vuid) === uid && String(a.cuid) !== uid && !ABDUCT_CLOSED.has(a.state)) {
      // the player's fighter, still held: its record carries the player's team
      if (Number(a.vtid) > 0 && String(a.vtid) !== nw) e.vtid = Number(nw);
      if (String(a.ctid) === nw) {
        // reuse the team picked before for this record, so changing team twice doesn't re-roll it
        const prev = keep[a.abid] && keep[a.abid].ctid;
        const to = prev != null && String(prev) !== nw ? String(prev) : teamOtherThan([ nw ]);
        if (to) { e.ctid = Number(to); notes.push(`${a.charaname || 'Your fighter'} is now held by ${teamLabel(to)}`); }
      }
    } else if (prisonAbids.has(a.abid) && String(a.cuid) === uid && String(a.vtid) === nw) {
      // a Restroom prisoner from the team being joined
      const prev = keep[a.abid] && keep[a.abid].vtid;
      const to = prev != null && String(prev) !== nw ? String(prev) : teamOtherThan([ nw, oldTid ]);
      if (to) { e.vtid = Number(to); notes.push(`prisoner ${a.charaname || '?'} moved to ${teamLabel(to)}`); }
    }
    if (Object.keys(e).length) edits[a.abid] = e;
  }
  return { edits, notes };
}

// teamChange(tid): put the player in team tid with the rules above. Returns a message for a toast ('' when nothing changed).
function teamChange(tid) {
  const soul = SAVE.soul, old = String(soul.team_id || ''), nw = String(tid || '');
  if (!nw || nw === old) return '';
  const loaded = String((RAW_SAV_ROOT && RAW_SAV_ROOT.soul && RAW_SAV_ROOT.soul.team_id) || '');
  soul.team_id = nw;
  // editor-side copies made by the load adapter (dropped again on download)
  if ('tid' in soul) soul.tid = nw;
  if (Array.isArray(soul.jointeams) && soul.jointeams[0]) soul.jointeams[0] = Object.assign({}, soul.jointeams[0], { tid: nw });
  const rawTm = RAW_SAV_ROOT && RAW_SAV_ROOT.teammember;
  if (nw === loaded && rawTm && typeof rawTm === 'object') SAVE.teammember = acctClone(rawTm);
  else { const now = Math.floor(Date.now() / 1e3); SAVE.teammember = Object.assign({}, SAVE.teammember || {}, { tid: Number(nw), created: now, modified: now }); }
  const plan = teamAbductPlan(nw, old);
  SAVE.abductTeam = plan.edits;
  const notes = plan.notes.slice();
  if (String(soul.favorite_team || '') === nw) { soul.favorite_team = old && Number(old) > 0 ? old : ''; notes.push(`favorite team is now ${teamLabel(soul.favorite_team)}`); }
  return `Team set to ${teamLabel(nw)}${notes.length ? ': ' + notes.join('; ') : ''}`;
}

// ---- review list (Changes drawer and the review before download) ----
// teamReviewLines(A, B, rawA, rawB) -> lines for the Account section: name, team, favorite team, and kidnap records the
// team change moved. A/B are editor-shaped (adapter) saves, rawA/rawB the game-shaped roots. The first three line texts
// are also built by uiReverts() to attach Undo buttons, so keep them in step with acctReviewLine().
function acctReviewLine(kind, a, b) {
  if (kind === 'name') return `Account name: ${a || '—'} → ${b || '—'}`;
  if (kind === 'team') return `Team: ${teamLabel(a)} → ${teamLabel(b)}`;
  return `Favorite team: ${teamLabel(a)} → ${teamLabel(b)}`;
}
function teamReviewLines(A, B, rawA, rawB) {
  const out = [], aS = A.soul || {}, bS = B.soul || {};
  const na = (rawA.user || {}).nm, nb = (rawB.user || {}).nm;
  if ((na || '') !== (nb || '')) out.push(acctReviewLine('name', na, nb));
  if (String(aS.team_id || '') !== String(bS.team_id || '')) out.push(acctReviewLine('team', aS.team_id, bS.team_id));
  if (String(aS.favorite_team || '') !== String(bS.favorite_team || '')) out.push(acctReviewLine('fav', aS.favorite_team, bS.favorite_team));
  const uid = String((rawB.user || {}).uid || '');
  const byA = new Map(arr(rawA.abduct).map(x => [ x && x.abid, x ]));
  for (const b of arr(rawB.abduct)) {
    const a = byA.get(b && b.abid);
    if (!a) continue;
    if (String(a.ctid) !== String(b.ctid)) out.push(`Kidnapped fighter ${b.charaname || '?'}: held by ${teamLabel(a.ctid)} → ${teamLabel(b.ctid)}`);
    if (String(a.vtid) !== String(b.vtid) && String(b.cuid) === uid) out.push(`Prisoner ${b.charaname || '?'}: team ${teamLabel(a.vtid)} → ${teamLabel(b.vtid)}`);
  }
  return out;
}

// teamReverts(map, A, back, clone): Undo buttons for the name, team and favorite lines (A = UI.origObj).
// Undoing the team puts back the loaded team, join record, kidnap records and favorite team together.
function teamReverts(map, A, back, clone) {
  const aS = A.soul || {}, bS = SAVE.soul || {};
  const na = (A.user || {}).nm, nb = (SAVE.user || {}).nm;
  if ((na || '') !== (nb || '')) map.set(acctReviewLine('name', na, nb), back(() => { if (na === undefined) delete SAVE.user.nm; else SAVE.user.nm = na; }));
  if (String(aS.team_id || '') !== String(bS.team_id || '')) map.set(acctReviewLine('team', aS.team_id, bS.team_id), back(() => {
    SAVE.soul.team_id = aS.team_id;
    if ('tid' in aS) SAVE.soul.tid = aS.tid;
    if ('jointeams' in aS) SAVE.soul.jointeams = clone(aS.jointeams);
    SAVE.soul.favorite_team = aS.favorite_team;
    SAVE.teammember = clone(A.teammember);
    SAVE.abductTeam = clone(A.abductTeam || {});
  }));
  if (String(aS.favorite_team || '') !== String(bS.favorite_team || '')) map.set(acctReviewLine('fav', aS.favorite_team, bS.favorite_team), back(() => { SAVE.soul.favorite_team = aS.favorite_team; }));
}

// ---- Save check ----
// teamCheckItems(add): team record out of step (warning), team unknown to masters.db (note), favorite = own team (warning),
// kidnapper or prisoner from the own team (warning).
function teamCheckItems(add) {
  if (!SAVE || !RAW_SAV_ROOT) return;
  const soul = SAVE.soul || {}, cur = String(soul.team_id || ''), tm = SAVE.teammember;
  if (cur && Number(cur) > 0 && tm && typeof tm === 'object' && String(tm.tid) !== cur) {
    add('warning', `Your team record says ${escapeHtml(teamLabel(tm.tid))} but your team is ${escapeHtml(teamLabel(cur))}. The game keeps both the same.`, 'account',
      { label: 'Make the team record match', run: () => { SAVE.teammember = Object.assign({}, SAVE.teammember, { tid: Number(cur) }); return `Team record set to ${teamLabel(cur)}.`; } });
  }
  if (cur && Number(cur) > 0 && arr(AP && AP.teams).length && !arr(AP.teams).some(t => String(t.tid) === cur)) {
    add('note', `Your team (id ${escapeHtml(cur)}) isn't in this masters.db, so its name can't be shown.`, 'account');
  }
  const fav = String(soul.favorite_team || '');
  if (fav && fav === cur) {
    add('warning', `Your favorite team is your own team (${escapeHtml(teamLabel(cur))}). The game never has that.`, 'account',
      { label: 'Clear the favorite team', run: () => { SAVE.soul.favorite_team = ''; return 'Favorite team cleared.'; } });
  }
  if (cur && Number(cur) > 0) {
    // kidnap records as they will be downloaded (loaded record + the editor's team edits)
    const uid = acctUid(), ed = SAVE.abductTeam || {};
    const prisonAbids = new Set(arr(SAVE.prison).map(p => p && p.abid).filter(Boolean));
    const bad = [];
    for (const a0 of arr(RAW_SAV_ROOT.abduct)) {
      if (!a0 || !a0.abid) continue;
      const a = Object.assign({}, a0, ed[a0.abid] || {});
      if (String(a.vuid) === uid && String(a.cuid) !== uid && !ABDUCT_CLOSED.has(a.state) && String(a.ctid) === cur) bad.push({ a, key: 'ctid' });
      else if (prisonAbids.has(a.abid) && String(a.cuid) === uid && String(a.vtid) === cur) bad.push({ a, key: 'vtid' });
    }
    if (bad.length) {
      add('warning', `${bad.length} kidnap record${bad.length === 1 ? '' : 's'} put${bad.length === 1 ? 's' : ''} your own team on the other side (${bad.slice(0, 3).map(b => escapeHtml(b.a.charaname || '?')).join(', ')}): a fighter of yours held by your own team, or a Restroom prisoner from your own team.`, 'account',
        { label: 'Move them to another team', run: () => {
          const next = Object.assign({}, SAVE.abductTeam || {});
          let n = 0;
          for (const b of bad) { const to = teamOtherThan([ cur ]); if (!to) continue; next[b.a.abid] = Object.assign({}, next[b.a.abid] || {}, { [b.key]: Number(to) }); n++; }
          SAVE.abductTeam = next;
          return `${n} kidnap record${n === 1 ? '' : 's'} moved to another team.`;
        } });
    }
  }
}
