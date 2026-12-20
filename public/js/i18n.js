// Bahasa Melayu (as written in the code) or English. English replaces the words on screen as they appear,
// from the list in i18n-en.js; test/i18n.test.js fails when a new Malay text has no English line.
import { EN } from './i18n-en.js';

export const LANG_KEY = 'fotolab.lang';
export const lang = () => { try { return localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'ms'; } catch { return 'ms'; } };
export function setLang(l) { window.__fotolabLeaving = true; localStorage.setItem(LANG_KEY, l === 'en' ? 'en' : 'ms'); location.reload(); }

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PATS = Object.entries(EN).filter(([k, v]) => v != null && /\{\d+\}/.test(k)).map(([k, v]) => {
  const parts = k.split(/(\{\d+\})/), order = parts.filter(p => /^\{\d+\}$/.test(p)).map(p => +p.slice(1, -1));
  return { re: new RegExp('^' + parts.map(p => (/^\{\d+\}$/.test(p) ? '([\\s\\S]*?)' : esc(p))).join('') + '$'), order, v, weight: k.replace(/\{\d+\}/g, '').length };
}).sort((a, b) => b.weight - a.weight);

// "{1} Simpan" (an icon, then the word): the word alone on screen is the same text
for (const [k, v] of Object.entries(EN)) { const m = /^\{\d+\} (.+)$/.exec(k), n = v && /^\{\d+\} (.+)$/.exec(v); if (m && n && !/\{\d+\}/.test(m[1]) && !(m[1] in EN)) EN[m[1]] = n[1]; }
const DATE = /^(Ahad|Isnin|Selasa|Rabu|Khamis|Jumaat|Sabtu), (\d+) (Jan|Feb|Mac|Apr|Mei|Jun|Jul|Ogo|Sep|Okt|Nov|Dis) (\d{4})/;
const cache = new Map();
// translate one piece of text (English mode only); unknown text comes back as it was
export function t(s) {
  if (lang() !== 'en' || typeof s !== 'string' || !/[A-Za-z]/.test(s)) return s;
  if (cache.has(s)) return cache.get(s);
  const lead = s.match(/^\s*/)[0], tail = s.slice(lead.length).match(/\s*$/)[0], core = s.trim().replace(/\s+/g, ' ');
  let r = EN[core];
  if (r == null) {
    for (const p of PATS) {
      const m = core.match(p.re); if (!m) continue;
      const vals = {}; p.order.forEach((n, i) => { vals[n] = t(m[i + 1]); });
      r = p.v.replace(/\{(\d+)\}/g, (_, n) => vals[n] ?? ''); break;
    }
  }
  // dates shown as "Sabtu, 28 Nov 2026 · 12:26": day and month names
  if (r == null && DATE.test(core)) r = core.replace(DATE, (m, d, n, mo, y) => `${EN[d] || d}, ${n} ${EN[mo] || mo} ${y}`);
  const out = r == null ? s : lead + r + tail;
  if (cache.size < 20000) cache.set(s, out);
  return out;
}

const ATTRS = ['title', 'placeholder', 'aria-label', 'alt'];
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE']);
function translate(node) {
  if (node.nodeType === 3) { const v = t(node.data); if (v !== node.data) node.data = v; return; }
  if (node.nodeType !== 1 || node.isContentEditable || node.closest?.('[data-no-i18n]')) return;
  for (const a of ATTRS) if (node.hasAttribute(a)) { const o = node.getAttribute(a), v = t(o); if (v !== o) node.setAttribute(a, v); }
  if (SKIP.has(node.tagName)) return; // a textarea's placeholder is translated, never what was typed
  for (let c = node.firstChild; c; c = c.nextSibling) translate(c);
}

export function startI18n() {
  document.documentElement.lang = lang();
  if (lang() !== 'en') return;
  document.title = t(document.title);
  translate(document.body);
  new MutationObserver(muts => {
    for (const m of muts) {
      if (m.type === 'characterData') translate(m.target);
      else if (m.type === 'attributes') { const o = m.target.getAttribute(m.attributeName); if (o) { const v = t(o); if (v !== o) m.target.setAttribute(m.attributeName, v); } }
      else m.addedNodes.forEach(translate);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  for (const k of ['confirm', 'alert']) { const f = window[k].bind(window); window[k] = m => f(t(String(m))); }
}
