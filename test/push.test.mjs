// Tee time reminders: time zones, when reminders are due, change notices, what a browser may send, encryption.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { wallToUtc, wallDate, dueReminders, teeChanges, readSubscription, validEndpoint, encrypt, vapidAuth, leadText } from '../netlify/lib/push.mjs';
import { emptyState, emptyYear } from '../public/js/ops.js';
import { decrypt, browserKeys } from './push-helpers.mjs';

const NY = 'America/New_York';
function league(date, tee = '4:12 PM') {
  const st = emptyState(), y = emptyYear('2026'); st.years.push(y); st.activeYearId = y.id;
  y.teams.push({ id: 'A', name: 'Eagles' }, { id: 'B', name: 'Hackers' }, { id: 'C', name: 'Duffers' });
  for (const [id, team] of [['p', 'A'], ['q', 'B'], ['r', 'C']]) y.players.push({ id, person: id, name: 'N ' + id, team, email: '', phone: '', hcp0: 5, role: 'player' });
  y.weeks.push({ id: 'w1', date, type: 'Regular', sc: {}, matchups: [{ id: 'm1', a: 'A', b: 'B', tee }], pairs: [], bye: 'C' });
  return st;
}
const sub = (person, lead = 120, tz = NY) => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/' + person, keys: {}, person, lead, changes: true, tz });

test('time zones: league night 4:12 PM in New York is 20:12 UTC in summer, 21:12 in winter', () => {
  assert.equal(new Date(wallToUtc('2026-06-29', 16 * 60 + 12, NY)).toISOString(), '2026-06-29T20:12:00.000Z');
  assert.equal(new Date(wallToUtc('2026-12-07', 16 * 60 + 12, NY)).toISOString(), '2026-12-07T21:12:00.000Z');
  assert.equal(new Date(wallToUtc('2026-06-29', 18 * 60, 'Europe/London')).toISOString(), '2026-06-29T17:00:00.000Z');
  assert.equal(wallDate(Date.parse('2026-06-30T02:00:00Z'), NY), '2026-06-29');   // 10 PM the night before in New York
});

test('reminders: due at the chosen time before the tee time, once, only for teams that play', () => {
  const st = league('2026-06-29'), subs = { s1: sub('p'), s2: sub('q', 60), s3: sub('r'), s4: sub('gone'), s5: sub('p', 'morning') };
  const at = iso => dueReminders(st, subs, {}, Date.parse(iso)).map(x => x.id).sort();
  assert.deepEqual(at('2026-06-29T12:00:00Z'), []);                  // 8 AM: nothing yet
  assert.deepEqual(at('2026-06-29T13:05:00Z'), ['s5']);              // 9:05 AM: "morning of"
  assert.deepEqual(at('2026-06-29T18:15:00Z'), ['s1', 's5']);        // 2:15 PM: 2 hours before
  assert.deepEqual(at('2026-06-29T19:15:00Z'), ['s1', 's2', 's5']);  // 3:15 PM: 1 hour before too
  assert.deepEqual(at('2026-06-29T20:10:00Z'), []);                  // 2 minutes before the tee time: too late
  assert.deepEqual(at('2026-06-28T19:15:00Z'), []);                  // the day before
  const due = dueReminders(st, subs, {}, Date.parse('2026-06-29T18:15:00Z')).find(x => x.id === 's1');
  assert.equal(due.data.title, 'Tee time 4:12 PM'); assert.match(due.data.body, /^Eagles vs Hackers today/);
  assert.deepEqual(dueReminders(st, subs, { [due.key]: 1 }, Date.parse('2026-06-29T18:20:00Z')).map(x => x.id), ['s5']);   // sent already
  st.years[0].weeks[0].matchups[0].forfeit = { by: 'A' };
  assert.deepEqual(at('2026-06-29T19:15:00Z'), []);                  // forfeited: no reminder
  assert.deepEqual(dueReminders(league('2026-06-29', ''), subs, {}, Date.parse('2026-06-29T19:15:00Z')), []);   // no tee time set
  assert.deepEqual(dueReminders(st, { x: { ...sub('p'), lead: 0 } }, {}, Date.parse('2026-06-29T19:15:00Z')), []);   // changes only
});

