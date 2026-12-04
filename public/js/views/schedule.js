// Schedule: one week at a time. Week buttons across the top, a card per matchup with its tee time,
// and an Edit week screen for captains and the Commissioner.
import { core, send, isCommish, isCaptain, myPlayer, go, render as rerender } from '../core.js';
import { WTYPES, sortedWeeks, matches, tname, matchPoints, localToday, addDays, teeMinutes, thisWeek } from '../rules.js';
import { $, esc, attr, field, options, fmtDate, fmtShort, pts, back, title, confirmDialog, toast, showError, openPrint } from '../ui.js';

const fmtOpts = WTYPES.map(t => ({ value: t, label: t }));
const hasResults = w => Object.keys(core.c.res[w.id] || {}).length > 0 || matches(w).some(m => matchPoints(core.L, core.c, w, m).ready);

export function render() {
  if (core.sub.startsWith('edit/')) return editWeek(core.sub.slice(5));
  if (core.sub === 'add') return addWeekScreen();
  const L = core.L, W = sortedWeeks(L), me = myPlayer();
  let h = title('Schedule');
  if (L.teams.length < 2) return h + `<div class="card empty">The schedule needs at least two teams.${isCommish() ? '<br><button class="btn primary" data-act="go" data-tab="league" data-sub="teams">Add teams</button>' : ''}</div>`;
  if (!W.length) return h + `<div class="card empty">No weeks on the schedule yet.<br>${isCommish() ? '<button class="btn primary" data-act="go" data-tab="league" data-sub="schedule">Make the schedule</button> ' : ''}${isCaptain() ? '<button class="btn" data-act="go" data-tab="schedule" data-sub="add">Add a single week</button>' : ''}</div>`;
  const cur = thisWeek(L);
  if (!core.ui.schedWk || !W.find(w => w.id === core.ui.schedWk)) core.ui.schedWk = cur.id;
  const w = W.find(x => x.id === core.ui.schedWk);
  h += `<div class="chips" id="wkchips" role="group" aria-label="Weeks">${W.map((x, i) => `<button class="${x === w ? 'on' : hasResults(x) ? 'done' : ''}" data-act="schedPick" data-week="${attr(x.id)}" aria-pressed="${x === w}">Wk ${i + 1}<small>${esc(fmtDate(x.date, { month: 'short', day: 'numeric' }))}</small></button>`).join('')}</div>`;
  const today = localToday(), lbl = w !== cur ? '' : w.date >= addDays(today, -6) && w.date <= addDays(today, 6) ? 'This week' : w.date > today ? 'Next up' : '';
  h += `<div class="card"><div class="matchhead"><h2>${esc(fmtShort(w.date))}${lbl ? ` <span class="status in">${lbl}</span>` : ''}</h2><span class="pill">${esc(w.type)}</span></div>`;
  h += `<p class="muted small" style="margin-top:0">${w.bye ? `Bye: ${esc(tname(L, w.bye))}` : matches(w).length ? 'No bye this week' : ''}</p>`;
  const ms = [...matches(w)].sort((a, b) => teeMinutes(a.tee) - teeMinutes(b.tee));
  if (!ms.length) h += '<p class="muted">No matchups this week. Every team\'s net score counts.</p>';
  h += ms.map(m => {
    const mp = matchPoints(L, core.c, w, m), mine = me && (m.a === me.team || m.b === me.team);
    const side = (tid, p) => `<div><span>${esc(tname(L, tid))}${mine && tid === me.team ? '<span class="tag">Your match</span>' : ''}</span>${mp.ready ? `<span>${pts(p)}</span>` : ''}</div>`;
    return `<button class="mcard ${mine ? 'mine' : ''}" style="width:100%;font:inherit;color:inherit;text-align:left;cursor:pointer" data-act="openMatch" data-week="${attr(w.id)}" data-matchup="${attr(m.id)}" aria-label="${attr(tname(L, m.a))} versus ${attr(tname(L, m.b))}${m.tee ? ' at ' + attr(m.tee) : ''}"><span class="g">${side(m.a, mp.a)}${side(m.b, mp.b)}</span><span class="tee">${esc(m.tee || '')}${mp.forfeit ? '<br><small>forfeit</small>' : ''}</span></button>`;
  }).join('');
  h += `<div class="btn-row" style="margin-top:12px"><button class="btn" data-act="printSignIn" data-week="${attr(w.id)}">Print sign-in sheet</button>${isCaptain() ? `<button class="btn" data-act="go" data-tab="schedule" data-sub="edit/${attr(w.id)}">Edit week</button>` : ''}</div>`;
  h += `<p class="muted small">Tap a match to see its scorecard. Pairs are chosen on the Scores screen.</p></div>`;
  return h;
}

