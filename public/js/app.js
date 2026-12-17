// App shell: header, navigation, event dispatch and the polling loop.
import { core, render as rerender, load, applyServer, isCommish, signedIn, go } from './core.js';
import { startPolling, saveState, session } from './api.js';
import { $, esc, initials, toast, showError, clearError, narrow } from './ui.js';
import * as home from './views/home.js';
import * as standings from './views/standings.js';
import * as schedule from './views/schedule.js';
import * as scorecard from './views/scorecard.js';
import * as handicaps from './views/handicaps.js';
import * as playoffs from './views/playoffs.js';
import * as outing from './views/outing.js';
import * as stats from './views/stats.js';
import * as roster from './views/roster.js';
import * as league from './views/league.js';
import * as account from './views/account.js';
import * as logins from './views/logins.js';
import * as install from './install.js';
import * as alerts from './alerts.js';
import { appName } from './rules.js';

const I = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
  scorecard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 3h14v18H5zM8 8h8M8 12h8M8 16h5"/></svg>',
  standings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 20h16M6 20V10M12 20V4M18 20v-7"/></svg>',
  schedule: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  more: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
};
const VIEWS = { home, standings, schedule, scorecard, handicaps, playoffs, outing, stats, roster, league, account };
const TABS = [
  ['home', 'This week'], ['scorecard', 'Scores'], ['standings', 'Standings'], ['schedule', 'Schedule'], ['handicaps', 'Handicaps'],
  ['playoffs', 'Playoffs'], ['outing', 'Year-end outing'], ['stats', 'Stats'], ['roster', 'Players and teams'], ['league', 'League setup'], ['account', 'My account'],
];
const SHORT = { outing: 'Outing', roster: 'Players' };   // shorter labels for the computer's top bar
const PRIMARY = ['home', 'scorecard', 'standings', 'schedule'];
const visibleTabs = () => TABS.filter(([id]) => id !== 'league' || isCommish()).map(([id, label]) => [id, id === 'account' && !signedIn() ? 'Sign in' : label]);

function renderAll() {
  const S = core.S, L = core.L;
  document.title = S ? S.settings.leagueName : 'League';
  // Home screen app: the name under the icon on iPhones, and the colour of the phone's top bar.
  const at = document.querySelector('meta[name="apple-mobile-web-app-title"]'); if (at && S) at.content = appName(S.settings);
  const tc = document.querySelector('meta[name="theme-color"]'); if (tc) tc.content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#F4F6F2';
  $('leagueName').textContent = S ? S.settings.leagueName : 'League';
  $('yearLine').textContent = S ? `League Year ${L.year.label}` : '';
  $('who').innerHTML = core.me
    ? `<span id="save" class="save" aria-live="polite"></span><button class="avatar" data-act="tab" data-tab="account" aria-label="My account: ${esc(core.me.name)}" title="My account">${esc(initials(core.me.name).slice(0, 2))}</button>`
    : (core.loaded && !core.needsSetup ? `<button class="btn small primary" data-act="tab" data-tab="account">Sign in</button>` : '');
  const tabs = visibleTabs();
  // Only fall back once the league (and who is signed in) has loaded, so a reload keeps the tab you were on.
  if (core.loaded && !tabs.find(([id]) => id === core.tab)) { core.tab = 'home'; core.sub = ''; }
  const todo = isCommish() && S ? league.todoCount() + (core.pinRequests || 0) : 0;
  $('nav').innerHTML = tabs.filter(([id]) => id !== 'account').map(([id, label]) => `<button data-act="tab" data-tab="${id}" class="${id === core.tab ? 'on' : ''}" ${id === core.tab ? 'aria-current="page"' : ''}>${esc(SHORT[id] || label)}${id === 'league' && todo ? `<span class="badge" aria-label="${todo} to do">${todo}</span>` : ''}</button>`).join('');
  const moreOn = !PRIMARY.includes(core.tab);
  $('bar').innerHTML = PRIMARY.map(id => { const t = tabs.find(x => x[0] === id); return `<button data-act="tab" data-tab="${id}" class="${id === core.tab ? 'on' : ''}" ${id === core.tab ? 'aria-current="page"' : ''}>${I[id]}${esc(id === 'scorecard' ? 'Scores' : t[1])}</button>`; }).join('')
    + `<button data-act="more" class="${moreOn ? 'on' : ''}" aria-expanded="${core.ui.more}">${I.more}More</button>`;
  let html = '';
  if (!core.loaded) html = '<div class="card empty">Loading the league…</div>';
  else if (core.needsSetup) html = account.render();
  else if (!S) html = core.offline ? `<div class="card empty"><h2>You're offline</h2><p>The league needs an internet connection. Check your Wi-Fi or mobile data, then try again.</p><button class="btn primary big" data-act="retryLoad">Try again</button></div>` : '<div class="card empty">No league data yet.</div>';
  else html = VIEWS[core.tab].render();
  if (core.ui.more && narrow()) html += `<div class="scrim" data-act="closeMore"></div><div class="sheet" role="dialog" aria-label="More sections">${tabs.filter(([id]) => !PRIMARY.includes(id)).map(([id, label]) => `<button data-act="tab" data-tab="${id}" class="${id === core.tab ? 'on' : ''}"><span>${esc(label)}</span>${id === 'league' && todo ? `<span class="badge">${todo} to do</span>` : ''}</button>`).join('')}</div>`;
  $('view').innerHTML = html;
  const v = VIEWS[core.tab]; if (core.loaded && !core.needsSetup && S && v.update) v.update();
  paintSave(saveState.status);
}
core.render = renderAll;

