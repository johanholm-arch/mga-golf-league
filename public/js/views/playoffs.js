// Playoffs: one round at a time, seeds shown as badges, and the seeding at the bottom.
import { core, send, isCommish, render as rerender } from '../core.js';
import { computeBracket, playoffSize, tname, matchPoints, matches } from '../rules.js';
import { $, esc, attr, field, pts, fmtShort, title, seg, confirmDialog, toast, showError } from '../ui.js';

const seedBadge = n => `<span class="pill b" style="min-width:2.2em;text-align:center">${n}</span>`;

export function render() {
  const L = core.L, c = core.c, po = L.playoffs, P = playoffSize(L), commish = isCommish();
  let h = title('Playoffs', `${P} teams make the playoffs${L.teams.length < P ? `, but the league only has ${L.teams.length}${commish ? '. Change the number in League setup, Playoffs.' : '.'}` : ''}`);
  if (!po.seeds.length) return h + `<div class="card empty">${commish ? 'Seed the playoffs from the standings once the regular season is done.' : 'The bracket appears once the Commissioner seeds the playoffs.'}</div>` + seeding();
  const { bracket, winners, teamsFor, champion } = computeBracket(L, c);
  if (champion) h += `<div class="card champ"><div class="muted">League Champion</div><b>🏆 ${esc(tname(L, champion))}</b></div>`;
  const names = bracket.names.map(n => n.replace('Quarter-finals', 'Quarters').replace('Semi-finals', 'Semis').replace('Championship', 'Final'));
  // Default to the first round that still has a match without a winner.
  if (core.ui.poRound == null || core.ui.poRound >= bracket.rounds.length) { const open = bracket.rounds.findIndex(slots => slots.some(s => !s.bye && !winners[s.id])); core.ui.poRound = open < 0 ? bracket.rounds.length - 1 : open; }
  const ri = core.ui.poRound, slots = bracket.rounds[ri];
  h += `<div style="margin-bottom:14px">${seg('Round', names.map((n, i) => ({ value: i, label: n })), ri, 'poRound')}</div>`;
  h += `<div class="card"><h2>${esc(bracket.names[ri])}</h2>`;
  const byes = slots.filter(s => s.bye).map(s => teamsFor[s.id][0] || teamsFor[s.id][1]).filter(Boolean);
  if (byes.length) h += `<p class="notice">Straight to the ${esc((bracket.names[ri + 1] || 'next round').toLowerCase())}: ${byes.map(t => `seed ${po.seeds.indexOf(t) + 1} ${esc(tname(L, t))}`).join(', ')}.</p>`;
  const live = slots.filter(s => !s.bye);
  if (!live.length) h += '<p class="muted">No matches in this round.</p>';
  live.forEach(s => { h += slotHtml(s, teamsFor[s.id], winners[s.id], po, c); });
  h += '</div>';
  return h + seeding();
}

function seeding() {
  const L = core.L, po = L.playoffs, P = playoffSize(L), commish = isCommish();
  let h = `<div class="card"><details ${po.seeds.length ? '' : 'open'}><summary>Seeding</summary><p class="muted small">Seeds follow the standings: points, then net score against par.</p>`;
  if (commish) h += `<div class="btn-row"><button class="btn primary" data-act="genSeeds" ${L.teams.length < P ? 'disabled' : ''}>${po.seeds.length ? 'Re-seed from the standings' : 'Seed from the standings'}</button>${po.seeds.length ? '<button class="btn danger" data-act="resetPlayoffs">Clear the playoffs</button>' : ''}</div>`;
  if (po.seeds.length) h += `<ul class="list" style="margin-top:8px">${po.seeds.map((tid, i) => `<li class="li">${seedBadge(i + 1)}<span class="g"><b>${esc(tname(L, tid))}</b></span>${commish ? `${i > 0 ? `<button class="btn small" data-act="moveSeed" data-i="${i}" data-dir="-1" aria-label="Move ${attr(tname(L, tid))} up">▲</button>` : ''}${i < po.seeds.length - 1 ? `<button class="btn small" data-act="moveSeed" data-i="${i}" data-dir="1" aria-label="Move ${attr(tname(L, tid))} down">▼</button>` : ''}` : ''}</li>`).join('')}</ul>${commish ? '<p class="muted small">Moving a seed clears scheduled playoff matches and picked winners, since the bracket changes.</p>' : ''}`;
  if (!commish) h += '<p class="muted small">Only the Commissioner can change seeds, schedule playoff matches or pick winners.</p>';
  return h + '</details></div>';
}