export function update() {
  const c = $('wkchips'), on = c && c.querySelector('.on');
  if (c && on) c.scrollLeft = on.offsetLeft - c.offsetLeft - c.clientWidth / 2 + on.clientWidth / 2;
}

function addWeekCard(title2) {
  return `<div class="card"><h2>${esc(title2)}</h2><div class="row">${field('Date', `<input id="nw_date" type="date" class="date" value="${localToday()}">`)}${field('Format', `<select id="nw_fmt">${options(fmtOpts, 'Regular')}</select>`)}<button class="btn primary" data-act="addWeek">Add week</button></div><p class="muted small">Adds an empty league night. Add its matchups on the next screen.</p></div>`;
}
function addWeekScreen() {
  if (!isCaptain()) return back('Schedule', 'schedule') + '<div class="card empty">Only captains and the Commissioner can add weeks.</div>';
  return back('Schedule', 'schedule') + title('Add a week') + addWeekCard('New league night');
}

function editWeek(wid) {
  const L = core.L, w = L.weeks.find(x => x.id === wid);
  let h = back('Schedule', 'schedule');
  if (!w) return h + '<div class="card empty">That week is no longer on the schedule.</div>';
  if (!isCaptain()) return h + '<div class="card empty">Only captains and the Commissioner can edit a week.</div>';
  h += title('Edit week', `${esc(fmtDate(w.date))} · changes save as you go`);
  h += `<div class="card">${field('Format', `<select data-change="weekType" data-week="${attr(w.id)}">${options(fmtOpts, w.type || 'Regular')}</select>`)}</div>`;
  const ms = [...matches(w)].sort((a, b) => teeMinutes(a.tee) - teeMinutes(b.tee));
  h += `<div class="card"><h2>Matchups</h2>`;
  if (!ms.length) h += '<p class="muted">No matchups yet.</p>';
  h += ms.map(m => `<div class="prow"><span class="g"><b>${esc(tname(L, m.a))} v ${esc(tname(L, m.b))}</b></span><input class="short" value="${attr(m.tee || '')}" placeholder="Tee time" aria-label="Tee time for ${attr(tname(L, m.a))} v ${attr(tname(L, m.b))}" data-change="tee" data-week="${attr(w.id)}" data-matchup="${attr(m.id)}"><button class="btn icon danger" data-act="deleteMatchup" data-week="${attr(w.id)}" data-matchup="${attr(m.id)}" aria-label="Remove ${attr(tname(L, m.a))} v ${attr(tname(L, m.b))}">×</button></div>`).join('');
  const teamOpts = L.teams.map(t => ({ value: t.id, label: t.name }));
  h += `<h3>Add a matchup</h3><div class="row">${field('Home', `<select id="ma_${attr(w.id)}">${options(teamOpts, '')}</select>`)}${field('Away', `<select id="mb_${attr(w.id)}">${options(teamOpts, L.teams[1] ? L.teams[1].id : '')}</select>`)}${field('Tee time', `<input id="mt_${attr(w.id)}" class="short" placeholder="e.g. 5:30 PM">`)}<button class="btn" data-act="addMatchup" data-week="${attr(w.id)}">Add</button></div></div>`;
  h += addWeekCard('Add another week');
  if (isCommish()) h += `<div class="card"><button class="btn danger" data-act="deleteWeek" data-week="${attr(w.id)}">Delete this week</button><p class="muted small">Commissioner only. The week, its matchups and any scores go to Recently deleted for 30 days.</p></div>`;
  return h;
}

