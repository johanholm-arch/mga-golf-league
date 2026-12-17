// Sign-ins and PINs: who has an account, who is locked out or asked for a new PIN, and the tools to help
// them: set a PIN, unlock, sign out on all devices, remove a PIN. The site owner also chooses roles here.
// Shown in two places: League setup (the Commissioner) and My account, Site owner (signed in with the
// owner code from Netlify, which works even when nobody can sign in as Commissioner).
import { core, load as loadState, go, render as rerender } from '../core.js';
import { api, owner } from '../api.js';
import { $, esc, attr, field, plural, avatar, back, title, seg, confirmDialog, toast, showError } from '../ui.js';

const ROLE = { player: 'Player', captain: 'Captain', commissioner: 'Commissioner' };
const st = () => core.ui.logins || (core.ui.logins = { data: null, at: 0, loading: false, err: '', filter: 'all', shown: null });
const ownerMode = () => core.tab === 'account';
const base = () => ownerMode() ? { tab: 'account', root: 'owner' } : { tab: 'league', root: 'logins' };
const when = ms => new Date(ms).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const time = ms => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

async function fetchLogins() {
  const s = st(); if (s.loading) return; s.loading = true;
  try { s.data = await api('/logins', { owner: ownerMode() }); s.err = ''; }
  catch (e) { s.err = e.message; if (e.status === 401 && ownerMode()) owner.clear(); }
  s.loading = false; s.at = Date.now(); rerender();
}
/** Post an action, show the new list. */
async function post(body, msg) {
  try {
    const d = await api('/logins', { method: 'POST', body: JSON.stringify(body), owner: ownerMode() });
    const s = st(); s.data = d; s.at = Date.now(); if (msg) toast(msg);
    loadState(true).then(() => rerender(true)).catch(() => {});   // accounts and roles shown elsewhere
    return d;
  } catch (e) { showError(e.message); if (e.status === 401 && ownerMode()) { owner.clear(); rerender(true); } return null; }
}

function status(p) {
  if (!p.account) return { pill: '<span class="pill">No account</span>', line: p.draftOnly ? `On the ${p.year} list` : '' };
  if (p.lockedUntil) return { pill: '<span class="pill rd">Locked</span>', line: `Until ${time(p.lockedUntil)} (5 wrong PINs)` };
  if (p.asked) return { pill: '<span class="pill y">Asked for a PIN</span>', line: when(p.asked) };
  if (p.setBy) return { pill: '', line: `Using the PIN ${p.setBy} gave them` };
  return { pill: '', line: p.lastIn ? `Last signed in ${when(p.lastIn)}` : 'Has an account' };
}

const ownerBanner = () => ownerMode() ? `<div class="notice"><b>Site owner mode.</b> It ends when you close this browser, or after 12 hours. <button class="btn small" data-act="ownerLeave">Leave site owner mode</button></div>` : '';

