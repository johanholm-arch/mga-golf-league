// Putting the league on the home screen. Works out the kind of device, uses the browser's own Install
// button where there is one (Android and computers with Chrome or Edge), and otherwise shows the steps
// for iPhone, Android or a computer. Also starts the service worker that lets the app open offline.
import { core, render as rerender, go } from './core.js';
import { back, title, seg, toast } from './ui.js';

let offer = null;   // the browser's install offer, when it makes one
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e; rerender(); });
window.addEventListener('appinstalled', () => { offer = null; toast('Done: the league is on your home screen'); rerender(true); });

/** Running from the home screen icon rather than in the browser. */
export const installed = () => { try { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch { return false; } };
export function device() {
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iphone';
  if (/Android/.test(ua)) return 'android';
  return 'computer';
}
const hidden = () => { try { return localStorage.getItem('mga_install_hide') === '1'; } catch { return false; } };
const addBtn = (cls = '') => offer
  ? `<button class="btn primary ${cls}" data-act="installNow">Add it now</button>`
  : `<button class="btn primary ${cls}" data-act="go" data-tab="account" data-sub="install">Show me how</button>`;

/** This week: a card for phones not using the home screen app yet, until "Not now". */
export function homeCard() {
  if (installed() || hidden() || (device() === 'computer' && !offer)) return '';
  return `<div class="card install-card"><img src="/icons/icon-192.png" alt="" width="56" height="56"><div><h2>Put the league on your home screen</h2><p>Then it opens with one tap, like any other app. It's free, and there's no app store involved.</p><div class="btn-row">${addBtn()}<button class="btn" data-act="installLater">Not now</button></div></div></div>`;
}

/** My account: always there, so "Not now" is never final. */
export function accountCard() {
  if (installed()) return `<div class="card"><h2>Home screen app</h2><p class="muted" style="margin:0">✓ You're using the league from your home screen.</p></div>`;
  return `<div class="card"><h2>Home screen app</h2><p style="margin-top:0">Put the league on your home screen so it opens with one tap, like any other app.</p>${addBtn('block')}</div>`;
}

const SHARE = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M8 10H6.5A1.5 1.5 0 0 0 5 11.5v8A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-8a1.5 1.5 0 0 0-1.5-1.5H16"/></svg>';
const PLUS = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/></svg>';
const key = (label, icon = '') => `<span class="key">${icon}${label}</span>`;
const ICON = '<img src="/icons/icon-192.png" alt="" width="26" height="26" class="mini">';

const STEPS = {
  iphone: [
    `Tap the ${key('Share', SHARE)} button. In Safari it's at the bottom of the screen; if you don't see it, tap ${key('•••')} first. In Chrome it's at the top right.`,
    `Scroll down the list and tap ${key('Add to Home Screen', PLUS)}.`,
    `If you see <b>Open as Web App</b>, leave it switched on. Then tap ${key('Add')} at the top right.`,
    `Open the league from its new icon ${ICON} on your home screen. Sign in once more the first time.`,
  ],
  android: [
    `Tap the menu button ${key('⋮')} at the top right of Chrome. In Samsung Internet it's ${key('≡')} at the bottom right.`,
    `Tap ${key('Add to Home screen')} or ${key('Install app')}.`,
    `Tap ${key('Install')} (or ${key('Add')}).`,
    `Open the league from its new icon ${ICON} on your home screen.`,
  ],
  computer: [
    `In <b>Chrome</b> or <b>Edge</b>, click the install button at the right end of the address bar, or open the menu (${key('⋮')} or ${key('…')}) and look for <b>Install</b>.`,
    `On a Mac in <b>Safari</b>: choose <b>File</b>, then <b>Add to Dock</b>.`,
    `The league then opens in its own window, from the Dock, the Start menu or the taskbar.`,
  ],
};

/** My account › Put the league on your home screen. */
export function screen() {
  const d = STEPS[core.ui.installFor] ? core.ui.installFor : device();
  let h = (core.me ? back('My account', 'account', '') : back('This week', 'home', '')) + title('Put the league on your home screen', 'Then it opens with one tap, full screen, like any other app. Free, with nothing to download from an app store.');
  if (installed()) return h + `<div class="card hi"><p class="lead" style="margin:0">✓ All done: you're using the league from your home screen.</p></div>`;
  if (offer) h += `<div class="card hi"><h2>Your ${device() === 'computer' ? 'browser' : 'phone'} can do it for you</h2><button class="btn primary block big" data-act="installNow">Add it now</button><p class="muted small" style="margin-bottom:0">It asks you to confirm: tap <b>Install</b> or <b>Add</b>. Button not working? Follow the steps below.</p></div>`;
  h += `<div class="card"><div class="f"><span class="fl">Steps for</span>${seg('Steps for', [{ value: 'iphone', label: 'iPhone or iPad' }, { value: 'android', label: 'Android' }, { value: 'computer', label: 'Computer' }], d, 'installFor')}</div>
    <ol class="steps">${STEPS[d].map(s => `<li><span>${s}</span></li>`).join('')}</ol>
    ${d === 'computer' ? '<p class="muted small" style="margin-bottom:0">Most people use the league on their phone. Pick iPhone or Android above to help someone.</p>' : ''}</div>`;
  h += `<div class="card"><details><summary>Good to know</summary><div class="small"><p>It's the same league as the website: the same scores, standings and sign-in. There's nothing to update; changes arrive by themselves.</p><p>It needs an internet connection. Without one, it says you're offline instead of showing old scores.</p><p>To remove it, press and hold the icon and choose <b>Remove</b> or <b>Uninstall</b>. Your account isn't affected.</p></div></details></div>`;
  return h;
}

export const actions = {
  async installNow() {
    if (!offer) return go('account', 'install');
    const o = offer; offer = null;
    try { await o.prompt(); await o.userChoice; } catch { /* the browser said no */ }   // an offer works once; the browser makes a new one later
    rerender(true);
  },
  installLater() { try { localStorage.setItem('mga_install_hide', '1'); } catch { /* private mode */ } toast('You can do this any time in My account'); rerender(true); },
  installFor(d) { core.ui.installFor = d.value; rerender(true); },
};

/** Start the service worker, and hand it the files this page already loaded so the app opens offline. */
export function startOffline() {
  if (!('serviceWorker' in navigator) || !(location.protocol === 'https:' || location.hostname === 'localhost')) return;
  navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then(reg => {
    const urls = ['/', ...performance.getEntriesByType('resource').map(e => e.name)];
    if (reg.active) reg.active.postMessage({ type: 'keep', urls });
  }).catch(() => { /* the app still works, just not offline */ });
}