let saveTimer;
function paintSave(s) {
  const e = $('save'); if (!e) return;
  e.className = 'save' + (s === 'error' ? ' error' : '');
  e.textContent = { saving: 'Saving…', saved: 'Saved ✓', error: 'Not saved', idle: '' }[s] || '';
  clearTimeout(saveTimer); if (s === 'saved') saveTimer = setTimeout(() => { const x = $('save'); if (x && saveState.status === 'saved') x.textContent = ''; }, 5000);
}
saveState.listeners.push(paintSave);

// ---------- events ----------
const ACTIONS = Object.assign({
  tab: d => go(d.tab, ''),
  go: d => go(d.tab, d.sub || ''),
  more: () => { core.ui.more = !core.ui.more; rerender(true); },
  closeMore: () => { core.ui.more = false; rerender(true); },
  dismissError: () => clearError(),
  signOut: () => { alerts.forget(); session.clear(); core.me = null; core.joinCode = ''; go('home', '', { replace: true }); load(true).then(() => rerender(true)); toast('Signed out'); },
  /** − / + next to a number box. */
  bump: d => { const i = $(d.target); if (!i) return; const min = +(i.min || 0), max = +(i.max || 99); i.value = String(Math.max(min, Math.min(max, (Math.round(+i.value) || 0) + (+d.d)))); i.dispatchEvent(new Event('change', { bubbles: true })); },
  /** Segmented choice inside a form: highlight it and remember it in a hidden input. */
  segPick: (d, el) => { el.parentElement.querySelectorAll('button').forEach(b => { b.classList.toggle('on', b === el); b.setAttribute('aria-pressed', String(b === el)); }); const t = $(d.target); if (t) { t.value = d.value; t.dispatchEvent(new Event('change', { bubbles: true })); } },
  retryLoad: () => load(true).then(() => { core.offline = false; clearError(); rerender(true); }).catch(e => showError(e.message)),
}, ...Object.values(VIEWS).map(v => v.actions || {}), logins.actions, install.actions, alerts.actions);
const CHANGES = Object.assign({}, ...Object.values(VIEWS).map(v => v.changes || {}), alerts.changes);
const INPUTS = Object.assign({}, ...Object.values(VIEWS).map(v => v.inputs || {}));

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const fn = ACTIONS[el.dataset.act]; if (!fn) return;
  e.preventDefault();
  Promise.resolve(fn(el.dataset, el, e)).catch(err => showError(err.message || String(err)));
});
document.addEventListener('change', e => {
  const el = e.target.closest('[data-change]'); if (!el) return;
  const fn = CHANGES[el.dataset.change]; if (!fn) return;
  Promise.resolve(fn(el.dataset, el, e)).catch(err => showError(err.message || String(err)));
});
document.addEventListener('input', e => {
  const el = e.target.closest('[data-input]'); if (!el) return;
  const fn = INPUTS[el.dataset.input]; if (!fn) return;
  Promise.resolve(fn(el.dataset, el, e)).catch(err => showError(err.message || String(err)));
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.matches('input[data-enter]')) { const b = document.querySelector(`[data-act="${e.target.dataset.enter}"]`); if (b) { e.preventDefault(); b.click(); } }
  if (e.key === 'Escape' && core.ui.more) { core.ui.more = false; rerender(true); }
});
window.matchMedia('(max-width: 720px)').addEventListener('change', () => rerender(true));
window.matchMedia('(min-width: 960px)').addEventListener('change', () => rerender(true));
window.addEventListener('popstate', e => {
  const st = e.state || {}; core.tab = st.tab || 'home'; core.sub = st.sub || ''; core.ui.more = false; core.formOpen = false;
  try { localStorage.setItem('mga_tab', core.tab); } catch { /* private mode */ }
  clearError(); rerender(true);
});

// ---------- start ----------
// An invite link looks like  https://site/#join=CODE&p=PERSON  (p is optional).
// Tapping a tee time reminder opens  https://site/#home  (This week).
(function readInvite() {
  if (location.hash === '#home') { core.tab = 'home'; core.sub = ''; history.replaceState(null, '', location.pathname + location.search); return; }
  const h = new URLSearchParams(location.hash.slice(1)), code = (h.get('join') || '').trim().toUpperCase();
  if (!code) return;
  core.invite = { code, person: h.get('p') || '' };
  core.tab = 'account'; core.sub = core.invite.person ? 'claim/' + core.invite.person : 'claim';
  history.replaceState(null, '', location.pathname + location.search);
})();
// A reload keeps the screen you were on (the browser remembers it in history.state).
try { const st = history.state; if (!core.invite && st && typeof st.tab === 'string' && st.tab) { core.tab = st.tab; core.sub = typeof st.sub === 'string' ? st.sub : ''; } history.replaceState({ tab: core.tab, sub: core.sub }, ''); } catch { /* ignore */ }
renderAll();
load(true).then(() => {
  if (core.needsSetup) { core.tab = 'account'; core.sub = ''; }
  else if (core.invite && signedIn()) { toast(`You are already signed in as ${core.me.name}. Sign out first to use that invite link.`); core.invite = null; core.tab = 'home'; core.sub = ''; }
  rerender(true);
}).catch(e => { core.loaded = true; core.offline = e.status === 0; rerender(true); if (!core.offline) showError(e.message); });
window.addEventListener('online', () => { if (core.offline) ACTIONS.retryLoad(); });
install.startOffline();
// A reminder tapped while the app is already open: the service worker asks it to show This week.
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.type === 'open' && core.loaded && core.tab !== 'home') go('home'); });
// ...or the phone points the open app at /#home without reloading it.
window.addEventListener('hashchange', () => { if (location.hash === '#home') { history.replaceState(null, '', location.pathname + location.search); go('home', '', { replace: true }); } });
startPolling(d => { applyServer(d); rerender(); }, () => core.tab === 'scorecard' ? 5000 : 45000);
