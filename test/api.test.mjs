// End-to-end: the real server function against the in-memory blob store (see loader.mjs).
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { reset, getStore } from './mock-blobs.mjs';
import { decrypt, browserKeys } from './push-helpers.mjs';
import { runReminders, wallToUtc } from '../netlify/lib/push.mjs';

process.env.SESSION_SECRET = 'test-secret-that-is-long-enough';
process.env.SETUP_CODE = 'Setup123';
process.env.PUSH_ALLOW_LOCAL = '1';   // the pretend push service below runs on this computer
const { default: handler } = await import('../netlify/functions/api.mjs');

const call = async (method, route, body, token, headers = {}) => {
  const req = new Request('http://x/api/' + route, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const res = await handler(req, { ip: headers.ip || '1.2.3.4' });
  return { status: res.status, headers: res.headers, body: res.status === 304 ? null : await res.json() };
};
const get = (token, headers) => call('GET', 'state', null, token, headers);
const op = (token, o) => call('POST', 'op', { op: o }, token);

async function setup() {
  reset();
  const b = await call('POST', 'bootstrap', { name: 'Jim Commish', team: 'Eagles', year: '2026', pin: '1234', code: 'Setup123', leagueName: 'Monday Golf' });
  assert.equal(b.status, 200, JSON.stringify(b.body));
  const K = b.body.token, joinCode = b.body.joinCode;
  const st = (await get(K)).body.state, A = st.years[0].teams[0].id;
  await op(K, { type: 'addTeam', name: 'Hackers' });
  const B = (await get(K)).body.state.years[0].teams[1].id;
  await op(K, { type: 'addPlayer', name: 'Bob Player', team: A, email: 'bob@x.com', phone: '555' });
  await op(K, { type: 'addPlayer', name: 'Cal Captain', team: B });
  let L = (await get(K)).body.state.years[0];
  const bob = L.players.find(p => p.name.startsWith('Bob')), cal = L.players.find(p => p.name.startsWith('Cal'));
  await op(K, { type: 'editPlayer', playerId: cal.id, fields: { role: 'captain' } });
  const cb = await call('POST', 'claim', { person: bob.person, pin: '5678', joinCode });
  assert.equal(cb.status, 200, JSON.stringify(cb.body));
  const cc = await call('POST', 'claim', { person: cal.person, pin: '9999', joinCode: joinCode.toLowerCase() });
  assert.equal(cc.status, 200);
  return { K, P: cb.body.token, C: cc.body.token, joinCode, A, B, bob, cal };
}

test('bootstrap once, setup code checked, PIN must be digits', async () => {
  reset();
  let r = await call('POST', 'bootstrap', { name: 'J', team: 'T', year: '2026', pin: 'abcdef', code: 'Setup123' });
  assert.equal(r.status, 400); assert.match(r.body.error, /4 to 6 digits/);
  r = await call('POST', 'bootstrap', { name: 'J', team: 'T', year: '2026', pin: '1234', code: 'wrong' });
  assert.equal(r.status, 403);
  r = await call('POST', 'bootstrap', { name: 'J', team: 'T', year: '2026', pin: '1234', code: 'Setup123' });
  assert.equal(r.status, 200); assert.match(r.body.joinCode, /^[A-Z0-9]{6}$/);
  r = await call('POST', 'bootstrap', { name: 'J', team: 'T', year: '2026', pin: '1234', code: 'Setup123' });
  assert.equal(r.status, 409);
  const s = await get(); assert.equal(s.body.needsSetup, false); assert.equal(s.body.state.settings.leagueName, 'MGA');
});

test('public state hides contact details and the join code; ETag gives 304', async () => {
  const { K, P } = await setup();
  const pub = await get();
  const players = pub.body.state.years[0].players;
  assert.ok(players.every(p => !('email' in p) && !('phone' in p)));
  assert.equal(pub.body.joinCode, undefined); assert.equal(pub.body.me, null); assert.equal(pub.body.state.years[0].trash, undefined);
  const again = await get(null, { 'if-none-match': pub.headers.get('etag') });
  assert.equal(again.status, 304);
  const mine = await get(P);
  const me = mine.body.state.years[0].players.find(p => p.name.startsWith('Bob'));
  assert.equal(me.email, 'bob@x.com'); assert.equal(mine.body.me.role, 'player');
  assert.ok(mine.body.state.years[0].players.filter(p => p.id !== me.id).every(p => !('email' in p)));
  const boss = await get(K);
  assert.equal(boss.body.joinCode.length, 6); assert.ok(boss.body.state.years[0].trash); assert.ok(boss.body.state.years[0].players.every(p => 'email' in p));
});

test('claim needs the join code and a roster name; login locks after 5 wrong PINs', async () => {
  const { joinCode, bob, cal } = await setup();
  let r = await call('POST', 'claim', { person: bob.person, pin: '1111', joinCode });
  assert.equal(r.status, 409);
  r = await call('POST', 'claim', { person: 'nobody', pin: '1111', joinCode });
  assert.equal(r.status, 404);
  r = await call('POST', 'claim', { person: cal.person, pin: '1111', joinCode: 'NOPE' });
  assert.equal(r.status, 403);
  for (let i = 0; i < 5; i++) { r = await call('POST', 'login', { person: bob.person, pin: '0000' }); assert.equal(r.status, 401); }
  r = await call('POST', 'login', { person: bob.person, pin: '5678' });
  assert.equal(r.status, 429);
});

test('rate limit per connection', async () => {
  await setup();
  let last;
  for (let i = 0; i < 31; i++) last = await call('POST', 'login', { person: 'ghost', pin: '0000' }, null, { ip: '9.9.9.9' });
  assert.equal(last.status, 429); assert.match(last.body.error, /Too many attempts/);
  const other = await call('POST', 'login', { person: 'ghost', pin: '0000' }, null, { ip: '8.8.8.8' });
  assert.equal(other.status, 401);
});

test('players may score but not delete; captains may schedule; nothing without a token', async () => {
  const { K, P, C, A, B, bob } = await setup();
  let r = await op(null, { type: 'addWeek', date: '2026-05-06' }); assert.equal(r.status, 401);
  r = await op(P, { type: 'addWeek', date: '2026-05-06' }); assert.equal(r.status, 403);
  r = await op(C, { type: 'addWeek', date: '2026-05-06' }); assert.equal(r.status, 200);
  const wid = r.body.result.weekId;
  r = await op(P, { type: 'setScore', weekId: wid, playerId: bob.id, hole: 0, value: 4 }); assert.equal(r.status, 200);
  assert.equal(r.body.state.years[0].weeks[0].sc[bob.id][0], 4);
  r = await op(P, { type: 'setScore', weekId: wid, playerId: bob.id, hole: 0, value: 44 }); assert.equal(r.status, 400);
  r = await op(P, { type: 'deleteWeek', weekId: wid }); assert.equal(r.status, 403); assert.match(r.body.error, /Commissioner/);
  r = await op(C, { type: 'deleteWeek', weekId: wid }); assert.equal(r.status, 403);
  r = await op(K, { type: 'deleteWeek', weekId: wid }); assert.equal(r.status, 200);
  assert.equal(r.body.state.years[0].trash.weeks.length, 1);
  r = await op(K, { type: 'nonsense' }); assert.equal(r.status, 400);
});

test('two saves at the same moment both land (conditional write + retry)', async () => {
  const { K, P, C, bob, cal } = await setup();
  const w = await op(K, { type: 'addWeek', date: '2026-05-06' }); const wid = w.body.result.weekId;
  const [a, b] = await Promise.all([
    op(P, { type: 'setScore', weekId: wid, playerId: bob.id, hole: 0, value: 4 }),
    op(C, { type: 'setScore', weekId: wid, playerId: cal.id, hole: 0, value: 5 }),
  ]);
  assert.equal(a.status, 200); assert.equal(b.status, 200);
  const sc = (await get()).body.state.years[0].weeks[0].sc;
  assert.equal(sc[bob.id][0], 4); assert.equal(sc[cal.id][0], 5);
  assert.notEqual(a.body.rev, b.body.rev);
});

test('reset login signs the old device out; changing your PIN too', async () => {
  const { K, P, joinCode, bob } = await setup();
  let r = await call('POST', 'reset', { person: bob.person }, P); assert.equal(r.status, 403);
  r = await call('POST', 'reset', { person: bob.person }, K); assert.equal(r.status, 200);
  r = await get(P); assert.equal(r.body.me, null);            // old token no longer identifies anyone
  r = await op(P, { type: 'setRsvp', playerId: bob.id, key: 'eoyBanquet', value: true }); assert.equal(r.status, 401);
  r = await call('POST', 'claim', { person: bob.person, pin: '2468', joinCode }); assert.equal(r.status, 200);
  const P2 = r.body.token;
  r = await call('POST', 'pin', { oldPin: '0000', newPin: '1357' }, P2); assert.equal(r.status, 401);
  r = await call('POST', 'pin', { oldPin: '2468', newPin: '1357' }, P2); assert.equal(r.status, 200);
  const P3 = r.body.token;
  assert.equal((await get(P2)).body.me, null); assert.equal((await get(P3)).body.me.name, 'Bob Player');
});

test('backup download and join code are Commissioner-only; restore round-trips', async () => {
  const { K, P } = await setup();
  assert.equal((await call('GET', 'backup', null, P)).status, 403);
  const bk = await call('GET', 'backup', null, K);
  assert.equal(bk.status, 200); assert.match(bk.headers.get('content-disposition'), /Monday-Golf-backup/);
  assert.equal((await call('POST', 'joincode', { code: 'golf2027' }, P)).status, 403);
  const jc = await call('POST', 'joincode', { code: 'golf2027' }, K); assert.equal(jc.body.joinCode, 'GOLF2027');
  await op(K, { type: 'setLeagueName', name: 'Renamed' });
  const r = await op(K, { type: 'restoreBackup', state: bk.body.state }); assert.equal(r.status, 200);
  assert.equal(r.body.state.settings.leagueName, 'Monday Golf');
});

test('data from the previous app version is picked up on first load', async () => {
  reset();
  const { getStore } = await import('./mock-blobs.mjs');
  const s = getStore({ name: 'mga' });
  await s.setJSON('state', { years: [{ id: 'y1', label: '2025', teams: [{ id: 't1', name: 'Old Team' }], players: [{ id: 'p1', name: 'Old Jim', team: 't1', hcp0: 4, role: 'commissioner' }], weeks: [] }], activeYearId: 'y1', course: { par: [4, 4, 3, 5, 4, 4, 3, 4, 5], hcp: [1, 2, 3, 4, 5, 6, 7, 8, 9] } });
  await s.setJSON('meta', { rev: 17, setupDone: true });
  const r = await get();
  assert.equal(r.body.rev, 17); assert.equal(r.body.needsSetup, false); assert.equal(r.body.state.years[0].players[0].person, 'p1');
});

test('a draft League Year: hidden from players, its new players can set up an account but sign in only once it starts', async () => {
  const { K, P, joinCode } = await setup();
  let r = await op(K, { type: 'newYear', label: '2027', firstNight: '2027-05-03' }); assert.equal(r.status, 200);
  const yid = r.body.result.yearId;
  assert.notEqual(r.body.state.activeYearId, yid);
  const st = r.body.state, A2 = st.years.find(y => y.id === yid).teams[0].id;
  r = await op(K, { type: 'addPlayer', yearId: yid, name: 'Nina New', team: A2 }); assert.equal(r.status, 200);
  r = await op(P, { type: 'addPlayer', yearId: yid, name: 'Sneaky', team: A2 }); assert.equal(r.status, 403);
  const nina = r.body.error && (await get(K)).body.state.years.find(y => y.id === yid).players.find(p => p.name === 'Nina New');
  r = await call('POST', 'claim', { person: nina.person, pin: '2468', joinCode }); assert.equal(r.status, 200); assert.equal(r.body.pending, true); assert.equal(r.body.year, '2027');
  r = await call('POST', 'login', { person: nina.person, pin: '2468' }); assert.equal(r.status, 403); assert.match(r.body.error, /once League Year 2027 starts/);
  r = await op(K, { type: 'switchYear', yearId: yid }); assert.equal(r.status, 200);
  r = await call('POST', 'login', { person: nina.person, pin: '2468' }); assert.equal(r.status, 200);
});

// ---------- sign-ins and PINs ----------
const logins = (token, ownerToken) => call('GET', 'logins', null, token, ownerToken ? { 'x-owner-token': ownerToken } : {});
const manage = (token, body, ownerToken) => call('POST', 'logins', body, token, ownerToken ? { 'x-owner-token': ownerToken } : {});

test('Sign-ins and PINs: the Commissioner sets, unlocks, signs out and resets; others may not', async () => {
  const { K, P, C, bob, cal } = await setup();
  assert.equal((await logins(P)).status, 403); assert.equal((await logins(C)).status, 403); assert.equal((await logins(null)).status, 401);
  let r = await logins(K); assert.equal(r.status, 200);
  const row = r.body.people.find(x => x.person === bob.person);
  assert.equal(row.account, true); assert.ok(row.lastIn); assert.equal(row.lockedUntil, null);
  // the Commissioner can't use this for their own PIN
  const me = (await get(K)).body.me.person;
  assert.equal((await manage(K, { action: 'setpin', person: me, pin: '1111' })).status, 400);
  // set Bob's PIN: his old phone is signed out, the new PIN works, and he is asked to choose his own
  assert.equal((await manage(K, { action: 'setpin', person: bob.person, pin: '12' })).status, 400);
  r = await manage(K, { action: 'setpin', person: bob.person, pin: '4321' }); assert.equal(r.status, 200);
  assert.equal(r.body.people.find(x => x.person === bob.person).setBy, 'Jim Commish');
  assert.equal((await get(P)).body.me, null);
  r = await call('POST', 'login', { person: bob.person, pin: '4321' }); assert.equal(r.status, 200);
  const P2 = r.body.token; assert.equal((await get(P2)).body.me.pinSetBy, 'Jim Commish');
  r = await call('POST', 'pin', { oldPin: '4321', newPin: '8642' }, P2); assert.equal(r.status, 200);
  assert.equal((await get(r.body.token)).body.me.pinSetBy, null);
  // lock Cal out, then unlock
  for (let i = 0; i < 5; i++) await call('POST', 'login', { person: cal.person, pin: '0000' }, null, { ip: '9.9.9.' + i });
  r = await logins(K); assert.ok(r.body.people.find(x => x.person === cal.person).lockedUntil);
  assert.ok(r.body.log.some(e => e.what === 'locked' && e.personName === 'Cal Captain'));
  r = await manage(K, { action: 'unlock', person: cal.person }); assert.equal(r.body.people.find(x => x.person === cal.person).lockedUntil, null);
  r = await call('POST', 'login', { person: cal.person, pin: '9999' }, null, { ip: '8.8.8.8' }); assert.equal(r.status, 200);
  // sign Cal out everywhere, then remove his PIN
  const C2 = r.body.token;
  await manage(K, { action: 'signout', person: cal.person }); assert.equal((await get(C2)).body.me, null);
  r = await manage(K, { action: 'reset', person: cal.person }); assert.equal(r.body.people.find(x => x.person === cal.person).account, false);
  assert.equal((await manage(K, { action: 'unlock', person: cal.person })).status, 404);
  // setting a PIN for someone with no account creates it, no join code needed
  r = await manage(K, { action: 'setpin', person: cal.person, pin: '7777' }); assert.equal(r.body.people.find(x => x.person === cal.person).account, true);
  assert.equal((await call('POST', 'login', { person: cal.person, pin: '7777' }, null, { ip: '8.8.8.9' })).status, 200);
  // only the site owner changes roles here
  assert.equal((await manage(K, { action: 'role', person: cal.person, role: 'commissioner' })).status, 403);
});

test('Forgot your PIN: the request reaches the Commissioner and clears when a PIN is set', async () => {
  const { K, bob } = await setup();
  let r = await call('POST', 'pinrequest', { person: 'nobody' }); assert.equal(r.status, 404);
  r = await call('POST', 'pinrequest', { person: bob.person }); assert.equal(r.status, 200); assert.deepEqual(r.body.commissioners, ['Jim Commish']);
  r = await get(K); assert.equal(r.body.pinRequests, 1);
  assert.ok((await logins(K)).body.people.find(x => x.person === bob.person).asked);
  await manage(K, { action: 'setpin', person: bob.person, pin: '2222' });
  assert.equal((await get(K)).body.pinRequests, 0);
});

test('Site owner: signs in with the owner code, sets any PIN and can make someone Commissioner', async () => {
  const { K, P, bob } = await setup();
  // too short an owner code is refused outright
  delete process.env.OWNER_CODE;
  let r = await call('POST', 'owner', { code: 'Setup123' }); assert.equal(r.status, 403); assert.match(r.body.error, /OWNER_CODE/);
  process.env.OWNER_CODE = 'long-enough-owner-code';
  r = await call('POST', 'owner', { code: 'wrong' }); assert.equal(r.status, 401);
  r = await call('POST', 'owner', { code: 'long-enough-owner-code' }); assert.equal(r.status, 200);
  const O = r.body.ownerToken;
  // a player token is not an owner token, and the owner token is not a player token
  assert.equal((await logins(P, P)).status, 401);
  assert.equal((await get(O)).body.me, null);
  // the owner can set the Commissioner's own PIN (the "I forgot my PIN" rescue)
  const jim = (await get(K)).body.me.person;
  r = await manage(null, { action: 'setpin', person: jim, pin: '5555' }, O); assert.equal(r.status, 200);
  assert.equal((await get(K)).body.me, null);
  r = await call('POST', 'login', { person: jim, pin: '5555' }); assert.equal(r.status, 200);
  const K2 = r.body.token;
  // make Bob a Commissioner
  r = await manage(null, { action: 'role', person: bob.person, role: 'commissioner' }, O); assert.equal(r.status, 200);
  assert.equal((await get(P)).body.me.role, 'commissioner');
  // the league always keeps a Commissioner
  await manage(null, { action: 'role', person: bob.person, role: 'player' }, O);
  r = await manage(null, { action: 'role', person: jim, role: 'player' }, O); assert.equal(r.status, 400); assert.match(r.body.error, /Commissioner/);
  // activity shows who did what
  const log = (await logins(K2)).body.log;
  assert.ok(log.some(e => e.what === 'owner-in' && e.byName === 'Site owner'));
  assert.ok(log.some(e => e.what === 'pin-set' && e.personName === 'Jim Commish' && e.byName === 'Site owner'));
  // changing the owner code ends owner sign-ins
  process.env.OWNER_CODE = 'a-different-owner-code';
  assert.equal((await logins(null, O)).status, 401);
  // five wrong codes lock owner sign-in
  for (let i = 0; i < 5; i++) await call('POST', 'owner', { code: 'nope' }, null, { ip: '7.7.7.' + i });
  r = await call('POST', 'owner', { code: 'a-different-owner-code' }, null, { ip: '7.7.8.1' }); assert.equal(r.status, 429);
  delete process.env.OWNER_CODE;
});

test('sign out on all my devices keeps this one signed in', async () => {
  const { P } = await setup();
  const r = await call('POST', 'signout-all', null, P); assert.equal(r.status, 200);
  assert.equal((await get(P)).body.me, null);
  assert.equal((await get(r.body.token)).body.me.name, 'Bob Player');
});

test('home screen app: the manifest is named after the league and lists the icons', async () => {
  const { K } = await setup();
  const m = async () => { const res = await handler(new Request('http://x/api/manifest'), { ip: '1.2.3.4' }); return { type: res.headers.get('content-type'), body: await res.json() }; };
  let r = await m();
  assert.equal(r.type, 'application/manifest+json');
  assert.equal(r.body.name, 'Monday Golf'); assert.equal(r.body.short_name, 'Monday Golf');
  assert.equal(r.body.display, 'standalone'); assert.equal(r.body.start_url, '/');
  assert.deepEqual(r.body.icons.map(i => i.purpose), ['any', 'any', 'maskable']);
  await op(K, { type: 'setLeagueName', name: 'Monday Night Golf League' });
  assert.equal((await m()).body.short_name, 'Monday Night');
  await op(K, { type: 'setLeagueName', name: 'Monday Night Golf League', short: 'MNGL' });
  r = await m(); assert.equal(r.body.name, 'Monday Night Golf League'); assert.equal(r.body.short_name, 'MNGL');
  await op(K, { type: 'setLeagueName', name: 'Monday Night Golf League', short: '' });
  assert.equal((await m()).body.short_name, 'Monday Night');
  reset();   // before the league is set up there is still a manifest
  assert.equal((await m()).body.name, 'Golf League');
});

/** A pretend push service (like Google's or Apple's): records what it receives; answers 201 unless told otherwise. */
function pushService() {
  const got = [], status = {};
  const srv = http.createServer(async (req, res) => { const b = []; for await (const c of req) b.push(c); got.push({ path: req.url, headers: req.headers, body: Buffer.concat(b) }); res.writeHead(status[req.url] || 201); res.end(); });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ got, status, url: p => `http://127.0.0.1:${srv.address().port}${p}`, close: () => srv.close() })));
}

