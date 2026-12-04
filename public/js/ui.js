// Small UI helpers: escaping, formatting, messages and dialogs.
export const $ = id => document.getElementById(id);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const attr = s => esc(s);
export const sg = n => n > 0 ? '+' + n : n === 0 ? 'E' : String(n);
export const f1 = n => (Math.round(n * 10) / 10).toFixed(1);
export const pts = n => Number.isInteger(n) ? String(n) : f1(n);
export const plural = (n, w, many) => `${n} ${n === 1 ? w : many || w + 's'}`;
export const initials = n => (n || '?').split(/\s+/).filter(Boolean).map(w => w[0]).join('').toUpperCase().slice(0, 4);
export const ordinal = n => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
export const firstName = n => String(n || '').trim().split(/\s+/)[0];

export function fmtDate(s, opts) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return '(no date)';
  const d = new Date(s + 'T00:00:00');
  return d.toLocaleDateString(undefined, opts || { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}
export const fmtShort = s => fmtDate(s, { weekday: 'short', month: 'short', day: 'numeric' });

export const narrow = () => window.matchMedia('(max-width: 720px)').matches;

/** Labelled form field. */
export const field = (label, control, hint) => `<label class="f"><span class="fl">${esc(label)}</span>${control}${hint ? `<span class="fh">${esc(hint)}</span>` : ''}</label>`;
export const options = (list, val, placeholder) => (placeholder ? `<option value="">${esc(placeholder)}</option>` : '') + list.map(o => `<option value="${attr(o.value)}" ${String(o.value) === String(val ?? '') ? 'selected' : ''}>${esc(o.label)}</option>`).join('');

// ---------- messages ----------
let toastTimer;
/** Brief confirmation that something worked. Not for errors. */
export function toast(text) {
  const m = $('toast'); m.textContent = text; m.classList.add('show'); m.setAttribute('role', 'status');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => m.classList.remove('show'), 4000);
}
/** Problems stay on screen until the person dismisses them. */
export function showError(text) {
  const e = $('err'); $('errText').textContent = text; e.hidden = false;
  e.scrollIntoView({ block: 'nearest' });
}
export function clearError() { $('err').hidden = true; }

// ---------- dialogs ----------
/** Ask before doing something that is hard to undo. Resolves true if confirmed. */
export function confirmDialog({ title, text, ok = 'OK', danger = false }) {
  return new Promise(resolve => {
    const d = $('dlg');
    $('dlgTitle').textContent = title; $('dlgText').textContent = text || '';
    const okb = $('dlgOk'); okb.textContent = ok; okb.className = danger ? 'btn danger' : 'btn primary';
    const done = v => { d.close(); okb.onclick = null; $('dlgCancel').onclick = null; d.onclose = null; resolve(v); };
    okb.onclick = () => done(true); $('dlgCancel').onclick = () => done(false); d.onclose = () => resolve(false);
    d.showModal(); $('dlgCancel').focus();
  });
}

export function openPrint(html) {
  const w = window.open('', '_blank');
  if (!w) { showError('Your browser blocked the print window. Allow pop-ups for this site and try again.'); return; }
  w.document.open(); w.document.write(html); w.document.close();
}

/** Download a text file. */
export function download(name, text, type = 'application/json') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------- building blocks used by many screens ----------
/** Round initials badge. */
export const avatar = (name, cls = '') => `<span class="avatar ${cls}" aria-hidden="true">${esc(initials(name).slice(0, 2))}</span>`;
/** "‹ Back" link to another screen. */
export const back = (label, tab, sub = '', cls = '') => `<button class="back ${cls}" data-act="go" data-tab="${attr(tab)}" data-sub="${attr(sub)}">${esc(label)}</button>`;
/** Big screen title with an optional line under it. */
export const title = (t, sub) => `<h1 class="title">${esc(t)}</h1>${sub ? `<p class="subt">${sub}</p>` : ''}`;
/**
 * Segmented buttons. act: the data-act each button fires (with data-value). For a choice inside a
 * form that is saved later, use act 'segPick' and target: the id of a hidden input to fill.
 */
export const seg = (label, list, val, act, extra = '') => `<div class="seg" role="group" aria-label="${attr(label)}">${list.map(o => `<button type="button" class="${String(o.value) === String(val) ? 'on' : ''}" aria-pressed="${String(o.value) === String(val)}" data-act="${attr(act)}" data-value="${attr(o.value)}" ${extra}>${esc(o.label)}</button>`).join('')}</div>`;
/** − value + control around a number input (saved later with the rest of the form). */
export const stepper = (id, value, min, max, label) => `<div class="stepper"><button type="button" class="btn" data-act="bump" data-target="${attr(id)}" data-d="-1" aria-label="${attr(label)}: less">−</button><input id="${attr(id)}" type="number" inputmode="numeric" min="${min}" max="${max}" value="${attr(value)}" class="num" aria-label="${attr(label)}"><button type="button" class="btn" data-act="bump" data-target="${attr(id)}" data-d="1" aria-label="${attr(label)}: more">+</button></div>`;

/** Copy text to the clipboard. Resolves true when it worked. */
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall back */ }
  const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; } t.remove(); return ok;
}
