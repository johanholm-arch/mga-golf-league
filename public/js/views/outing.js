// Year-end outing: "I'm in" / "Can't go" for the Scramble and the Banquet, with a clear "no answer yet",
// and the Commissioner's balanced Scramble groups.
import { core, send, isCommish, isCaptain, myPlayer, signedIn } from '../core.js';
import { teamPlayers, pname, teeMinutes } from '../rules.js';
import { $, esc, attr, field, plural, options, back, title, stepper, confirmDialog, toast, openPrint } from '../ui.js';

const KEYS = [['eoyScramble', 'Scramble'], ['eoyBanquet', 'Banquet']];
const canRsvp = p => { const me = myPlayer(); return isCommish() || (me && (me.id === p.id || (isCaptain() && me.team === p.team))); };
const ans = (p, k) => k in p ? (p[k] ? 'in' : 'out') : 'none';
const count = (L, k, v) => L.players.filter(p => ans(p, k) === v).length;

/** The two big answer buttons for one player and one event. */
export function rsvpButtons(p, key) {
  const a = ans(p, key), dis = canRsvp(p) ? '' : 'disabled';
  return `<div class="btn-row" style="flex:0 1 auto"><button class="btn ${a === 'in' ? 'on' : ''}" aria-pressed="${a === 'in'}" data-act="rsvp" data-player="${attr(p.id)}" data-key="${key}" data-value="${a === 'in' ? '' : 'true'}" ${dis}>${a === 'in' ? '✓ ' : ''}I'm in</button><button class="btn ${a === 'out' ? 'on' : ''}" aria-pressed="${a === 'out'}" data-act="rsvp" data-player="${attr(p.id)}" data-key="${key}" data-value="${a === 'out' ? '' : 'false'}" ${dis}>${a === 'out' ? '✓ ' : ''}Can't go</button></div>`;
}

export function render() {
  if (core.sub === 'groups') return groupsScreen();
  if (core.sub.startsWith('list/')) return listScreen(core.sub.slice(5));
  const L = core.L, me = myPlayer();
  let h = title('Year-end outing');
  if (!L.players.length) return h + '<div class="card empty">No players yet.</div>';
  if (!signedIn()) h += '<p class="notice">Sign in to answer for yourself.</p>';
  for (const [k, label] of KEYS) {
    h += `<div class="card"><div class="matchhead"><h2 style="margin:0">${label}</h2><span class="pill g b">${count(L, k, 'in')} coming</span></div>`;
    if (me) h += `${ans(me, k) === 'none' ? '<p class="muted small" style="margin-top:0">You haven\'t answered yet.</p>' : ''}${rsvpButtons(me, k)}`;
    h += '</div>';
  }
  const gs = L.eoyGroups || [], mine = me && gs.findIndex(g => g.players.includes(me.id));
  if (gs.length || isCommish()) h += `<div class="card"><button class="li" style="padding:0;min-height:0" data-act="go" data-tab="outing" data-sub="groups"><span class="g"><b>Scramble groups</b><small>${mine != null && mine >= 0 ? `You're in Group ${mine + 1}${gs[mine].tee ? ' · ' + esc(gs[mine].tee) : ''}` : gs.length ? plural(gs.length, 'group') : 'Not made yet'}</small></span><span class="chev"></span></button></div>`;
  const say = { in: 'In', out: 'Can\'t', none: '<span class="muted">No answer</span>' };
  const grp = t => {
    const ps = teamPlayers(L, t.id); if (!ps.length) return '';
    return `<div class="card"><h2>${esc(t.name)}${isCaptain() && me && me.team === t.id && !isCommish() ? ' <span class="muted small">(you can answer for your team)</span>' : ''}</h2><div class="scroll"><table><tr><th>Player</th><th>Scramble</th><th>Banquet</th></tr>${ps.map(p => `<tr><td>${esc(p.name)}</td>${KEYS.map(([k, label]) => `<td>${canRsvp(p) && !(me && me.id === p.id) ? `<select data-change="rsvpFor" data-player="${attr(p.id)}" data-key="${k}" aria-label="${attr(p.name)} ${label}">${options([{ value: 'none', label: 'No answer' }, { value: 'in', label: 'In' }, { value: 'out', label: 'Can\'t go' }], ans(p, k))}</select>` : say[ans(p, k)]}</td>`).join('')}</tr>`).join('')}</table></div></div>`;
  };
  h += [...L.teams].sort((a, b) => a.name.localeCompare(b.name)).map(grp).join('') + grp({ id: '', name: 'No team' });
  return h;
}

function listScreen(which) {
  const L = core.L, k = 'eoyScramble', v = { in: 'in', out: 'out', none: 'none' }[which] || 'none';
  const ps = L.players.filter(p => ans(p, k) === v).sort((a, b) => a.name.localeCompare(b.name));
  return back('Scramble groups', 'outing', 'groups') + title({ in: 'Coming to the Scramble', out: 'Can\'t go to the Scramble', none: 'No answer yet' }[v], plural(ps.length, 'player'))
    + `<div class="card">${ps.length ? `<ul class="list">${ps.map(p => `<li class="li"><span class="g"><b>${esc(p.name)}</b><small>${esc((L.teams.find(t => t.id === p.team) || { name: 'No team' }).name)}</small></span></li>`).join('')}</ul>` : '<p class="muted">Nobody.</p>'}</div>`;
}

