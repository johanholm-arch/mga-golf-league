// Operations, permissions, validation and migration.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyOp, canDo, validateState, migrate, emptyState, emptyYear, view, setUid, pruneTrash, TRASH_DAYS } from '../public/js/ops.js';

let n = 0; setUid(() => 'id' + (++n));
const PAR = [4, 4, 3, 5, 4, 4, 3, 4, 5];

function league() {
  const st = emptyState(); const y = emptyYear('2026'); st.years.push(y); st.activeYearId = y.id;
  y.teams.push({ id: 'A', name: 'Eagles' }, { id: 'B', name: 'Hackers' });
  const pl = (id, team, role = 'player') => y.players.push({ id, person: id, name: 'Name ' + id, team, email: '', phone: '', hcp0: 5, role });
  pl('c', 'A', 'commissioner'); pl('cap', 'A', 'captain'); pl('p', 'A'); pl('q', 'B');
  y.weeks.push({ id: 'w1', date: '2026-05-06', type: 'Regular', sc: {}, matchups: [{ id: 'm1', a: 'A', b: 'B', tee: '4:30 PM' }], pairs: [] });
  return st;
}
const who = (st, id) => view(st).players.find(p => p.id === id);

test('every fixture is valid to begin with', () => { assert.equal(validateState(league()), null); });

test('permissions: players score, captains schedule, only the Commissioner deletes', () => {
  const st = league(), P = who(st, 'p'), C = who(st, 'cap'), K = who(st, 'c');
  assert.equal(canDo({ type: 'setScore' }, null, st), 'Please sign in to make changes');
  assert.equal(canDo({ type: 'setScore' }, P, st), null);
  assert.equal(canDo({ type: 'setPair' }, P, st), null);
  assert.equal(canDo({ type: 'setForfeit' }, P, st), null);
  assert.equal(canDo({ type: 'addWeek' }, P, st), 'Only the League Commissioner can do that');
  assert.equal(canDo({ type: 'addWeek' }, C, st), null);
  assert.equal(canDo({ type: 'addMatchup' }, C, st), null);
  for (const t of ['deleteWeek', 'deleteAllWeeks', 'deleteTeam', 'deletePlayer', 'generateSchedule', 'setCourse', 'newYear', 'generateSeeds', 'restoreBackup', 'setLeagueName'])
    { assert.equal(canDo({ type: t }, C, st), 'Only the League Commissioner can do that', t); assert.equal(canDo({ type: t }, K, st), null, t); }
  // RSVP and own details
  assert.equal(canDo({ type: 'setRsvp', playerId: 'p' }, P, st), null);
  assert.equal(canDo({ type: 'setRsvp', playerId: 'q' }, P, st), 'You can only RSVP for yourself');
  assert.equal(canDo({ type: 'setRsvp', playerId: 'p' }, C, st), null);
  assert.equal(canDo({ type: 'setRsvp', playerId: 'q' }, C, st), 'Captains can only RSVP for their own team');
  assert.equal(canDo({ type: 'editPlayer', playerId: 'p', fields: { email: 'x' } }, P, st), null);
  assert.equal(canDo({ type: 'editPlayer', playerId: 'p', fields: { hcp0: 3 } }, P, st), 'You can only change your own name, email and phone');
  assert.equal(canDo({ type: 'editPlayer', playerId: 'p', fields: { hcp0: 3 } }, C, st), null);
  assert.equal(canDo({ type: 'editPlayer', playerId: 'p', fields: { role: 'captain' } }, C, st), 'Only the League Commissioner can change roles');
  assert.equal(canDo({ type: 'editPlayer', playerId: 'q', fields: { name: 'x' } }, C, st), 'Captains can only edit their own team');
});

