// Scores. Two ways to enter a round:
//  - Hole by hole: one hole at a time with − / + buttons that start at par (the default on a phone).
//  - Whole card: every hole at once. On a computer it is the full table you type into; on a phone it is
//    a compact box score, and tapping a hole opens it hole by hole.
// Pairs and forfeits have their own screens (Change pairs, Record a forfeit).
import { core, send, signedIn, myPlayer, go, render as rerender } from '../core.js';
import { HOLES, TEAM_FMT, sortedWeeks, matches, pairsOf, teamPlayers, tname, pname, player, pairCalc, scrambleCalc, matchPoints, holeStrokes, siRanks, sum, teeMinutes, thisWeek, liveMatch, suggestPairs, isHole } from '../rules.js';
import { $, esc, attr, field, options, fmtDate, fmtShort, pts, sg, initials, narrow, back, title, seg, confirmDialog, toast, showError } from '../ui.js';

const dis = () => signedIn() ? '' : 'disabled';
const scoreInput = (pid, i, v, label) => `<span class="sc-wrap"><input class="sc" id="g_${attr(pid)}_${i}" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="2" autocomplete="off" value="${attr(v ?? '')}" data-input="score" data-player="${attr(pid)}" data-hole="${i}" aria-label="${attr(label)} hole ${i + 1}" ${dis()}><span class="dot" id="d_${attr(pid)}_${i}" aria-hidden="true"></span></span>`;
const teamInput = (mid, side, i, v, label) => `<span class="sc-wrap"><input class="sc" id="sg_${attr(mid)}_${side}_${i}" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="2" autocomplete="off" value="${attr(v ?? '')}" data-input="teamScore" data-matchup="${attr(mid)}" data-side="${side}" data-hole="${i}" aria-label="${attr(label)} hole ${i + 1}" ${dis()}><span class="dot" id="sd_${attr(mid)}_${side}_${i}" aria-hidden="true"></span></span>`;
const card = (w, pid) => (w.sc || {})[pid] || [];
const curWeek = () => core.L.weeks.find(x => x.id === core.ui.wk);
const mode = ms => !ms.length ? 'card' : core.ui.scoreMode || (narrow() ? 'hole' : 'card');
const upText = (up, ta, tb) => up === 0 ? 'all square' : `${up > 0 ? ta : tb} ${Math.abs(up)} up`;

export function render() {
  if (core.sub.startsWith('pairs/')) return pairsScreen(core.sub.slice(6));
  if (core.sub.startsWith('forfeit/')) return forfeitScreen(core.sub.slice(8));
  const L = core.L, W = sortedWeeks(L);
  if (!W.length) return title('Scores') + `<div class="card empty">No weeks on the schedule yet.${core.me && core.me.role !== 'player' ? ' Add weeks on the <b>Schedule</b> screen.' : ''}</div>`;
  if (!core.ui.wk || !W.find(w => w.id === core.ui.wk)) core.ui.wk = thisWeek(L).id;
  const w = curWeek(), cur = thisWeek(L), ms = [...matches(w)].sort((a, b) => teeMinutes(a.tee) - teeMinutes(b.tee)), md = mode(ms);
  let h = `<div class="card tight"><div class="row center">${field('Week', `<select data-change="pickWeek" style="font-weight:700">${options(W.map(x => ({ value: x.id, label: `${fmtDate(x.date)}${x.type && x.type !== 'Regular' ? ' · ' + x.type : ''}${x === cur ? ' (this week)' : ''}` })), w.id)}</select>`)}`;
  if (ms.length) h += `<div class="f" style="flex:1 1 220px"><span class="fl">Enter scores</span>${seg('How to enter scores', [{ value: 'hole', label: 'Hole by hole' }, { value: 'card', label: 'Whole card' }], md, 'scoreMode')}</div>`;
  h += `</div>${signedIn() ? '' : '<p class="notice" style="margin:10px 0 0">You are looking at the scores. <button class="btn small primary" data-act="tab" data-tab="account">Sign in</button> to enter them.</p>'}</div>`;
  if (!L.players.length) return h + '<div class="card empty">There are no players yet.</div>';
  if (!ms.length) return h + `<div class="card"><h2>Scores</h2><p class="muted small">No matchups this week, so points go by team net score.</p>${L.teams.map(t => teamBlock(w, t)).join('')}${teamPlayers(L, '').length ? teamBlock(w, { id: '', name: 'No team' }) : ''}</div>` + help(w);
  const sched = new Set(ms.flatMap(m => [m.a, m.b])), rest = L.teams.filter(t => !sched.has(t.id)), loose = teamPlayers(L, '');
  const hasRest = rest.some(t => teamPlayers(L, t.id).length) || loose.length;
  const restBlock = () => { const b = rest.map(t => teamBlock(w, t)).join('') + (loose.length ? teamBlock(w, { id: '', name: 'No team' }) : ''); return b ? `<div class="card"><h2>Not scheduled this week</h2><p class="muted small">Rounds entered here still count towards handicaps.</p>${b}</div>` : ''; };
  const oneAtATime = md === 'hole' || narrow();
  if (oneAtATime) {
    const mine = myPlayer(), own = mine ? ms.find(m => m.a === mine.team || m.b === mine.team) : null;
    if (!core.ui.match || (core.ui.match !== 'rest' && !ms.find(m => m.id === core.ui.match))) core.ui.match = own ? own.id : ms[0].id;
    const opts = ms.map(m => ({ value: m.id, label: `${tname(L, m.a)} v ${tname(L, m.b)}${m.tee ? ' · ' + m.tee : ''}` })); if (hasRest) opts.push({ value: 'rest', label: 'Teams not scheduled this week' });
    h += `<div class="card tight">${field('Match', `<select data-change="pickMatch" style="font-weight:800;width:100%;font-size:1.1rem">${options(opts, core.ui.match)}</select>`)}</div>`;
    if (core.ui.match === 'rest') return h + restBlock() + help(w);
    const m = ms.find(x => x.id === core.ui.match);
    h += md === 'hole' ? holeView(w, m) : compactCard(w, m);
  } else {
    for (const m of ms) h += matchCard(w, m);
    h += restBlock();
  }
  return h + help(w);
}

