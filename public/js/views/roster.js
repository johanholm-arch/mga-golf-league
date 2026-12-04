// Players and teams. The same screens serve two places:
//  - the "Players and teams" tab: the current League Year; everyone can look, captains edit their own team;
//  - League setup (Commissioner): the year being set up, which may be a draft nobody else sees yet.
// Screens: teams list, team page (captain, players, add, delete), players list (search, filters),
// player record (one form with Save), add a player, and add several at once (paste or CSV).
import { core, send, isCommish, isCaptain, myPlayer, work, go, render as rerender } from '../core.js';
import { api } from '../api.js';
import { teamPlayers, personOf, roleOf, tname } from '../rules.js';
import { $, esc, attr, field, options, plural, avatar, back, title, seg, stepper, confirmDialog, toast, showError, download, copyText } from '../ui.js';

const ROLE_OPTS = [{ value: 'player', label: 'Player' }, { value: 'captain', label: 'Captain' }, { value: 'commissioner', label: 'Commissioner' }];
const ROLE_LABEL = { player: 'Player', captain: 'Captain', commissioner: 'Commissioner' };

/** Which year and tab the screens are working on. */
export function ctx() {
  if (core.tab === 'league') { const w = work(); return { ...w, tab: 'league', home: 'teams', homeLabel: 'Teams' }; }
  return { L: core.L, c: core.c, yearId: core.S.activeYearId, year: core.L.year, live: true, tab: 'roster', home: '', homeLabel: 'Players and teams' };
}
const withYear = (x, op) => ({ ...op, yearId: x.yearId });
const signedUp = p => core.accounts.includes(personOf(p));
const byName = (a, b) => a.name.localeCompare(b.name);
export const inviteLink = p => `${location.origin}${location.pathname}#join=${encodeURIComponent(core.joinCode)}${p ? '&p=' + encodeURIComponent(personOf(p)) : ''}`;
const canEditTeam = (x, t) => isCommish() || (x.live && isCaptain() && myPlayer() && myPlayer().team === t.id);
/** Fields the signed-in person may change on this player's record. */
function editable(x, p) {
  const me = myPlayer();
  if (isCommish()) return new Set(['name', 'team', 'role', 'hcp0', 'phone', 'email']);
  if (!x.live || !me) return new Set();
  if (me.id === p.id) return new Set(['name', 'phone', 'email']);
  if (isCaptain() && me.team === p.team) return new Set(['name', 'hcp0', 'phone', 'email']);
  return new Set();
}
const captainOf = (L, tid) => L.players.find(p => p.team === tid && roleOf(p) === 'captain') || null;

/** The screen for core.sub, or null if it is not one of these. */
export function screen(x, sub) {
  if (sub === x.home) return teamsScreen(x);
  if (sub.startsWith('team/')) return teamScreen(x, sub.slice(5));
  if (sub === 'players') return playersScreen(x, null);
  if (sub.startsWith('player/')) return playersScreen(x, sub.slice(7));
  if (sub === 'addplayer' || sub.startsWith('addplayer/')) return addPlayerScreen(x, sub.slice(10));
  if (sub === 'bulk') return bulkScreen(x);
  return null;
}

export function render() {
  const x = ctx();
  return screen(x, core.sub) || screen(x, '');
}

