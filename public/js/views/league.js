// League setup (Commissioner only). A checklist for the League Year being set up, the New League Year
// step-by-step, and the screens behind each step: league and course, who's returning, teams and players
// (shared with Players and teams), invites, the schedule maker and playoffs. Tools: backup, Recently
// deleted, deleting weeks, and the list of League Years.
import { core, send, isCommish, work, go, render as rerender } from '../core.js';
import { api } from '../api.js';
import { draftYear, activeYear, view } from '../ops.js';
import { WTYPES, MIN_PLAYOFF, MAX_PLAYOFF, SHORT_MAX, appName, sum, sortedWeeks, localToday, isDate, tname, teamPlayers, roleOf, personOf, planSchedule, playoffSize, calc, teeMinutes } from '../rules.js';
import { $, esc, attr, field, options, plural, fmtDate, fmtShort, title, back, seg, stepper, confirmDialog, toast, showError, download, copyText, openPrint } from '../ui.js';
import * as roster from './roster.js';
import * as logins from './logins.js';

const signedUp = p => core.accounts.includes(personOf(p));
const site = () => location.origin + location.pathname;
/** The League Year a year was started from (or the one before it in the list). */
function prevOf(y) {
  const S = core.S;
  if (y.from) { const p = S.years.find(q => q.label === y.from && q.id !== y.id); if (p) return p; }
  const i = S.years.indexOf(y); return i > 0 ? S.years[i - 1] : null;
}
function nextLabel() {
  const ns = core.S.years.map(y => parseInt(y.label, 10)).filter(n => Number.isFinite(n) && n > 1900);
  return ns.length ? String(Math.max(...ns) + 1) : '';
}

// ---------- the checklist ----------
function steps(x) {
  const S = core.S, L = x.L, y = x.year, W = sortedWeeks(L), P = playoffSize(L);
  const noCap = L.teams.filter(t => !teamPlayers(L, t.id).some(p => roleOf(p) !== 'player')).length;
  const loose = L.players.filter(p => !p.team).length, su = L.players.filter(signedUp).length;
  const prev = prevOf(y);
  let ret = { state: 'done', detail: 'Not needed for your first League Year' };
  if (prev) { const was = new Set(prev.players.map(personOf)), n = L.players.filter(p => was.has(personOf(p))).length; ret = { state: 'done', detail: `${n} of ${prev.players.length} from ${prev.label} on the list` }; }
  return [
    { id: 'course', name: 'League and course', state: S.settings.courseSet ? 'done' : 'todo', detail: S.settings.courseSet ? `${S.settings.leagueName} · par ${sum(S.course.par)}` : 'Check the par and stroke index for each hole' },
    { id: 'returning', name: 'Who\'s returning', ...ret },
    { id: 'teams', name: 'Teams and captains', state: L.teams.length < 2 ? 'todo' : noCap ? 'part' : 'done', detail: L.teams.length ? `${plural(L.teams.length, 'team')}${noCap ? ` · ${noCap} without a captain` : ''}` : 'No teams yet' },
    { id: 'players', name: 'Players', state: L.players.length <= 1 ? 'todo' : loose ? 'part' : 'done', detail: `${plural(L.players.length, 'player')}${loose ? ` · ${loose} not on a team` : ''}` },
    { id: 'invites', name: 'Invites', state: L.players.length > 1 && su >= L.players.length ? 'done' : su > 1 ? 'part' : 'todo', detail: `${su} of ${plural(L.players.length, 'player')} signed up` },
    { id: 'schedule', name: 'Schedule', state: W.length ? 'done' : 'todo', detail: W.length ? `${plural(W.length, 'week')} · ${fmtShort(W[0].date)} to ${fmtShort(W[W.length - 1].date)}` : y.firstNight ? `No weeks yet · first night ${fmtShort(y.firstNight)}` : 'No weeks yet' },
    { id: 'playoffs', name: 'Playoffs', state: L.teams.length >= P ? 'done' : 'todo', detail: L.teams.length >= P ? `${P} teams make the playoffs` : `Set to ${P} teams, but there ${L.teams.length === 1 ? 'is 1 team' : `are ${L.teams.length} teams`}` },
  ];
}
/** Steps not started yet for the year being set up (the number on the League setup button). */
export function todoCount() { const x = work(); return x ? steps(x).filter(s => s.state === 'todo').length : 0; }

const STEP_OF = sub => sub.startsWith('team') ? 'teams' : /^(players|player\/|addplayer|bulk)/.test(sub) ? 'players' : sub;

