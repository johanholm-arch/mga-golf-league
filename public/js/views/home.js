// This week: where everyone lands. Your match, tee time and pairs, a big Enter scores button,
// your team's place, your handicap and the outing RSVP. The Commissioner also gets a "Needs you" list.
import { core, send, isCommish, myPlayer, go } from '../core.js';
import { draftYear } from '../ops.js';
import { HOLES, TEAM_FMT, thisWeek, sortedWeeks, matches, pairsOf, tname, pname, standings, matchPoints, suggestPairs, teeMinutes, personOf, localToday } from '../rules.js';
import { esc, attr, pts, sg, fmtShort, ordinal, plural, title, toast } from '../ui.js';
import { rsvpButtons } from './outing.js';
import { todoCount } from './league.js';
import { homeCard } from '../install.js';
import { matchRow } from '../alerts.js';

export function render() {
  const L = core.L, w = thisWeek(L), me = myPlayer(), W = sortedWeeks(L);
  let h = '';
  if (!w) {
    h += title('This week') + pinNotice();
    h += `<div class="card empty">No league nights on the schedule yet.${isCommish() ? '<br><button class="btn primary" data-act="go" data-tab="league" data-sub="schedule">Make the schedule</button>' : ''}</div>`;
    return h + homeCard() + needsYou(null);
  }
  const past = w.date < localToday();
  h += title(past && w === W[W.length - 1] ? 'Last league night' : 'This week', `${esc(fmtShort(w.date))} · Week ${W.indexOf(w) + 1} of ${W.length}${w.type !== 'Regular' ? ' · ' + esc(w.type) : ''}`);
  h += pinNotice();
  if (me) {
    const m = matches(w).find(x => x.a === me.team || x.b === me.team);
    if (m) h += myMatch(w, m);
    else h += `<div class="card"><h2>Your match</h2><p class="lead">${w.bye && w.bye === me.team ? `${esc(tname(L, me.team))} have a bye this week.` : me.team ? `${esc(tname(L, me.team))} are not playing this week.` : 'You are not on a team yet. Ask the Commissioner to put you on one.'}</p></div>`;
    h += homeCard();
    h += aboutMe(me);
    h += outingCard(me);
  } else {
    h += `<div class="card hi"><h2>See your match and enter scores</h2><p class="muted">Anyone can look around. Sign in to see your own match, enter scores and answer the year-end outing.</p><button class="btn primary big block" data-act="tab" data-tab="account">Sign in</button></div>`;
    h += homeCard();
  }
  h += allMatches(w, me);
  return h + needsYou(w);
}

function myMatch(w, m) {
  const L = core.L, c = core.c, mp = matchPoints(L, c, w, m), ta = tname(L, m.a), tb = tname(L, m.b);
  let h = `<div class="card hi"><div class="matchhead"><span class="muted small"><b>Your match</b></span><span class="pill">${esc(w.type)}</span></div>`;
  h += `<h2 style="font-size:1.4rem">${esc(ta)} vs ${esc(tb)}</h2>`;
  h += `<ul class="list">`;
  if (m.tee) h += `<li class="li"><span class="g">Tee time</span><b>${esc(m.tee)}</b></li>`;
  if (m.tee && !m.forfeit && w.date >= localToday()) h += matchRow();
  if (m.forfeit) h += `<li class="li"><span class="g">Forfeit${m.forfeit.reason ? ': ' + esc(m.forfeit.reason) : ''}</span><b>${pts(mp.a)} – ${pts(mp.b)}</b></li>`;
  else if (TEAM_FMT[w.type]) {
    const who = ids => (ids || []).filter(Boolean).map(id => pname(L, id)).join(' and ');
    const A = who(m.scrA), B = who(m.scrB);
    h += A || B ? `<li class="li"><span class="g">${esc(ta)}</span><span>${esc(A || 'not chosen')}</span></li><li class="li"><span class="g">${esc(tb)}</span><span>${esc(B || 'not chosen')}</span></li>` : `<li class="li"><span class="g muted">No players chosen yet. Each team picks 2.</span><button class="btn small" data-act="openPairs" data-week="${attr(w.id)}" data-matchup="${attr(m.id)}">Choose players</button></li>`;
  } else {
    const prs = pairsOf(w, m.id).filter(p => p.pa && p.pb).sort((a, b) => a.slot - b.slot);
    if (prs.length) h += prs.map((p, i) => `<li class="li"><span class="g muted">Pair ${i + 1}</span><span>${esc(pname(L, p.pa))} <span class="muted">v</span> ${esc(pname(L, p.pb))}</span></li>`).join('');
    else h += `<li class="li"><span class="g muted">No pairs yet. Points only count once pairs are set.</span></li><li class="li"><div class="btn-row" style="width:100%"><button class="btn" data-act="homeSuggest" data-week="${attr(w.id)}" data-matchup="${attr(m.id)}">Suggest pairs</button><button class="btn" data-act="openPairs" data-week="${attr(w.id)}" data-matchup="${attr(m.id)}">Choose pairs</button></div></li>`;
  }
  if (mp.ready && !m.forfeit) h += `<li class="li"><span class="g">Result</span><b>${esc(ta)} ${pts(mp.a)} – ${pts(mp.b)} ${esc(tb)}</b></li>`;
  h += `</ul><button class="btn primary big block" style="margin-top:10px" data-act="openMatch" data-week="${attr(w.id)}" data-matchup="${attr(m.id)}">${mp.ready ? 'See the scorecard' : 'Enter scores'}</button></div>`;
  return h;
}

