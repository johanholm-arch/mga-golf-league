// Tee time reminders by web push: a message on the phone before your tee time, and when it changes,
// even when the app is closed. Contains:
//  - the league's own push keys (made once and kept in Netlify Blobs, so there is nothing to set up),
//  - the signed "this message is from the league" token (VAPID, RFC 8292) and encryption (RFC 8291),
//  - who wants reminders (one record per phone or computer), and when each reminder is due.
// Only the big push services are ever contacted (see PUSH_HOSTS): a subscription is data from a
// browser, and the server must not be talked into posting to any other address.
import crypto from 'node:crypto';
import { view, migrate } from '../../public/js/ops.js';
import { matches, personOf, teeMinutes, tname } from '../../public/js/rules.js';

const b64u = b => Buffer.from(b).toString('base64url');
const unb64u = s => Buffer.from(String(s || ''), 'base64url');

export const LEADS = [60, 120, 'morning'];  // minutes before the tee time, or the morning of league night
export const DEFAULT_LEAD = 120;
const MORNING = 9 * 60;                     // "morning of" means 9 AM (earlier if the tee time is early)
const MAX_PER_PERSON = 5, MAX_SUBS = 2000;
const SENT_KEEP = 4 * 864e5;
const TIMEOUT = 8000;
const SUBS = 'push', KEYS = 'pushkeys', SENT = 'pushsent';

// ---------- keys and signing ----------
const subjectFor = origin => process.env.VAPID_SUBJECT || process.env.URL || origin || 'mailto:league@example.com';
/** The league's push keys. Made the first time someone turns reminders on; never change after that. */
export async function pushKeys(s, origin) {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) return { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY, subject: subjectFor(origin) };
  const have = await s.get(KEYS, { type: 'json' }); if (have) return { ...have, subject: subjectFor(origin) };   // contact: the current setting
  const jwk = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
  const k = { publicKey: b64u(Buffer.concat([Buffer.from([4]), unb64u(jwk.x), unb64u(jwk.y)])), privateKey: jwk.d, subject: subjectFor(origin) };
  await s.setJSON(KEYS, k, { onlyIfNew: true });
  return (await s.get(KEYS, { type: 'json' })) || k;   // two at once: both use whichever was saved first
}

/** The Authorization header: a token signed with the league's key, valid 12 hours, for one push service. */
export function vapidAuth(endpoint, k, now = Date.now()) {
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const claims = b64u(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: k.subject }));
  const pub = unb64u(k.publicKey);
  const key = crypto.createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', d: k.privateKey, x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) } });
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${claims}`), { key, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${head}.${claims}.${b64u(sig)}, k=${k.publicKey}`;
}

/** Encrypt a message for one browser (aes128gcm, RFC 8291). salt and ecdh can be given for tests. */
export function encrypt(text, keys, { salt = crypto.randomBytes(16), ecdh } = {}) {
  const ua = unb64u(keys.p256dh), auth = unb64u(keys.auth);
  if (!ecdh) { ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys(); }
  const asPub = ecdh.getPublicKey(), shared = ecdh.computeSecret(ua);
  const hkdf = (ikm, salt2, info, n) => Buffer.from(crypto.hkdfSync('sha256', ikm, salt2, info, n));
  const ikm = hkdf(shared, auth, Buffer.concat([Buffer.from('WebPush: info\0'), ua, asPub]), 32);
  const cek = hkdf(ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
  const nonce = hkdf(ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12);
  const c = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const sealed = Buffer.concat([c.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([asPub.length]), asPub, sealed]);
}

/** Send one message. Returns the push service's HTTP status (201 = accepted, 404/410 = that phone is gone), 0 if unreachable. */
export async function sendPush(k, sub, data, { ttl = 4 * 3600 } = {}) {
  try {
    const r = await fetch(sub.endpoint, {
      method: 'POST', signal: AbortSignal.timeout(TIMEOUT), body: encrypt(JSON.stringify(data), sub.keys),
      headers: { Authorization: vapidAuth(sub.endpoint, k), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(ttl), Urgency: 'high' },
    });
    return r.status;
  } catch { return 0; }
}

// ---------- who wants reminders ----------
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/];
/** Only the push services of Chrome/Android, Apple, Firefox and Edge (plus this computer when testing). */
export function validEndpoint(e) {
  let u; try { u = new URL(e); } catch { return false; }
  if (String(e).length > 1000) return false;
  if (process.env.PUSH_ALLOW_LOCAL && u.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(u.hostname)) return true;
  return u.protocol === 'https:' && !u.port && !u.username && PUSH_HOSTS.some(r => r.test(u.hostname));
}
export const subId = endpoint => crypto.createHash('sha256').update(String(endpoint)).digest('base64url').slice(0, 22);
export const loadSubs = async s => (await s.get(SUBS, { type: 'json' })) || {};
export const saveSubs = (s, subs) => s.setJSON(SUBS, subs);
const validTz = tz => { if (typeof tz !== 'string' || !tz || tz.length > 64) return false; try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; } };