function slotHtml(s, [a, b], winner, po, c) {
  const L = core.L, commish = isCommish(), seedOf = t => po.seeds.indexOf(t) + 1;
  if (!a || !b) return `<div class="slot"><div class="muted">${a || b ? `${esc(tname(L, a || b))} waits for the winner of an earlier match.` : 'Waiting on earlier results.'}</div></div>`;
  const link = po.links[s.id]; let mp = null, wk = null, m = null;
  if (link) { wk = L.weeks.find(x => x.id === link.weekId); m = wk ? matches(wk).find(x => x.id === link.matchupId) : null; if (wk && m) { const r = matchPoints(L, c, wk, m); mp = r.ready ? { a: m.a === a ? r.a : r.b, b: m.a === a ? r.b : r.a, forfeit: r.forfeit } : null; } }
  const line = (t, p) => `<div class="li" style="min-height:44px;padding:6px 0">${seedBadge(seedOf(t))}<span class="g"><b>${esc(tname(L, t))}</b>${winner === t ? ' <span class="pill g">Winner</span>' : ''}</span>${p != null ? `<span class="num-r">${pts(p)}</span>` : ''}</div>`;
  let h = `<div class="slot">${line(a, mp && mp.a)}${line(b, mp && mp.b)}`;
  if (link) h += `<p class="muted small" style="margin:6px 0">${wk ? `${esc(fmtShort(wk.date))}${m && m.tee ? ' · ' + esc(m.tee) : ''} · ${mp ? (mp.forfeit ? 'forfeit' : 'played') : 'not played yet'}` : 'Scheduled on a week that was deleted'}</p>`;
  else h += `<p class="muted small" style="margin:6px 0">Not scheduled yet</p>`;
  if (winner && po.overrides[s.id]) h += `<p class="small"><b>Winner picked by the Commissioner.</b> ${commish ? `<button class="btn small" data-act="clearOverride" data-slot="${s.id}">Undo</button>` : ''}</p>`;
  else if (mp && mp.a === mp.b) h += `<p class="muted small">Tied ${pts(mp.a)}–${pts(mp.b)}. ${commish ? 'Pick the winner the way your league settles ties (chip-off, sudden death, coin flip).' : 'The Commissioner picks the winner.'}</p>`;
  if (commish) {
    if (!link) h += `<div class="row">${field('Play on', `<input type="date" class="date" id="po_date_${s.id}">`)}${field('Tee time', `<input class="short" id="po_tee_${s.id}" placeholder="optional">`)}<button class="btn primary" data-act="link" data-slot="${s.id}" data-a="${attr(a)}" data-b="${attr(b)}">Schedule this match</button></div>`;
    const btns = [];
    if (link) btns.push(`<button class="btn small" data-act="unlink" data-slot="${s.id}">Change date</button>`);
    if (!winner || (mp && mp.a === mp.b)) btns.push(`<details style="margin:0"><summary class="btn small" style="display:inline-flex;align-items:center">Pick winner</summary><div class="btn-row" style="margin-top:8px"><button class="btn small" data-act="override" data-slot="${s.id}" data-team="${attr(a)}">${esc(tname(L, a))} won</button><button class="btn small" data-act="override" data-slot="${s.id}" data-team="${attr(b)}">${esc(tname(L, b))} won</button></div></details>`);
    if (btns.length) h += `<div class="row center" style="margin:6px 0 0">${btns.join('')}</div>`;
  }
  return h + '</div>';
}

export const actions = {
  poRound(d) { core.ui.poRound = +d.value; rerender(true); },
  async genSeeds() { const po = core.L.playoffs; if (po.seeds.length && !await confirmDialog({ title: 'Re-seed from the standings?', text: 'Scheduled playoff matches and picked winners are cleared.', ok: 'Re-seed' })) return; if (await send({ type: 'generateSeeds' })) { core.ui.poRound = null; toast('Seeds set from the standings'); } },
  async resetPlayoffs() { if (!await confirmDialog({ title: 'Clear the playoffs?', text: 'Seeds, scheduled matches and winners are cleared. Weeks already on the schedule stay.', ok: 'Clear playoffs', danger: true })) return; await send({ type: 'resetPlayoffs' }); },
  async moveSeed(d) { await send({ type: 'moveSeed', index: +d.i, dir: +d.dir }); },
  async link(d) { const date = $('po_date_' + d.slot).value; if (!date) return showError('Pick a date for the match.'); if (await send({ type: 'linkSlot', slotId: d.slot, date, tee: $('po_tee_' + d.slot).value, teamA: d.a, teamB: d.b })) toast('Match scheduled. Choose its pairs on the Scores screen.'); },
  async unlink(d) { if (!await confirmDialog({ title: 'Change the date?', text: 'The match is taken off that date so you can schedule it again. The week and any scores already entered stay on the schedule.', ok: 'Change date' })) return; await send({ type: 'unlinkSlot', slotId: d.slot }); },
  async override(d) { if (!await confirmDialog({ title: `${tname(core.L, d.team)} won this match?`, text: 'This decides the match without scores. You can undo it.', ok: 'Yes' })) return; await send({ type: 'setOverride', slotId: d.slot, teamId: d.team }); },
  async clearOverride(d) { await send({ type: 'clearOverride', slotId: d.slot }); },
};