function aboutMe(me) {
  const L = core.L, c = core.c, rows = standings(L, c), i = rows.findIndex(r => r.id === me.team), d = c.hist[me.id] || [];
  let h = '<div class="kv" style="margin-bottom:16px">';
  if (i >= 0) h += `<button class="card sum" data-act="tab" data-tab="standings"><span class="g"><small>${esc(rows[i].n)}</small><b>${ordinal(i + 1)} · ${pts(rows[i].pts)} pts</b><small>${rows[i].last != null ? `Last week ${pts(rows[i].last)} pts` : 'Standings'}</small></span><span class="chev"></span></button>`;
  h += `<button class="card sum" data-act="tab" data-tab="handicaps"><span class="g"><small>Your handicap</small><b>${c.cur[me.id] ?? '–'}</b>${d.length ? `<small>Last round ${sg(d[d.length - 1])}</small>` : '<small>No rounds yet</small>'}</span><span class="chev"></span></button>`;
  return h + '</div>';
}

function outingCard(me) {
  const unanswered = !('eoyScramble' in me) || !('eoyBanquet' in me);
  if (!unanswered) {
    const say = v => v ? 'you\'re in' : 'can\'t go';
    return `<div class="card"><button class="li" style="padding:0;min-height:0" data-act="tab" data-tab="outing"><span class="g"><b>Year-end outing</b><small>Scramble: ${say(me.eoyScramble)} · Banquet: ${say(me.eoyBanquet)}</small></span><span class="muted small">Change</span><span class="chev"></span></button></div>`;
  }
  return `<div class="card"><h2>Year-end outing: are you coming?</h2>
    <div class="prow rsvp-row"><span class="g"><b>Scramble</b></span>${rsvpButtons(me, 'eoyScramble')}</div>
    <div class="prow rsvp-row"><span class="g"><b>Banquet</b></span>${rsvpButtons(me, 'eoyBanquet')}</div></div>`;
}

function allMatches(w, me) {
  const L = core.L, c = core.c, ms = [...matches(w)].sort((a, b) => teeMinutes(a.tee) - teeMinutes(b.tee));
  if (!ms.length) return `<div class="card"><h2>${esc(fmtShort(w.date))}</h2><p class="muted">No matchups this week. Every team's net score counts.</p><button class="btn" data-act="openMatch" data-week="${attr(w.id)}" data-matchup="">Enter scores</button></div>`;
  let h = `<div class="card"><h2>All matches${w.bye ? ` <span class="muted small">· Bye: ${esc(tname(L, w.bye))}</span>` : ''}</h2>`;
  h += ms.map(m => {
    const mp = matchPoints(L, c, w, m), mine = me && (m.a === me.team || m.b === me.team);
    const side = (tid, p) => `<div><span>${esc(tname(L, tid))}${mine && tid === me.team ? '<span class="tag">You</span>' : ''}</span>${mp.ready ? `<span>${pts(p)}</span>` : ''}</div>`;
    return `<button class="mcard ${mine ? 'mine' : ''}" style="width:100%;font:inherit;color:inherit;text-align:left;cursor:pointer" data-act="openMatch" data-week="${attr(w.id)}" data-matchup="${attr(m.id)}"><span class="g">${side(m.a, mp.a)}${side(m.b, mp.b)}</span><span class="tee">${esc(m.tee || '')}</span><span class="chev"></span></button>`;
  }).join('');
  return h + '</div>';
}