function checklist(x) {
  const S = core.S, y = x.year, d = draftYear(S), st = steps(x), done = st.filter(s => s.state === 'done').length;
  let h = title('League setup', `League Year ${esc(y.label)} · ${x.live ? 'the year everyone sees' : y.draft ? 'being set up, only you can see it' : 'a past year'}`);
  h += yearPicker(x);
  if (y.draft) h += `<div class="card hi"><h2>Ready to start ${esc(y.label)}?</h2><p style="margin-top:0">Nobody else sees ${esc(y.label)} yet. Players on its list can already set up their accounts with their invite link; they can sign in once you switch everyone over.</p><button class="btn primary block big" data-act="switchEveryone" data-year="${attr(y.id)}">Switch everyone to ${esc(y.label)}</button></div>`;
  else if (!x.live) h += `<div class="notice">You are looking at ${esc(y.label)}, a past League Year. Changes here don't affect ${esc(activeYear(S).label)}. <button class="btn small" data-act="workOn" data-value="${attr(activeYear(S).id)}">Back to ${esc(activeYear(S).label)}</button></div>`;
  h += `<div class="card"><h2 style="margin-bottom:4px">${done} of ${st.length} done</h2><div class="prog" role="progressbar" aria-valuemin="0" aria-valuemax="${st.length}" aria-valuenow="${done}"><i style="width:${Math.round(done / st.length * 100)}%"></i></div>
    <div class="list" style="margin-top:8px">${st.map((s, i) => `<button class="li" data-act="go" data-tab="league" data-sub="${s.id}"><span class="ck ${s.state === 'done' ? 'y' : s.state === 'part' ? 'w' : ''}" aria-label="${s.state === 'done' ? 'Done' : s.state === 'part' ? 'Partly done' : 'To do'}">${s.state === 'done' ? '✓' : i + 1}</span><span class="g"><b>${s.name}</b><small>${esc(s.detail)}</small></span><span class="chev"></span></button>`).join('')}</div></div>`;
  if (!d && x.live) h += `<div class="card"><button class="li" style="padding:0;min-height:0;border:0" data-act="wizStart"><span class="g"><b>Start League Year ${esc(nextLabel() || 'next')}</b><small>Step by step: copy this year's teams, choose who's coming back, add new players, make the schedule. Nobody sees it until you switch everyone over.</small></span><span class="chev"></span></button></div>`;
  h += `<div class="card"><div class="list">${moreLinks()}</div></div>`;
  return h;
}
const asking = () => core.pinRequests ? `<span class="pill y">${plural(core.pinRequests, 'request')}</span>` : '';
const moreLinks = () => `<button class="li" data-act="go" data-tab="league" data-sub="logins"><span class="g"><b>Sign-ins and PINs</b><small>Who has an account, set a PIN, unlock, sign out a lost phone</small></span>${asking()}<span class="chev"></span></button>
  <button class="li" data-act="go" data-tab="league" data-sub="tools"><span class="g"><b>Backup and Recently deleted</b><small>Download a backup, restore deleted teams, players and weeks</small></span><span class="chev"></span></button>
  <button class="li" data-act="go" data-tab="league" data-sub="years"><span class="g"><b>League Years</b><small>${plural(core.S.years.length, 'year')} · switch, look back or delete</small></span><span class="chev"></span></button>`;

/** "Working on" choice when there is more than one year to set up. */
function yearPicker(x) {
  const S = core.S, act = activeYear(S), d = draftYear(S), list = [act];
  if (d) list.push(d); if (!list.includes(x.year)) list.push(x.year);
  if (list.length < 2) return '';
  return `<div style="margin-bottom:14px"><span class="fl" style="display:block;margin-bottom:6px">Working on</span>${seg('Working on', list.map(y => ({ value: y.id, label: `${y.label}${y.id === act.id ? ' (current)' : y.draft ? ' (being set up)' : ''}` })), x.year.id, 'workOn')}</div>`;
}

// ---------- New League Year, step by step ----------
const WSTEPS = { 3: ['teams', 'Teams and captains'], 4: ['players', 'Players'], 5: ['schedule', 'Schedule'] };
function wizBanner() {
  const s = core.ui.wizStep; if (!s || !WSTEPS[s]) return '';
  const nx = WSTEPS[s + 1], y = work().year;
  return `<div class="notice"><b>New League Year ${esc(y.label)}: step ${s} of 5, ${WSTEPS[s][1]}</b><div class="btn-row" style="margin-top:8px">${s > 3 ? `<button class="btn small" data-act="wizGo" data-step="${s - 1}">Back: ${WSTEPS[s - 1][1]}</button>` : ''}<button class="btn primary small" data-act="wizGo" data-step="${s + 1}">${nx ? 'Next: ' + nx[1] : 'Finish'}</button><button class="btn small" data-act="wizExit">Leave the step-by-step</button></div></div>`;
}

function wizard() {
  const L = core.L, cur = L.year.label, w = core.ui.wiz;
  if (!w) return checklistFallback();
  let h = back('League setup', 'league', '', 'top');
  if (w.step === 1) {
    h += title(`New League Year`, 'Step 1 of 5');
    h += `<div class="card"><div class="form-grid">${field('Name of the new year', `<input id="wz_label" value="${attr(w.label)}" maxlength="20" class="short" autocomplete="off">`, 'Usually the year, for example 2027.')}${field('First league night (optional)', `<input id="wz_first" type="date" class="date" value="${attr(w.firstNight)}">`, 'Used to make the schedule. You can change it later.')}</div>
      <p class="fl" style="margin:16px 0 8px">Teams</p>
      <label class="choice"><input type="radio" name="wz_copy" value="1" ${w.copy ? 'checked' : ''}><span><b>Same teams as ${esc(cur)}</b><small>Teams and captains are copied. You can still rename, add or delete teams.</small></span></label>
      <label class="choice"><input type="radio" name="wz_copy" value="0" ${w.copy ? '' : 'checked'}><span><b>Start with no teams</b><small>Returning players come over without a team, and you make new teams.</small></span></label>
      <p class="muted small">Every returning player's handicap now becomes their starting handicap. Scores, the schedule and the playoffs start empty. ${esc(cur)} stays saved, exactly as it is.</p>
      <div class="btn-row" style="margin-top:12px"><button class="btn" data-act="go" data-tab="league" data-sub="">Cancel</button><button class="btn primary" data-act="wizStep1">Next: Who's returning</button></div></div>`;
    return h;
  }
  const commish = p => roleOf(p) === 'commissioner', c = core.c;
  h += title('Who\'s returning?', 'Step 2 of 5');
  h += `<div class="card"><p style="margin-top:0">Untick anyone who isn't coming back in ${esc(w.label)}. Their scores from ${esc(cur)} are kept. You add new players in the next steps.</p>
    <div class="btn-row" style="margin-bottom:6px"><button class="btn small" data-act="wizKeepAll" data-value="1">Tick everyone</button><button class="btn small" data-act="wizKeepAll" data-value="0">Untick everyone</button></div>
    <p class="small"><b id="wzCount">${w.keep.size} of ${L.players.length}</b> coming back</p></div>`;
  const grp = t => { const ps = teamPlayers(L, t.id).sort((a, b) => a.name.localeCompare(b.name)); if (!ps.length) return ''; return `<div class="card"><h2>${esc(t.name)}</h2>${ps.map(p => `<label class="check" style="display:flex"><input type="checkbox" data-change="wizKeep" data-player="${attr(p.id)}" ${w.keep.has(p.id) || commish(p) ? 'checked' : ''} ${commish(p) ? 'disabled' : ''}><span class="g" style="flex:1">${esc(p.name)}${commish(p) ? ' <span class="muted small">(Commissioner, always kept)</span>' : ''}</span><span class="muted small">hcp ${c.cur[p.id] ?? p.hcp0}</span></label>`).join('')}</div>`; };
  h += [...L.teams].sort((a, b) => a.name.localeCompare(b.name)).map(grp).join('') + grp({ id: '', name: 'No team' });
  h += `<div class="card"><div class="btn-row"><button class="btn" data-act="wizBack">Back</button><button class="btn primary" data-act="wizCreate">Create League Year ${esc(w.label)}</button></div><p class="muted small">Only you will see ${esc(w.label)} until you choose Switch everyone in League setup.</p></div>`;
  return h;
}
const checklistFallback = () => { const x = roster.ctx(); return checklist(x); };