// ---------- teams ----------
function teamsScreen(x) {
  const L = x.L, ts = [...L.teams].sort(byName);
  const sizes = ts.map(t => teamPlayers(L, t.id).length), usual = mode(sizes);
  let h = x.tab === 'league' ? back('League setup', 'league', '', 'top') : '';
  h += title(x.tab === 'league' ? 'Teams' : 'Players and teams', `${plural(L.teams.length, 'team')} · ${plural(L.players.length, 'player')}`);
  if (isCommish()) h += `<div class="card"><div class="row" style="margin:0">${field('New team', '<input id="tn" maxlength="40" data-enter="addTeam" placeholder="Team name">')}<button class="btn primary" data-act="addTeam">+ Add team</button></div></div>`;
  h += '<div class="card">';
  if (!ts.length) h += '<p class="muted">No teams yet.</p>';
  h += `<div class="list">${ts.map((t, i) => {
    const n = sizes[i], cap = captainOf(L, t.id), boss = teamPlayers(L, t.id).find(p => roleOf(p) === 'commissioner');
    const flags = [];
    if (!cap && !boss && isCommish()) flags.push('<span class="pill rd">No captain</span>');
    if (!n) flags.push('<span class="pill y">No players</span>');
    else if (usual && n < usual && isCommish()) flags.push(`<span class="pill y">${n} players</span>`);
    return `<button class="li" data-act="go" data-tab="${x.tab}" data-sub="team/${attr(t.id)}"><span class="g"><b>${esc(t.name)}</b><small>${plural(n, 'player')}${cap ? ' · Captain ' + esc(cap.name) : ''}</small></span>${flags.join(' ')}<span class="chev"></span></button>`;
  }).join('')}</div>`;
  const loose = teamPlayers(L, '');
  if (loose.length) h += `<button class="li" data-act="pfilter" data-value="noteam" data-tab="${x.tab}"><span class="g"><b>No team</b><small>${plural(loose.length, 'player')} not on a team yet</small></span><span class="pill rd">Fix</span><span class="chev"></span></button>`;
  h += '</div>';
  h += `<div class="card"><button class="li" style="padding:0;min-height:0" data-act="go" data-tab="${x.tab}" data-sub="players"><span class="g"><b>All players</b><small>Find anyone by name${isCommish() ? ', see who has signed up, add players' : ''}</small></span><span class="chev"></span></button></div>`;
  return h;
}
const mode = a => { const f = {}; let best = 0, v = 0; a.forEach(n => { f[n] = (f[n] || 0) + 1; if (f[n] > best || (f[n] === best && n > v)) { best = f[n]; v = n; } }); return v; };

function teamScreen(x, tid) {
  const L = x.L, t = L.teams.find(q => q.id === tid);
  let h = back(x.homeLabel, x.tab, x.home);
  if (!t) return h + '<div class="card empty">That team no longer exists.</div>';
  const ps = teamPlayers(L, t.id).sort(byName), edit = canEditTeam(x, t), cap = captainOf(L, t.id), boss = ps.find(p => roleOf(p) === 'commissioner');
  h += title(t.name, plural(ps.length, 'player'));
  if (edit || isCommish()) {
    h += `<div class="card"><div class="form-grid">`;
    if (edit) h += `<div class="row" style="margin:0">${field('Team name', `<input id="team_name" value="${attr(t.name)}" maxlength="40" data-enter="renameTeam">`)}<button class="btn" data-act="renameTeam" data-team="${attr(t.id)}">Save name</button></div>`;
    if (isCommish()) h += field('Captain', `<select data-change="setCaptain" data-team="${attr(t.id)}">${options([{ value: '', label: 'No captain' }, ...ps.filter(p => roleOf(p) !== 'commissioner').map(p => ({ value: p.id, label: p.name }))], cap ? cap.id : '')}</select>`, `Captains can edit their team's details and starting handicaps, and add weeks, matchups and tee times.${boss ? ` ${boss.name} (Commissioner) can already do everything a captain can.` : ''}`);
    h += '</div></div>';
  } else h += `<div class="card"><p style="margin:0">Captain: <b>${cap ? esc(cap.name) : 'none'}</b></p></div>`;
  h += `<div class="card"><h2>Players (${ps.length})</h2><div class="list">${ps.map(p => playerRow(x, p, true)).join('') || '<p class="muted">No players on this team yet.</p>'}</div>`;
  if (isCommish()) h += `<button class="btn block" style="margin-top:10px" data-act="go" data-tab="${x.tab}" data-sub="addplayer/${attr(t.id)}">+ Add a player to ${esc(t.name)}</button>`;
  h += '</div>';
  if (isCommish()) h += `<div class="card"><button class="btn danger" data-act="deleteTeam" data-team="${attr(t.id)}" data-name="${attr(t.name)}">Delete team</button><p class="muted small">The team, its players and its matchups go to Recently deleted for 30 days.</p></div>`;
  return h;
}