/** Someone else set your PIN: ask you to choose your own. */
const pinNotice = () => core.me && core.me.pinSetBy ? `<div class="notice"><b>Choose your own PIN.</b> ${esc(core.me.pinSetBy === 'Site owner' ? 'The site owner' : core.me.pinSetBy)} gave you the PIN you signed in with. <button class="btn small" data-act="go" data-tab="account" data-sub="">Choose my PIN</button></div>` : '';

function needsYou(w) {
  if (!isCommish()) return '';
  const L = core.L, items = [];
  if (core.pinRequests) items.push(`<button class="li" data-act="go" data-tab="league" data-sub="logins"><span class="g"><b>${plural(core.pinRequests, 'person', 'people')} asked for a new PIN</b><small>Open Sign-ins and PINs to give them one</small></span><span class="chev"></span></button>`);
  if (w && w.type === 'Regular') {
    const n = matches(w).filter(m => !m.forfeit && pairsOf(w, m.id).filter(p => p.pa && p.pb).length < 2).length;
    if (n) items.push(`<button class="li" data-act="openMatch" data-week="${attr(w.id)}" data-matchup=""><span class="g"><b>${plural(n, 'matchup')} this week ${n === 1 ? 'has' : 'have'} no pairs</b><small>Open Scores and use Suggest pairs</small></span><span class="chev"></span></button>`);
  }
  const unclaimed = L.players.filter(p => !core.accounts.includes(personOf(p))).length;
  if (unclaimed) items.push(`<button class="li" data-act="go" data-tab="league" data-sub="invites"><span class="g"><b>${plural(unclaimed, 'player')} ${unclaimed === 1 ? 'hasn\'t' : 'haven\'t'} signed up</b><small>Send them their invite link</small></span><span class="chev"></span></button>`);
  const d = draftYear(core.S), todo = todoCount();
  if (d) items.push(`<button class="li" data-act="go" data-tab="league" data-sub=""><span class="g"><b>League Year ${esc(d.label)} is being set up</b><small>${todo ? plural(todo, 'step') + ' left. ' : ''}Players see it once you switch everyone over.</small></span><span class="chev"></span></button>`);
  else if (todo) items.push(`<button class="li" data-act="go" data-tab="league" data-sub=""><span class="g"><b>League setup: ${plural(todo, 'step')} to do</b></span><span class="chev"></span></button>`);
  if (!items.length) return '';
  return `<div class="card"><h2>Needs you <span class="pill y">Commissioner</span></h2><div class="list">${items.join('')}</div></div>`;
}

/** The first hole that still has a missing score in this match, so "Enter scores" picks up where you left off. */
function firstOpenHole(weekId, matchupId) {
  const L = core.L, w = L.weeks.find(x => x.id === weekId), m = w && matches(w).find(x => x.id === matchupId); if (!m) return 0;
  let cards;
  if (TEAM_FMT[w.type]) cards = [m.scA, m.scB];
  else { const ps = (w.pairs || []).filter(p => p.m === m.id).flatMap(p => [p.pa, p.pb]).filter(Boolean); cards = (ps.length ? ps : L.players.filter(p => p.team === m.a || p.team === m.b).map(p => p.id)).map(id => (w.sc || {})[id]); }
  for (let i = 0; i < HOLES; i++) if (cards.some(a => !a || a[i] === '' || a[i] == null)) return i;
  return 0;
}
export const actions = {
  openMatch(d) { core.ui.wk = d.week; core.ui.match = d.matchup || null; core.ui.hole = firstOpenHole(d.week, d.matchup); go('scorecard'); },
  openPairs(d) { core.ui.wk = d.week; core.ui.match = d.matchup; go('scorecard', 'pairs/' + d.matchup); },
  async homeSuggest(d) {
    const L = core.L, w = L.weeks.find(x => x.id === d.week), m = w && matches(w).find(x => x.id === d.matchup); if (!m) return;
    const pairs = suggestPairs(L, core.c, w, m); if (!pairs.length) return toast('Both teams need players before pairs can be suggested');
    if (await send({ type: 'setPairs', weekId: w.id, matchupId: m.id, pairs })) toast('Pairs set. Change them on the Scores screen if you need to.');
  },
};