/** The screen for sub ('logins', 'logins/<person>', 'owner', 'owner/<person>'). */
export function screen(sub) {
  const s = st(), b = base(), rest = sub.slice(b.root.length + 1);
  if (!s.data || Date.now() - s.at > 30000) fetchLogins();
  if (rest) return personScreen(decodeURIComponent(rest));
  let h = (ownerMode() ? back(core.me ? 'My account' : 'Sign in', 'account', '') : back('League setup', 'league', '', 'top'));
  if (!s.data) return h + title('Sign-ins and PINs') + ownerBanner() + (s.err ? `<div class="card empty">${esc(s.err)}<br><button class="btn" data-act="loginRefresh">Try again</button></div>` : '<div class="card empty">Loading…</div>');
  const P = s.data.people, asked = P.filter(p => p.asked), locked = P.filter(p => p.lockedUntil), none = P.filter(p => !p.account), given = P.filter(p => p.setBy && p.account);
  h += title('Sign-ins and PINs', `${P.length - none.length} of ${plural(P.length, 'person', 'people')} have an account${asked.length ? ` · ${asked.length} asked for a new PIN` : ''}${locked.length ? ` · ${locked.length} locked` : ''}`);
  h += ownerBanner();
  const row = p => { const x = status(p), me = core.me && core.me.person === p.person; return `<button class="li ${me ? 'me' : ''}" data-act="go" data-tab="${b.tab}" data-sub="${b.root}/${attr(encodeURIComponent(p.person))}" data-name="${attr(p.name.toLowerCase())}">${avatar(p.name)}<span class="g"><b>${esc(p.name)}${me ? '<span class="tag">You</span>' : ''}</b><small>${esc([p.team, p.role !== 'player' ? ROLE[p.role] : ''].filter(Boolean).join(' · '))}</small>${x.line ? `<small>${esc(x.line)}</small>` : ''}</span>${x.pill}<span class="chev"></span></button>`; };
  if (asked.length || locked.length) h += `<div class="card hi"><h2>Waiting for help (${asked.length + locked.filter(p => !p.asked).length})</h2><div class="list">${[...asked, ...locked.filter(p => !p.asked)].map(row).join('')}</div></div>`;
  const lists = { all: P, none, locked, given };
  const f = lists[s.filter] ? s.filter : 'all';
  const filters = [['all', 'Everyone', P.length], ['none', 'No account', none.length]];
  if (locked.length) filters.push(['locked', 'Locked', locked.length]);
  if (given.length) filters.push(['given', 'PIN given', given.length]);
  const chips = `<div class="chips" role="group" aria-label="Show">${filters.map(([v, l, n]) => `<button class="${v === f ? 'on' : ''}" aria-pressed="${v === f}" data-act="loginFilter" data-value="${v}">${l}<small>${n}</small></button>`).join('')}</div>`;
  h += `<div class="card"><input type="search" class="w" placeholder="Find a person" aria-label="Find a person" data-input="playerFind" autocomplete="off" style="margin-bottom:10px">${chips}<div class="list">${lists[f].map(row).join('') || '<p class="muted">Nobody here.</p>'}</div><p class="muted small hide" id="pfNone">Nobody by that name.</p></div>`;
  h += activity(s.data.log);
  h += `<div class="card"><details><summary>How signing in works</summary><div class="small"><p>Everyone signs in with their name and a PIN of 4 to 6 numbers. Five wrong PINs in a row lock that person out for 15 minutes; you can unlock them here sooner. People who forget their PIN tap <b>Forgot your PIN?</b> on the sign-in screen, and their request shows up here and on This week.</p><p><b>Set a PIN</b> gives someone a new PIN straight away, even if they never set up an account. Tell them the PIN; the app asks them to choose their own.</p><p>The site owner can always get in with the owner code kept in Netlify (${esc(s.data.ownerVar)}), under My account, Site owner. ${s.data.ownerReady ? '' : `<b>Your ${esc(s.data.ownerVar)} is shorter than 10 characters, so site owner sign-in is switched off. Add a longer OWNER_CODE in Netlify to switch it on.</b>`}</p></div></details></div>`;
  return h;
}

function activity(log) {
  if (!log.length) return '';
  const say = e => {
    const p = e.personName, by = e.byName;
    switch (e.what) {
      case 'account': return `${p} set up their account`;
      case 'pin-changed': return `${p} chose a new PIN`;
      case 'pin-set': return `${by} set a new PIN for ${p}`;
      case 'pin-reset': return `${by} removed ${p}'s PIN`;
      case 'unlocked': return `${by} unlocked ${p}`;
      case 'locked': return `${p} was locked out after 5 wrong PINs`;
      case 'signed-out-all': return e.by === e.person ? `${p} signed out on all their devices` : `${by} signed ${p} out on all devices`;
      case 'asked': return `${p} asked for a new PIN`;
      case 'owner-in': return 'The site owner signed in';
      case 'owner-failed': return 'Someone typed a wrong site owner code';
      case 'role': return `${by} made ${p} ${ROLE[e.extra] || e.extra}`;
      default: return e.what;
    }
  };
  const li = e => `<li class="li" style="min-height:0"><span class="g"><span>${esc(say(e))}</span><small>${esc(when(e.at))}</small></span></li>`;
  return `<div class="card"><h2>Recent activity</h2><ul class="list">${log.slice(0, 6).map(li).join('')}</ul>${log.length > 6 ? `<details><summary>Show more</summary><ul class="list">${log.slice(6).map(li).join('')}</ul></details>` : ''}</div>`;
}