function playerRow(x, p, onTeam) {
  const L = x.L, c = x.c, me = myPlayer(), mine = x.live && me && me.id === p.id;
  const bits = [onTeam ? null : tname(L, p.team), roleOf(p) !== 'player' ? ROLE_LABEL[roleOf(p)] : null, `hcp ${c.cur[p.id] ?? p.hcp0}`].filter(Boolean);
  const status = isCommish() ? (signedUp(p) ? '<span class="pill g">Signed up</span>' : '<span class="pill y">Not signed up</span>') : '';
  return `<button class="li ${mine ? 'me' : ''}" data-act="go" data-tab="${x.tab}" data-sub="player/${attr(p.id)}" data-name="${attr(p.name.toLowerCase())}">${avatar(p.name)}<span class="g"><b>${esc(p.name)}${mine ? '<span class="tag">You</span>' : ''}</b><small>${esc(bits.join(' · '))}</small></span>${status}<span class="chev"></span></button>`;
}

// ---------- players ----------
function playersScreen(x, pid) {
  const L = x.L, wide = window.matchMedia('(min-width: 960px)').matches, p = pid && L.players.find(q => q.id === pid);
  if (pid && !wide) return playerRecord(x, p, false);
  const f = core.ui.playerFilter;
  const all = [...L.players].sort(byName);
  const lists = { all, notsigned: all.filter(q => !signedUp(q)), captains: all.filter(q => roleOf(q) !== 'player'), noteam: all.filter(q => !q.team) };
  const show = lists[f] || all;
  let h = back(x.homeLabel, x.tab, x.home);
  h += title('Players', plural(L.players.length, 'player'));
  if (isCommish()) h += `<div class="btn-row" style="margin-bottom:12px"><button class="btn primary" data-act="go" data-tab="${x.tab}" data-sub="addplayer">+ Add a player</button><button class="btn" data-act="go" data-tab="${x.tab}" data-sub="bulk">Add several at once</button></div>`;
  const filters = [{ value: 'all', label: `All ${all.length}` }];
  if (isCommish()) filters.push({ value: 'notsigned', label: `Not signed up ${lists.notsigned.length}` });
  filters.push({ value: 'captains', label: `Captains ${lists.captains.length}` });
  if (lists.noteam.length) filters.push({ value: 'noteam', label: `No team ${lists.noteam.length}` });
  const list = `<div class="card"><input type="search" class="w" placeholder="Find a player" aria-label="Find a player" data-input="playerFind" autocomplete="off" style="margin-bottom:10px">${seg('Show', filters, f, 'pfilter', `data-tab="${x.tab}"`)}<div class="list" style="margin-top:6px">${show.map(q => playerRow(x, q, false)).join('') || '<p class="muted">Nobody here.</p>'}</div><p class="muted small hide" id="pfNone">Nobody by that name.</p></div>`;
  if (pid && wide) return h + `<div class="split with-panel"><div>${list}</div><div class="panel">${playerRecord(x, p, true)}</div></div>`;
  return h + list;
}

