// Sign in in two steps (find your name, then type your PIN), setting up an account (also from an invite
// link), first-time setup of the league, and My account: your details, PIN, text size and colours.
import { core, send, load, go, signedIn, myPlayer, render as rerender } from '../core.js';
import { api, session, owner, resetEtag } from '../api.js';
import * as logins from './logins.js';
import * as install from '../install.js';
import * as alerts from '../alerts.js';
import { draftYear } from '../ops.js';
import { personOf, roleOf, tname } from '../rules.js';
import { $, esc, attr, field, avatar, back, title, seg, toast, showError, clearError, confirmDialog } from '../ui.js';

const ROLE_NAME = { commissioner: 'League Commissioner', captain: 'Team Captain', player: 'Player' };
const hasAccount = p => core.accounts.includes(personOf(p));
const byName = (a, b) => a.name.localeCompare(b.name);
const pinInput = (id, label, big, enter) => field(label, `<input id="${id}" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off" class="${big ? 'pinbox' : 'short'}" data-pin="1" ${enter ? `data-enter="${enter}"` : ''}>`);
const showPins = () => `<label class="check"><input type="checkbox" data-change="showPins"> Show the numbers</label>`;
const commishNames = () => { const L = core.L; const n = L ? L.players.filter(p => roleOf(p) === 'commissioner').map(p => p.name) : []; return n.length ? n.join(' or ') : 'the Commissioner'; };
/** Someone by person id: on the current year's list, else on the list of the year being set up. */
function findPerson(person) {
  const L = core.L, d = core.S && draftYear(core.S);
  const p = L && L.players.find(q => personOf(q) === person); if (p) return { p, L, draft: null };
  const q = d && d.players.find(x => personOf(x) === person); return q ? { p: q, L: { teams: d.teams }, draft: d } : null;
}

/** "Forgot your PIN?" on the sign-in screen: send the Commissioner a request. */
function forgot(person) {
  const a = core.ui.asked;
  if (a && a.person === person) return `<p class="notice" style="margin:12px 0 0;text-align:left">✓ ${esc(a.to)} can see your request on the This week screen and will give you a new PIN. Asked at ${esc(a.at)}.</p>`;
  return `<p class="muted small" style="margin-bottom:0">Forgot your PIN? <button class="btn link" data-act="askPin" data-person="${attr(person)}">Ask for a new PIN</button></p>`;
}
const installLink = () => install.installed() ? '' : '<p class="muted small" style="text-align:center"><button class="btn link" data-act="go" data-tab="account" data-sub="install">Put the league on your home screen</button></p>';
const ownerLink = () => `<p class="muted small" style="text-align:center">Running this website? <button class="btn link" data-act="go" data-tab="account" data-sub="owner">Site owner sign-in</button></p>`;

// ---------- display settings (this device only) ----------
function prefs() {
  let theme = 'auto', size = 'normal'; try { theme = localStorage.getItem('mga_theme') || 'auto'; size = localStorage.getItem('mga_size') || 'normal'; } catch { /* private mode */ }
  return `<div class="card"><h2>Text size and colours</h2>
    <div class="f"><span class="fl">Text size</span>${seg('Text size', [{ value: 'normal', label: 'Normal' }, { value: 'large', label: 'Larger' }, { value: 'largest', label: 'Largest' }], size, 'textSize')}</div>
    <p class="card flat" style="margin:10px 0 16px"><span style="display:block;padding:10px 14px;background:var(--card2);border-radius:12px">Preview: Hole 4, par 5. You're 1 up.</span></p>
    <div class="f"><span class="fl">Colours</span>${seg('Colours', [{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }, { value: 'auto', label: 'Match my phone' }], theme, 'themePick')}</div>
    <p class="muted small">Saved on this phone or computer only.</p></div>`;
}

export function render() {
  if (core.needsSetup) return bootstrapScreen();
  if (!core.S) return '<div class="card empty">No league data yet.</div>';
  const sub = core.sub;
  if (sub === 'owner' || sub.startsWith('owner/')) return owner.token ? logins.screen(sub) : logins.ownerSignIn();
  if (sub === 'install') return install.screen();
  if (sub === 'alerts' && signedIn()) return alerts.screen();
  if (signedIn()) return myAccount();
  if (core.ui.claimDone) return claimDoneScreen();
  if (sub.startsWith('pin/')) return pinScreen(sub.slice(4));
  if (sub.startsWith('claim/')) return claimScreen(sub.slice(6));
  return findName(sub === 'claim');
}