test('scores: set, clear, reject out of range, team scores only on team weeks', () => {
  const st = league();
  applyOp(st, { type: 'setScore', weekId: 'w1', playerId: 'p', hole: 0, value: '5' });
  applyOp(st, { type: 'setScore', weekId: 'w1', playerId: 'p', hole: 8, value: 4 });
  assert.deepEqual(view(st).weeks[0].sc.p, [5, '', '', '', '', '', '', '', 4]);
  applyOp(st, { type: 'setScore', weekId: 'w1', playerId: 'p', hole: 0, value: '' });
  assert.equal(view(st).weeks[0].sc.p[0], '');
  assert.throws(() => applyOp(st, { type: 'setScore', weekId: 'w1', playerId: 'p', hole: 0, value: 16 }), /between 1 and 15/);
  assert.throws(() => applyOp(st, { type: 'setScore', weekId: 'w1', playerId: 'p', hole: 9, value: 4 }), /Bad hole/);
  assert.throws(() => applyOp(st, { type: 'setScore', weekId: 'nope', playerId: 'p', hole: 0, value: 4 }), /no longer exists/);
  assert.throws(() => applyOp(st, { type: 'setTeamScore', weekId: 'w1', matchupId: 'm1', side: 'a', hole: 0, value: 4 }), /only for Scramble/);
  applyOp(st, { type: 'setWeekType', weekId: 'w1', weekType: 'Scramble' });
  applyOp(st, { type: 'setTeamScore', weekId: 'w1', matchupId: 'm1', side: 'b', hole: 2, value: 3 });
  assert.equal(view(st).weeks[0].matchups[0].scB[2], 3);
  assert.equal(validateState(st), null);
});

test('pairs must come from the right team', () => {
  const st = league();
  applyOp(st, { type: 'setPair', weekId: 'w1', matchupId: 'm1', slot: 0, side: 'pa', playerId: 'p' });
  assert.throws(() => applyOp(st, { type: 'setPair', weekId: 'w1', matchupId: 'm1', slot: 0, side: 'pb', playerId: 'p' }), /not on that team/);
  applyOp(st, { type: 'setPair', weekId: 'w1', matchupId: 'm1', slot: 0, side: 'pb', playerId: 'q' });
  assert.deepEqual(view(st).weeks[0].pairs[0], { id: 'id' + n, m: 'm1', slot: 0, pa: 'p', pb: 'q' });
  assert.equal(validateState(st), null);
});

test('deleting a week moves it to Recently deleted and restore brings scores back', () => {
  const st = league();
  applyOp(st, { type: 'setScore', weekId: 'w1', playerId: 'p', hole: 0, value: 5 });
  applyOp(st, { type: 'deleteWeek', weekId: 'w1' });
  assert.equal(view(st).weeks.length, 0); assert.equal(view(st).trash.weeks.length, 1); assert.equal(view(st).trash.weeks[0].hadScores, true);
  assert.equal(validateState(st), null);
  applyOp(st, { type: 'restoreTrash', kind: 'weeks', id: 'w1' });
  assert.equal(view(st).weeks[0].sc.p[0], 5); assert.equal(view(st).trash.weeks.length, 0);
  // old trash is pruned
  applyOp(st, { type: 'deleteWeek', weekId: 'w1' });
  view(st).trash.weeks[0].deletedAt = Date.now() - (TRASH_DAYS + 1) * 864e5;
  assert.equal(pruneTrash(st), true); assert.equal(view(st).trash.weeks.length, 0);
});

test('deleting a team removes its players and matchups; restoring puts them all back', () => {
  const st = league();
  applyOp(st, { type: 'deleteTeam', teamId: 'B' });
  let L = view(st);
  assert.equal(L.teams.length, 1); assert.ok(!L.players.find(p => p.id === 'q')); assert.equal(L.weeks[0].matchups.length, 0);
  assert.equal(validateState(st), null);
  applyOp(st, { type: 'restoreTrash', kind: 'teams', id: 'B' });
  L = view(st);
  assert.equal(L.teams.length, 2); assert.ok(L.players.find(p => p.id === 'q')); assert.equal(L.weeks[0].matchups.length, 1);
  assert.equal(validateState(st), null);
});

