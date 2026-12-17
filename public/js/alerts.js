// Tee time reminders on this phone: turning them on (the phone asks "Allow notifications?"), choosing
// when they come, a test message, and turning them off. Each phone or computer is set up on its own.
// The server sends the messages (see netlify/lib/push.mjs); this file only signs the phone up.
import { render as rerender, go, signedIn } from './core.js';
import { api, session } from './api.js';
import * as install from './install.js';
import { esc, attr, back, title, toast, showError, clearError } from './ui.js';

const st = { checked: false, on: false, lead: 120, changes: true, endpoint: '', busy: false, key: '', person: '' };
const LEADS = [['60', '1 hour before my tee time', ''], ['120', '2 hours before my tee time', ''], ['morning', 'The morning of league night', 'At 9 AM, or an hour before if you tee off earlier.']];
const readLead = v => v === 'morning' ? 'morning' : +v === 60 ? 60 : 120;
const MEMO = 'mga_alerts';   // { person, lead, changes } while reminders are on here: lets the app sign up again if the phone's address changes
const memo = () => { try { return JSON.parse(localStorage.getItem(MEMO) || 'null'); } catch { return null; } };
const remember = v => { try { v ? localStorage.setItem(MEMO, JSON.stringify(v)) : localStorage.removeItem(MEMO); } catch { /* private mode */ } };

/** The browser can do notifications (on iPhone: only from the home screen app, iOS 16.4 and later). */
export const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;
export const needsInstall = () => install.device() === 'iphone' && !install.installed();
/** Worth offering on this device: it works, or it will once the league is on the home screen. */
export const available = () => supported() || needsInstall();
const perm = () => { try { return Notification.permission; } catch { return 'default'; } };
/** Checked for whoever is signed in now. */
const ready = () => st.checked && st.person === session.person;
export const isOn = () => ready() && st.on;
export const leadLine = lead => lead === 'morning' ? 'the morning of league night' : lead === 60 ? '1 hour before your tee time' : '2 hours before your tee time';

const keyBytes = s => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4)); return Uint8Array.from(b, c => c.charCodeAt(0)); };
const keyText = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } };
const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body) });

async function registration() {
  let reg = await navigator.serviceWorker.getRegistration();
  if (!reg) reg = await navigator.serviceWorker.register('/sw.js');
  return Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('This phone could not start notifications. Close the app, open it again and try once more.')), 15000))]);
}

/** Find out whether reminders are on for this phone (and for the person signed in). Runs once per sign-in. */
let checking = null;
export function check() {
  if (!signedIn() || !supported()) { st.checked = true; st.person = session.person; return Promise.resolve(); }
  if (ready()) return Promise.resolve();
  if (checking) return checking;
  const who = session.person;
  checking = (async () => {
    st.on = false; st.endpoint = '';
    try {
      const reg = await registration(), sub = await reg.pushManager.getSubscription();
      if (sub) {
        st.endpoint = sub.endpoint;
        const r = await post('/push/status', { endpoint: sub.endpoint });
        if (r.on) Object.assign(st, { on: true, lead: r.lead, changes: r.changes });
        else {
          // The phone's sign-up was renewed or replaced since: sign it up again with the same choices.
          const m = memo();
          if (m && m.person === session.person && perm() === 'granted') { const s2 = await post('/push', { subscription: sub.toJSON(), lead: m.lead, changes: m.changes, tz: tz() }); Object.assign(st, { on: true, lead: s2.lead, changes: s2.changes }); }
        }
      }
    } catch { /* leave it showing as off */ }
    checking = null;
    if (session.person !== who) return;   // signed out meanwhile
    st.checked = true; st.person = who;
    rerender();
  })();
  return checking;
}

/** Sign this phone up. Must start from a tap: phones only ask "Allow notifications?" after one. */
async function turnOn(lead, changes) {
  if (st.busy) return false;
  const p = await Notification.requestPermission();   // first, before anything else, while the tap still counts
  if (p !== 'granted') { rerender(true); if (p === 'denied') go('account', 'alerts'); else showError('Reminders need you to tap Allow when the phone asks. Try again when you\'re ready.'); return false; }
  st.busy = true; rerender(true);
  try {
    const reg = await registration();
    if (!st.key) st.key = (await api('/pushkey')).publicKey;
    let sub = await reg.pushManager.getSubscription();
    if (sub && sub.options && sub.options.applicationServerKey && keyText(sub.options.applicationServerKey) !== st.key) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(st.key) });
    const r = await post('/push', { subscription: sub.toJSON(), lead, changes, tz: tz() });
    Object.assign(st, { on: true, lead: r.lead, changes: r.changes, endpoint: sub.endpoint, checked: true, person: session.person });
    remember({ person: session.person, lead: r.lead, changes: r.changes });
    return true;
  } catch (e) { showError(e.message || 'This phone could not turn on reminders.'); return false; }
  finally { st.busy = false; rerender(true); }
}