const help = w => `<div class="card"><details><summary>How to read the scorecard</summary><div class="small muted"><p>Enter each player's gross score for every hole. A round only counts once all 9 holes are in.</p><p><b>Hole by hole</b>: the − and + buttons start at par. Tap the grey number to enter par, or − / + for one less or one more. Tap a score you entered to clear it.</p><p>"Gets a stroke" (a yellow box with a dot ● on the whole card) means that player gets a stroke on that hole from the handicap difference with their opponent. The smaller number under each score is the net score; green means that side won the hole.</p>${TEAM_FMT[w.type] ? `<p>${esc(w.type)} week: enter one team score per hole. Strokes come from the two players' combined handicaps divided by ${TEAM_FMT[w.type]}. Lower net total takes all 3 points (1.5 each on a tie). These scores do not affect individual handicaps.</p>` : '<p>Each matchup is worth 3 points: one per pair (the pair that wins more holes) and one Team Point for the lower of each team\'s two net scores on each hole.</p>'}</div></details></div>`;

const matchButtons = (w, m) => signedIn() ? `<div class="btn-row" style="margin-top:12px"><button class="btn" data-act="go" data-tab="scorecard" data-sub="pairs/${attr(m.id)}">${TEAM_FMT[w.type] ? 'Choose players' : 'Change pairs'}</button><button class="btn" data-act="go" data-tab="scorecard" data-sub="forfeit/${attr(m.id)}">${m.forfeit ? 'Change forfeit' : 'Record a forfeit'}</button></div>` : '';

// ---------- hole by hole ----------
function holeView(w, m) {
  const L = core.L, c = core.c, ta = tname(L, m.a), tb = tname(L, m.b), rk = siRanks(L.course);
  const i = Math.max(0, Math.min(HOLES - 1, core.ui.hole | 0)), par = L.course.par[i];
  let h = `<div class="card"><div class="muted small" style="margin-bottom:6px">${esc(fmtShort(w.date))}${m.tee ? ' · ' + esc(m.tee) : ''} · ${esc(w.type)}</div>`;
  if (m.forfeit) { const mp = matchPoints(L, c, w, m); return h + `<p class="lead"><b>Forfeit${m.forfeit.reason ? ': ' + esc(m.forfeit.reason) : ''}.</b> ${esc(ta)} ${pts(mp.a)} – ${pts(mp.b)} ${esc(tb)}</p>${matchButtons(w, m)}</div>`; }
  const lm = liveMatch(L, c, w, m), rows = [];   // rows: { key, name, sub, strokes, value, kind }
  let notes = '';
  if (lm.team) {
    const who = ids => (ids || []).filter(Boolean).map(id => pname(L, id)).join(' and ') || 'players not chosen';
    [['a', m.a, m.scrA, m.scA], ['b', m.b, m.scrB, m.scB]].forEach(([side, tid, ids, sc]) => rows.push({ side, name: tname(L, tid), sub: who(ids), strokes: lm.strokes(side, i), value: (sc || [])[i], net: true }));
  } else if (lm.pairs.length) {
    lm.pairs.forEach((x, n) => {
      rows.push({ label: `Pair ${n + 1} · ${upText(x.up, ta, tb)}` });
      [['a', x.pair.pa, m.a], ['b', x.pair.pb, m.b]].forEach(([side, pid, tid]) => rows.push({ pid, name: pname(L, pid), sub: tname(L, tid), strokes: x.strokes(side, i), value: card(w, pid)[i], net: true }));
    });
  } else {
    notes = `<div class="notice">No pairs yet, so no points count. ${signedIn() ? `<div class="btn-row" style="margin-top:8px"><button class="btn small" data-act="suggestPairs" data-matchup="${attr(m.id)}">Suggest pairs</button><button class="btn small" data-act="go" data-tab="scorecard" data-sub="pairs/${attr(m.id)}">Choose pairs</button></div>` : ''}</div>`;
    [...teamPlayers(L, m.a), ...teamPlayers(L, m.b)].forEach(p => rows.push({ pid: p.id, name: p.name, sub: tname(L, p.team), strokes: 0, value: card(w, p.id)[i] }));
  }
  const entry = rows.filter(r => !r.label);
  const doneHole = j => entry.length && (lm.team ? [m.scA, m.scB].every(s => isHole((s || [])[j])) : entry.every(r => isHole(card(w, r.pid)[j])));
  h += `<div class="holes" role="group" aria-label="Holes">${Array.from({ length: HOLES }, (_, j) => `<button class="${j === i ? 'on' : doneHole(j) ? 'done' : ''}" data-act="pickHole" data-hole="${j}" aria-label="Hole ${j + 1}${doneHole(j) ? ', done' : ''}" aria-pressed="${j === i}">${j + 1}<small>${doneHole(j) ? '✓' : ''}</small></button>`).join('')}</div>`;
  h += `<div class="hole-head"><h2 class="title">Hole ${i + 1}</h2><span class="pill b">Par ${par}</span><span class="muted">Stroke index ${L.course.hcp[i]}${rk[i] === 1 ? ' (hardest)' : rk[i] === HOLES ? ' (easiest)' : ''}</span></div>`;
  h += notes;
  for (const r of rows) {
    if (r.label) { h += `<div class="pairlbl">${esc(r.label)}</div>`; continue; }
    const v = r.value, set = isHole(v), net = set && r.net ? +v - r.strokes : null;
    const key = r.side ? `data-matchup="${attr(m.id)}" data-side="${r.side}"` : `data-player="${attr(r.pid)}"`;
    h += `<div class="prow"><span class="g"><b>${esc(r.name)}</b><small>${esc(r.sub)}${set ? (net != null && r.strokes ? ` · net ${net}` : '') : ' · not entered'}</small>${r.strokes ? `<span class="sk">gets ${r.strokes === 1 ? 'a stroke' : r.strokes + ' strokes'}</span>` : ''}</span>
      <div class="stepper"><button class="btn" data-act="holeStep" ${key} data-d="-1" aria-label="${attr(r.name)}: one less" ${dis()}>−</button><button class="val ${set ? '' : 'empty'}" data-act="holeStep" ${key} data-d="0" aria-label="${attr(r.name)}: ${set ? `${v}, tap to clear` : `not entered, tap to enter par ${par}`}" ${dis()}>${set ? v : par}</button><button class="btn" data-act="holeStep" ${key} data-d="1" aria-label="${attr(r.name)}: one more" ${dis()}>+</button></div></div>`;
  }
  h += `<div class="status-line">${esc(statusText(w, m, lm))}</div>`;
  h += `<div class="navrow">${i > 0 ? `<button class="btn big" data-act="pickHole" data-hole="${i - 1}">‹ Hole ${i}</button>` : ''}${i < HOLES - 1 ? `<button class="btn primary big" data-act="pickHole" data-hole="${i + 1}">Next: Hole ${i + 2} ›</button>` : `<button class="btn primary big" data-act="scoreMode" data-value="card">See the whole card</button>`}</div>`;
  if (!lm.team && lm.pairs.length) {
    const paired = new Set(lm.pairs.flatMap(x => [x.pair.pa, x.pair.pb])), others = [...teamPlayers(L, m.a), ...teamPlayers(L, m.b)].filter(p => !paired.has(p.id));
    if (others.length) h += `<p class="muted small">${others.length === 1 ? '1 more player is' : others.length + ' more players are'} not in a pair. Their rounds count for handicaps only: enter them on the <button class="btn link" data-act="scoreMode" data-value="card">whole card</button>.</p>`;
  }
  return h + matchButtons(w, m) + '</div>';
}

function statusText(w, m, lm) {
  const L = core.L, c = core.c, ta = tname(L, m.a), tb = tname(L, m.b), mp = matchPoints(L, c, w, m);
  if (lm.team) {
    if (mp.ready) return `Final: ${ta} ${pts(mp.a)} – ${pts(mp.b)} ${tb}`;
    if (!lm.thru) return 'No holes scored yet.';
    return `After ${lm.thru} ${lm.thru === 1 ? 'hole' : 'holes'} (net): ${lm.up === 0 ? 'level' : `${lm.up > 0 ? ta : tb} ahead by ${Math.abs(lm.up)}`}`;
  }
  if (!lm.pairs.length) return 'Set the pairs to see who is winning.';
  const thru = Math.max(...lm.pairs.map(x => x.thru));
  const parts = lm.pairs.map((x, n) => `Pair ${n + 1} ${upText(x.up, ta, tb)}`);
  if (lm.teamPoint) parts.push(`Team Point ${upText(lm.teamPoint.up, ta, tb)}`);
  if (mp.ready && lm.pairs.every(x => x.thru === HOLES)) return `Final: ${ta} ${pts(mp.a)} – ${pts(mp.b)} ${tb}`;
  return thru ? `After ${thru} ${thru === 1 ? 'hole' : 'holes'}: ${parts.join(' · ')}` : 'No holes scored yet.';
}

// ---------- whole card on a phone: compact box score ----------
function compactCard(w, m) {
  const L = core.L, c = core.c, ta = tname(L, m.a), tb = tname(L, m.b);
  let h = `<div class="card"><div class="muted small" style="margin-bottom:6px">${esc(fmtShort(w.date))}${m.tee ? ' · ' + esc(m.tee) : ''} · ${esc(w.type)}</div>`;
  if (m.forfeit) { const mp = matchPoints(L, c, w, m); return h + `<p class="lead"><b>Forfeit${m.forfeit.reason ? ': ' + esc(m.forfeit.reason) : ''}.</b> ${esc(ta)} ${pts(mp.a)} – ${pts(mp.b)} ${esc(tb)}</p>${matchButtons(w, m)}</div>`; }
  const lm = liveMatch(L, c, w, m), cols = HOLES + 2;
  const cell = (v, j, cls) => `<td class="${cls || ''}" data-act="gotoHole" data-hole="${j}">${isHole(v) ? v : '<span class="muted">–</span>'}</td>`;
  const tot = a => { const s = (a || []).filter(isHole).map(Number); return s.length ? sum(s) : ''; };
  let t = `<div class="scroll"><table class="t-compact"><tr><th></th>${Array.from({ length: HOLES }, (_, j) => `<th>${j + 1}</th>`).join('')}<th>Tot</th></tr><tr class="sub"><td>Par</td>${L.course.par.map(p => `<td>${p}</td>`).join('')}<td>${sum(L.course.par)}</td></tr>`;
  if (lm.team) {
    t += `<tr class="grp"><td colspan="${cols}">${esc(statusText(w, m, lm))}</td></tr>`;
    [['a', m.a, m.scA, 'b', m.scB], ['b', m.b, m.scB, 'a', m.scA]].forEach(([side, tid, sc, oside, osc]) => {
      t += `<tr><td title="${attr(tname(L, tid))}"><b>${esc(initials(tname(L, tid)).slice(0, 3))}</b></td>${Array.from({ length: HOLES }, (_, j) => { const v = (sc || [])[j], o = (osc || [])[j], s = lm.strokes(side, j), so = lm.strokes(oside, j); const win = isHole(v) && isHole(o) && (+v - s) < (+o - so); return cell(v, j, [s ? 'stroke' : '', win ? 'win' : ''].join(' ')); }).join('')}<td><b>${tot(sc)}</b></td></tr>`;
    });
  } else if (lm.pairs.length) {
    lm.pairs.forEach((x, n) => {
      t += `<tr class="grp"><td colspan="${cols}">Pair ${n + 1} · ${esc(upText(x.up, ta, tb))}</td></tr>`;
      [['a', x.pair.pa, 'b', x.pair.pb], ['b', x.pair.pb, 'a', x.pair.pa]].forEach(([side, pid, oside, opid]) => {
        t += `<tr><td title="${attr(pname(L, pid))}"><b>${esc(initials(pname(L, pid)).slice(0, 3))}</b></td>${Array.from({ length: HOLES }, (_, j) => { const v = card(w, pid)[j], a = x.net(pid, side, j), b = x.net(opid, oside, j); return cell(v, j, [x.strokes(side, j) ? 'stroke' : '', a != null && b != null && a < b ? 'win' : ''].join(' ')); }).join('')}<td><b>${tot(card(w, pid))}</b></td></tr>`;
      });
    });
    if (lm.teamPoint) {
      t += `<tr class="grp"><td colspan="${cols}">Team Point · ${esc(upText(lm.teamPoint.up, ta, tb))}</td></tr>`;
      const low = (side, j) => { const v = lm.pairs.map(x => x.net(side === 'a' ? x.pair.pa : x.pair.pb, side, j)); return v.some(q => q == null) ? null : Math.min(...v); };
      [['a', m.a], ['b', m.b]].forEach(([side, tid]) => { t += `<tr><td title="${attr(tname(L, tid))} lowest net"><b>${esc(initials(tname(L, tid)).slice(0, 3))}</b></td>${Array.from({ length: HOLES }, (_, j) => { const a = low(side, j), b = low(side === 'a' ? 'b' : 'a', j); return `<td class="${a != null && b != null && a < b ? 'win' : ''}" data-act="gotoHole" data-hole="${j}">${a ?? '<span class="muted">–</span>'}</td>`; }).join('')}<td></td></tr>`; });
    }
  } else {
    t += `<tr class="grp"><td colspan="${cols}">No pairs yet: no points count</td></tr>`;
    [...teamPlayers(L, m.a), ...teamPlayers(L, m.b)].forEach(p => { t += `<tr><td title="${attr(p.name)}"><b>${esc(initials(p.name).slice(0, 3))}</b></td>${Array.from({ length: HOLES }, (_, j) => cell(card(w, p.id)[j], j)).join('')}<td><b>${tot(card(w, p.id))}</b></td></tr>`; });
  }
  t += '</table></div>';
  const mp = matchPoints(L, c, w, m);
  h += t + `<p class="legend-line">● gets a stroke · green won the hole${!lm.team ? ' · team rows are the lowest net' : ''}. Tap any hole to enter scores.</p>`;
  h += `<p class="score-line">${mp.ready ? `Points: ${esc(ta)} ${pts(mp.a)} – ${pts(mp.b)} ${esc(tb)}` : `<span class="muted small">${lm.team ? 'Points are decided by the lower net total once both cards are complete.' : 'Points: 1 for each pair and 1 Team Point, added up once all 9 holes are in.'}</span>`}</p>`;
  h += matchButtons(w, m) + '</div>';
  if (!lm.team && lm.pairs.length) {
    const paired = new Set(lm.pairs.flatMap(x => [x.pair.pa, x.pair.pb])), others = [...teamPlayers(L, m.a), ...teamPlayers(L, m.b)].filter(p => !paired.has(p.id));
    if (others.length) { h += `<div class="card"><h2>Also playing <span class="muted small">(counts for handicap only)</span></h2>`; for (let k = 0; k < others.length; k += 2) h += narrowPairTable(w, others[k], others[k + 1]); h += '</div>'; }
  }
  return h;
}

// ---------- whole card on a computer: the full table ----------
function matchCard(w, m) {
  const L = core.L, ta = tname(L, m.a), tb = tname(L, m.b);
  let h = `<div class="card"><div class="matchhead"><div><h2>${esc(ta)} vs ${esc(tb)}</h2><div class="muted small">${m.tee ? esc(m.tee) + ' · ' : ''}<span class="score-line" id="ms_${attr(m.id)}"></span></div></div>
    ${signedIn() ? `<div class="row center" style="margin:0"><button class="btn small" data-act="go" data-tab="scorecard" data-sub="pairs/${attr(m.id)}">${TEAM_FMT[w.type] ? 'Choose players' : 'Change pairs'}</button><button class="btn small" data-act="go" data-tab="scorecard" data-sub="forfeit/${attr(m.id)}">${m.forfeit ? 'Change forfeit' : 'Record a forfeit'}</button></div>` : ''}</div>`;
  if (m.forfeit) { const mp = matchPoints(L, core.c, w, m); return h + `<p class="lead"><b>Forfeit${m.forfeit.reason ? ': ' + esc(m.forfeit.reason) : ''}.</b> ${esc(ta)} ${pts(mp.a)} – ${pts(mp.b)} ${esc(tb)}</p></div>`; }
  h += TEAM_FMT[w.type] ? scrambleWide(w, m) : regularWide(w, m);
  return h + '</div>';
}

const hdrWide = () => { const L = core.L; return `<tr><th>Player</th>${Array.from({ length: HOLES }, (_, i) => `<th class="n">${i + 1}</th>`).join('')}<th class="n">Total</th><th class="n">Hcp</th><th class="n">Net</th></tr><tr class="sub"><td>Par</td>${L.course.par.map(p => `<td class="n">${p}</td>`).join('')}<td class="n">${sum(L.course.par)}</td><td></td><td></td></tr><tr class="sub"><td>Stroke index</td>${L.course.hcp.map(v => `<td class="n">${v}</td>`).join('')}<td colspan="3"></td></tr>`; };
const playerRowsWide = (w, p) => `<tr><td>${esc(p.name)}</td>${Array.from({ length: HOLES }, (_, i) => `<td class="cell">${scoreInput(p.id, i, card(w, p.id)[i], p.name)}</td>`).join('')}<td class="n big" id="t_${attr(p.id)}"></td><td class="n" id="h_${attr(p.id)}"></td><td class="n big" id="n_${attr(p.id)}"></td></tr><tr class="sub"><td>net</td>${Array.from({ length: HOLES }, (_, i) => `<td class="n" id="pn_${attr(p.id)}_${i}"></td>`).join('')}<td colspan="3"></td></tr>`;

function regularWide(w, m) {
  const L = core.L, prs = pairsOf(w, m.id).filter(p => p.pa && p.pb).sort((a, b) => a.slot - b.slot), paired = new Set(prs.flatMap(p => [p.pa, p.pb]));
  let h = `<div class="scroll"><table>${hdrWide()}`;
  if (!prs.length) h += `<tr><td colspan="13" class="muted">No pairs set yet. Use <b>Change pairs</b> to choose who plays whom (or let the app suggest them); points are awarded once pairs are set.</td></tr>`;
  prs.forEach((p, idx) => {
    h += `<tr class="hd"><td colspan="10">Pair ${idx + 1}: ${esc(pname(L, p.pa))} vs ${esc(pname(L, p.pb))}</td><td colspan="3" class="n">Points: <span id="ppt_${attr(p.id)}">–</span></td></tr>`;
    h += playerRowsWide(w, player(L, p.pa)) + playerRowsWide(w, player(L, p.pb));
  });
  if (prs.length) h += `<tr class="hd"><td colspan="10">Team Point (lowest net on each hole)</td><td colspan="3" class="n">Points: <span id="tpt_${attr(m.id)}">–</span></td></tr>
    <tr><td class="muted">${esc(tname(L, m.a))} low net</td>${Array.from({ length: HOLES }, (_, i) => `<td class="n" id="tpa_${attr(m.id)}_${i}"></td>`).join('')}<td colspan="3"></td></tr>
    <tr><td class="muted">${esc(tname(L, m.b))} low net</td>${Array.from({ length: HOLES }, (_, i) => `<td class="n" id="tpb_${attr(m.id)}_${i}"></td>`).join('')}<td colspan="3"></td></tr>
    <tr class="sub"><td>Hole winner</td>${Array.from({ length: HOLES }, (_, i) => `<td class="n" id="tph_${attr(m.id)}_${i}"></td>`).join('')}<td colspan="3"></td></tr>`;
  h += `<tr class="hd"><td colspan="13">Match: <span id="mt_${attr(m.id)}">–</span></td></tr>`;
  const others = [...teamPlayers(L, m.a), ...teamPlayers(L, m.b)].filter(p => !paired.has(p.id));
  if (others.length) h += `<tr class="hd"><td colspan="13">Also playing (counts for handicap only)</td></tr>` + others.map(p => playerRowsWide(w, p)).join('');
  return h + '</table></div>';
}

function narrowPairTable(w, pa, pb) {
  const L = core.L;
  const col = (p, i) => p ? `<td class="cell">${scoreInput(p.id, i, card(w, p.id)[i], p.name)}<div class="net" id="pn_${attr(p.id)}_${i}"></div></td>` : '<td></td>';
  let h = `<div class="scroll"><table><tr><th class="n">Hole</th><th class="n">Par</th><th class="n">${esc(pa.name)}</th><th class="n">${pb ? esc(pb.name) : ''}</th></tr>`;
  for (let i = 0; i < HOLES; i++) h += `<tr><td class="n hole-h">${i + 1}<div class="net">SI ${L.course.hcp[i]}</div></td><td class="n">${L.course.par[i]}</td>${col(pa, i)}${col(pb, i)}</tr>`;
  const tot = p => p ? `<td class="n"><span class="big" id="t_${attr(p.id)}"></span><div class="net">hcp <span id="h_${attr(p.id)}"></span> · net <b id="n_${attr(p.id)}"></b></div></td>` : '<td></td>';
  h += `<tr class="hd"><td class="n">Total</td><td class="n">${sum(L.course.par)}</td>${tot(pa)}${tot(pb)}</tr></table></div>`;
  return h;
}

function scrambleWide(w, m) {
  const L = core.L, who = ids => (ids || []).filter(Boolean).map(id => pname(L, id)).join(' / ') || 'choose 2 players';
  const row = (side, tid, ids, sc) => `<tr><td>${esc(tname(L, tid))}<div class="muted small">${esc(who(ids))}</div></td>${Array.from({ length: HOLES }, (_, i) => `<td class="cell">${teamInput(m.id, side, i, sc[i], tname(L, tid))}</td>`).join('')}<td class="n big" id="st_${attr(m.id)}_${side}"></td><td class="n" id="sh_${attr(m.id)}_${side}"></td><td class="n big" id="snt_${attr(m.id)}_${side}"></td></tr><tr class="sub"><td>net</td>${Array.from({ length: HOLES }, (_, i) => `<td class="n" id="sn_${attr(m.id)}_${side}_${i}"></td>`).join('')}<td colspan="3"></td></tr>`;
  return `<div class="scroll"><table>${hdrWide().replace('<th>Player</th>', '<th>Team</th>')}${row('a', m.a, m.scrA, m.scA || [])}${row('b', m.b, m.scrB, m.scB || [])}<tr class="hd"><td colspan="13">Points: <span id="spt_${attr(m.id)}">–</span></td></tr></table></div>`;
}

function teamBlock(w, t) {
  const L = core.L, ps = teamPlayers(L, t.id); if (!ps.length) return '';
  let h = `<div class="player-card"><div class="matchhead"><b>${esc(t.name)}</b><span>Team net vs par: <b id="tt_${attr(t.id)}">–</b></span></div>`;
  if (narrow()) { for (let i = 0; i < ps.length; i += 2) h += narrowPairTable(w, ps[i], ps[i + 1]); }
  else h += `<div class="scroll"><table>${hdrWide()}${ps.map(p => playerRowsWide(w, p)).join('')}</table></div>`;
  return h + '</div>';
}

/** Fill in totals, nets, strokes and points in the typed-in tables without rebuilding the inputs. */
export function update() {
  const L = core.L, c = core.c, w = curWeek(); if (!w || core.sub) return;
  const rk = siRanks(L.course), set = (id, v) => { const e = $(id); if (e) e.textContent = v; }, cls = (id, k, on) => { const e = $(id); if (e) e.classList.toggle(k, !!on); };
  const paired = new Set();
  for (const m of matches(w)) {
    if (m.forfeit) { const mp = matchPoints(L, c, w, m); set('ms_' + m.id, `${pts(mp.a)} – ${pts(mp.b)}`); continue; }
    if (TEAM_FMT[w.type]) {
      const sc = scrambleCalc(L, c, w, m);
      ['a', 'b'].forEach(side => {
        const g = side === 'a' ? sc.gTotA : sc.gTotB, hc = side === 'a' ? sc.hcpA : sc.hcpB, nt = side === 'a' ? sc.totA : sc.totB;
        set(`st_${m.id}_${side}`, g ?? ''); set(`sh_${m.id}_${side}`, hc ?? '–'); set(`snt_${m.id}_${side}`, nt ?? '');
        for (let i = 0; i < HOLES; i++) {
          const strokes = sc.hcpA != null && sc.higher === side && holeStrokes(sc.diff, rk[i]) > 0;
          cls(`sg_${m.id}_${side}_${i}`, 'stroke', strokes); set(`sd_${m.id}_${side}_${i}`, strokes ? '●' : '');
          const mine = sc.ready ? (side === 'a' ? sc.netA[i] : sc.netB[i]) : null, other = sc.ready ? (side === 'a' ? sc.netB[i] : sc.netA[i]) : null;
          set(`sn_${m.id}_${side}_${i}`, mine ?? ''); cls(`sn_${m.id}_${side}_${i}`, 'win', sc.ready && mine < other);
        }
      });
      set('spt_' + m.id, sc.ready ? `${pts(sc.pts[0])} – ${pts(sc.pts[1])}` : '–');
      set('ms_' + m.id, sc.ready ? `${pts(sc.pts[0])} – ${pts(sc.pts[1])}` : 'no result yet');
      continue;
    }
    const pc = pairCalc(L, c, w, m);
    for (const x of pc.pairs) {
      const p = x.pair; paired.add(p.pa); paired.add(p.pb);
      ['a', 'b'].forEach(side => {
        const pid = side === 'a' ? p.pa : p.pb;
        for (let i = 0; i < HOLES; i++) {
          const strokes = x.higher === side && holeStrokes(x.diff, rk[i]) > 0;
          cls(`g_${pid}_${i}`, 'stroke', strokes); set(`d_${pid}_${i}`, strokes ? '●' : '');
          const mine = x.ready ? (side === 'a' ? x.netA[i] : x.netB[i]) : null, other = x.ready ? (side === 'a' ? x.netB[i] : x.netA[i]) : null;
          set(`pn_${pid}_${i}`, mine ?? ''); cls(`pn_${pid}_${i}`, 'win', x.ready && mine < other);
        }
      });
      set('ppt_' + p.id, x.ready ? `${pts(x.pt[0])} – ${pts(x.pt[1])}` : '–');
    }
    if (pc.ready) {
      for (let i = 0; i < HOLES; i++) {
        set(`tpa_${m.id}_${i}`, pc.tSumA[i]); cls(`tpa_${m.id}_${i}`, 'win', pc.tSumA[i] < pc.tSumB[i]);
        set(`tpb_${m.id}_${i}`, pc.tSumB[i]); cls(`tpb_${m.id}_${i}`, 'win', pc.tSumB[i] < pc.tSumA[i]);
        set(`tph_${m.id}_${i}`, pc.tSumA[i] < pc.tSumB[i] ? initials(tname(L, m.a)) : pc.tSumB[i] < pc.tSumA[i] ? initials(tname(L, m.b)) : '–');
      }
      set('tpt_' + m.id, `${pts(pc.teamPt[0])} – ${pts(pc.teamPt[1])}`);
    } else { for (let i = 0; i < HOLES; i++) { set(`tpa_${m.id}_${i}`, ''); set(`tpb_${m.id}_${i}`, ''); set(`tph_${m.id}_${i}`, ''); } set('tpt_' + m.id, '–'); }
    const line = pc.ready || pc.pairs.some(x => x.ready) ? `${tname(L, m.a)} ${pts(pc.totA)} – ${pts(pc.totB)} ${tname(L, m.b)}` : 'no result yet';
    set('mt_' + m.id, line + (pc.pairs.some(x => x.ready) ? ' (of 3)' : '')); set('ms_' + m.id, line);
  }
  for (const p of L.players) {
    const r = c.res[w.id][p.id], b = c.hb[w.id][p.id];
    set('t_' + p.id, r ? r.g : ''); set('h_' + p.id, b ?? '–'); set('n_' + p.id, r ? r.n : '');
    if (paired.has(p.id)) continue;
    for (let i = 0; i < HOLES; i++) { cls(`g_${p.id}_${i}`, 'stroke', false); set(`d_${p.id}_${i}`, ''); set(`pn_${p.id}_${i}`, r ? r.h[i] - holeStrokes(b, rk[i]) : ''); }
  }
  for (const t of [...L.teams, { id: '' }]) { const e = $('tt_' + t.id); if (!e) continue; const ps = teamPlayers(L, t.id).map(p => c.res[w.id][p.id]).filter(Boolean); e.textContent = ps.length ? sg(sum(ps.map(r => r.n - r.par))) : '–'; }
}

// ---------- pairs and forfeits ----------
function findMatch(mid) { const w = curWeek(); const m = w && matches(w).find(x => x.id === mid); return { w, m }; }

function pairsScreen(mid) {
  const L = core.L, c = core.c, { w, m } = findMatch(mid);
  let h = back('Scores', 'scorecard');
  if (!m) return h + '<div class="card empty">That matchup is no longer on the schedule.</div>';
  const ta = tname(L, m.a), tb = tname(L, m.b), pa = teamPlayers(L, m.a), pb = teamPlayers(L, m.b), can = signedIn(), hb = c.hb[w.id] || {};
  h += title(TEAM_FMT[w.type] ? 'Who plays' : 'Who plays whom', `${esc(ta)} vs ${esc(tb)} · ${esc(fmtShort(w.date))} · ${esc(w.type)} week`);
  if (!pa.length || !pb.length) return h + '<div class="card empty">Both teams need players before pairing.</div>';
  const sel = (list, val, attrs, label) => `<select ${attrs} ${can ? '' : 'disabled'} aria-label="${attr(label)}" style="width:100%">${options(list.map(p => ({ value: p.id, label: `${p.name} (${hb[p.id] ?? p.hcp0})` })), val, '— choose —')}</select>`;
  h += '<div class="card">';
  if (TEAM_FMT[w.type]) {
    const A = m.scrA || ['', ''], B = m.scrB || ['', ''];
    h += `<p class="muted small">${esc(w.type)} week: choose the 2 players on each team who play. Their combined handicap sets the strokes.</p>`;
    h += [[ta, pa, A, 'a'], [tb, pb, B, 'b']].map(([tn, list, cur, side]) => `<h3>${esc(tn)}</h3><div class="form-grid">${[0, 1].map(i => field(`Player ${i + 1}`, sel(list, cur[i], `data-change="scrPlayer" data-week="${attr(w.id)}" data-matchup="${attr(m.id)}" data-side="${side}" data-idx="${i}"`, `${tn} player ${i + 1}`))).join('')}</div>`).join('');
  } else {
    const pr = pairsOf(w, m.id);
    h += [0, 1].map(s => { const p = pr.find(x => x.slot === s) || { pa: '', pb: '' }; return `<h3>Pair ${s + 1}</h3><div class="form-grid">${field(ta, sel(pa, p.pa, `data-change="pair" data-week="${attr(w.id)}" data-matchup="${attr(m.id)}" data-slot="${s}" data-side="pa"`, `Pair ${s + 1}, ${ta}`))}${field('v ' + tb, sel(pb, p.pb, `data-change="pair" data-week="${attr(w.id)}" data-matchup="${attr(m.id)}" data-slot="${s}" data-side="pb"`, `Pair ${s + 1}, ${tb}`))}</div>`; }).join('');
    if (can) h += `<button class="btn block" style="margin-top:14px" data-act="suggestPairs" data-matchup="${attr(m.id)}">Suggest pairs by handicap</button><p class="muted small">Picks players who already have scores this week first, then whoever has been in the fewest pairs this season, and matches them by handicap. You can change any of them afterwards.</p>`;
  }
  h += `<p class="muted small">Numbers in brackets are handicaps going into this week. Changes save as you go.</p><button class="btn primary block big" data-act="go" data-tab="scorecard" data-sub="">Done</button></div>`;
  return h;
}

function forfeitScreen(mid) {
  const L = core.L, { w, m } = findMatch(mid);
  let h = back('Scores', 'scorecard');
  if (!m) return h + '<div class="card empty">That matchup is no longer on the schedule.</div>';
  const ta = tname(L, m.a), tb = tname(L, m.b), cur = m.forfeit || {};
  h += title(m.forfeit ? 'Forfeit' : 'Record a forfeit', `${esc(ta)} vs ${esc(tb)} · ${esc(fmtShort(w.date))}`);
  h += `<div class="card" data-form="1"><div class="form-grid">${field('Outcome', `<select id="ff_win">${options([{ value: 'a', label: `${ta} win by forfeit` }, { value: 'b', label: `${tb} win by forfeit` }, { value: 'tie', label: 'Double forfeit: 1.5 points each' }], cur.winner || '', '— choose —')}</select>`)}${field('Reason (optional)', `<input id="ff_why" value="${attr(cur.reason || '')}" placeholder="e.g. weather" maxlength="120">`)}</div>
    <div class="btn-row" style="margin-top:14px"><button class="btn primary" data-act="saveForfeit" data-matchup="${attr(m.id)}">Save forfeit</button>${m.forfeit ? `<button class="btn danger" data-act="clearForfeit" data-matchup="${attr(m.id)}">Remove forfeit</button>` : ''}</div>
    <p class="muted small">A forfeit gives all 3 points to the other team, whatever scores are entered.</p></div>`;
  return h;
}

// ---------- actions ----------
function advance(el, v) { if (!(v.length === 2 || (v.length === 1 && +v >= 3))) return; const all = [...document.querySelectorAll('input.sc:not([disabled])')], i = all.indexOf(el); if (i >= 0 && all[i + 1]) { all[i + 1].focus(); all[i + 1].select(); } }

export const actions = {
  scoreMode(d) { core.ui.scoreMode = d.value; rerender(true); },
  pickHole(d) { core.ui.hole = +d.hole; rerender(true); },
  gotoHole(d) { core.ui.hole = +d.hole; core.ui.scoreMode = 'hole'; rerender(true); window.scrollTo({ top: 0 }); },
  async holeStep(d) {
    const L = core.L, w = curWeek(), i = core.ui.hole | 0, par = L.course.par[i]; if (!w) return;
    const team = !!d.side, m = team ? matches(w).find(x => x.id === d.matchup) : null;
    const cur = team ? ((m[d.side === 'b' ? 'scB' : 'scA'] || [])[i]) : card(w, d.player)[i], set = isHole(cur);
    let value;
    if (+d.d === 0) {
      if (!set) value = par;
      else { if (!await confirmDialog({ title: `Clear this score?`, text: `Hole ${i + 1} goes back to not entered.`, ok: 'Clear' })) return; value = ''; }
    } else value = Math.max(1, Math.min(15, (set ? +cur : par) + (+d.d)));
    if (team) await send({ type: 'setTeamScore', weekId: w.id, matchupId: d.matchup, side: d.side, hole: i, value });
    else await send({ type: 'setScore', weekId: w.id, playerId: d.player, hole: i, value });
  },
  async suggestPairs(d) {
    const L = core.L, { w, m } = findMatch(d.matchup); if (!m) return;
    const pairs = suggestPairs(L, core.c, w, m); if (!pairs.length) return showError('Both teams need players before pairs can be suggested.');
    const had = pairsOf(w, m.id).some(p => p.pa || p.pb);
    if (had && !await confirmDialog({ title: 'Replace the pairs?', text: 'The suggested pairs replace the ones already chosen for this match.', ok: 'Replace pairs' })) return;
    if (await send({ type: 'setPairs', weekId: w.id, matchupId: m.id, pairs })) toast('Pairs suggested by handicap');
  },
  async saveForfeit(d) { const win = $('ff_win').value; if (!win) return showError('Choose the outcome first.'); core.formOpen = false; if (await send({ type: 'setForfeit', weekId: core.ui.wk, matchupId: d.matchup, winner: win, reason: $('ff_why').value })) { toast('Forfeit recorded'); go('scorecard', '', { replace: true }); } },
  async clearForfeit(d) { if (!await confirmDialog({ title: 'Remove the forfeit?', text: 'The match goes back to being decided by scores.', ok: 'Remove forfeit' })) return; core.formOpen = false; if (await send({ type: 'clearForfeit', weekId: core.ui.wk, matchupId: d.matchup })) go('scorecard', '', { replace: true }); },
};
export const changes = {
  pickWeek(d, el) { core.ui.wk = el.value; core.ui.match = null; core.ui.hole = 0; rerender(true); },
  pickMatch(d, el) { core.ui.match = el.value; core.ui.hole = 0; rerender(true); },
  pair(d, el) { send({ type: 'setPair', weekId: d.week, matchupId: d.matchup, slot: +d.slot, side: d.side, playerId: el.value }); },
  scrPlayer(d, el) { send({ type: 'setScrPlayer', weekId: d.week, matchupId: d.matchup, side: d.side, idx: +d.idx, playerId: el.value }); },
};
export const inputs = {
  score(d, el) { const v = el.value.replace(/\D/g, '').slice(0, 2); if (v !== el.value) el.value = v; if (v && (+v < 1 || +v > 15)) { el.setCustomValidity('1 to 15'); return; } el.setCustomValidity(''); send({ type: 'setScore', weekId: core.ui.wk, playerId: d.player, hole: +d.hole, value: v === '' ? '' : +v }, { update }); advance(el, v); },
  teamScore(d, el) { const v = el.value.replace(/\D/g, '').slice(0, 2); if (v !== el.value) el.value = v; if (v && (+v < 1 || +v > 15)) { el.setCustomValidity('1 to 15'); return; } el.setCustomValidity(''); send({ type: 'setTeamScore', weekId: core.ui.wk, matchupId: d.matchup, side: d.side, hole: +d.hole, value: v === '' ? '' : +v }, { update }); advance(el, v); },
};