// ---------- league and course ----------
function courseScreen() {
  const S = core.S, c = S.course, dup = c.hcp.some((v, i) => c.hcp.indexOf(v) !== i);
  let h = back('League setup', 'league', '', 'top') + title('League and course');
  h += `<div class="card" data-form="1"><div class="form-grid">${field('League name', `<input id="lg_name" value="${attr(S.settings.leagueName)}" maxlength="60" class="w">`)}
    ${field('Name under the app icon', `<input id="lg_short" value="${attr(S.settings.shortName || '')}" maxlength="${SHORT_MAX}" placeholder="${attr(appName({ leagueName: S.settings.leagueName }))}" class="w">`, `Shown under the icon when people put the league on their home screen. Up to ${SHORT_MAX} letters. Leave it empty to use "${appName({ leagueName: S.settings.leagueName })}".`)}</div>
    <h2 style="margin-top:18px">Home course</h2><p class="muted small" style="margin-top:0">Copy these from your course's scorecard. Stroke index (SI) 1 is the hardest hole; handicap strokes go to the hardest holes first.</p>
    <div class="tiles">${c.par.map((p, i) => `<div class="tile"><b>Hole ${i + 1}</b><label>Par <input class="sc" id="par_${i}" type="text" inputmode="numeric" maxlength="1" value="${p}" data-input="courseCheck" aria-label="Par, hole ${i + 1}"></label><label>SI <input class="sc" id="si_${i}" type="text" inputmode="numeric" maxlength="2" value="${c.hcp[i]}" data-input="courseCheck" aria-label="Stroke index, hole ${i + 1}"></label></div>`).join('')}</div>
    <p class="small" style="margin:10px 0 0">Total par: <b id="parTotal">${sum(c.par)}</b></p>
    <p class="notice ${dup ? '' : 'hide'}" id="siWarn" style="margin-top:10px">Two holes have the same stroke index. Each hole should normally have a different one.</p>
    <button class="btn primary block big" style="margin-top:14px" data-act="saveCourse">${S.settings.courseSet ? 'Save' : 'These are right: save'}</button></div>`;
  return h;
}

// ---------- who's returning ----------
function returningScreen(x) {
  const S = core.S, L = x.L, y = x.year, prev = prevOf(y);
  let h = back('League setup', 'league', '', 'top') + title('Who\'s returning', prev ? `From ${esc(prev.label)} to ${esc(y.label)}` : '');
  if (!prev) return h + '<div class="card empty">This is the first League Year, so there is nobody to bring back. Add players under Players.</div>';
  const pv = view(S, prev.id), pc = calc(pv), here = new Map(L.players.map(p => [personOf(p), p]));
  const back_ = pv.players.filter(p => here.has(personOf(p))).sort((a, b) => a.name.localeCompare(b.name));
  const gone = pv.players.filter(p => !here.has(personOf(p))).sort((a, b) => a.name.localeCompare(b.name));
  h += `<div class="card"><h2>Not on the ${esc(y.label)} list (${gone.length})</h2>${gone.length ? `<p class="muted small" style="margin-top:0">Bring someone back and their account and PIN carry over.</p>` : '<p class="muted">Everyone from ' + esc(prev.label) + ' is on the list.</p>'}<ul class="list">${gone.map(p => {
    const same = L.teams.find(t => t.name.toLowerCase() === tname(pv, p.team).toLowerCase());
    return `<li class="li"><span class="g"><b>${esc(p.name)}</b><small>${esc(prev.label)}: ${esc(tname(pv, p.team))} · hcp ${pc.cur[p.id] ?? p.hcp0}</small></span>${L.teams.length ? `<select id="ab_${attr(p.id)}" aria-label="Team for ${attr(p.name)}" style="max-width:40%">${options(L.teams.map(t => ({ value: t.id, label: t.name })), same ? same.id : '', 'Team')}</select><button class="btn small" data-act="addBack" data-player="${attr(p.id)}" data-from="${attr(prev.id)}">Add back</button>` : ''}</li>`;
  }).join('')}</ul>${gone.length && !L.teams.length ? '<p class="notice">Add a team first, then bring players back onto it.</p>' : ''}</div>`;
  h += `<div class="card"><h2>Coming back (${back_.length})</h2><ul class="list">${back_.map(p => { const q = here.get(personOf(p)); return `<li class="li"><span class="g"><b>${esc(q.name)}</b><small>${esc(tname(L, q.team))}</small></span>${roleOf(q) === 'commissioner' ? '<span class="muted small">Commissioner</span>' : `<button class="btn small" data-act="notBack" data-player="${attr(q.id)}" data-name="${attr(q.name)}">Not coming back</button>`}</li>`; }).join('')}</ul></div>`;
  return h;
}