/** Check what a browser sent and turn it into a stored record. Returns { rec } or { error }. */
export function readSubscription(body, person) {
  const sub = body && body.subscription, keys = sub && sub.keys;
  if (!sub || !validEndpoint(sub.endpoint)) return { error: 'That browser\'s notification service is not one the league can use' };
  const p = unb64u(keys && keys.p256dh), a = unb64u(keys && keys.auth);
  if (p.length !== 65 || p[0] !== 4 || a.length !== 16) return { error: 'The notification sign-up from this browser is not valid' };
  const lead = body.lead === 'morning' ? 'morning' : body.lead === 0 ? 0 : LEADS.includes(+body.lead) ? +body.lead : DEFAULT_LEAD;
  return { rec: { endpoint: sub.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth }, person, lead, changes: body.changes !== false, tz: validTz(body.tz) ? body.tz : 'America/New_York', at: Date.now() } };
}
/** Save a phone's record (one per phone; a person can have a few). */
export async function addSub(s, rec) {
  const subs = await loadSubs(s), id = subId(rec.endpoint);
  delete subs[id];
  const mine = Object.entries(subs).filter(([, x]) => x.person === rec.person).sort((a, b) => a[1].at - b[1].at);
  while (mine.length >= MAX_PER_PERSON) delete subs[mine.shift()[0]];   // oldest phone makes way
  if (Object.keys(subs).length >= MAX_SUBS) return false;
  subs[id] = rec; await saveSubs(s, subs); return true;
}
/** Stop reminders for someone (their PIN was reset or they were signed out everywhere), except one phone. */
export async function dropSubs(s, person, keepEndpoint) {
  const subs = await loadSubs(s); let n = 0;
  for (const [id, x] of Object.entries(subs)) if (x.person === person && x.endpoint !== keepEndpoint) { delete subs[id]; n++; }
  if (n) await saveSubs(s, subs);
  return n;
}
export const leadText = lead => lead === 'morning' ? 'on the morning of league night' : lead === 60 ? '1 hour before your tee time' : lead === 120 ? '2 hours before your tee time' : 'only when your tee time changes';

// ---------- time zones (each phone sends its own) ----------
function parts(ts, tz) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return Object.fromEntries(f.formatToParts(new Date(ts)).map(x => [x.type, x.value]));
}
/** The date (YYYY-MM-DD) on the wall in that time zone. */
export const wallDate = (ts, tz) => { const p = parts(ts, tz); return `${p.year}-${p.month}-${p.day}`; };
/** A date and a time of day (minutes after midnight) in a time zone, as a moment in time. */
export function wallToUtc(date, minutes, tz) {
  const [y, m, d] = date.split('-').map(Number), want = Date.UTC(y, m - 1, d, Math.floor(minutes / 60), minutes % 60);
  let t = want;
  for (let i = 0; i < 3; i++) { const p = parts(t, tz); const seen = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute); t += want - seen; }
  return t;
}
const day = date => new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