// ---------- signed out ----------
function findName(setupOnly) {
  const L = core.L, d = draftYear(core.S);
  let ps = [...L.players];
  if (setupOnly && d) d.players.forEach(p => { if (!ps.some(q => personOf(q) === personOf(p))) ps.push(p); });
  if (setupOnly) ps = ps.filter(p => !hasAccount(p));
  ps.sort(byName);
  const teamOf = p => L.players.includes(p) ? tname(L, p.team) : `${tname({ teams: d.teams }, p.team)} (${d.label})`;
  let h = title(setupOnly ? 'Set up your account' : 'Sign in', setupOnly ? 'Find your name to get started. You only do this once.' : 'Anyone can look at the league. Sign in to enter scores and answer for the outing.');
  if (core.invite && core.invite.code && setupOnly) h += `<p class="notice">✓ Join code ${esc(core.invite.code)} is filled in from your invite link.</p>`;
  h += `<div class="card"><h2>${setupOnly ? 'Find your name' : 'Step 1: find your name'}</h2><input type="search" class="w" placeholder="Type part of your name" aria-label="Find your name" data-input="playerFind" autocomplete="off" style="margin-bottom:8px">
    <div class="list">${ps.map(p => `<button class="li" data-act="go" data-tab="account" data-sub="${hasAccount(p) ? 'pin' : 'claim'}/${attr(personOf(p))}" data-name="${attr(p.name.toLowerCase())}">${avatar(p.name)}<span class="g"><b>${esc(p.name)}</b><small>${esc(teamOf(p))}</small></span>${hasAccount(p) ? '' : '<span class="pill y">First time</span>'}<span class="chev"></span></button>`).join('') || `<p class="muted">${setupOnly ? 'Everyone on the list already has an account. Go back and sign in instead.' : 'Nobody is on the list yet.'}</p>`}</div>
    <p class="muted small hide" id="pfNone">Nobody by that name.</p>
    <p class="muted small">Not on the list? Ask ${esc(commishNames())} to add you.${setupOnly ? ' <button class="btn link" data-act="go" data-tab="account" data-sub="">Already set up? Sign in</button>' : ''}</p></div>`;
  return h + prefs() + installLink() + ownerLink();
}

function pinScreen(person) {
  const f = findPerson(person); let h = back('Sign in', 'account', '');
  if (!f) return h + '<div class="card empty">That name is no longer on the list.</div>';
  if (!hasAccount(f.p)) { return h + `<div class="card empty">${esc(f.p.name)} hasn't set up an account yet.<br><button class="btn primary" data-act="go" data-tab="account" data-sub="claim/${attr(person)}">Set up my account</button></div>`; }
  h += `<div class="card" style="text-align:center">${avatar(f.p.name, 'lg')}<h2 style="margin:8px 0 0">${esc(f.p.name)}</h2><p class="muted" style="margin-top:2px">${esc(tname(f.L, f.p.team))}</p>
    <div style="display:flex;flex-direction:column;align-items:center;gap:6px;margin-top:10px">${pinInput('li_pin', 'Step 2: your PIN', true, 'login')}${showPins()}</div>
    <button class="btn primary block big" style="margin-top:12px" data-act="login" data-person="${attr(person)}">Sign in</button>
    ${forgot(person)}</div>`;
  return h;
}

function claimScreen(person) {
  const f = findPerson(person), inv = core.invite && core.invite.code ? core.invite.code : '';
  let h = back('Find your name', 'account', 'claim');
  if (!f) return h + `<div class="card empty">That name is not on the list. Ask ${esc(commishNames())} to add you.</div>`;
  if (hasAccount(f.p)) return h + `<div class="card empty">${esc(f.p.name)} already has an account.<br><button class="btn primary" data-act="go" data-tab="account" data-sub="pin/${attr(person)}">Sign in</button>${forgot(person)}</div>`;
  h += title('Set up your account');
  h += `<div class="card">${avatar(f.p.name, 'lg')}<p class="lead" style="margin:8px 0 14px">Setting up the account for <b>${esc(f.p.name)}</b> (${esc(tname(f.L, f.p.team))}).<br><span class="muted small">Not you? <button class="btn link" data-act="go" data-tab="account" data-sub="claim">Pick another name</button></span></p>
    <div class="form-grid">${inv ? `<p style="margin:0"><b>✓ Join code ${esc(inv)}</b><br><span class="muted small">Filled in from your invite link.</span></p><input type="hidden" id="cl_code" value="${attr(inv)}">` : field('Join code', '<input id="cl_code" class="short" autocomplete="off" autocapitalize="characters" maxlength="20">', 'Ask your Commissioner or captain for it.')}
    ${pinInput('cl_pin', 'Choose a PIN (4 to 6 numbers)', true)}${pinInput('cl_pin2', 'Type the same PIN again', true, 'claim')}</div>
    <div style="margin-top:6px">${showPins()}</div>
    <button class="btn primary block big" style="margin-top:12px" data-act="claim" data-person="${attr(person)}">Create my account</button>
    <p class="muted small" style="margin-bottom:0">Pick numbers you'll remember. You stay signed in on this phone for 6 months.</p></div>`;
  return h;
}