// ---------- invites ----------
function invitesScreen(x) {
  const S = core.S, L = x.L, code = core.joinCode, link = `${site()}#join=${encodeURIComponent(code)}`;
  const not = L.players.filter(p => !signedUp(p)).sort((a, b) => a.name.localeCompare(b.name)), su = L.players.length - not.length;
  let h = back('League setup', 'league', '', 'top') + title('Invites', `${su} of ${plural(L.players.length, 'player')} signed up`);
  h += `<div class="card"><span class="fl">Join code</span><div class="joincode">${esc(code || '—')}</div><p class="muted small" style="margin-top:4px">Players type this once, when they set up their account. People who already have an account are not affected if you change it.</p>
    <div class="btn-row"><button class="btn primary" data-act="shareInvite">Share the link</button><button class="btn" data-act="copyMessage">Copy a message</button><button class="btn" data-act="printSlips" ${not.length ? '' : 'disabled'}>Print slips</button></div>
    <p class="small" style="word-break:break-all;margin-bottom:0"><span class="muted">Link:</span> ${esc(link)}</p>
    <details style="margin-top:10px"><summary>Change the join code</summary><div class="row" style="margin-top:8px">${field('New join code', `<input id="lg_code" value="${attr(code)}" maxlength="20" class="short" autocapitalize="characters" autocomplete="off">`, '4 to 20 letters or numbers')}<button class="btn" data-act="saveJoinCode">Save code</button></div></details></div>`;
  h += `<div class="card"><h2>Not signed up yet (${not.length})</h2>${not.length ? '<p class="muted small" style="margin-top:0">Each person\'s own link fills in their name and the join code, so all they do is choose a PIN.</p>' : '<p class="muted">Everyone has signed up.</p>'}<ul class="list">${not.map(p => {
    const msg = message(p), btns = [`<button class="btn small" data-act="copyInvite" data-player="${attr(p.id)}">Copy link</button>`];
    if (p.phone) btns.push(`<a class="btn small" href="sms:${attr(p.phone.replace(/[^\d+]/g, ''))}?&body=${attr(encodeURIComponent(msg))}">Text</a>`);
    if (p.email) btns.push(`<a class="btn small" href="mailto:${attr(p.email)}?subject=${attr(encodeURIComponent(S.settings.leagueName + ' is online'))}&body=${attr(encodeURIComponent(msg))}">Email</a>`);
    return `<li class="li" style="flex-wrap:wrap"><span class="g"><b>${esc(p.name)}</b><small>${esc(tname(L, p.team))}</small></span><span class="btn-row" style="flex:0 1 auto">${btns.join('')}</span></li>`;
  }).join('')}</ul></div>`;
  return h;
}
const message = p => `${core.S.settings.leagueName} is online. Open this link on your phone${p ? '' : ', find your name'} and choose a 4 to 6 digit PIN: ${roster.inviteLink(p)}${p ? '' : `  (join code ${core.joinCode})`} Tip: then put it on your home screen so it opens like an app (iPhone: Share, then Add to Home Screen. Android: the ⋮ menu, then Add to Home screen).`;

// ---------- schedule maker ----------
function scheduleScreen(x) {
  const L = x.L, y = x.year, W = sortedWeeks(L);
  let o = core.ui.sched;
  if (!o || o.yearId !== x.yearId) { const t0 = W.length && W[0].matchups.length ? W[0].matchups.map(m => m.tee).filter(Boolean).sort((a, b) => teeMinutes(a) - teeMinutes(b))[0] : ''; o = core.ui.sched = { yearId: x.yearId, start: y.firstNight || (W[0] && W[0].date) || '', fmt: 'Regular', tee: t0 || '4:12 PM', gap: 9, times: 1, skip: [] }; }
  let h = back('League setup', 'league', '', 'top') + title('Schedule maker', W.length ? `${plural(W.length, 'week')} on the ${esc(y.label)} schedule now` : `Make the whole ${esc(y.label)} season in one go`);
  if (L.teams.length < 2) return h + `<div class="card empty">Add at least 2 teams first.<br><button class="btn" data-act="go" data-tab="league" data-sub="teams">Teams</button></div>`;
  h += `<div class="card"><div class="form-grid" data-change="schedOpt">
    ${field('First league night', `<input id="sm_start" type="date" class="date" value="${attr(o.start)}">`)}
    ${field('Format', `<select id="sm_fmt">${options(WTYPES.map(t => ({ value: t, label: t })), o.fmt)}</select>`, 'For every week. Change single weeks on the Schedule tab later.')}
    ${field('First tee time', `<input id="sm_tee" value="${attr(o.tee)}" class="short" maxlength="10" placeholder="4:12 PM">`)}
    ${field('Minutes between tee times', stepper('sm_gap', o.gap, 4, 20, 'Minutes between tee times'))}
  </div>
  <div class="f" style="margin-top:12px"><span class="fl">Every team plays every other team</span>${seg('Times through', [{ value: 1, label: 'Once' }, { value: 2, label: 'Twice' }, { value: 3, label: '3 times' }], o.times, 'schedTimes')}</div>
  <div class="f" style="margin-top:12px"><span class="fl">Skip these nights (holidays, course events)</span><div class="row" style="margin:0"><input id="sm_skip" type="date" class="date" aria-label="Night to skip"><button class="btn" data-act="schedSkipAdd">Skip this night</button></div>
    ${o.skip.length ? `<div class="chips" style="margin-top:8px">${o.skip.map(d => `<button data-act="schedSkipDel" data-date="${d}" aria-label="Don't skip ${attr(fmtDate(d))}">${esc(fmtShort(d))} ×</button>`).join('')}</div>` : ''}</div></div>`;
  if (!isDate(o.start)) return h + '<div class="card empty">Pick the first league night to see the schedule.</div>';
  const plan = planSchedule(L.teams.map(t => t.id), { startDate: o.start, skip: o.skip, firstTee: o.tee, gap: o.gap, times: o.times });
  const clash = plan.filter(r => L.weeks.some(w => w.date === r.date)).length, last = plan[plan.length - 1];
  h += `<div class="card"><h2>Preview: ${plural(plan.length, 'week')}</h2><p style="margin-top:0">${esc(fmtDate(plan[0].date))} to ${esc(fmtDate(last.date))}. ${plan[0].matchups.length} matches a night${L.teams.length % 2 ? ', one team has the night off each week' : ''}.</p>
    ${clash ? `<p class="notice">${plural(clash, 'week')} already on the schedule on these dates ${clash === 1 ? 'gets its' : 'get their'} matchups replaced. Weeks with scores are never replaced.</p>` : ''}
    <ul class="list">${plan.map((r, i) => `<li><details ${i === 0 ? 'open' : ''}><summary class="li" style="cursor:pointer"><span class="g"><b>Week ${i + 1} · ${esc(fmtShort(r.date))}</b><small>${r.bye ? 'Night off: ' + esc(tname(L, r.bye)) : plural(r.matchups.length, 'match', 'matches')}</small></span></summary><table class="t-compact" style="margin:0 0 10px"><tbody>${r.matchups.map(m => `<tr><td>${esc(m.tee)}</td><td>${esc(tname(L, m.a))} v ${esc(tname(L, m.b))}</td></tr>`).join('')}</tbody></table></details></li>`).join('')}</ul>
    <button class="btn primary block big" style="margin-top:12px" data-act="makeSchedule">${W.length ? 'Make this schedule' : `Make the ${esc(y.label)} schedule`}</button>
    <p class="muted small">${x.live ? 'Afterwards you can change any single week on the Schedule tab.' : `Once ${esc(y.label)} starts you can change single weeks on the Schedule tab.`}</p></div>`;
  return h;
}