function groupsScreen() {
  const L = core.L, c = core.c, gs = L.eoyGroups || [], k = 'eoyScramble';
  let h = back('Year-end outing', 'outing') + title('Scramble groups');
  h += `<div class="kv" style="margin-bottom:16px">${[['in', 'Coming'], ['out', 'Can\'t go'], ['none', 'No answer']].map(([v, label]) => `<button class="card" style="margin:0;flex:1 1 90px;text-align:left;font:inherit;color:inherit;cursor:pointer" data-act="go" data-tab="outing" data-sub="list/${v}"><b class="big-n">${count(L, k, v)}</b><br><span class="muted small">${label}</span></button>`).join('')}</div>`;
  if (isCommish()) h += `<div class="card"><div class="row center">${field('Players per group', stepper('eoy_size', L.eoyGroupSize || 4, 2, 8, 'Players per group'))}</div><div class="btn-row"><button class="btn primary" data-act="genGroups">${gs.length ? 'Regenerate' : 'Make the groups'}</button>${gs.length ? '<button class="btn" data-act="printGroups">Print sheet</button><button class="btn danger" data-act="clearGroups">Clear</button>' : ''}</div><p class="muted small">Groups are made from everyone who said they're in, balanced by handicap so no group is stacked. Swap players afterwards if you like.</p></div>`;
  else if (gs.length) h += `<div class="btn-row" style="margin-bottom:16px"><button class="btn" data-act="printGroups">Print sheet</button></div>`;
  if (!gs.length) return h + `<div class="card empty">${isCommish() ? 'No groups yet.' : 'Groups appear here once the Commissioner makes them.'}</div>`;
  const all = gs.flatMap((g, gi) => g.players.map(pid => ({ pid, gi }))), me = myPlayer();
  gs.forEach((g, gi) => {
    h += `<div class="card ${me && g.players.includes(me.id) ? 'hi' : ''}"><div class="matchhead"><h2 style="margin:0">Group ${gi + 1}</h2>${isCaptain() ? `<input class="short" value="${attr(g.tee || '')}" placeholder="Tee time" aria-label="Group ${gi + 1} tee time" data-change="groupTee" data-group="${attr(g.id)}">` : (g.tee ? `<span class="pill b">${esc(g.tee)}</span>` : '')}</div>
      <ul class="list">${g.players.map(pid => `<li class="li"><span class="g"><b>${esc(pname(L, pid))}</b><small>hcp ${c.cur[pid] ?? '–'}</small></span>${isCommish() ? `<select data-change="swap" data-a="${attr(pid)}" aria-label="Swap ${attr(pname(L, pid))} with" style="max-width:48%">${options(all.filter(x => x.pid !== pid).map(x => ({ value: x.pid, label: `Group ${x.gi + 1}: ${pname(L, x.pid)}` })), '', 'Swap with…')}</select>` : ''}</li>`).join('')}</ul></div>`;
  });
  return h;
}

export const actions = {
  async rsvp(d) { const value = d.value === '' ? null : d.value === 'true'; if (await send({ type: 'setRsvp', playerId: d.player, key: d.key, value })) toast(value === null ? 'Answer cleared' : value ? 'You\'re in' : 'Thanks for letting us know'); },
  async genGroups() { const gs = core.L.eoyGroups || []; if (gs.length && !await confirmDialog({ title: 'Regenerate the groups?', text: 'The current groups and any swaps are replaced.', ok: 'Regenerate' })) return; const r = await send({ type: 'generateGroups', size: $('eoy_size').value }); if (r) toast(`Made ${plural(r.result.groups, 'group')}`); },
  async clearGroups() { if (!await confirmDialog({ title: 'Clear the scramble groups?', ok: 'Clear', danger: true })) return; await send({ type: 'clearGroups' }); },
  printGroups() {
    const L = core.L, gs = [...(L.eoyGroups || [])].map((g, i) => ({ g, i })).sort((a, b) => teeMinutes(a.g.tee) - teeMinutes(b.g.tee));
    const rows = gs.map(({ g, i }) => `<tr><td>${esc(g.tee || '—')}</td><td>Group ${i + 1}: ${esc(g.players.map(id => pname(L, id)).join(', '))}</td><td></td><td></td><td></td><td></td></tr>`).join('');
    openPrint(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Scramble sign-in sheet</title><style>body{font:15px/1.4 Georgia,serif;color:#000;margin:30px}h1{font-size:22px;margin:0 0 2px}table{width:100%;border-collapse:collapse;margin-top:16px;table-layout:fixed}th,td{border:1px solid #000;padding:12px 8px;text-align:left;overflow-wrap:break-word}th{background:#eee;font-size:13px}col.tt{width:11%}col.mu{width:37%}col.pl{width:13%}@media print{body{margin:0}}</style></head><body><h1>${esc(L.settings.leagueName)} — Year-end Scramble</h1><p style="margin:0;color:#333">Sign-in sheet</p><table><colgroup><col class="tt"><col class="mu"><col class="pl"><col class="pl"><col class="pl"><col class="pl"></colgroup><tr><th>Tee time</th><th>Group</th><th></th><th></th><th></th><th></th></tr>${rows}</table><script>window.onload=()=>setTimeout(()=>window.print(),200)<\/script></body></html>`);
  },
};
export const changes = {
  rsvpFor(d, el) { send({ type: 'setRsvp', playerId: d.player, key: d.key, value: el.value === 'none' ? null : el.value === 'in' }); },
  groupTee(d, el) { send({ type: 'setGroupTee', groupId: d.group, tee: el.value }); },
  swap(d, el) { if (el.value) send({ type: 'swapGroupPlayers', a: d.a, b: el.value }); },
};