function playerRecord(x, p, panel) {
  const L = x.L;
  let h = panel ? '' : back('Players', x.tab, 'players');
  if (!p) return h + '<div class="card empty">That player is no longer on the list.</div>';
  const ed = editable(x, p), me = myPlayer(), mine = x.live && me && me.id === p.id;
  const top = `<div class="matchhead" style="margin-bottom:12px"><div class="row center" style="margin:0">${avatar(p.name, 'lg')}<div><h2 style="margin:0">${esc(p.name)}</h2><span class="muted small">${esc(tname(L, p.team))} · ${ROLE_LABEL[roleOf(p)]}</span></div></div>${panel ? `<button class="btn icon" data-act="go" data-tab="${x.tab}" data-sub="players" aria-label="Close">×</button>` : ''}</div>`;
  h += `<div class="card" data-form="1">${top}`;
  if (isCommish()) h += `<p style="margin-top:0">${signedUp(p) ? '<span class="pill g">Signed up</span>' : `<span class="pill y">Not signed up</span> ${core.joinCode ? `<button class="btn small" data-act="copyInvite" data-player="${attr(p.id)}">Copy invite link</button>` : ''}`}</p>`;
  if (!ed.size) {
    h += `<ul class="list"><li class="li"><span class="g">Team</span><b>${esc(tname(L, p.team))}</b></li><li class="li"><span class="g">Role</span><b>${ROLE_LABEL[roleOf(p)]}</b></li><li class="li"><span class="g">Handicap</span><b>${x.c.cur[p.id] ?? p.hcp0}</b></li>${p.phone ? `<li class="li"><span class="g">Phone</span><a href="tel:${attr(p.phone)}">${esc(p.phone)}</a></li>` : ''}${p.email ? `<li class="li"><span class="g">Email</span><a href="mailto:${attr(p.email)}">${esc(p.email)}</a></li>` : ''}</ul>`;
    return h + `<p class="muted small">Phone numbers and email addresses are only shown to the player, their captain and the Commissioner.</p></div>`;
  }
  const txt = (k, label, type = 'text', max = 60, auto = 'off') => ed.has(k) ? field(label, `<input id="pf_${k}" type="${type}" value="${attr(p[k] || '')}" maxlength="${max}" autocomplete="${auto}">`) : (p[k] ? `<div class="f"><span class="fl">${label}</span><span>${esc(p[k])}</span></div>` : '');
  h += `<div class="form-grid">${txt('name', 'Name')}`;
  if (ed.has('team')) h += field('Team', `<select id="pf_team">${options(L.teams.map(t => ({ value: t.id, label: t.name })), p.team, p.team ? '' : 'Pick a team')}</select>`);
  if (ed.has('role')) h += `<div class="f"><span class="fl">Role</span>${seg('Role', ROLE_OPTS, roleOf(p), 'segPick', 'data-target="pf_role"')}<input type="hidden" id="pf_role" value="${roleOf(p)}"></div>`;
  if (ed.has('hcp0')) h += field('Starting handicap', stepper('pf_hcp0', p.hcp0, 0, 18, 'Starting handicap'), `Used until they've played a round. ${x.c.cur[p.id] != null && (x.c.hist[p.id] || []).length ? `Their handicap now is ${x.c.cur[p.id]}.` : ''}`);
  h += txt('phone', 'Phone', 'tel', 30) + txt('email', 'Email', 'email', 120);
  h += `</div><button class="btn primary block big" style="margin-top:16px" data-act="savePlayer" data-player="${attr(p.id)}">Save changes</button>`;
  if (isCommish()) {
    const btns = [];
    if (signedUp(p) && !mine) btns.push(`<button class="btn" data-act="resetLogin" data-person="${attr(personOf(p))}" data-name="${attr(p.name)}">Reset PIN</button>`);
    btns.push(`<button class="btn danger" data-act="deletePlayer" data-player="${attr(p.id)}" data-name="${attr(p.name)}">Remove</button>`);
    h += `<div class="btn-row" style="margin-top:10px">${btns.join('')}</div>`;
  }
  if (mine) h += '<p class="muted small">You can also change your own details in My account.</p>';
  return h + '</div>';
}

function addPlayerScreen(x, tid) {
  const L = x.L;
  let h = back(tid ? tname(L, tid) : 'Players', x.tab, tid ? 'team/' + tid : 'players');
  if (!isCommish()) return h + '<div class="card empty">Only the Commissioner can add players.</div>';
  h += title('Add a player');
  if (!L.teams.length) return h + `<div class="card empty">Add a team first. Every player belongs to a team.<br><button class="btn" data-act="go" data-tab="${x.tab}" data-sub="${x.home}">Teams</button></div>`;
  h += `<div class="card" data-form="1"><div class="form-grid">${field('Name', '<input id="ap_name" maxlength="60" autocomplete="off" data-enter="addPlayer">')}${field('Team', `<select id="ap_team">${options(L.teams.map(t => ({ value: t.id, label: t.name })), tid || '', tid ? '' : 'Pick a team')}</select>`)}${field('Starting handicap', stepper('ap_hcp', 0, 0, 18, 'Starting handicap'), '9-hole, 0 to 18. Replaced by their real handicap after their first round.')}${field('Phone (optional)', '<input id="ap_phone" type="tel" autocomplete="off" maxlength="30">')}${field('Email (optional)', '<input id="ap_email" type="email" autocomplete="off" maxlength="120">')}</div>
    <button class="btn primary block big" style="margin-top:16px" data-act="addPlayer">Add player</button></div>
    <p class="muted small">Adding a lot of players? <button class="btn link" data-act="go" data-tab="${x.tab}" data-sub="bulk">Add several at once</button> by pasting a list.</p>`;
  return h;
}