// ---------- playoffs ----------
function playoffsScreen(x) {
  const L = x.L, P = playoffSize(L);
  return back('League setup', 'league', '', 'top') + title('Playoffs') + `<div class="card" data-form="1">${field('Teams that make the playoffs', stepper('po_size', P, MIN_PLAYOFF, MAX_PLAYOFF, 'Teams that make the playoffs'), `${MIN_PLAYOFF} to ${MAX_PLAYOFF}. ${esc(x.year.label)} has ${plural(L.teams.length, 'team')}.`)}
    <p class="muted small">If the number is not 2, 4, 8 or 16, the lowest seeds play in for the last spots while the top seeds go straight to the next round. Changing it clears any scheduled playoff matches. Seeding is done on the Playoffs tab once the regular season is over.</p>
    <button class="btn primary block big" data-act="savePlayoffSize">Save</button></div>`;
}

// ---------- tools ----------
function toolsScreen(x) {
  const L = x.L, W = sortedWeeks(L), y = x.year;
  let last = ''; try { last = localStorage.getItem('mga_lastBackup') || ''; } catch { /* private mode */ }
  let h = back('League setup', 'league', '', 'top') + title('Backup and Recently deleted');
  h += `<div class="card"><h2>Backup</h2><p style="margin-top:0">${last ? `Last downloaded on this device: <b>${esc(fmtDate(last))}</b>.` : 'No backup downloaded on this device yet.'}</p><div class="btn-row"><button class="btn primary" data-act="downloadBackup">Download a backup</button><button class="btn" data-act="restoreBackup">Restore from a backup file…</button></div><p class="muted small">A backup is a file with every League Year, team, player, schedule and score. Download one before the season and after the last night. The server also keeps the last 200 saves on its own.</p></div>`;
  const tr = L.trash || { weeks: [], teams: [], players: [] }, n = tr.weeks.length + tr.teams.length + tr.players.length;
  h += `<div class="card"><h2>Recently deleted${core.S.years.length > 1 ? ` (${esc(y.label)})` : ''}</h2>${n ? `<p class="muted small" style="margin-top:0">Items stay here for 30 days and can be put back.</p><ul class="list">
    ${tr.weeks.map(t => row('weeks', t, `Week of ${fmtDate(t.item.date)}`, t.hadScores ? 'Had scores' : '')).join('')}${tr.teams.map(t => row('teams', t, `Team ${t.item.name}`, `with ${plural(t.players.length, 'player')}`)).join('')}${tr.players.map(t => row('players', t, t.item.name, tname(L, t.item.team))).join('')}</ul><div class="row end"><button class="btn danger small" data-act="emptyTrash">Empty Recently deleted</button></div>` : '<p class="muted">Nothing here. Deleted weeks, teams and players appear here for 30 days.</p>'}</div>`;
  h += `<div class="card"><h2>Delete weeks</h2><div class="row">${field('From', '<input id="dr_a" type="date" class="date">')}${field('To', '<input id="dr_b" type="date" class="date">')}<button class="btn danger" data-act="deleteRange">Delete those weeks</button></div><p class="muted small">For clearing weeks dated outside the season, for example a schedule made with the wrong start date. Deleted weeks go to Recently deleted.</p>
    <button class="btn danger wrap" data-act="deleteAllWeeks" ${W.length ? '' : 'disabled'}>Delete the whole ${esc(y.label)} schedule (${plural(W.length, 'week')})</button></div>`;
  return h;
}
const row = (kind, t, label, note) => `<li class="li"><span class="g"><b>${esc(label)}</b><small>Deleted ${esc(new Date(t.deletedAt).toLocaleDateString())}${note ? ' · ' + esc(note) : ''}</small></span><button class="btn small" data-act="restore" data-kind="${kind}" data-id="${attr(t.item.id)}">Restore</button></li>`;