function personScreen(person) {
  const s = st(), b = base();
  let h = back('Sign-ins and PINs', b.tab, b.root);
  if (!s.data) return h + '<div class="card empty">Loading…</div>';
  const p = s.data.people.find(x => x.person === person);
  if (!p) return h + '<div class="card empty">That person is no longer on the list.</div>';
  const me = !ownerMode() && core.me && core.me.person === p.person;
  h += ownerBanner();
  const facts = [
    ['Account', p.account ? 'Set up' : 'Not set up yet'],
    ['Last signed in', p.lastIn ? when(p.lastIn) : 'Never'],
    p.account ? ['Tee time reminders', p.alerts ? `On (${p.alerts === 1 ? '1 phone' : p.alerts + ' phones'})` : 'Off'] : null,
    p.lockedUntil ? ['Locked', `Until ${time(p.lockedUntil)} (5 wrong PINs)`] : null,
    p.asked ? ['Asked for a new PIN', when(p.asked)] : null,
    p.setBy ? ['PIN given by', `${p.setBy}, ${when(p.setAt)}. They haven't chosen their own yet.`] : null,
  ].filter(Boolean);
  h += `<div class="card"><div class="row center" style="margin:0 0 8px">${avatar(p.name, 'lg')}<div><h2 style="margin:0">${esc(p.name)}</h2><span class="muted small">${esc([p.team, ROLE[p.role], p.draftOnly ? `on the ${p.year} list` : ''].filter(Boolean).join(' · '))}</span></div></div>
    <ul class="list">${facts.map(([k, v]) => `<li class="li" style="min-height:44px"><span class="g"><small>${esc(k)}</small><span>${esc(v)}</span></span></li>`).join('')}</ul></div>`;
  if (me) return h + `<div class="card"><p style="margin-top:0">This is you. Change your own PIN in My account.</p><button class="btn primary" data-act="go" data-tab="account" data-sub="">My account</button></div>`;
  const shown = s.shown && s.shown.person === p.person ? s.shown.pin : '';
  if (shown) h += `<div class="card hi"><h2 style="margin-top:0">Tell ${esc(p.name.split(/\s+/)[0])} their new PIN</h2><div class="joincode">${esc(shown)}</div><p class="small">They sign in with their name and this PIN${p.draftOnly ? ` once League Year ${esc(p.year)} starts` : ''}. The app then asks them to choose their own. This PIN is only shown here, once.</p></div>`;
  h += `<div class="card" data-form="1"><h2>${p.account ? 'Set a new PIN' : 'Set up their account with a PIN'}</h2><div class="row" style="margin:0">${field('New PIN (4 to 6 numbers)', '<input id="lg_pin" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off" class="short" data-enter="setPin">')}<button class="btn" data-act="makePin">Make one up</button></div>
    <button class="btn primary block" style="margin-top:12px" data-act="setPin" data-person="${attr(p.person)}" data-name="${attr(p.name)}">Set PIN</button>
    <p class="muted small" style="margin-bottom:0">${p.account ? 'Their old PIN stops working and any phone or computer they are signed in on is signed out.' : 'They can sign in straight away with this PIN, without the join code.'}</p></div>`;
  const btns = [];
  if (p.lockedUntil) btns.push(`<button class="btn primary" data-act="loginDo" data-do="unlock" data-person="${attr(p.person)}" data-name="${attr(p.name)}">Unlock now</button>`);
  if (p.account) btns.push(`<button class="btn" data-act="loginDo" data-do="signout" data-person="${attr(p.person)}" data-name="${attr(p.name)}">Sign out on all devices</button>`, `<button class="btn danger" data-act="loginDo" data-do="reset" data-person="${attr(p.person)}" data-name="${attr(p.name)}">Remove PIN</button>`);
  if (btns.length) h += `<div class="card"><h2>Other help</h2><div class="btn-row">${btns.join('')}</div><p class="muted small" style="margin-bottom:0">Sign out on all devices is for a lost or shared phone. Remove PIN deletes their account's PIN; they set up their account again with their invite link or the join code.</p></div>`;
  if (ownerMode()) h += `<div class="card"><h2>Role</h2>${seg('Role', Object.entries(ROLE).map(([value, label]) => ({ value, label })), p.role, 'loginRole', `data-person="${attr(p.person)}" data-name="${attr(p.name)}"`)}<p class="muted small" style="margin-bottom:0">Commissioners run the league. The league always keeps at least one.</p></div>`;
  return h;
}