function claimDoneScreen() {
  const c = core.ui.claimDone;
  return title('Your account is ready') + `<div class="card"><p class="lead" style="margin-top:0">Thanks, ${esc(c.name)}. You can sign in once League Year ${esc(c.year)} starts. The Commissioner will let everyone know.</p><button class="btn" data-act="claimDoneOk">OK</button></div>`;
}

function bootstrapScreen() {
  return title('First-time setup', 'Nobody has set up this league yet.') + `<div class="card"><p style="margin-top:0">This creates the League Commissioner account (that's you). You need the setup code chosen when the website was created.</p>
    <div class="form-grid">${field('League name', '<input id="bs_league" class="w" placeholder="e.g. Monday Night Golf League" maxlength="60">')}${field('Your name', '<input id="bs_name" autocomplete="name" maxlength="60">')}${field('Your team\'s name', '<input id="bs_team" maxlength="40">')}${field('League Year', `<input id="bs_year" class="short" value="${new Date().getFullYear()}" maxlength="20">`)}
    ${pinInput('bs_pin', 'Choose a PIN (4 to 6 numbers)')}${pinInput('bs_pin2', 'Type the same PIN again')}${field('Setup code', '<input id="bs_code" type="password" autocomplete="off">')}</div>
    <div style="margin-top:6px">${showPins()}</div><button class="btn primary block big" style="margin-top:12px" data-act="bootstrap">Create the league</button></div>` + prefs();
}

// ---------- signed in ----------
function myAccount() {
  const me = myPlayer(), L = core.L;
  let h = title('My account');
  h += `<div class="card"><div class="row center" style="margin:0">${avatar(core.me.name, 'lg')}<div><h2 style="margin:0">${esc(core.me.name)}</h2><span class="muted">${me ? esc(tname(L, me.team)) + ' · ' : ''}${ROLE_NAME[roleOf(core.me)]}</span></div></div></div>`;
  const given = core.me.pinSetBy, pinCard = `<div class="card"><details ${given ? 'open' : ''}><summary>Change my PIN</summary><div class="form-grid" style="margin-top:10px">${pinInput('cp_old', given ? 'The PIN you were given' : 'Current PIN')}${pinInput('cp_new', 'New PIN (4 to 6 numbers)')}${pinInput('cp_new2', 'Type the new PIN again', false, 'changePin')}</div><div class="row center">${showPins()}<button class="btn primary" data-act="changePin">Change PIN</button></div></details></div>`;
  if (given) h += `<div class="notice"><b>${esc(given === 'Site owner' ? 'The site owner' : given)} gave you this PIN.</b> Choose your own below so only you know it.</div>` + pinCard;
  if (me) h += `<div class="card" data-form="1"><h2>Your details</h2><div class="form-grid">${field('Name', `<input id="me_name" value="${attr(me.name)}" maxlength="60" autocomplete="name">`)}${field('Phone', `<input id="me_phone" type="tel" value="${attr(me.phone || '')}" maxlength="30" autocomplete="tel">`)}${field('Email', `<input id="me_email" type="email" value="${attr(me.email || '')}" maxlength="120" autocomplete="email">`)}</div>
    <p class="muted small">Your phone and email are only shown to you, your captain and the Commissioner.</p><button class="btn primary block" data-act="saveMe">Save my details</button></div>`;
  if (!given) h += pinCard;
  h += alerts.accountCard() + install.accountCard() + prefs();
  h += `<div class="card"><p class="muted small" style="margin-top:0">You stay signed in on this device for 6 months. Sign out on a shared computer.</p><button class="btn block" data-act="signOut">Sign out</button>
    <p class="muted small">Lost your phone, or signed in on someone else's? This signs you out everywhere except here.</p><button class="btn block" data-act="signOutAll">Sign out on all my other devices</button></div>`;
  return h + ownerLink();
}

// ---------- actions ----------
const v = id => ($(id) ? $(id).value : '').trim();
const pinOk = (pin, pin2) => { if (!/^\d{4,6}$/.test(pin)) { showError('The PIN must be 4 to 6 numbers.'); return false; } if (pin2 !== undefined && pin !== pin2) { showError('The two PINs are different. Please type them again.'); return false; } return true; };
async function signedInWith(d, msg, tab = 'home', sub = '') { session.set(d); resetEtag(); core.invite = null; await load(true); toast(msg); go(tab, sub, { replace: true }); }