// ---------- League Years ----------
function yearsScreen() {
  const S = core.S, act = activeYear(S), d = draftYear(S);
  let h = back('League setup', 'league', '', 'top') + title('League Years');
  h += `<div class="card"><ul class="list">${[...S.years].reverse().map(y => {
    const status = y.id === act.id ? '<span class="pill g">Current</span>' : y.draft ? '<span class="pill y">Being set up</span>' : '<span class="pill">Past</span>';
    const btns = [];
    if (y.id !== act.id) btns.push(`<button class="btn small" data-act="workOn" data-value="${attr(y.id)}">${y.draft ? 'Set up' : 'Look at'}</button>`, `<button class="btn small" data-act="switchEveryone" data-year="${attr(y.id)}">${y.draft ? 'Switch everyone' : 'Make current'}</button>`);
    if (S.years.length > 1) btns.push(`<button class="btn small danger" data-act="deleteYear" data-year="${attr(y.id)}">Delete</button>`);
    return `<li class="li" style="flex-wrap:wrap"><span class="g"><b>${esc(y.label)} ${status}</b><small>${plural(y.teams.length, 'team')} · ${plural(y.players.length, 'player')} · ${plural(y.weeks.length, 'week')}</small></span><span class="btn-row" style="flex:0 1 auto">${btns.join('')}</span></li>`;
  }).join('')}</ul></div>`;
  if (!d) h += `<div class="card"><button class="btn primary" data-act="wizStart">Start League Year ${esc(nextLabel() || 'next')}</button><p class="muted small">The current year is never changed: the new one starts as a copy you set up privately.</p></div>`;
  return h;
}

// ---------- the tab ----------
export function render() {
  if (!isCommish()) return '<div class="card empty">Only the League Commissioner can see League setup.</div>';
  const x = roster.ctx(), sub = core.sub;
  let body;
  if (sub === 'wizard') body = wizard();
  else if (sub === 'course') body = courseScreen();
  else if (sub === 'returning') body = returningScreen(x);
  else if (sub === 'invites') body = invitesScreen(x);
  else if (sub === 'schedule') body = scheduleScreen(x);
  else if (sub === 'playoffs') body = playoffsScreen(x);
  else if (sub === 'tools') body = toolsScreen(x);
  else if (sub === 'years') body = yearsScreen();
  else if (sub === 'logins' || sub.startsWith('logins/')) body = logins.screen(sub);
  else body = (sub && roster.screen(x, sub)) || checklist(x);
  const banner = sub === 'wizard' ? '' : wizBanner();
  if (!window.matchMedia('(min-width: 960px)').matches) return banner + body;
  const on = STEP_OF(sub), st = steps(x);
  const side = `<nav class="setup-side" aria-label="League setup"><button data-act="go" data-tab="league" data-sub="" class="${!sub ? 'on' : ''}">Checklist</button><h4>${esc(x.year.label)} steps</h4>${st.map(s => `<button data-act="go" data-tab="league" data-sub="${s.id}" class="${on === s.id ? 'on' : ''}">${s.state === 'done' ? '✓ ' : ''}${s.name}</button>`).join('')}<h4>More</h4><button data-act="go" data-tab="league" data-sub="logins" class="${sub.startsWith('logins') ? 'on' : ''}">Sign-ins and PINs${core.pinRequests ? ` <span class="badge">${core.pinRequests}</span>` : ''}</button><button data-act="go" data-tab="league" data-sub="tools" class="${sub === 'tools' ? 'on' : ''}">Backup and Recently deleted</button><button data-act="go" data-tab="league" data-sub="years" class="${sub === 'years' ? 'on' : ''}">League Years</button></nav>`;
  return `<div class="setup">${side}<div class="setup-main">${banner}${body}</div></div>`;
}

// ---------- actions ----------
const readCourse = () => ({ par: Array.from({ length: 9 }, (_, i) => $('par_' + i).value), hcp: Array.from({ length: 9 }, (_, i) => $('si_' + i).value) });
const withYear = op => { const x = work(); return { ...op, yearId: x.yearId }; };
function readSched() {
  const o = core.ui.sched; if (!o) return;
  if ($('sm_start')) o.start = $('sm_start').value; if ($('sm_fmt')) o.fmt = $('sm_fmt').value;
  if ($('sm_tee')) o.tee = $('sm_tee').value.trim() || '4:12 PM'; if ($('sm_gap')) o.gap = Math.max(4, Math.min(20, Math.round(+$('sm_gap').value) || 9));
}