/** Change when they come (reminders already on). */
async function update(lead, changes) {
  const reg = await registration(), sub = await reg.pushManager.getSubscription();
  if (!sub) { st.on = false; rerender(true); return; }
  const r = await post('/push', { subscription: sub.toJSON(), lead, changes, tz: tz() });
  Object.assign(st, { lead: r.lead, changes: r.changes }); remember({ person: session.person, lead: r.lead, changes: r.changes });
}

/** Stop reminders on this phone. Also used when someone signs out. */
export async function forget() {
  remember(null);
  const was = st.endpoint; Object.assign(st, { on: false, checked: false, endpoint: '', person: '' });
  try {
    const reg = supported() && await navigator.serviceWorker.getRegistration(), sub = reg && await reg.pushManager.getSubscription();
    const endpoint = (sub && sub.endpoint) || was;
    if (endpoint) await post('/push/off', { endpoint });
    if (sub) await sub.unsubscribe();
  } catch { /* nothing more to do */ }
}
/** This phone's address, so "Sign out on all my other devices" keeps its reminders. */
export const endpoint = () => st.endpoint;

// ---------- screens ----------
/** My account: what's set on this phone. */
export function accountCard() {
  if (!available()) return '';
  if (supported() && !needsInstall() && !ready()) check();
  const on = isOn();
  return `<div class="card"><h2>Tee time reminders</h2><p style="margin-top:0">${on ? `<b>✓ On</b> for this phone: ${esc(leadLine(st.lead))}.` : 'Get a message on this phone before you tee off on league night.'}</p><button class="btn block ${on ? '' : 'primary'}" data-act="go" data-tab="account" data-sub="alerts">${on ? 'Change reminders' : 'Set up reminders'}</button></div>`;
}

/** This week, under your tee time: the reminder that's set, or a one-tap way to get one. */
export function matchRow() {
  if (!available()) return '';
  if (supported() && !needsInstall()) {
    if (!ready()) { check(); return ''; }
    if (perm() === 'denied' && !st.on) return '';   // they said no to notifications: don't keep asking
  }
  if (isOn()) return `<li class="li"><span class="g muted small">🔔 Reminder ${st.lead === 'morning' ? 'in the morning' : st.lead === 60 ? '1 hour before' : '2 hours before'}</span><button class="btn link" data-act="go" data-tab="account" data-sub="alerts">Change</button></li>`;
  return `<li class="li"><button class="btn block" data-act="alertsQuick" ${st.busy ? 'disabled' : ''}>🔔 Remind me before my tee time</button></li>`;
}

const GOOD_TO_KNOW = `<div class="card"><details><summary>Good to know</summary><div class="small">
  <p>Each phone or computer is set up on its own. Turning reminders on here doesn't turn them on anywhere else.</p>
  <p>The reminder is for your team's tee time on league night. If your team has no tee time yet, a bye or a forfeit, there's no reminder.</p>
  <p>Times follow this phone's clock. A message can arrive a few minutes after the time you picked.</p>
  <p>A phone on silent, or in a Focus or Do Not Disturb mode, may hold messages back until later.</p>
  <p>Signing out on this phone stops its reminders.</p></div></details></div>`;