// ---------- what to send ----------
/** Reminders due now: for each phone with reminders on, its team's match today, once. */
export function dueReminders(state, subs, sent, now = Date.now()) {
  const L = state && view(state), out = [];
  if (!L) return out;
  for (const [id, sub] of Object.entries(subs)) {
    if (!sub.lead) continue;
    const p = L.players.find(x => personOf(x) === sub.person); if (!p || !p.team) continue;
    const today = wallDate(now, sub.tz);
    for (const w of L.weeks) {
      if (w.date !== today) continue;
      const m = matches(w).find(x => x.a === p.team || x.b === p.team); if (!m || m.forfeit || !m.tee) continue;
      const tm = teeMinutes(m.tee); if (tm >= 24 * 60) continue;
      const tee = wallToUtc(w.date, tm, sub.tz);
      const at = sub.lead === 'morning' ? wallToUtc(w.date, Math.max(0, Math.min(MORNING, tm - 60)), sub.tz) : tee - sub.lead * 6e4;
      const key = `${id}:${w.id}:${m.id}`;
      if (now < at || now > tee - 5 * 6e4 || sent[key]) continue;
      const mine = tname(L, p.team), other = tname(L, m.a === p.team ? m.b : m.a);
      out.push({ id, key, sub, data: { title: `Tee time ${m.tee.trim()}`, body: `${mine} vs ${other} today${w.type && w.type !== 'Regular' ? ` (${w.type})` : ''}. Tap to see your match.`, tag: `tee-${w.id}`, url: '/#home' } });
    }
  }
  return out;
}

/** Tee time or date changes to league nights in the coming week, one message per changed match. */
export function teeChanges(before, after, now = Date.now()) {
  const A = after && view(after), B = before && view(before); if (!A || !B || A.year.id !== B.year.id) return [];
  const lo = new Date(now - 864e5).toISOString().slice(0, 10), hi = new Date(now + 8 * 864e5).toISOString().slice(0, 10), out = [];
  for (const w of A.weeks) {
    const old = B.weeks.find(x => x.id === w.id); if (!old || w.date < lo || w.date > hi) continue;
    for (const m of matches(w)) {
      const om = matches(old).find(x => x.id === m.id); if (!om || om.a !== m.a || om.b !== m.b) continue;
      const moved = w.date !== old.date, retimed = (m.tee || '') !== (om.tee || '') && !!m.tee;
      if (!moved && !retimed) continue;
      out.push({ teams: [m.a, m.b], key: `${w.id}:${m.id}`, title: moved ? 'League night moved' : 'Tee time changed',
        body: `${tname(A, m.a)} vs ${tname(A, m.b)}: ${day(w.date)}${m.tee ? ` at ${m.tee.trim()}` : ''}.` });
    }
  }
  return out;
}

/** Send a list of { id, sub, data }; forget phones the push service says are gone. */
export async function deliver(s, k, list) {
  const res = await Promise.all(list.map(x => sendPush(k, x.sub, x.data)));
  const gone = list.filter((x, i) => res[i] === 404 || res[i] === 410).map(x => x.id);
  if (gone.length) { const subs = await loadSubs(s); gone.forEach(id => delete subs[id]); await saveSubs(s, subs); }
  return { sent: list.filter((x, i) => res[i] >= 200 && res[i] < 300), gone, status: res };
}

/** After a change was saved: tell both teams' phones (not the person who made it). */
export async function notifyChanges(s, before, after, by, origin, now = Date.now()) {
  const changes = teeChanges(before, after, now); if (!changes.length) return 0;
  const subs = await loadSubs(s), L = view(after), list = [];
  for (const [id, sub] of Object.entries(subs)) {
    if (sub.changes === false || sub.person === by) continue;
    const p = L.players.find(x => personOf(x) === sub.person); if (!p || !p.team) continue;
    for (const c of changes) if (c.teams.includes(p.team)) list.push({ id, sub, data: { title: c.title, body: c.body, tag: `change-${c.key}`, url: '/#home' } });
  }
  if (!list.length) return 0;
  return (await deliver(s, await pushKeys(s, origin), list)).sent.length;
}

/** The scheduled run (every 10 minutes): send what is due, remember it, forget old entries. */
export async function runReminders(s, now = Date.now()) {
  const got = await s.get('league', { type: 'json' }); if (!got || !got.state) return { sent: 0 };
  const subs = await loadSubs(s); if (!Object.keys(subs).length) return { sent: 0 };
  const sent = (await s.get(SENT, { type: 'json' })) || {};
  const due = dueReminders(migrate(got.state), subs, sent, now);
  for (const k of Object.keys(sent)) if (now - sent[k] > SENT_KEEP) delete sent[k];
  let n = 0;
  if (due.length) {
    const r = await deliver(s, await pushKeys(s), due);
    // Done once the push service has answered; if it couldn't be reached, try again on the next run.
    due.forEach((x, i) => { if (r.status[i] && r.status[i] < 500) sent[x.key] = now; });
    n = r.sent.length;
  }
  await s.setJSON(SENT, sent);
  return { sent: n, due: due.length };
}