test('tee time reminders: turn on, test message, change notices, the scheduled reminder, cleanup', async () => {
  const { K, P, C, A, B, bob } = await setup();
  const ps = await pushService();
  const read = (path, phone) => JSON.parse(decrypt(ps.got.find(g => g.path === path).body, phone.ua, phone.auth));
  try {
    const key = (await call('GET', 'pushkey')).body.publicKey;
    assert.equal(Buffer.from(key, 'base64url').length, 65);
    assert.equal((await call('GET', 'pushkey')).body.publicKey, key, 'the league keeps one key');
    const bobPhone = browserKeys(), calPhone = browserKeys(), jimPhone = browserKeys();
    const subB = { endpoint: ps.url('/bob'), keys: bobPhone.keys };
    assert.equal((await call('POST', 'push', { subscription: subB })).status, 401);
    assert.equal((await call('POST', 'push', { subscription: { ...subB, endpoint: 'https://evil.example/x' } }, P)).status, 400);
    assert.deepEqual((await call('POST', 'push', { subscription: subB, lead: 60, tz: 'America/New_York' }, P)).body, { on: true, lead: 60, changes: true });
    assert.deepEqual((await call('POST', 'push/status', { endpoint: subB.endpoint }, P)).body, { on: true, lead: 60, changes: true });
    assert.deepEqual((await call('POST', 'push/status', { endpoint: subB.endpoint }, C)).body, { on: false }, 'not Cal\'s phone');

    let r = await call('POST', 'push/test', { endpoint: subB.endpoint }, P);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const t = ps.got.at(-1);
    assert.match(t.headers.authorization, /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/);
    assert.equal(t.headers['content-encoding'], 'aes128gcm');
    assert.equal(read('/bob', bobPhone).title, 'Reminders are on');

    await call('POST', 'push', { subscription: { endpoint: ps.url('/cal'), keys: calPhone.keys } }, C);
    await call('POST', 'push', { subscription: { endpoint: ps.url('/jim'), keys: jimPhone.keys } }, K);
    // A league night in 3 days: Eagles (Jim, Bob) vs Hackers (Cal)
    const date = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
    const wk = (await op(K, { type: 'addWeek', date })).body.result.weekId;
    const mid = (await op(K, { type: 'addMatchup', weekId: wk, a: A, b: B, tee: '4:12 PM' })).body.result.matchupId;
    assert.equal(ps.got.length, 1, 'a new match is not a change');
    ps.got.length = 0;
    assert.equal((await op(K, { type: 'setMatchupTee', weekId: wk, matchupId: mid, tee: '4:30 PM' })).status, 200);
    assert.deepEqual(ps.got.map(g => g.path).sort(), ['/bob', '/cal'], 'both teams hear about it, not the Commissioner who changed it');
    const ch = read('/bob', bobPhone);
    assert.equal(ch.title, 'Tee time changed'); assert.match(ch.body, /^Eagles vs Hackers: \w{3}, \w{3} \d+ at 4:30 PM\.$/);
    // Bob says no to change messages: only Cal hears about the next one (and Bob keeps his reminder)
    await call('POST', 'push', { subscription: subB, lead: 60, changes: false, tz: 'America/New_York' }, P);
    ps.got.length = 0;
    await op(K, { type: 'setMatchupTee', weekId: wk, matchupId: mid, tee: '4:20 PM' });
    assert.deepEqual(ps.got.map(g => g.path), ['/cal'], 'no change message for someone who turned them off');
    await op(K, { type: 'setMatchupTee', weekId: wk, matchupId: mid, tee: '4:30 PM' });

    // The scheduled run, 59 minutes before the tee time in New York: Bob (1 hour), Cal and Jim (2 hours)
    ps.got.length = 0;
    const s = getStore({ name: 'mga' }), when = wallToUtc(date, 16 * 60 + 30, 'America/New_York') - 59 * 6e4;
    assert.equal((await runReminders(s, when)).sent, 3);
    assert.equal(read('/bob', bobPhone).title, 'Tee time 4:30 PM');
    assert.match(read('/cal', calPhone).body, /^Hackers vs Eagles today/);
    assert.equal((await runReminders(s, when + 10 * 6e4)).sent, 0, 'each reminder once');

    // A phone the push service says is gone is forgotten
    ps.status['/cal'] = 410;
    assert.equal((await call('POST', 'push/test', { endpoint: ps.url('/cal') }, C)).status, 410);
    assert.deepEqual((await call('POST', 'push/status', { endpoint: ps.url('/cal') }, C)).body, { on: false });

    // The Commissioner sees who has reminders; signing someone out everywhere stops theirs
    assert.equal((await logins(K)).body.people.find(p => p.person === bob.person).alerts, 1);
    await manage(K, { action: 'signout', person: bob.person });
    assert.equal((await logins(K)).body.people.find(p => p.person === bob.person).alerts, 0);

    // "Sign out on all my other devices" keeps reminders on this phone only
    const jim2 = { endpoint: ps.url('/jim2'), keys: browserKeys().keys };
    await call('POST', 'push', { subscription: jim2 }, K);
    const K2 = (await call('POST', 'signout-all', { keep: jim2.endpoint }, K)).body.token;
    assert.deepEqual((await call('POST', 'push/status', { endpoint: jim2.endpoint }, K2)).body.on, true);
    assert.deepEqual((await call('POST', 'push/status', { endpoint: ps.url('/jim') }, K2)).body, { on: false });
    await call('POST', 'push/off', { endpoint: jim2.endpoint });
    assert.deepEqual((await call('POST', 'push/status', { endpoint: jim2.endpoint }, K2)).body, { on: false });
  } finally { ps.close(); }
});