/** My account › Tee time reminders. */
export function screen() {
  let h = back('My account', 'account', '') + title('Tee time reminders', 'A message on this phone before you tee off on league night.');
  if (needsInstall()) return h + `<div class="card hi"><h2>First, put the league on your home screen</h2><p>On iPhone and iPad, Apple only lets the league send messages once it's on your home screen.</p>
    <ol class="steps"><li><span>Put the league on your home screen.</span></li><li><span>Open it from its new icon and sign in.</span></li><li><span>Come back here: <b>My account</b>, then <b>Set up reminders</b>.</span></li></ol>
    <button class="btn primary block big" data-act="go" data-tab="account" data-sub="install">Show me how</button><p class="muted small" style="margin-bottom:0">Needs iOS 16.4 or later. To check: <b>Settings</b>, <b>General</b>, <b>About</b>.</p></div>` + GOOD_TO_KNOW;
  if (!supported()) return h + `<div class="card"><h2>This browser can't show notifications</h2><p style="margin:0">Use the league on your phone instead: Chrome on Android, or the home screen app on iPhone. On a computer, Chrome, Edge, Firefox and Safari all work.</p></div>`;
  if (!ready()) { check(); return h + '<div class="card empty">Checking this phone…</div>'; }
  if (perm() === 'denied') return h + `<div class="card hi"><h2>Notifications are blocked for the league</h2><p>The phone was told not to allow them. To change that:</p>
    <ol class="steps"><li><span><b>iPhone:</b> open <b>Settings</b>, tap <b>Notifications</b>, find the league and switch on <b>Allow Notifications</b>.</span></li>
    <li><span><b>Android:</b> press and hold the league's icon, tap <b>App info</b>, then <b>Notifications</b>, and switch them on. In Chrome without the icon: tap the symbol at the left of the web address, then <b>Permissions</b>, then <b>Notifications</b>.</span></li></ol>
    <button class="btn primary block" data-act="alertsRecheck">I've switched them on</button></div>` + GOOD_TO_KNOW;
  const off = st.busy ? 'disabled' : '';
  const when = `<div role="radiogroup" aria-labelledby="al_when"><p class="fl" id="al_when" style="margin-top:0">When should the reminder come?</p>${LEADS.map(([v, label, note]) => `<label class="choice"><input type="radio" name="al_lead" value="${attr(v)}" data-change="alertsLead" ${String(st.lead) === v ? 'checked' : ''} ${off}><span><b>${esc(label)}</b>${note ? `<small>${esc(note)}</small>` : ''}</span></label>`).join('')}</div>
    <label class="check"><input type="checkbox" data-change="alertsChanges" ${st.changes ? 'checked' : ''} ${off}> Also tell me if my tee time or the date changes</label>`;
  if (st.on) {
    h += `<div class="card hi"><p class="lead" style="margin-top:0">✓ Reminders are on for this phone.</p>${when}</div>`;
    h += `<div class="card"><div class="btn-row"><button class="btn" data-act="alertsTest" ${st.busy ? 'disabled' : ''}>Send a test message</button><button class="btn" data-act="alertsOff" ${st.busy ? 'disabled' : ''}>Turn off on this phone</button></div><p class="muted small" style="margin-bottom:0">The test arrives within a few seconds. Nothing? Check that the phone isn't on silent or in a Focus mode.</p></div>`;
  } else {
    h += `<div class="card hi">${when}<button class="btn primary block big" style="margin-top:14px" data-act="alertsOn" ${st.busy ? 'disabled' : ''}>${st.busy ? 'Turning on…' : 'Turn on reminders'}</button><p class="muted small" style="margin-bottom:0">The phone asks whether to allow notifications. Tap <b>Allow</b>.</p></div>`;
  }
  return h + GOOD_TO_KNOW;
}

export const actions = {
  async alertsOn() { clearError(); if (await turnOn(st.lead, st.changes)) toast('Reminders are on'); },
  async alertsQuick() {
    clearError();
    if (!supported() || needsInstall() || perm() === 'denied') return go('account', 'alerts');
    if (await turnOn(120, true)) toast('Done: a reminder 2 hours before your tee time');
  },
  async alertsTest() {
    clearError(); st.busy = true; rerender(true);
    try { await post('/push/test', { endpoint: st.endpoint }); toast('Test sent'); }
    catch (e) {
      if (e.status === 410 || e.status === 404) {   // the phone's sign-up is dead: drop it here too, so turning on makes a new one
        st.on = false; remember(null);
        try { const reg = await navigator.serviceWorker.getRegistration(), s = reg && await reg.pushManager.getSubscription(); if (s) await s.unsubscribe(); } catch { /* nothing more to do */ }
      }
      showError(e.message);
    }
    finally { st.busy = false; rerender(true); }
  },
  async alertsOff() { clearError(); st.busy = true; rerender(true); await forget(); st.checked = true; st.person = session.person; st.busy = false; toast('Reminders are off on this phone'); rerender(true); },
  alertsRecheck() { rerender(true); if (perm() === 'denied') showError('Notifications are still blocked. Follow the steps above, then try again.'); },
};
export const changes = {
  async alertsLead(d, el) {
    const lead = readLead(el.value); if (lead === st.lead) return;
    if (!st.on) { st.lead = lead; return; }
    const was = st.lead; st.lead = lead;
    try { await update(lead, st.changes); toast(`Reminders: ${leadLine(lead)}`); } catch (e) { st.lead = was; showError(e.message); rerender(true); }
  },
  async alertsChanges(d, el) {
    const v = el.checked; if (!st.on) { st.changes = v; return; }
    try { await update(st.lead, v); toast(v ? 'You\'ll also hear about changes' : 'No messages about changes'); } catch (e) { el.checked = !v; showError(e.message); }
  },
};
