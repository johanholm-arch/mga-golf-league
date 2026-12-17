// MGA league server. Stores the league in Netlify Blobs and checks who is allowed to change what.
// Every change arrives as an operation (see public/js/ops.js); the server applies it to the
// stored copy, validates the result and writes it back with a conditional write, so two people
// saving at once can never overwrite each other.
import { getStore } from '@netlify/blobs';
import crypto from 'node:crypto';
import { applyOp, canDo, validateState, migrate, pruneTrash, emptyYear, emptyState, view, draftYear, tooBig } from '../../public/js/ops.js';
import { roleOf, personOf, ROLES, appName } from '../../public/js/rules.js';
import { pushKeys, readSubscription, addSub, dropSubs, loadSubs, saveSubs, subId, sendPush, leadText, notifyChanges } from '../lib/push.mjs';

const TOKEN_DAYS = 180;
const MAX_FAILS = 5, LOCK_MINUTES = 15;
const RATE_LIMIT = 30;            // sign-in style attempts per IP per hour
const KEEP_REVISIONS = 200;
const MAX_BODY = 1_000_000;
const PIN_RE = /^\d{4,6}$/;
const LEAGUE_KEY = 'league';
const OWNER_HOURS = 12;           // a site owner sign-in lasts this long (or until the browser closes)
const OWNER_MIN = 10;             // the owner code must be at least this long
const LOG_KEEP = 300;             // sign-in activity entries kept
const ASK_DAYS = 30;              // "asked for a new PIN" requests older than this are dropped

const json = (status, body, extra = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra } });
const fail = (status, error) => json(status, { error });
const store = () => getStore({ name: 'mga', consistency: 'strong' });
const secret = () => { const s = process.env.SESSION_SECRET; if (!s || s.length < 16) throw new Error('Server not configured: SESSION_SECRET is missing or too short (see setup guide)'); return s; };

// ---------- PINs and sign-in tokens ----------
function hashPin(pin) { const salt = crypto.randomBytes(16).toString('hex'); return { salt, hash: crypto.scryptSync(pin, salt, 64).toString('hex') }; }
function checkPin(pin, rec) { try { const a = crypto.scryptSync(pin, rec.salt, 64), b = Buffer.from(rec.hash, 'hex'); return a.length === b.length && crypto.timingSafeEqual(a, b); } catch { return false; } }
function makeToken(person, rec) {
  const body = Buffer.from(JSON.stringify({ person, tv: rec.tv || 0, exp: Date.now() + TOKEN_DAYS * 864e5 })).toString('base64url');
  return body + '.' + crypto.createHmac('sha256', secret()).update(body).digest('base64url');
}
function readToken(req, creds) {
  const h = req.headers.get('authorization') || ''; if (!h.startsWith('Bearer ')) return null;
  const [body, sig] = h.slice(7).split('.'); if (!body || !sig) return null;
  const good = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (!(p.exp > Date.now())) return null;
    const rec = creds[p.person]; if (!rec || (rec.tv || 0) !== (p.tv || 0)) return null;   // reset or PIN change signs old devices out
    return p.person;
  } catch { return null; }
}
const safeEqual = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// ---------- the site owner ----------
// The site owner proves who they are with the owner code kept in Netlify's environment variables
// (OWNER_CODE, or SETUP_CODE if no OWNER_CODE is set). Owner sign-in works even when nobody can sign
// in as Commissioner, so the owner can always set a PIN or make someone Commissioner again.
// Owner tokens are separate from player tokens and stop working if the owner code changes.
const ownerCode = () => process.env.OWNER_CODE || process.env.SETUP_CODE || '';
const codeTag = c => crypto.createHmac('sha256', secret()).update('owner-code:' + c).digest('base64url').slice(0, 16);   // reveals nothing about the code
function makeOwnerToken() {
  const body = Buffer.from(JSON.stringify({ owner: 1, ck: codeTag(ownerCode()), exp: Date.now() + OWNER_HOURS * 36e5 })).toString('base64url');
  return body + '.' + crypto.createHmac('sha256', secret()).update('owner.' + body).digest('base64url');
}
function readOwner(req) {
  const [body, sig] = (req.headers.get('x-owner-token') || '').split('.'); if (!body || !sig || !ownerCode()) return false;
  const good = crypto.createHmac('sha256', secret()).update('owner.' + body).digest('base64url');
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return false;
  try { const p = JSON.parse(Buffer.from(body, 'base64url').toString()); return p.owner === 1 && p.exp > Date.now() && p.ck === codeTag(ownerCode()); } catch { return false; }
}