// ---------- add several at once ----------
const lev = (a, b) => { const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; };
/** Split one line of a pasted list or CSV file into fields (handles quotes and tabs). */
function splitLine(line) {
  const sep = line.includes('\t') ? '\t' : ','; const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) { const ch = line[i]; if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; } else if (ch === sep && !q) { out.push(cur); cur = ''; } else cur += ch; }
  out.push(cur); return out.map(s => s.trim());
}
/** Turn pasted text into rows: { name, teamText, team, teamName, hcp0, phone, email, problem, note }. */
export function parseBulk(text, teams) {
  const lines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length && /name/i.test(lines[0]) && /team/i.test(lines[0])) lines.shift();   // header row from the template
  return lines.slice(0, 200).map(line => {
    const [name = '', teamText = '', ...rest] = splitLine(line), r = { name: name.slice(0, 60), teamText, team: '', teamName: '', hcp0: 0, phone: '', email: '', problem: '', note: '' };
    rest.forEach(v => { if (!v) return; if (v.includes('@')) r.email = v; else if (/^\d{1,2}$/.test(v) && !r.hcpSet) { r.hcp0 = Math.min(18, +v); r.hcpSet = true; } else r.phone = r.phone || v; });
    delete r.hcpSet;
    if (!r.name) { r.problem = 'No name: this line is left out'; return r; }
    const tl = teamText.toLowerCase(), exact = teams.find(t => t.name.toLowerCase() === tl);
    if (exact) { r.team = exact.id; return r; }
    if (!teamText) { r.problem = 'Pick a team'; return r; }
    const close = teams.map(t => ({ t, d: lev(t.name.toLowerCase(), tl) })).filter(x => x.d <= 2 || x.t.name.toLowerCase().startsWith(tl) || tl.startsWith(x.t.name.toLowerCase())).sort((a, b) => a.d - b.d)[0];
    if (close) { r.team = close.t.id; r.note = `"${teamText}" looks like ${close.t.name}`; return r; }
    r.teamName = teamText.slice(0, 40); r.note = `New team: ${r.teamName}`; return r;
  });
}

function bulkScreen(x) {
  const L = x.L, b = core.ui.bulk && core.ui.bulk.yearId === x.yearId ? core.ui.bulk : (core.ui.bulk = { yearId: x.yearId, text: '', rows: null });
  let h = back('Players', x.tab, 'players');
  if (!isCommish()) return h + '<div class="card empty">Only the Commissioner can add players.</div>';
  h += title('Add several players');
  const input = `<div class="card"><p style="margin-top:0">One player per line: <b>Name, Team, Starting handicap, Phone, Email</b>. Phone and email can be left out. You can paste straight from an email or a spreadsheet.</p>
    <div class="btn-row" style="margin-bottom:10px"><button class="btn" data-act="bulkUpload">Upload a spreadsheet (CSV)</button><button class="btn" data-act="bulkTemplate">Download a template</button></div>
    <label class="f"><span class="fl">Paste or type here</span><textarea id="bulk_text" class="bulk-box" spellcheck="false" placeholder="Walt Owens, Fore Play, 9, 555-0190&#10;Hank Hayes, Birdie Boys, 8">${esc(b.text)}</textarea></label>
    <button class="btn primary block" style="margin-top:10px" data-act="bulkCheck">Check the list</button><input type="file" id="bulkFile" accept=".csv,text/csv,text/plain" hidden></div>`;
  let prev = '';
  if (b.rows) {
    const ok = b.rows.filter(r => r.name && (r.team || r.teamName)), look = b.rows.filter(r => r.problem || r.note);
    prev = `<div class="card"><h2>Preview: ${plural(ok.length, 'player')} ready${look.length ? `, ${look.length} ${look.length === 1 ? 'needs' : 'need'} a look` : ''}</h2><ul class="list">`;
    prev += b.rows.map((r, i) => {
      const teamOpts = [...L.teams.map(t => ({ value: t.id, label: t.name })), ...(r.teamText && !L.teams.some(t => t.name.toLowerCase() === r.teamText.toLowerCase()) ? [{ value: 'new:' + r.teamText, label: `New team: ${r.teamText}` }] : [])];
      const val = r.team || (r.teamName ? 'new:' + r.teamName : ''), flag = r.problem || r.note;
      const facts = [`Starting handicap ${r.hcp0}`, r.phone, r.email].filter(Boolean).join(' · ');
      return `<li class="li" style="flex-wrap:wrap;align-items:flex-start"><span class="ck ${flag ? 'w' : 'y'}" aria-label="${flag ? 'Needs a look' : 'Ready'}">${flag ? '!' : '✓'}</span><span class="g"><b>${r.name ? esc(r.name) : '<span class="muted">(no name)</span>'}</b><small>${esc(flag || facts)}</small>${r.name ? `${flag ? `<small>${esc(facts)}</small>` : ''}<select data-change="bulkTeam" data-i="${i}" aria-label="Team for ${attr(r.name)}" style="width:100%;margin-top:6px">${options(teamOpts, val, 'Pick a team')}</select>` : ''}</span></li>`;
    }).join('');
    prev += `</ul><div class="btn-row" style="margin-top:12px"><button class="btn" data-act="bulkCancel">Cancel</button><button class="btn primary" data-act="bulkAdd" ${ok.length ? '' : 'disabled'}>Add ${plural(ok.length, 'player')}</button></div><p class="muted small">Team names that don't match are flagged with a suggested fix, so nobody is added to the wrong team. Check the flagged lines, then add.</p></div>`;
  }
  return h + `<div class="bulk-grid">${input}${prev}</div>`;
}