test('the last Commissioner cannot be deleted', () => {
  const st = league();
  assert.throws(() => applyOp(st, { type: 'deletePlayer', playerId: 'c' }), /at least one Commissioner/);
  applyOp(st, { type: 'editPlayer', playerId: 'p', fields: { role: 'commissioner' } });
  applyOp(st, { type: 'deletePlayer', playerId: 'c' });
  assert.equal(validateState(st), null);
});

test('blank names are rejected', () => {
  const st = league();
  assert.throws(() => applyOp(st, { type: 'editPlayer', playerId: 'p', fields: { name: '   ' } }), /can't be empty/);
  assert.throws(() => applyOp(st, { type: 'renameTeam', teamId: 'A', name: '' }), /can't be empty/);
  assert.throws(() => applyOp(st, { type: 'addTeam', name: 'eagles' }), /already a team/);
});

test('generate schedule: round robin from a start date, refuses to wipe a week with scores', () => {
  const st = league(); applyOp(st, { type: 'addTeam', name: 'Mulligans' });
  const r = applyOp(st, { type: 'generateSchedule', startDate: '2026-05-13', weekType: 'Regular' });
  assert.equal(r.weeks, 3); assert.equal(r.matchups, 3);
  const L = view(st); assert.deepEqual(L.weeks.map(w => w.date).sort(), ['2026-05-06', '2026-05-13', '2026-05-20', '2026-05-27']);
  assert.ok(L.weeks.filter(w => w.date >= '2026-05-13').every(w => w.bye));
  applyOp(st, { type: 'setScore', weekId: L.weeks.find(w => w.date === '2026-05-13').id, playerId: 'p', hole: 0, value: 4 });
  assert.throws(() => applyOp(st, { type: 'generateSchedule', startDate: '2026-05-13', weekType: 'Regular' }), /already has scores/);
  assert.equal(validateState(st), null);
});

test('new League Year copies the roster forward with current handicaps and keeps person ids', () => {
  const st = league();
  const { yearId } = applyOp(st, { type: 'newYear', label: '2027', firstNight: '2027-05-03' });
  assert.equal(st.years.length, 2); assert.equal(view(st).year.label, '2026', 'a new year is a draft: everyone still sees 2026');
  const L = view(st, yearId); assert.equal(L.year.label, '2027'); assert.equal(L.year.draft, true); assert.equal(L.year.firstNight, '2027-05-03');
  assert.equal(L.players.length, 4); assert.equal(L.players.find(p => p.person === 'c').role, 'commissioner');
  assert.equal(L.weeks.length, 0); assert.equal(L.year.from, '2026');
  assert.throws(() => applyOp(st, { type: 'newYear', label: '2027' }), /already used/);
  assert.throws(() => applyOp(st, { type: 'newYear', label: '2028' }), /already being set up/);
  assert.equal(validateState(st), null);
  // Ops can target the draft; only the Commissioner may.
  applyOp(st, { type: 'addTeam', yearId, name: 'Newbies' });
  assert.equal(view(st, yearId).teams.length, 3); assert.equal(view(st).teams.length, 2);
  assert.equal(canDo({ type: 'setScore', yearId }, who(st, 'p'), st), 'Only the League Commissioner can change a League Year that is not the current one');
  assert.equal(canDo({ type: 'addTeam', yearId }, who(st, 'c'), st), null);
  applyOp(st, { type: 'switchYear', yearId });
  assert.equal(view(st).year.label, '2027'); assert.equal(view(st).year.draft, undefined);
});

test('new League Year: only the players coming back, or an empty year', () => {
  const st = league();
  const { yearId } = applyOp(st, { type: 'newYear', label: '2027', keep: ['c', 'p'] });
  assert.deepEqual(view(st, yearId).players.map(p => p.person).sort(), ['c', 'p']);
  applyOp(st, { type: 'deleteYear', yearId });
  const e = applyOp(st, { type: 'newYear', label: 'Empty', copyTeams: false, keep: ['c'] });
  const E = view(st, e.yearId); assert.equal(E.teams.length, 0); assert.equal(E.players.length, 1); assert.equal(E.players[0].team, '');
  assert.equal(validateState(st), null);
  // A year with no Commissioner is refused by validation.
  applyOp(st, { type: 'deleteYear', yearId: e.yearId });
  applyOp(st, { type: 'newYear', label: 'Bad', keep: ['p'] });
  assert.match(validateState(st), /Commissioner/);
});

test('add players in bulk, creating teams named in the list', () => {
  const st = league();
  const r = applyOp(st, { type: 'addPlayers', players: [{ name: 'Walt Owens', team: 'A', hcp0: 9, phone: '555' }, { name: 'Hank Hayes', teamName: 'hackers', hcp0: '8' }, { name: 'Gus Evans', teamName: 'Par-Tee', email: 'g@x' }] });
  assert.deepEqual(r, { added: 3, newTeams: 1 });
  const L = view(st); assert.equal(L.teams.length, 3);
  assert.equal(L.players.find(p => p.name === 'Hank Hayes').team, 'B');
  assert.equal(L.players.find(p => p.name === 'Gus Evans').team, L.teams.find(t => t.name === 'Par-Tee').id);
  assert.equal(L.players.find(p => p.name === 'Walt Owens').hcp0, 9);
  assert.throws(() => applyOp(st, { type: 'addPlayers', players: [{ name: '', team: 'A' }] }), /Line 1 has no name/);
  assert.throws(() => applyOp(st, { type: 'addPlayers', players: [{ name: 'X' }] }), /Pick a team for X/);
  assert.equal(validateState(st), null);
});

test('captains are chosen per team; the Commissioner keeps their role', () => {
  const st = league();
  applyOp(st, { type: 'setCaptain', teamId: 'A', playerId: 'p' });
  assert.equal(who(st, 'p').role, 'captain'); assert.equal(who(st, 'cap').role, 'player'); assert.equal(who(st, 'c').role, 'commissioner');
  applyOp(st, { type: 'setCaptain', teamId: 'A', playerId: 'c' });
  assert.equal(who(st, 'c').role, 'commissioner'); assert.equal(who(st, 'p').role, 'player');
  assert.throws(() => applyOp(st, { type: 'setCaptain', teamId: 'A', playerId: 'q' }), /not on this team/);
  assert.equal(canDo({ type: 'setCaptain' }, who(st, 'cap'), st), 'Only the League Commissioner can do that');
});

test('set both pairs at once', () => {
  const st = league();
  applyOp(st, { type: 'addPlayer', name: 'Two', team: 'B' });
  const two = view(st).players.find(p => p.name === 'Two').id;
  applyOp(st, { type: 'setPairs', weekId: 'w1', matchupId: 'm1', pairs: [{ pa: 'p', pb: 'q' }, { pa: 'cap', pb: two }] });
  assert.deepEqual(view(st).weeks[0].pairs.map(p => [p.slot, p.pa, p.pb]), [[0, 'p', 'q'], [1, 'cap', two]]);
  assert.throws(() => applyOp(st, { type: 'setPairs', weekId: 'w1', matchupId: 'm1', pairs: [{ pa: 'q', pb: 'p' }] }), /not on that team/);
  assert.throws(() => applyOp(st, { type: 'setPairs', weekId: 'w1', matchupId: 'm1', pairs: [{ pa: 'p', pb: 'q' }, { pa: 'p', pb: two }] }), /only be in one pair/);
  assert.equal(canDo({ type: 'setPairs' }, who(st, 'p'), st), null);
  assert.equal(validateState(st), null);
});

test('RSVP has three answers: coming, can\'t go, no answer yet', () => {
  const st = league();
  applyOp(st, { type: 'setRsvp', playerId: 'p', key: 'eoyScramble', value: true }); assert.equal(who(st, 'p').eoyScramble, true);
  applyOp(st, { type: 'setRsvp', playerId: 'p', key: 'eoyScramble', value: false }); assert.equal(who(st, 'p').eoyScramble, false);
  applyOp(st, { type: 'setRsvp', playerId: 'p', key: 'eoyScramble', value: null }); assert.equal('eoyScramble' in who(st, 'p'), false);
  assert.equal(validateState(st), null);
  who(st, 'p').eoyBanquet = 'yes'; assert.equal(validateState(st), 'RSVP');
});

test('make the schedule: skip nights, first tee time and minutes apart', () => {
  const st = league();
  for (const n of ['C', 'D']) applyOp(st, { type: 'addTeam', name: n });
  view(st).year.weeks = [];
  const r = applyOp(st, { type: 'generateSchedule', startDate: '2027-05-03', skip: ['2027-05-17'], firstTee: '17:00', gap: 10 });
  assert.equal(r.weeks, 3);
  const W = view(st).weeks.map(w => w.date).sort(); assert.deepEqual(W, ['2027-05-03', '2027-05-10', '2027-05-24']);
  const first = view(st).weeks.find(w => w.date === '2027-05-03');
  assert.deepEqual(first.matchups.map(m => m.tee), ['5:00 PM', '5:10 PM']);
  assert.equal(validateState(st), null);
});

test('playoff size drives seeding and the bracket', () => {
  const st = league();
  for (let i = 0; i < 8; i++) applyOp(st, { type: 'addTeam', name: 'T' + i });
  applyOp(st, { type: 'deleteTeam', teamId: 'B' });
  assert.throws(() => applyOp(st, { type: 'generateSeeds' }), /set to 10 teams but the league has 9/);
  applyOp(st, { type: 'restoreTrash', kind: 'teams', id: 'B' });
  applyOp(st, { type: 'generateSeeds' });
  assert.equal(view(st).playoffs.seeds.length, 10);
  applyOp(st, { type: 'setPlayoffSize', size: 8 }); applyOp(st, { type: 'generateSeeds' });
  assert.equal(view(st).playoffs.seeds.length, 8);
  assert.throws(() => applyOp(st, { type: 'setPlayoffSize', size: 1 }), /between 2 and 16/);
  assert.equal(validateState(st), null);
});

test('validation catches corrupt data', () => {
  const good = league(); assert.equal(validateState(good), null);
  const bad = x => { const st = league(); x(st); return validateState(st); };
  assert.ok(bad(st => st.course.par[0] = 9));
  assert.ok(bad(st => view(st).players[0].team = 'ZZ'));
  assert.ok(bad(st => view(st).weeks[0].sc.p = [1, 2, 3]));
  assert.ok(bad(st => view(st).weeks[0].sc.p = [1, 2, 3, 4, 5, 6, 7, 8, 99]));
  assert.ok(bad(st => view(st).weeks[0].date = '<b>hi</b>'));
  assert.ok(bad(st => view(st).players.forEach(p => p.role = 'player')));
  assert.ok(bad(st => st.settings.leagueName = ''));
  assert.ok(bad(st => view(st).weeks.push({ ...view(st).weeks[0], id: 'w2' })));   // duplicate date
});

test('migration upgrades the previous app version\'s data and cleans scorecards', () => {
  const old = { years: [{ id: 'y', label: '2025', teams: [{ id: 'A', name: 'Eagles' }], players: [{ id: 'p', name: 'Jim', team: 'A', hcp0: '7', role: 'commissioner' }], weeks: [{ id: 'w', date: '2025-05-06', sc: { p: [4, 4.5, '', null, 'x', 99, 3, 4, 5] }, matchups: [{ id: 'm', a: 'A', b: 'A' }] }] }], activeYearId: 'y', course: { par: PAR, hcp: [1, 2, 3, 4, 5, 6, 7, 8, 9] } };
  const st = migrate(JSON.parse(JSON.stringify(old)));
  assert.equal(st.version, 2); assert.equal(st.settings.leagueName, 'MGA'); assert.equal(st.settings.playoffSize, 10);
  const L = view(st);
  assert.equal(L.players[0].person, 'p'); assert.equal(L.players[0].hcp0, 7);
  assert.deepEqual(L.weeks[0].sc.p, [4, 5, '', '', '', '', 3, 4, 5]);
  assert.equal(L.weeks[0].type, 'Regular'); assert.deepEqual(L.trash, { weeks: [], teams: [], players: [] });
  // the one thing migrate cannot repair is reported by validation, not silently dropped
  assert.equal(validateState(st), 'matchup');
});

test('restoreBackup replaces the league with a validated copy', () => {
  const st = league(), other = league(); applyOp(other, { type: 'setLeagueName', name: 'Other League' });
  applyOp(st, { type: 'restoreBackup', state: other });
  assert.equal(st.settings.leagueName, 'Other League');
  assert.throws(() => applyOp(st, { type: 'restoreBackup', state: { hello: 1 } }), /not valid/);
});

test('bring a player back from another League Year: their account carries over', () => {
  const st = league();
  const { yearId } = applyOp(st, { type: 'newYear', label: '2027', keep: ['c', 'p'] });
  const y = st.years.find(x => x.id === yearId);
  assert.equal(y.players.some(p => p.person === 'q'), false);
  applyOp(st, { type: 'addPlayer', yearId, person: 'q', name: 'Name q', team: y.teams[1].id, hcp0: 7 });
  const q = y.players.find(p => p.person === 'q');
  assert.ok(q); assert.notEqual(q.id, 'q'); assert.equal(q.hcp0, 7);
  assert.throws(() => applyOp(st, { type: 'addPlayer', yearId, person: 'q', name: 'Name q', team: y.teams[1].id }), /already on the list/);
  assert.throws(() => applyOp(st, { type: 'addPlayer', yearId, person: 'nobody', name: 'X', team: y.teams[1].id }), /not in any League Year/);
  assert.equal(validateState(st), null);
});

test('the schedule can go round two or three times', () => {
  const st = league();
  st.years[0].weeks = [];
  const r = applyOp(st, { type: 'generateSchedule', startDate: '2027-05-03', times: 2 });
  assert.equal(r.weeks, 2);   // 2 teams: one week each time through
  assert.deepEqual(view(st).weeks.map(w => w.date).sort(), ['2027-05-03', '2027-05-10']);
});

test('home screen name: Commissioner only, at most 12 letters, empty clears it', () => {
  const st = league(), V = view(st), c = V.players.find(x => x.id === 'c'), p = V.players.find(x => x.id === 'p');
  assert.ok(canDo({ type: 'setLeagueName', name: 'X', short: 'Y' }, p, st));
  applyOp(st, { type: 'setLeagueName', name: 'Monday Night Golf League', short: 'Monday Golf League Long' });
  assert.equal(st.settings.shortName, 'Monday Golf');
  assert.equal(canDo({ type: 'setLeagueName', name: 'X' }, c, st), null);
  applyOp(st, { type: 'setLeagueName', name: 'Monday Night Golf League', short: ' MNGL ' });
  assert.equal(st.settings.shortName, 'MNGL'); assert.equal(validateState(st), null);
  applyOp(st, { type: 'setLeagueName', name: 'Monday Night Golf League', short: '' });
  assert.ok(!('shortName' in st.settings));
  applyOp(st, { type: 'setLeagueName', name: 'Renamed' });   // no short given: left alone
  st.settings.shortName = 'x'.repeat(13); assert.equal(validateState(st), 'home screen name');
});
