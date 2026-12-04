// Standings: what every member looks at first. Five columns that fit on a phone, your team
// highlighted, and a dashed line where the play-in and the playoff cut fall.
import { core, myPlayer } from '../core.js';
import { standings, playoffSize, sortedWeeks, matches } from '../rules.js';
import { esc, pts, title } from '../ui.js';

export function render() {
  const L = core.L, c = core.c, rows = standings(L, c), P = playoffSize(L), me = myPlayer();
  if (!L.teams.length) return title('Standings') + `<div class="card empty">No teams yet.${core.me && core.me.role === 'commissioner' ? ' Add teams in <b>League setup</b> to get started.' : ' The Commissioner adds the teams.'}</div>`;
  const W = sortedWeeks(L), played = W.filter(w => Object.keys(c.res[w.id] || {}).length || matches(w).some(m => m.forfeit)).length;
  const br = 2 ** Math.ceil(Math.log2(Math.max(2, P))), direct = br - P, enough = L.teams.length >= P;   // `direct` teams skip the play-in
  const lines = {};
  if (enough && br !== P && direct > 0) lines[direct] = `Seeds 1 to ${direct} go straight to the ${roundName(br / 4)}. Seeds ${direct + 1} to ${P} play in.`;
  if (enough && L.teams.length > P) lines[P] = (lines[P] ? lines[P] + ' ' : '') + `Below this line: out of the playoffs.`;
  let sub = played ? `After ${played} of ${W.length} weeks` : 'No results yet';
  if (enough) sub += L.teams.length === P ? ` · all ${P} teams make the playoffs` : ` · top ${P} make the playoffs`;
  let h = title('Standings', sub);
  h += `<div class="card"><div class="scroll"><table><tr><th class="n">#</th><th>Team</th><th class="n">Pts</th><th class="n">W–L</th><th class="n" title="Points in the most recent week played">Last</th></tr>`;
  rows.forEach((r, i) => {
    if (lines[i]) h += `<tr class="line"><td colspan="5">${esc(lines[i])}</td></tr>`;
    const mine = me && me.team === r.id;
    h += `<tr class="${mine ? 'me' : ''}"><td class="n">${i + 1}</td><td><b>${esc(r.n)}</b>${mine ? '<span class="tag">You</span>' : ''}</td><td class="n big">${pts(r.pts)}</td><td class="n">${r.mw ? `${r.win}–${r.mw - r.win}` : '–'}</td><td class="n">${r.last == null ? '–' : pts(r.last)}</td></tr>`;
  });
  if (lines[rows.length]) h += `<tr class="line"><td colspan="5">${esc(lines[rows.length])}</td></tr>`;
  h += `</table></div>`;
  h += `<details><summary>How points work</summary><div class="small muted"><p>Each week's matchup is worth 3 points: 1 for each of the two pairs' matches and 1 Team Point for the lowest net score on each hole. A tied match splits the point.</p><p>Scramble and Alternate Shot weeks are worth 3 points to the team with the lower net score (1.5 each on a tie). A forfeit gives all 3 points to the other team.</p><p>"Last" is the points from the most recent week that has results. Ties in the standings are broken by total net score against par. More team statistics are under <b>Stats</b>.</p></div></details></div>`;
  if (!rows.some(r => r.mw)) h += `<div class="card empty">Points appear here once the first scorecards are complete.</div>`;
  return h;
}
const roundName = n => n === 1 ? 'final' : n === 2 ? 'semi-finals' : n === 4 ? 'quarter-finals' : `round of ${n * 2}`;