// ---------- actions ----------
export const actions = {
  async addTeam() { const x = ctx(), name = $('tn').value.trim(); if (!name) return showError('Type a team name first.'); const r = await send(withYear(x, { type: 'addTeam', name })); if (r) { toast(`Added ${name}`); const i = $('tn'); if (i) { i.value = ''; i.focus(); } } },
  async renameTeam(d) { const x = ctx(), name = $('team_name').value.trim(); if (!name) return showError('A team name can\'t be empty.'); core.formOpen = false; if (await send(withYear(x, { type: 'renameTeam', teamId: d.team || core.sub.slice(5), name }))) toast('Team name saved'); },
  async deleteTeam(d) {
    const x = ctx(), n = teamPlayers(x.L, d.team).length;
    if (!await confirmDialog({ title: `Delete ${d.name}?`, text: `This removes the team${n ? `, its ${plural(n, 'player')}` : ''} and its matchups from the schedule. You can restore it from Recently deleted in League setup for 30 days.`, ok: 'Delete team', danger: true })) return;
    if (await send(withYear(x, { type: 'deleteTeam', teamId: d.team }))) { toast(`${d.name} moved to Recently deleted`); go(x.tab, x.home, { replace: true }); }
  },
  pfilter(d) { core.ui.playerFilter = d.value; const x = ctx(); if (!core.sub.startsWith('player')) go(x.tab, 'players'); else rerender(true); },
  async savePlayer(d) {
    const x = ctx(), p = x.L.players.find(q => q.id === d.player); if (!p) return;
    const ed = editable(x, p), fields = {};
    for (const k of ed) { const el = $('pf_' + k); if (!el) continue; let v = el.value; if (k === 'hcp0') v = Math.max(0, Math.min(18, Math.round(+v) || 0)); if (String(v).trim() !== String(p[k] ?? '')) fields[k] = typeof v === 'string' ? v.trim() : v; }
    if ('name' in fields && !fields.name) return showError('A player\'s name can\'t be empty.');
    if ('team' in fields && !fields.team) return showError('Pick a team for the player.');
    if (!Object.keys(fields).length) { core.formOpen = false; return toast('Nothing to save: no changes'); }
    core.formOpen = false;
    if (await send(withYear(x, { type: 'editPlayer', playerId: p.id, fields }), { force: true })) toast(`Saved ${fields.name || p.name}`);
  },
  async deletePlayer(d) {
    const x = ctx();
    if (!await confirmDialog({ title: `Remove ${d.name}?`, text: 'Their past scores stay on the scorecards. You can restore them from Recently deleted in League setup for 30 days.', ok: 'Remove player', danger: true })) return;
    core.formOpen = false;
    if (await send(withYear(x, { type: 'deletePlayer', playerId: d.player }))) { toast(`${d.name} moved to Recently deleted`); go(x.tab, 'players', { replace: true }); }
  },
  async resetLogin(d) {
    if (!await confirmDialog({ title: `Reset ${d.name}'s PIN?`, text: 'Their PIN is cleared and any phone or computer they are signed in on is signed out. They set up their account again with the join code, or with their invite link.', ok: 'Reset PIN' })) return;
    try { await api('/reset', { method: 'POST', body: JSON.stringify({ person: d.person }) }); core.accounts = core.accounts.filter(x => x !== d.person); rerender(true); toast(`${d.name} can now choose a new PIN`); } catch (e) { showError(e.message); }
  },
  async copyInvite(d) { const p = ctx().L.players.find(q => q.id === d.player); if (p && await copyText(inviteLink(p))) toast(`Invite link for ${p.name} copied. Paste it into a text or email.`); else showError('Could not copy the link. Long-press it on the Invites screen instead.'); },
  async addPlayer() {
    const x = ctx(), name = $('ap_name').value.trim(), team = $('ap_team').value;
    if (!name) return showError('Type the player\'s name first.'); if (!team) return showError('Pick a team for the player.');
    core.formOpen = false;
    const r = await send(withYear(x, { type: 'addPlayer', name, team, hcp0: $('ap_hcp').value, phone: $('ap_phone').value, email: $('ap_email').value }), { force: true });
    if (r) { toast(`Added ${name}. Add another, or go back.`); const i = $('ap_name'); if (i) i.focus(); }
  },
  bulkCheck() { const x = ctx(), text = $('bulk_text').value; core.ui.bulk = { yearId: x.yearId, text, rows: parseBulk(text, x.L.teams) }; if (!core.ui.bulk.rows.length) showError('There is nothing to check yet. Paste or type the players first.'); rerender(true); },
  bulkCancel() { core.ui.bulk = null; rerender(true); },
  bulkTemplate() { download('players-template.csv', 'Name,Team,Starting handicap,Phone,Email\nWalt Owens,Fore Play,9,555-0190,walt@example.com\n', 'text/csv'); },
  bulkUpload() {
    const f = $('bulkFile'); f.value = '';
    f.onchange = async () => { const file = f.files[0]; if (!file) return; if (file.size > 200_000) return showError('That file is too big for a list of players.'); const text = await file.text(), x = ctx(); core.ui.bulk = { yearId: x.yearId, text, rows: parseBulk(text, x.L.teams) }; rerender(true); };
    f.click();
  },
  async bulkAdd() {
    const x = ctx(), rows = (core.ui.bulk && core.ui.bulk.rows || []).filter(r => r.name && (r.team || r.teamName));
    if (!rows.length) return;
    const r = await send(withYear(x, { type: 'addPlayers', players: rows.map(q => ({ name: q.name, team: q.team || undefined, teamName: q.team ? undefined : q.teamName, hcp0: q.hcp0, phone: q.phone, email: q.email })) }), { force: true });
    if (r) { core.ui.bulk = null; toast(`Added ${plural(r.result.added, 'player')}${r.result.newTeams ? ` and ${plural(r.result.newTeams, 'new team')}` : ''}`); go(x.tab, 'players', { replace: true }); }
  },
};
export const changes = {
  setCaptain(d, el) { const x = ctx(); send(withYear(x, { type: 'setCaptain', teamId: d.team, playerId: el.value })).then(r => { if (r) toast(el.value ? `${x.L.players.find(p => p.id === el.value)?.name || 'Captain'} is now captain` : 'Captain removed'); }); },
  bulkTeam(d, el) { const r = core.ui.bulk && core.ui.bulk.rows[+d.i]; if (!r) return; if (el.value.startsWith('new:')) { r.team = ''; r.teamName = el.value.slice(4); } else { r.team = el.value; r.teamName = ''; } r.problem = r.team || r.teamName ? '' : 'Pick a team'; r.note = r.teamName ? `New team: ${r.teamName}` : ''; rerender(true); },
};
export const inputs = {
  playerFind(d, el) {
    const q = el.value.trim().toLowerCase(); let any = false;
    document.querySelectorAll('#view .list [data-name]').forEach(li => { const show = !q || li.dataset.name.includes(q); li.classList.toggle('hide', !show); if (show) any = true; });
    const n = $('pfNone'); if (n) n.classList.toggle('hide', any);
  },
};