// ---------- sign-in activity ----------
// what: account | pin-changed | pin-set | pin-reset | unlocked | locked | signed-out-all | asked | owner-in | owner-failed | role
const loadLog = async s => (await s.get('authlog', { type: 'json' })) || [];
async function logAuth(s, what, person = '', by = '', extra) {
  const log = await loadLog(s); log.push({ at: Date.now(), what, person, by, ...(extra ? { extra } : {}) });
  await s.setJSON('authlog', log.slice(-LOG_KEEP));
}

// ---------- storage ----------
async function loadLeague(s) {
  const got = await s.getWithMetadata(LEAGUE_KEY, { type: 'json' });
  if (got && got.data) return { rev: got.data.rev || 0, state: migrate(got.data.state), etag: got.etag, fresh: false };
  // First run, or data from the previous version of the app (separate 'state' and 'meta' blobs).
  const [old, meta] = await Promise.all([s.get('state', { type: 'json' }), s.get('meta', { type: 'json' })]);
  return { rev: (meta && meta.rev) || 0, state: old ? migrate(old) : null, etag: undefined, fresh: true };
}
async function saveLeague(s, league) {
  const rev = league.rev + 1, doc = { rev, state: league.state, savedAt: new Date().toISOString() };
  const opts = league.etag ? { onlyIfMatch: league.etag } : { onlyIfNew: true };
  const r = await s.setJSON(LEAGUE_KEY, doc, opts);
  if (!r.modified) return null;
  // Revision history: keep the last KEEP_REVISIONS saves so a mistake can be undone.
  await s.setJSON(`${LEAGUE_KEY}-rev-${rev}`, doc);
  if (rev > KEEP_REVISIONS) s.delete(`${LEAGUE_KEY}-rev-${rev - KEEP_REVISIONS}`).catch(() => {});
  return rev;
}
const loadMeta = async s => (await s.get('meta', { type: 'json' })) || { setupDone: false };
const loadCreds = async s => (await s.get('creds', { type: 'json' })) || {};

async function rateLimited(ip) {
  if (!ip) return false;
  const rl = getStore({ name: 'mga-ratelimit', consistency: 'strong' }), key = `rl-${ip}-${Math.floor(Date.now() / 36e5)}`;
  const n = ((await rl.get(key, { type: 'json' })) || 0) + 1;
  await rl.setJSON(key, n);
  return n > RATE_LIMIT;
}

