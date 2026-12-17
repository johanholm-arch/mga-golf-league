// Shared app state, navigation and the one way to change the league: send(op).
import { applyOp, canDo, migrate, view, activeYear, draftYear } from './ops.js';
import { calc, roleOf } from './rules.js';
import { sendOp, session, fetchState, resetEtag } from './api.js';
import { showError, clearError } from './ui.js';

export const core = {
  S: null, L: null, c: null, me: null, rev: 0, accounts: [], needsSetup: false, joinCode: '', loaded: false, pinRequests: 0, offline: false,
  tab: localStorage.getItem('mga_tab') || 'home',
  sub: '',          // screen within the tab, e.g. 'player/abc' or 'edit/w1'
  invite: null,     // { code, person } from an invite link
  ui: {
    wk: null, match: null, hole: 0, scoreMode: null, schedWk: null, statsWk: null, statsTab: 'week', more: false,
    hcpOpen: new Set(), hcpSort: 'team', poRound: null, playerFilter: 'all', setupYearId: null, wiz: null, wizStep: null,
    sched: null, bulk: null, logins: null, asked: null, claimDone: null, installFor: null,
  },
  render: null,   // set by app.js
  dirty: false,
  formOpen: false, // a form with a Save button has unsaved changes: don't redraw it from polling
};

export const role = () => roleOf(core.me);
export const isCommish = () => role() === 'commissioner';
export const isCaptain = () => role() === 'captain' || isCommish();
export const signedIn = () => !!core.me;
export const myPlayer = () => core.me && core.L ? core.L.players.find(p => p.id === core.me.playerId) || null : null;

let stamp = 0;
/** Rebuild the league view and derived numbers after any change to core.S. */
export function refresh() { core.L = view(core.S); core.c = calc(core.L); stamp++; }

/** The League Year the Commissioner is setting up: a chosen one, else the draft, else the current year. */
export function workYear() {
  const S = core.S; if (!S) return null;
  const id = core.ui.setupYearId;
  return (id && S.years.find(y => y.id === id)) || draftYear(S) || activeYear(S);
}
let wcache = { stamp: -1, id: null, v: null };
/** View and numbers for the year being set up. live = it is the year everyone sees. */
export function work() {
  const y = workYear(); if (!y) return null;
  if (y.id === core.S.activeYearId) return { L: core.L, c: core.c, yearId: y.id, year: y, live: true };
  if (wcache.stamp !== stamp || wcache.id !== y.id) { const L = view(core.S, y.id); wcache = { stamp, id: y.id, v: { L, c: calc(L), yearId: y.id, year: y, live: false } }; }
  return wcache.v;
}

export function applyServer(d) {
  if (d.state) core.S = migrate(d.state); else if (!core.S) core.S = null;
  if ('rev' in d) core.rev = d.rev;
  if ('accounts' in d) core.accounts = d.accounts;
  if ('needsSetup' in d) core.needsSetup = !!d.needsSetup;
  if ('me' in d) { core.me = d.me; if (d.me) core.me.playerId = d.me.playerId; }
  if ('joinCode' in d) core.joinCode = d.joinCode;
  if ('pinRequests' in d) core.pinRequests = d.pinRequests;
  core.loaded = true;
  if (core.S) refresh();
}

/** Someone is typing: don't rebuild the page under them. */
export function typing() { const a = document.activeElement; return !!a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) && !['checkbox', 'radio', 'button'].includes(a.type); }

/** Re-render unless the person is mid-edit, in which case render once they finish. */
export function render(force) {
  if (!force && (typing() || core.formOpen)) { core.dirty = true; return; }
  core.dirty = false; core.render && core.render();
}
document.addEventListener('focusout', () => { setTimeout(() => { if (core.dirty && !typing() && !core.formOpen) render(); }, 150); });
// Typing in a form that has its own Save button: hold back background redraws until it is saved or left.
const touch = e => { if (e.target.closest && e.target.closest('[data-form]')) core.formOpen = true; };
document.addEventListener('input', touch); document.addEventListener('change', touch);

/** Go to a tab (and a screen within it). Adds a browser history entry so the phone's Back button works. */
export function go(tab, sub = '', { replace = false, keepScroll = false } = {}) {
  core.tab = tab; core.sub = sub || ''; core.ui.more = false; core.formOpen = false;
  try { localStorage.setItem('mga_tab', tab); } catch { /* private mode */ }
  const st = { tab, sub: core.sub };
  try { replace ? history.replaceState(st, '') : history.pushState(st, ''); } catch { /* ignore */ }
  clearError(); render(true);
  if (!keepScroll) window.scrollTo({ top: 0 });
}

/** Load the league from the server. */
export async function load(force) {
  const d = await fetchState(force);
  if (d) { applyServer(d); return true; }
  return false;
}

/**
 * Apply an operation here immediately, then send it. If the server refuses, the local copy is
 * replaced with the server's. opts.update is called instead of a full render (used while typing).
 */
export async function send(op, opts = {}) {
  clearError();
  if (op.yearId && core.S && op.yearId === core.S.activeYearId) delete op.yearId;
  const me = myPlayer();
  const why = canDo(op, me, core.S); if (why) { showError(why); return null; }
  const snapshot = JSON.stringify(core.S);
  try { applyOp(core.S, op); } catch (e) { showError(e.message); return null; }
  refresh(); opts.update ? opts.update() : render(opts.force);
  try {
    const d = await sendOp(op); applyServer(d);
    opts.update ? opts.update() : render(opts.force);
    return d;
  } catch (e) {
    core.S = JSON.parse(snapshot); refresh();
    if (e.status === 401) { session.clear(); core.me = null; showError('Your sign-in has expired or was reset. Please sign in again, then redo that change.'); }
    else if (e.status === 0) showError(e.message + ' That change was not saved.');
    else showError(e.message);
    resetEtag(); try { await load(true); } catch { /* keep local */ }
    render(true);
    return null;
  }
}