export const actions = {
  workOn(d) { core.ui.setupYearId = d.value || null; core.ui.sched = null; core.ui.bulk = null; go('league', ''); },
  async switchEveryone(d) {
    const S = core.S, y = S.years.find(q => q.id === d.year); if (!y) return;
    const x = work(), left = x.year.id === y.id ? steps(x).filter(s => s.state !== 'done').map(s => s.name) : [];
    if (!await confirmDialog({ title: `Switch everyone to ${y.label}?`, text: `Everyone will see League Year ${y.label}: its teams, players and schedule. ${activeYear(S).label} stays saved under League Years and you can switch back.${left.length ? ` Not finished yet: ${left.join(', ')}.` : ''} People not on the ${y.label} list can no longer sign in.`, ok: `Switch to ${y.label}` })) return;
    if (await send({ type: 'switchYear', yearId: y.id }, { force: true })) { core.ui.setupYearId = null; core.ui.wizStep = null; core.ui.wk = null; core.ui.schedWk = null; toast(`Everyone now sees ${y.label}`); go('league', '', { replace: true }); }
  },
  wizStart() {
    const L = core.L, keep = new Set(L.players.map(p => p.id));
    core.ui.wiz = { step: 1, label: nextLabel(), firstNight: '', copy: true, keep };
    go('league', 'wizard');
  },
  wizStep1() {
    const w = core.ui.wiz, label = $('wz_label').value.trim(), first = $('wz_first').value;
    if (!label) return showError('Name the new League Year first, for example 2027.');
    if (core.S.years.some(y => y.label.toLowerCase() === label.toLowerCase())) return showError(`There is already a League Year called ${label}.`);
    w.label = label; w.firstNight = first; w.copy = (document.querySelector('input[name="wz_copy"]:checked') || {}).value !== '0'; w.step = 2;
    rerender(true); window.scrollTo({ top: 0 });
  },
  wizBack() { core.ui.wiz.step = 1; rerender(true); window.scrollTo({ top: 0 }); },
  wizKeepAll(d) { const w = core.ui.wiz, L = core.L; w.keep = new Set(d.value === '1' ? L.players.map(p => p.id) : L.players.filter(p => roleOf(p) === 'commissioner').map(p => p.id)); rerender(true); },
  async wizCreate() {
    const w = core.ui.wiz, L = core.L;
    L.players.filter(p => roleOf(p) === 'commissioner').forEach(p => w.keep.add(p.id));
    const r = await send({ type: 'newYear', label: w.label, firstNight: w.firstNight || undefined, copyTeams: w.copy, keep: [...w.keep] }, { force: true });
    if (!r) return;
    core.ui.setupYearId = r.result.yearId; core.ui.wiz = null; core.ui.wizStep = 3; core.ui.sched = null;
    toast(`League Year ${w.label} created. Only you can see it for now.`);
    go('league', 'teams', { replace: true });
  },
  wizGo(d) {
    const s = +d.step;
    if (!WSTEPS[s]) { core.ui.wizStep = null; go('league', ''); toast('Nearly there. The checklist shows anything left; choose Switch everyone when you\'re ready.'); return; }
    core.ui.wizStep = s; go('league', WSTEPS[s][0]);
  },
  wizExit() { core.ui.wizStep = null; rerender(true); },
  async saveCourse() {
    const S = core.S, name = $('lg_name').value.trim(), c = readCourse();
    if (!name) return showError('The league needs a name.');
    const bad = [...c.par.map((v, i) => [v, i, 3, 6, 'Par']), ...c.hcp.map((v, i) => [v, i, 1, 18, 'Stroke index'])].find(([v, , lo, hi]) => !/^\d+$/.test(String(v).trim()) || +v < lo || +v > hi);
    if (bad) return showError(`${bad[4]} for hole ${bad[1] + 1} should be a number from ${bad[2]} to ${bad[3]}.`);
    core.formOpen = false;
    const short = $('lg_short').value.trim();
    if ((name !== S.settings.leagueName || short !== (S.settings.shortName || '')) && !await send({ type: 'setLeagueName', name, short })) return;
    const changed = c.par.some((v, i) => +v !== S.course.par[i]) || c.hcp.some((v, i) => +v !== S.course.hcp[i]);
    if ((changed || !S.settings.courseSet) && !await send({ type: 'setCourse', par: c.par, hcp: c.hcp })) return;
    toast('League and course saved'); go('league', '', { replace: true });
  },
  async addBack(d) {
    const x = work(), S = core.S, pv = view(S, d.from), p = pv.players.find(q => q.id === d.player); if (!p) return;
    const team = ($('ab_' + p.id) || {}).value; if (!team) return showError(`Pick a team for ${p.name} first.`);
    const hcp = calc(pv).cur[p.id];
    if (await send({ type: 'addPlayer', yearId: x.yearId, person: personOf(p), name: p.name, team, hcp0: hcp ?? p.hcp0, phone: p.phone || '', email: p.email || '' }, { force: true })) toast(`${p.name} is back on the list`);
  },
  async notBack(d) {
    if (!await confirmDialog({ title: `${d.name} isn't coming back?`, text: 'They come off this year\'s list. You can add them back here at any time.', ok: 'Take off the list' })) return;
    if (await send(withYear({ type: 'deletePlayer', playerId: d.player }), { force: true })) toast(`${d.name} is off the list`);
  },
  async shareInvite() {
    const text = message(null), url = `${site()}#join=${encodeURIComponent(core.joinCode)}`;
    if (navigator.share) { try { await navigator.share({ title: core.S.settings.leagueName, text, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    if (await copyText(url)) toast('Link copied. Paste it into a text or email.'); else showError('Could not copy the link. Select it on the screen and copy it.');
  },
  async copyMessage() { if (await copyText(message(null))) toast('Message copied. Paste it into a text or email to the league.'); else showError('Could not copy the message.'); },
  printSlips() {
    const x = work(), L = x.L, S = core.S, not = L.players.filter(p => !signedUp(p)).sort((a, b) => tname(L, a.team).localeCompare(tname(L, b.team)) || a.name.localeCompare(b.name));
    const slip = p => `<div class="slip"><h2>${esc(S.settings.leagueName)} is online</h2><p>Hi ${esc(p.name.split(/\s+/)[0])}, scores, standings and the schedule are now on the website. Set up your account once:</p><ol><li>Open <b>${esc(site().replace(/^https?:\/\//, ''))}</b></li><li>Tap <b>Sign in</b>, then <b>Set up my account</b></li><li>Find your name: <b>${esc(p.name)}</b></li><li>Join code: <b class="code">${esc(core.joinCode)}</b></li><li>Choose a 4 to 6 digit PIN you'll remember</li><li>Put it on your home screen. iPhone: <b>Share</b>, then <b>Add to Home Screen</b>. Android: <b>⋮</b>, then <b>Add to Home screen</b></li></ol><p class="t">${esc(tname(L, p.team))}</p></div>`;
    openPrint(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Sign-up slips</title><style>body{font:15px/1.45 Georgia,serif;color:#000;margin:20px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:0}.slip{border:1.5px dashed #666;padding:14px 18px;break-inside:avoid}h2{font-size:18px;margin:0 0 6px}ol{padding-left:20px;margin:6px 0}li{margin:3px 0}.code{font-size:20px;letter-spacing:.1em}.t{color:#555;font-size:13px;margin:6px 0 0}@media print{body{margin:0}}</style></head><body><div class="grid">${not.map(slip).join('')}</div><script>window.onload=()=>setTimeout(()=>window.print(),200)<\/script></body></html>`);
  },
  async saveJoinCode() { try { const d = await api('/joincode', { method: 'POST', body: JSON.stringify({ code: $('lg_code').value }) }); core.joinCode = d.joinCode; rerender(true); toast('Join code saved'); } catch (e) { showError(e.message); } },
  schedTimes(d) { readSched(); core.ui.sched.times = +d.value; rerender(true); },
  schedSkipAdd() { readSched(); const v = $('sm_skip').value; if (!isDate(v)) return showError('Pick a date to skip first.'); const o = core.ui.sched; if (!o.skip.includes(v)) o.skip = [...o.skip, v].sort(); rerender(true); },
  schedSkipDel(d) { readSched(); const o = core.ui.sched; o.skip = o.skip.filter(x => x !== d.date); rerender(true); },
  async makeSchedule() {
    readSched(); const x = work(), o = core.ui.sched, L = x.L;
    if (!isDate(o.start)) return showError('Pick the first league night.');
    const n = planSchedule(L.teams.map(t => t.id), { startDate: o.start, skip: o.skip, times: o.times }).length;
    if (L.weeks.length && !await confirmDialog({ title: 'Make this schedule?', text: `${plural(n, 'week')} from ${fmtDate(o.start)}. Weeks already on these dates get new matchups and tee times; other weeks stay as they are. Weeks with scores are never changed.`, ok: 'Make schedule' })) return;
    if (x.year.firstNight !== o.start) await send(withYear({ type: 'setFirstNight', date: o.start }), { force: true });
    const r = await send(withYear({ type: 'generateSchedule', startDate: o.start, weekType: o.fmt, skip: o.skip, firstTee: o.tee, gap: o.gap, times: o.times }), { force: true });
    if (r) { toast(`Made ${plural(r.result.weeks, 'week')} with ${plural(r.result.matchups, 'match', 'matches')}`); if (!core.ui.wizStep) go('league', '', { replace: true }); }
  },
  async savePlayoffSize() { core.formOpen = false; if (await send({ type: 'setPlayoffSize', size: $('po_size').value }, { force: true })) { toast('Playoff size saved'); go('league', '', { replace: true }); } },
  async deleteYear(d) {
    const y = core.S.years.find(q => q.id === d.year); if (!y) return;
    if (!await confirmDialog({ title: `Delete League Year ${y.label}?`, text: `Every team, player, week, score and standing in ${y.label} is removed. This can't be undone from Recently deleted, so download a backup first.`, ok: 'Delete year', danger: true })) return;
    if (await send({ type: 'deleteYear', yearId: y.id }, { force: true })) { if (core.ui.setupYearId === y.id) core.ui.setupYearId = null; core.ui.wizStep = null; toast(`${y.label} deleted`); }
  },
  async deleteRange() {
    const x = work(), a = $('dr_a').value, b = $('dr_b').value; if (!a || !b) return showError('Pick both dates.');
    const n = sortedWeeks(x.L).filter(w => w.date >= a && w.date <= b).length; if (!n) return showError('No weeks fall between those dates.');
    if (!await confirmDialog({ title: `Delete ${plural(n, 'week')}?`, text: `Weeks dated ${fmtDate(a)} to ${fmtDate(b)} go to Recently deleted.`, ok: 'Delete weeks', danger: true })) return;
    const r = await send(withYear({ type: 'deleteWeekRange', start: a, end: b })); if (r) toast(`Deleted ${plural(r.result.removed, 'week')}`);
  },
  async deleteAllWeeks() { const x = work(), n = x.L.weeks.length; if (!await confirmDialog({ title: `Delete the entire ${x.year.label} schedule?`, text: `All ${plural(n, 'week')}, with every matchup, pairing and score, go to Recently deleted.`, ok: 'Delete everything', danger: true })) return; if (await send(withYear({ type: 'deleteAllWeeks' }))) toast('Schedule deleted'); },
  async downloadBackup() { try { const d = await api('/backup'); delete d.etag; download(`${core.S.settings.leagueName.replace(/[^\w-]+/g, '-')}-backup-${localToday()}.json`, JSON.stringify(d, null, 1)); try { localStorage.setItem('mga_lastBackup', localToday()); } catch { /* ignore */ } rerender(true); toast('Backup downloaded'); } catch (e) { showError(e.message); } },
  restoreBackup() { const f = $('restoreFile'); f.value = ''; f.onchange = async () => { const file = f.files[0]; if (!file) return; let data; try { data = JSON.parse(await file.text()); } catch { return showError('That file is not a league backup.'); } const st = data.state || data; if (!st || !st.years) return showError('That file is not a league backup.'); if (!await confirmDialog({ title: 'Replace the whole league with this backup?', text: `Everything currently in the league is replaced by the backup${data.exportedAt ? ' from ' + new Date(data.exportedAt).toLocaleString() : ''}. Download a backup of the current data first if you might need it.`, ok: 'Replace league', danger: true })) return; if (await send({ type: 'restoreBackup', state: st }, { force: true })) { core.ui.setupYearId = null; toast('Backup restored'); } }; f.click(); },
  async restore(d) { if (await send(withYear({ type: 'restoreTrash', kind: d.kind, id: d.id }))) toast('Restored'); },
  async emptyTrash() { if (!await confirmDialog({ title: 'Empty Recently deleted?', text: 'These items can no longer be restored.', ok: 'Empty', danger: true })) return; if (await send(withYear({ type: 'emptyTrash' }))) toast('Emptied'); },
};
export const changes = {
  wizKeep(d, el) { const w = core.ui.wiz; if (!w) return; el.checked ? w.keep.add(d.player) : w.keep.delete(d.player); const c = $('wzCount'); if (c) c.textContent = `${w.keep.size} of ${core.L.players.length}`; },
  schedOpt() { readSched(); rerender(true); },
};
export const inputs = {
  courseCheck() {
    const c = readCourse(), si = c.hcp.map(v => String(v).trim()).filter(Boolean);
    $('siWarn').classList.toggle('hide', new Set(si).size === si.length);
    $('parTotal').textContent = String(sum(c.par.map(v => +v || 0)));
  },
};