/** What a given caller is allowed to see. Contact details are not public. */
function publicState(state, caller) {
  const out = JSON.parse(JSON.stringify(state));
  const role = roleOf(caller);
  for (const y of out.years) for (const p of y.players) {
    const mine = caller && p.id === caller.id, sameTeam = caller && role === 'captain' && p.team === caller.team;
    if (!(role === 'commissioner' || mine || sameTeam)) { delete p.email; delete p.phone; }
  }
  if (role !== 'commissioner') for (const y of out.years) delete y.trash;   // only the Commissioner sees Recently deleted
  return out;
}
const findPerson = (state, person) => state ? view(state).players.find(p => personOf(p) === person) || null : null;
/** Someone on the roster of the League Year being set up (not yet switched on). */
const findInDraft = (state, person) => { const d = state && draftYear(state); return d ? d.players.find(p => personOf(p) === person) || null : null; };
/** Everyone on the current League Year's list, plus anyone only on the list of the year being set up. */
function everyone(state) {
  const out = new Map(); if (!state) return out;
  const add = (L, draftOnly) => L.players.forEach(p => { const k = personOf(p); if (!out.has(k)) out.set(k, { person: k, name: p.name, team: (L.teams.find(t => t.id === p.team) || {}).name || '', role: roleOf(p), year: L.year.label, draftOnly }); });
  add(view(state), false); const d = draftYear(state); if (d) add(view(state, d.id), true);
  return out;
}
function nameOf(state, person) {
  if (person === 'owner') return 'Site owner';
  for (const y of [...((state && state.years) || [])].reverse()) { const p = y.players.find(q => personOf(q) === person); if (p) return p.name; }
  return 'someone no longer on the list';
}
const openRequests = (meta, state) => { const ppl = everyone(state), cut = Date.now() - ASK_DAYS * 864e5; return Object.entries(meta.requests || {}).filter(([k, at]) => at > cut && ppl.has(k)); };
/** What the Commissioner and the site owner see on Sign-ins and PINs. */
function loginsPayload(state, creds, meta, log, subs = {}) {
  const now = Date.now(), asked = Object.fromEntries(openRequests(meta, state)), alerts = {};
  for (const x of Object.values(subs)) alerts[x.person] = (alerts[x.person] || 0) + 1;
  const people = [...everyone(state).values()].map(x => {
    const r = creds[x.person];
    return { ...x, account: !!r, lastIn: (r && r.lastIn) || null, lockedUntil: r && r.lockedUntil > now ? r.lockedUntil : null, fails: (r && r.fails) || 0, asked: asked[x.person] || null, setBy: r && r.setBy ? nameOf(state, r.setBy) : null, setAt: (r && r.setAt) || null, alerts: alerts[x.person] || 0 };
  }).sort((a, b) => a.name.localeCompare(b.name));
  return {
    people, ownerVar: process.env.OWNER_CODE ? 'OWNER_CODE' : 'SETUP_CODE', ownerReady: ownerCode().length >= OWNER_MIN,
    log: log.slice(-80).reverse().map(e => ({ ...e, personName: e.person ? nameOf(state, e.person) : '', byName: e.by ? nameOf(state, e.by) : '' })),
  };
}
const meOf = (state, who, p, creds) => ({ person: who, playerId: p.id, role: roleOf(p), name: p.name, pinSetBy: creds[who] && creds[who].setBy ? nameOf(state, creds[who].setBy) : null });
/** Apply an operation on the server's own authority (used by the site owner), with the same checks and retries as /op. */
async function serverOp(s, league, op) {
  let current = league;
  for (let attempt = 0; attempt < 4; attempt++) {
    const next = JSON.parse(JSON.stringify(current.state));
    try { applyOp(next, op); } catch (e) { return { status: e.status || 400, error: e.message }; }
    pruneTrash(next);
    const bad = validateState(next); if (bad) return { status: 400, error: 'That change was not saved because it would leave the league in a bad state (' + bad + ')' };
    const rev = await saveLeague(s, { rev: current.rev, state: next, etag: current.etag });
    if (rev) return { state: next };
    current = await loadLeague(s);
  }
  return { status: 409, error: 'The league is very busy right now. Please try again.' };
}