test('tee time changes: a match this coming week tells both teams; other changes do not', () => {
  const now = Date.parse('2026-06-26T12:00:00Z'), before = league('2026-06-29'), after = structuredClone(before);
  after.years[0].weeks[0].matchups[0].tee = '4:30 PM';
  const c = teeChanges(before, after, now);
  assert.equal(c.length, 1); assert.deepEqual(c[0].teams, ['A', 'B']);
  assert.equal(c[0].title, 'Tee time changed'); assert.equal(c[0].body, 'Eagles vs Hackers: Mon, Jun 29 at 4:30 PM.');
  assert.deepEqual(teeChanges(before, after, Date.parse('2026-06-10T12:00:00Z')), []);   // weeks away: no message
  assert.deepEqual(teeChanges(before, structuredClone(before), now), []);
  const cleared = structuredClone(before); cleared.years[0].weeks[0].matchups[0].tee = '';
  assert.deepEqual(teeChanges(before, cleared, now), []);   // tee time removed: nothing useful to say
  const moved = structuredClone(before); moved.years[0].weeks[0].date = '2026-06-30';
  assert.equal(teeChanges(before, moved, now)[0].title, 'League night moved');
});

test('only real push services are accepted, with well-formed keys', () => {
  const { keys } = browserKeys();
  for (const e of ['https://fcm.googleapis.com/fcm/send/x', 'https://web.push.apple.com/QF', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-par02p.notify.windows.com/w/?token=x']) assert.ok(validEndpoint(e), e);
  for (const e of ['http://fcm.googleapis.com/x', 'https://evil.example/fcm.googleapis.com', 'https://fcm.googleapis.com.evil.example/', 'https://fcm.googleapis.com:8443/x', 'https://u@fcm.googleapis.com/x', 'http://127.0.0.1:9/x', 'javascript:alert(1)', 'https://169.254.169.254/latest']) assert.ok(!validEndpoint(e), e);
  assert.ok(readSubscription({ subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys } }, 'p').rec);
  assert.ok(readSubscription({ subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { ...keys, auth: 'AAAA' } } }, 'p').error);
  assert.ok(readSubscription({ subscription: { endpoint: 'https://evil.example/x', keys } }, 'p').error);
  const r = readSubscription({ subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys }, lead: 'bogus', tz: 'Not/AZone', changes: false }, 'p').rec;
  assert.equal(r.lead, 120); assert.equal(r.tz, NY); assert.equal(r.changes, false);
  assert.equal(readSubscription({ subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys }, lead: 'morning', tz: 'Europe/London' }, 'p').rec.tz, 'Europe/London');
  assert.equal(leadText(60), '1 hour before your tee time');
});

test('messages are encrypted for the one phone, and signed by the league', () => {
  const { ua, auth, keys } = browserKeys(), msg = JSON.stringify({ title: 'Tee time 4:12 PM' });
  const body = encrypt(msg, keys);
  assert.equal(decrypt(body, ua, auth), msg);
  assert.ok(!body.includes(Buffer.from('Tee time')));
  const other = browserKeys();
  assert.throws(() => decrypt(body, other.ua, other.auth));
  const jwk = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
  const k = { publicKey: Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64url'), privateKey: jwk.d, subject: 'https://league.example' };
  const [, t] = vapidAuth('https://web.push.apple.com/abc', k).match(/t=([^,]+)/), [h, c, sig] = t.split('.');
  const pub = crypto.createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y } });
  assert.ok(crypto.verify('sha256', Buffer.from(h + '.' + c), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')));
  assert.equal(JSON.parse(Buffer.from(c, 'base64url')).aud, 'https://web.push.apple.com');
});