export const actions = {
  async bootstrap() {
    clearError();
    if (!v('bs_name') || !v('bs_team') || !v('bs_year')) return showError('Fill in your name, your team\'s name and the League Year.');
    if (!pinOk(v('bs_pin'), v('bs_pin2'))) return;
    try { const d = await api('/bootstrap', { method: 'POST', body: JSON.stringify({ leagueName: v('bs_league'), name: v('bs_name'), team: v('bs_team'), year: v('bs_year'), pin: v('bs_pin'), code: $('bs_code').value }) }); await signedInWith(d, 'League created. You are the Commissioner.', 'league'); } catch (e) { showError(e.message); }
  },
  async login(d) {
    clearError(); const person = d.person || core.sub.slice(4), pin = v('li_pin');
    if (!/^\d{4,6}$/.test(pin)) return showError('Type your PIN: 4 to 6 numbers.');
    try { const r = await api('/login', { method: 'POST', body: JSON.stringify({ person, pin }) }); await signedInWith(r, 'Signed in'); } catch (e) { showError(e.message); const i = $('li_pin'); if (i) { i.value = ''; i.focus(); } }
  },
  async claim(d) {
    clearError(); const person = d.person || core.sub.slice(6);
    if (!v('cl_code')) return showError('Type the league\'s join code. Ask your Commissioner or captain for it.');
    if (!pinOk(v('cl_pin'), v('cl_pin2'))) return;
    try {
      const r = await api('/claim', { method: 'POST', body: JSON.stringify({ person, pin: v('cl_pin'), joinCode: v('cl_code') }) });
      if (r.pending) { const f = findPerson(person); core.invite = null; core.ui.claimDone = { name: f ? f.p.name.split(/\s+/)[0] : '', year: r.year }; core.accounts = [...core.accounts, person]; go('account', '', { replace: true }); return; }
      await signedInWith(r, 'Your account is ready and you are signed in.');
    } catch (e) { showError(e.message); }
  },
  claimDoneOk() { core.ui.claimDone = null; go('home', '', { replace: true }); },
  async changePin() {
    clearError(); if (!pinOk(v('cp_new'), v('cp_new2'))) return;
    try { const d = await api('/pin', { method: 'POST', body: JSON.stringify({ oldPin: v('cp_old'), newPin: v('cp_new') }) }); session.set(d); core.me.pinSetBy = null; resetEtag(); toast('PIN changed'); rerender(true); } catch (e) { showError(e.message); }
  },
  async askPin(d) {
    clearError();
    try {
      const r = await api('/pinrequest', { method: 'POST', body: JSON.stringify({ person: d.person }) });
      core.ui.asked = { person: d.person, to: r.commissioners && r.commissioners.length ? r.commissioners.join(' or ') : 'The Commissioner', at: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) };
      toast('Your request is sent'); rerender(true);
    } catch (e) { showError(e.message); }
  },
  async signOutAll() {
    if (!await confirmDialog({ title: 'Sign out on all your other devices?', text: 'Any other phone or computer signed in as you is signed out. You stay signed in here.', ok: 'Sign them out' })) return;
    try { const d = await api('/signout-all', { method: 'POST', body: JSON.stringify({ keep: alerts.endpoint() }) }); session.set(d); toast('Signed out on your other devices'); } catch (e) { showError(e.message); }
  },
  async saveMe() {
    const me = myPlayer(); if (!me) return;
    const next = { name: v('me_name'), phone: v('me_phone'), email: v('me_email') }, fields = {};
    for (const k of Object.keys(next)) if (next[k] !== (me[k] || '')) fields[k] = next[k];
    if ('name' in fields && !fields.name) return showError('Your name can\'t be empty.');
    core.formOpen = false;
    if (!Object.keys(fields).length) return toast('Nothing to save: no changes');
    if (await send({ type: 'editPlayer', playerId: me.id, fields }, { force: true })) { if (fields.name) core.me.name = fields.name; toast('Your details are saved'); rerender(true); }
  },
  textSize(d) {
    const s = ['large', 'largest'].includes(d.value) ? d.value : '';
    try { s ? localStorage.setItem('mga_size', s) : localStorage.removeItem('mga_size'); } catch { /* private mode */ }
    if (s) document.documentElement.dataset.size = s; else delete document.documentElement.dataset.size;
    rerender(true);
  },
  themePick(d) {
    const t = ['light', 'dark'].includes(d.value) ? d.value : '';
    try { t ? localStorage.setItem('mga_theme', t) : localStorage.removeItem('mga_theme'); } catch { /* private mode */ }
    if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
    rerender(true);
  },
};
export const changes = {
  showPins(d, el) { document.querySelectorAll('input[data-pin]').forEach(i => { i.type = el.checked ? 'text' : 'password'; }); document.querySelectorAll('input[data-change="showPins"]').forEach(c => { c.checked = el.checked; }); },
};