function manifest(set) {
  return {
    id: '/', name: set.leagueName, short_name: appName(set), description: `Scores, standings and the schedule for ${set.leagueName}`,
    start_url: '/', scope: '/', display: 'standalone', background_color: '#F4F6F2', theme_color: '#F4F6F2', lang: 'en', dir: 'ltr', categories: ['sports'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}

export default async (req, context) => {
  const route = new URL(req.url).pathname.replace(/^\/api\/?/, '').replace(/\/$/, '');
  const ip = (context && context.ip) || req.headers.get('x-nf-client-connection-ip') || '';
  const origin = new URL(req.url).origin;
  try {
    const s = store();
    let body = {};
    if (req.method === 'POST') {
      const len = +(req.headers.get('content-length') || 0); if (len > MAX_BODY) return fail(413, 'That request is too large');
      const text = await req.text(); if (text.length > MAX_BODY) return fail(413, 'That request is too large');
      try { body = text ? JSON.parse(text) : {}; } catch { return fail(400, 'Bad request'); }
    }
    // The web app manifest: what a phone needs to put the league on its home screen, named after the league.
    if (route === 'manifest' && req.method === 'GET') {
      const st = (await loadLeague(s)).state, set = (st && st.settings) || { leagueName: 'Golf League' };
      return new Response(JSON.stringify(manifest(set)), { status: 200, headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-cache' } });
    }
    const [league, meta, creds] = await Promise.all([loadLeague(s), loadMeta(s), loadCreds(s)]);
    const who = readToken(req, creds), caller = who && findPerson(league.state, who);
    const commish = roleOf(caller) === 'commissioner';

    if (route === 'state' && req.method === 'GET') {
      const asks = commish ? openRequests(meta, league.state).length : 0, given = caller && creds[who].setBy ? 's' : '';
      const tag = `"${league.rev}-${caller ? personOf(caller) + roleOf(caller) + given : 'public'}${commish ? '-' + asks + '-' + Object.keys(creds).length : ''}"`;
      if (req.headers.get('if-none-match') === tag) return new Response(null, { status: 304, headers: { ETag: tag, 'Cache-Control': 'no-store' } });
      const out = { rev: league.rev, needsSetup: !meta.setupDone, accounts: Object.keys(creds), state: league.state ? publicState(league.state, caller) : null, me: caller ? meOf(league.state, who, caller, creds) : null };
      if (commish) { out.joinCode = meta.joinCode || ''; out.pinRequests = asks; }
      return json(200, out, { ETag: tag });
    }

    if (route === 'bootstrap' && req.method === 'POST') {
      if (meta.setupDone) return fail(409, 'This league is already set up');
      if (await rateLimited(ip)) return fail(429, 'Too many attempts from this connection. Try again in an hour.');
      const code = process.env.SETUP_CODE;
      if (!code) return fail(500, 'Server not configured: SETUP_CODE is missing (see setup guide)');
      if (!safeEqual(String(body.code || ''), code)) return fail(403, 'Wrong setup code');
      const name = String(body.name || '').trim(), team = String(body.team || '').trim(), year = String(body.year || '').trim(), pin = String(body.pin || ''), leagueName = String(body.leagueName || '').trim() || 'MGA';
      if (!name || !team || !year) return fail(400, 'Your name, your team\'s name and the League Year are all required');
      if (!PIN_RE.test(pin)) return fail(400, 'The PIN must be 4 to 6 digits');
      const st = emptyState(); st.settings.leagueName = leagueName.slice(0, 60);
      const y = emptyYear(year.slice(0, 20)); const tid = crypto.randomBytes(5).toString('hex'), pid = crypto.randomBytes(5).toString('hex');
      y.teams.push({ id: tid, name: team.slice(0, 40) }); y.players.push({ id: pid, person: pid, name: name.slice(0, 60), team: tid, email: '', phone: '', hcp0: 0, role: 'commissioner' });
      st.years.push(y); st.activeYearId = y.id;
      const why = validateState(st); if (why) return fail(400, 'Could not create the league: ' + why);
      creds[pid] = { ...hashPin(pin), tv: 0 }; await s.setJSON('creds', creds);
      meta.setupDone = true; meta.joinCode = crypto.randomBytes(3).toString('hex').toUpperCase(); await s.setJSON('meta', meta);
      const rev = await saveLeague(s, { rev: league.rev, state: st, etag: league.etag });
      if (!rev) return fail(409, 'The league was set up by someone else at the same moment. Refresh the page.');
      return json(200, { token: makeToken(pid, creds[pid]), person: pid, joinCode: meta.joinCode });
    }

    if (route === 'claim' && req.method === 'POST') {
      if (await rateLimited(ip)) return fail(429, 'Too many attempts from this connection. Try again in an hour.');
      const person = String(body.person || ''), pin = String(body.pin || ''), code = String(body.joinCode || '').trim().toUpperCase();
      if (!PIN_RE.test(pin)) return fail(400, 'The PIN must be 4 to 6 digits');
      if (!meta.joinCode || !safeEqual(code, meta.joinCode)) return fail(403, 'Wrong join code. Ask your Commissioner or captain for the league\'s join code.');
      if (!findPerson(league.state, person) && !findInDraft(league.state, person)) return fail(404, 'That name is not on the list of players for this League Year');
      if (creds[person]) return fail(409, 'That account is already set up. Sign in instead, or ask the Commissioner to reset your PIN.');
      const live = !!findPerson(league.state, person);
      creds[person] = { ...hashPin(pin), tv: 0, ...(live ? { lastIn: Date.now() } : {}) }; await s.setJSON('creds', creds);
      await logAuth(s, 'account', person, person);
      if (!live) return json(200, { pending: true, year: draftYear(league.state).label });
      return json(200, { token: makeToken(person, creds[person]), person });
    }

    if (route === 'login' && req.method === 'POST') {
      if (await rateLimited(ip)) return fail(429, 'Too many attempts from this connection. Try again in an hour.');
      const person = String(body.person || ''), pin = String(body.pin || ''), rec = creds[person];
      if (!rec) return fail(401, 'No account for that name yet. Use "Set up your account" below.');
      if (rec.lockedUntil && rec.lockedUntil > Date.now()) return fail(429, `Too many wrong PINs. Try again in ${Math.ceil((rec.lockedUntil - Date.now()) / 6e4)} minutes.`);
      if (!checkPin(pin, rec)) {
        rec.fails = (rec.fails || 0) + 1; if (rec.fails >= MAX_FAILS) { rec.lockedUntil = Date.now() + LOCK_MINUTES * 6e4; rec.fails = 0; }
        await s.setJSON('creds', creds); if (rec.lockedUntil) await logAuth(s, 'locked', person);
        return fail(401, rec.lockedUntil ? `Incorrect PIN. Locked for ${LOCK_MINUTES} minutes.` : `Incorrect PIN (${MAX_FAILS - rec.fails} tries left)`);
      }
      if (!findPerson(league.state, person)) { const d = findInDraft(league.state, person) && draftYear(league.state); return fail(403, d ? `Your account is ready. You can sign in once League Year ${d.label} starts.` : 'You are not on the list of players for the current League Year. Ask the Commissioner to add you.'); }
      delete rec.fails; delete rec.lockedUntil; rec.lastIn = Date.now(); await s.setJSON('creds', creds);
      return json(200, { token: makeToken(person, rec), person });
    }

    // ----- the site owner signs in with the owner code from Netlify -----
    if (route === 'owner' && req.method === 'POST') {
      if (await rateLimited(ip)) return fail(429, 'Too many attempts from this connection. Try again in an hour.');
      const code = ownerCode(); if (!code) return fail(500, 'Server not configured: SETUP_CODE is missing (see setup guide)');
      if (code.length < OWNER_MIN) return fail(403, `Site owner sign-in needs an owner code of at least ${OWNER_MIN} characters. In Netlify, add an environment variable named OWNER_CODE with a longer code, then redeploy.`);
      if (meta.ownerLock > Date.now()) return fail(429, `Too many wrong owner codes. Try again in ${Math.ceil((meta.ownerLock - Date.now()) / 6e4)} minutes.`);
      if (!safeEqual(String(body.code || ''), code)) {
        meta.ownerFails = (meta.ownerFails || 0) + 1; if (meta.ownerFails >= MAX_FAILS) { meta.ownerLock = Date.now() + LOCK_MINUTES * 6e4; meta.ownerFails = 0; }
        await s.setJSON('meta', meta); await logAuth(s, 'owner-failed');
        return fail(401, meta.ownerLock > Date.now() ? `Wrong owner code. Site owner sign-in is locked for ${LOCK_MINUTES} minutes.` : 'Wrong owner code');
      }
      if (meta.ownerFails || meta.ownerLock) { delete meta.ownerFails; delete meta.ownerLock; await s.setJSON('meta', meta); }
      await logAuth(s, 'owner-in', '', 'owner');
      return json(200, { ownerToken: makeOwnerToken(), hours: OWNER_HOURS });
    }

    // ----- "Forgot your PIN?": ask the Commissioner for a new one -----
    if (route === 'pinrequest' && req.method === 'POST') {
      if (await rateLimited(ip)) return fail(429, 'Too many attempts from this connection. Try again in an hour.');
      const person = String(body.person || ''); if (!everyone(league.state).has(person)) return fail(404, 'That name is not on the list of players');
      meta.requests = Object.fromEntries(openRequests(meta, league.state));
      if (!(meta.requests[person] > Date.now() - 10 * 6e4)) { meta.requests[person] = Date.now(); await s.setJSON('meta', meta); await logAuth(s, 'asked', person, person); }
      return json(200, { ok: true, commissioners: view(league.state).players.filter(p => roleOf(p) === 'commissioner').map(p => p.name) });
    }

    // ----- Sign-ins and PINs: the Commissioner or the site owner helps people sign in -----
    if (route === 'logins') {
      const owner = readOwner(req);
      if (!owner && !commish) return req.headers.get('x-owner-token') ? fail(401, 'Your site owner sign-in has ended. Sign in again with the owner code.') : fail(caller ? 403 : 401, 'Only the League Commissioner or the site owner can manage sign-ins');
      if (req.method === 'GET') return json(200, loginsPayload(league.state, creds, meta, await loadLog(s), await loadSubs(s)));
      if (req.method !== 'POST') return fail(404, 'Not found');
      const action = String(body.action || ''), person = String(body.person || ''), by = owner ? 'owner' : who, x = everyone(league.state).get(person);
      if (!x) return fail(404, 'That person is not on the list of players');
      if (!owner && person === who) return fail(400, 'For your own PIN, use My account');
      const rec = creds[person], clearAsk = async () => { if (meta.requests && meta.requests[person]) { delete meta.requests[person]; await s.setJSON('meta', meta); } };
      if (action === 'setpin') {
        const pin = String(body.pin || ''); if (!PIN_RE.test(pin)) return fail(400, 'The PIN must be 4 to 6 numbers');
        creds[person] = { ...hashPin(pin), tv: ((rec && rec.tv) || 0) + 1, setBy: by, setAt: Date.now(), ...(rec && rec.lastIn ? { lastIn: rec.lastIn } : {}) };
        await s.setJSON('creds', creds); await clearAsk(); await dropSubs(s, person); await logAuth(s, 'pin-set', person, by);
      } else if (['reset', 'unlock', 'signout'].includes(action)) {
        if (!rec) return fail(404, `${x.name} has no account yet`);
        if (action === 'reset') { delete creds[person]; await clearAsk(); }
        if (action === 'unlock') { delete rec.fails; delete rec.lockedUntil; }
        if (action === 'signout') rec.tv = (rec.tv || 0) + 1;
        await s.setJSON('creds', creds); if (action !== 'unlock') await dropSubs(s, person);
        await logAuth(s, { reset: 'pin-reset', unlock: 'unlocked', signout: 'signed-out-all' }[action], person, by);
      } else if (action === 'role') {
        if (!owner) return fail(403, 'Commissioners change roles on the player\'s record (Players and teams)');
        const role = String(body.role || ''); if (!ROLES.includes(role)) return fail(400, 'Unknown role');
        const live = findPerson(league.state, person), d = draftYear(league.state), p = live || findInDraft(league.state, person);
        const r = await serverOp(s, league, { type: 'editPlayer', playerId: p.id, fields: { role }, ...(live ? {} : { yearId: d.id }) });
        if (r.error) return fail(r.status, r.error);
        league.state = r.state; await logAuth(s, 'role', person, by, role);
      } else return fail(400, 'Unknown action');
      return json(200, loginsPayload(league.state, creds, meta, await loadLog(s), await loadSubs(s)));
    }

    // ----- Tee time reminders: the league's public push key, and turning a phone off (by its address) -----
    if (route === 'pushkey' && req.method === 'GET') return json(200, { publicKey: (await pushKeys(s, origin)).publicKey });
    if (route === 'push/off' && req.method === 'POST') {
      const subs = await loadSubs(s), id = subId(body.endpoint || '');
      if (subs[id]) { delete subs[id]; await saveSubs(s, subs); }
      return json(200, { on: false });
    }

    // Everything below needs a signed-in person on the current League Year's list of players
    if (!caller) return fail(401, 'Please sign in to make changes');

    // ----- Tee time reminders for this phone: turn on or change, check, send a test -----
    if (route === 'push' && req.method === 'POST') {
      const r = readSubscription(body, who); if (r.error) return fail(400, r.error);
      if (!await addSub(s, r.rec)) return fail(507, 'The league has too many phones signed up for reminders');
      return json(200, { on: true, lead: r.rec.lead, changes: r.rec.changes });
    }
    if ((route === 'push/status' || route === 'push/test') && req.method === 'POST') {
      const sub = (await loadSubs(s))[subId(body.endpoint || '')];
      if (!sub || sub.person !== who) return route === 'push/status' ? json(200, { on: false }) : fail(404, 'Reminders are not on for this phone. Turn them on first.');
      if (route === 'push/status') return json(200, { on: true, lead: sub.lead, changes: sub.changes });
      const st = await sendPush(await pushKeys(s, origin), sub, { title: 'Reminders are on', body: `You'll get a message ${leadText(sub.lead)}${sub.changes ? ', and when it changes' : ''}.`, tag: 'test', url: '/#home' }, { ttl: 600 });
      if (st === 404 || st === 410) { const subs = await loadSubs(s); delete subs[subId(body.endpoint)]; await saveSubs(s, subs); return fail(410, 'This phone\'s sign-up for reminders has expired. Tap Turn on reminders to sign up again.'); }
      if (!(st >= 200 && st < 300)) return fail(502, 'Could not reach this phone\'s notification service. Check the connection and try again.');
      return json(200, { ok: true });
    }

    if (route === 'pin' && req.method === 'POST') {
      const rec = creds[who]; const oldPin = String(body.oldPin || ''), newPin = String(body.newPin || '');
      if (!PIN_RE.test(newPin)) return fail(400, 'The new PIN must be 4 to 6 digits');
      if (!checkPin(oldPin, rec)) return fail(401, 'Your current PIN is not right');
      creds[who] = { ...hashPin(newPin), tv: (rec.tv || 0) + 1, ...(rec.lastIn ? { lastIn: rec.lastIn } : {}) }; await s.setJSON('creds', creds);
      await logAuth(s, 'pin-changed', who, who);
      return json(200, { token: makeToken(who, creds[who]), person: who });
    }

    // Sign out on every other phone or computer; this device gets a fresh token.
    if (route === 'signout-all' && req.method === 'POST') {
      const rec = creds[who]; rec.tv = (rec.tv || 0) + 1; await s.setJSON('creds', creds);
      await dropSubs(s, who, String(body.keep || ''));   // reminders stop on the other phones too
      await logAuth(s, 'signed-out-all', who, who);
      return json(200, { token: makeToken(who, rec), person: who });
    }

    if (route === 'reset' && req.method === 'POST') {
      if (!commish) return fail(403, 'Only the League Commissioner can reset a login');
      const person = String(body.person || ''); if (!creds[person]) return fail(404, 'That person has no account to reset');
      if (person === who) return fail(400, 'Use "Change my PIN" in My account for your own PIN');
      delete creds[person]; await s.setJSON('creds', creds); await dropSubs(s, person);
      if (meta.requests && meta.requests[person]) { delete meta.requests[person]; await s.setJSON('meta', meta); }
      await logAuth(s, 'pin-reset', person, who);
      return json(200, { ok: true });
    }

    if (route === 'joincode' && req.method === 'POST') {
      if (!commish) return fail(403, 'Only the League Commissioner can change the join code');
      const code = String(body.code || '').trim().toUpperCase(); if (!/^[A-Z0-9]{4,20}$/.test(code)) return fail(400, 'The join code must be 4 to 20 letters or numbers');
      meta.joinCode = code; await s.setJSON('meta', meta);
      return json(200, { joinCode: code });
    }

    if (route === 'backup' && req.method === 'GET') {
      if (!commish) return fail(403, 'Only the League Commissioner can download a backup');
      const name = (league.state.settings.leagueName || 'league').replace(/[^\w-]+/g, '-');
      return json(200, { app: 'mga-league', exportedAt: new Date().toISOString(), rev: league.rev, state: league.state }, { 'Content-Disposition': `attachment; filename="${name}-backup-${new Date().toISOString().slice(0, 10)}.json"` });
    }

    if (route === 'op' && req.method === 'POST') {
      const op = body.op; if (!op || typeof op !== 'object' || typeof op.type !== 'string') return fail(400, 'Bad request');
      // Apply to the stored copy; if someone else saved in between, reload and apply again.
      let current = league;
      for (let attempt = 0; attempt < 4; attempt++) {
        const me = findPerson(current.state, who); if (!me) return fail(403, 'You are no longer on the list of players for the current League Year');
        const why = canDo(op, me, current.state); if (why) return fail(403, why);
        const next = JSON.parse(JSON.stringify(current.state));
        let result; try { result = applyOp(next, op); } catch (e) { return fail(e.status || 400, e.message); }
        pruneTrash(next);
        const bad = validateState(next); if (bad) return fail(400, 'That change was not saved because it would leave the league in a bad state (' + bad + ')');
        if (tooBig(next)) return fail(413, 'The league data is too large. Delete old League Years or empty Recently deleted.');
        if (!findPerson(next, who) && roleOf(me) !== 'commissioner') return fail(403, 'You cannot remove yourself from the league');
        const rev = await saveLeague(s, { rev: current.rev, state: next, etag: current.etag });
        if (rev) {
          // Tee time or date changed for a league night this coming week: tell both teams (never fails the change).
          try { await notifyChanges(s, current.state, next, who, origin); } catch (e) { console.log('Tee time notices not sent: ' + e.message); }
          const after = findPerson(next, who); const out = { rev, result, state: publicState(next, after), me: after ? meOf(next, who, after, creds) : null }; return json(200, out);
        }
        current = await loadLeague(s);
      }
      return fail(409, 'The league is very busy right now. Your change was not saved. Please try again.');
    }

    return fail(404, 'Not found');
  } catch (e) {
    return fail(500, e.message || 'Server error');
  }
};

export const config = { path: '/api/*' };