/** Site owner sign-in (My account, Site owner). */
export function ownerSignIn() {
  return back(core.me ? 'My account' : 'Sign in', 'account', '') + title('Site owner') + `<div class="card"><p style="margin-top:0">Sign in with the owner code to manage everyone's sign-ins and PINs, choose the Commissioners, and get back in if nobody can sign in as Commissioner.</p>
    ${field('Owner code', '<input id="ow_code" type="password" autocomplete="off" data-enter="ownerSignIn" class="w">')}
    <button class="btn primary block big" style="margin-top:12px" data-act="ownerSignIn">Sign in as site owner</button>
    <p class="muted small" style="margin-bottom:0">The owner code is in your Netlify project: Project configuration, Environment variables, <b>OWNER_CODE</b>. If you never added one, it is your <b>SETUP_CODE</b>. Site owner sign-in lasts until you close the browser, or 12 hours.</p></div>`;
}

export const actions = {
  loginRefresh() { st().at = 0; fetchLogins(); },
  loginFilter(d) { st().filter = d.value; rerender(true); },
  makePin() { const i = $('lg_pin'); if (!i) return; const a = new Uint32Array(1); crypto.getRandomValues(a); i.value = String(1000 + (a[0] % 9000)); i.focus(); },
  async setPin(d) {
    const pin = ($('lg_pin') || {}).value || '';
    if (!/^\d{4,6}$/.test(pin)) return showError('Type a PIN of 4 to 6 numbers, or tap Make one up.');
    if (!await confirmDialog({ title: `Set ${d.name}'s PIN to ${pin}?`, text: 'Any phone or computer they are signed in on is signed out. Tell them the new PIN.', ok: 'Set PIN' })) return;
    core.formOpen = false;
    if (await post({ action: 'setpin', person: d.person, pin }, `New PIN set for ${d.name}`)) { st().shown = { person: d.person, pin }; rerender(true); window.scrollTo({ top: 0 }); }
  },
  async loginDo(d) {
    const ask = {
      unlock: null,
      signout: { title: `Sign ${d.name} out on all devices?`, text: 'They stay on the list and keep their PIN; they just sign in again.', ok: 'Sign out' },
      reset: { title: `Remove ${d.name}'s PIN?`, text: 'They are signed out everywhere and set up their account again with their invite link or the join code.', ok: 'Remove PIN', danger: true },
    }[d.do];
    if (ask && !await confirmDialog(ask)) return;
    await post({ action: d.do, person: d.person }, { unlock: `${d.name} is unlocked`, signout: `${d.name} is signed out everywhere`, reset: `${d.name}'s PIN is removed` }[d.do]);
    rerender(true);
  },
  async loginRole(d) {
    if (!await confirmDialog({ title: `Make ${d.name} ${ROLE[d.value]}?`, ok: 'Change role' })) return;
    if (await post({ action: 'role', person: d.person, role: d.value }, `${d.name} is now ${ROLE[d.value]}`)) rerender(true);
  },
  async ownerSignIn() {
    const code = ($('ow_code') || {}).value || ''; if (!code) return showError('Type the owner code first.');
    try { const r = await api('/owner', { method: 'POST', body: JSON.stringify({ code }) }); owner.set(r.ownerToken); core.ui.logins = null; toast('Signed in as site owner'); go('account', 'owner', { replace: true }); }
    catch (e) { showError(e.message); const i = $('ow_code'); if (i) { i.value = ''; i.focus(); } }
  },
  ownerLeave() { owner.clear(); core.ui.logins = null; toast('Left site owner mode'); go('account', '', { replace: true }); },
};