export function signInSheet(w) {
  const L = core.L;
  const ms = matches(w).sort((a, b) => teeMinutes(a.tee) - teeMinutes(b.tee));
  const rows = ms.length ? ms.map(m => `<tr><td>${esc(m.tee || '—')}</td><td>${esc(tname(L, m.a))} vs ${esc(tname(L, m.b))}</td><td></td><td></td><td></td><td></td></tr>`).join('') : '<tr><td colspan="6">No matchups scheduled this week.</td></tr>';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(fmtDate(w.date))} sign-in sheet</title><style>body{font:15px/1.4 Georgia,serif;color:#000;margin:30px}h1{font-size:22px;margin:0 0 2px}table{width:100%;border-collapse:collapse;margin-top:16px;table-layout:fixed}th,td{border:1px solid #000;padding:12px 8px;text-align:left;overflow-wrap:break-word}th{background:#eee;font-size:13px}col.tt{width:11%}col.mu{width:23%}col.pl{width:16.5%}@media print{body{margin:0}}</style></head><body><h1>${esc(L.settings.leagueName)} — ${esc(fmtDate(w.date))}${w.type && w.type !== 'Regular' ? ' — ' + esc(w.type) : ''}</h1><p style="margin:0;color:#333">Sign-in sheet</p><table><colgroup><col class="tt"><col class="mu"><col class="pl"><col class="pl"><col class="pl"><col class="pl"></colgroup><tr><th>Tee time</th><th>Matchup</th><th></th><th></th><th></th><th></th></tr>${rows}</table><script>window.onload=()=>setTimeout(()=>window.print(),200)<\/script></body></html>`;
}

export const actions = {
  schedPick(d) { core.ui.schedWk = d.week; rerender(true); },
  async addWeek() {
    const date = $('nw_date').value; if (!date) return showError('Pick a date for the week.');
    const r = await send({ type: 'addWeek', date, weekType: $('nw_fmt').value });
    if (r) { core.ui.schedWk = r.result.weekId; go('schedule', 'edit/' + r.result.weekId, { replace: true }); toast('Week added. Now add its matchups.'); }
  },
  async deleteWeek(d) {
    const w = core.L.weeks.find(x => x.id === d.week);
    if (!await confirmDialog({ title: `Delete the week of ${fmtDate(w.date)}?`, text: 'Its matchups, pairs and any scores go to Recently deleted in League setup, where you can restore them for 30 days.', ok: 'Delete week', danger: true })) return;
    if (await send({ type: 'deleteWeek', weekId: d.week })) { toast('Week moved to Recently deleted'); go('schedule', '', { replace: true }); }
  },
  async addMatchup(d) { const a = $('ma_' + d.week).value, b = $('mb_' + d.week).value; if (!a || !b) return showError('Pick both teams.'); if (a === b) return showError('Pick two different teams.'); if (await send({ type: 'addMatchup', weekId: d.week, a, b, tee: $('mt_' + d.week).value })) toast('Matchup added'); },
  async deleteMatchup(d) {
    const w = core.L.weeks.find(x => x.id === d.week), m = matches(w).find(x => x.id === d.matchup);
    if (!await confirmDialog({ title: `Remove ${tname(core.L, m.a)} v ${tname(core.L, m.b)}?`, text: 'The matchup and its pairs are removed from this week. Player scores already entered are kept.', ok: 'Remove matchup', danger: true })) return;
    await send({ type: 'deleteMatchup', weekId: d.week, matchupId: d.matchup });
  },
  printSignIn(d) { const w = core.L.weeks.find(x => x.id === d.week); if (w) openPrint(signInSheet(w)); },
};
export const changes = {
  weekType(d, el) { send({ type: 'setWeekType', weekId: d.week, weekType: el.value }); },
  tee(d, el) { send({ type: 'setMatchupTee', weekId: d.week, matchupId: d.matchup, tee: el.value }); },
};
