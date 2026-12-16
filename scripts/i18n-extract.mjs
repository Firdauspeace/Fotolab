// Finds the words people see in the app (Malay), so each one has an English line in public/js/i18n-en.js.
// Used by test/i18n.test.js and by `node scripts/i18n-extract.mjs` (prints the ones still missing).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../public/', import.meta.url));
const SKIP_FILES = /(^|\/)(vendor|fonts|i18n-en\.js|i18n\.js)|worker\.js$/;

function files(dir = ROOT) {
  const out = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n), r = relative(ROOT, p).split('\\').join('/'); // same on Windows
    if (SKIP_FILES.test(r)) continue;
    if (statSync(p).isDirectory()) out.push(...files(p));
    else if (/\.(js|html)$/.test(n)) out.push(p);
  }
  return out;
}

// all string literals of a JS source: plain strings, and templates with ${...} as {0}, {1}
export function literals(src) {
  const out = [];
  let i = 0;
  const n = src.length;
  const skipComment = () => {
    if (src[i] === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; return true; }
    if (src[i] === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2); i = i < 0 ? n : i + 2; return true; }
    return false;
  };
  const readQuoted = q => { let s = ''; i++; while (i < n && src[i] !== q) { if (src[i] === '\\') { s += src[i + 1] === 'n' ? '\n' : src[i + 1]; i += 2; } else s += src[i++]; } i++; return s; };
  const readTemplate = () => { // at the backtick
    let s = '', k = 0; i++;
    while (i < n && src[i] !== '`') {
      if (src[i] === '\\') { s += src[i + 1]; i += 2; continue; }
      if (src[i] === '$' && src[i + 1] === '{') {
        i += 2; let depth = 1, last = '(';
        while (i < n && depth) { // nested strings inside the expression are read too
          const ch = src[i];
          if (ch === '`') { out.push(...[readTemplate()].filter(Boolean)); last = 's'; continue; }
          if (ch === "'" || ch === '"') { out.push(readQuoted(ch)); last = 's'; continue; }
          if (ch === '/' && /[(,=:[!&|?{};]/.test(last)) { skipRegex(); last = 's'; continue; } // a regex: its quotes are not strings
          if (ch === '{') depth++; else if (ch === '}') depth--;
          if (!/\s/.test(ch)) last = ch;
          i++;
        }
        s += `{${k++}}`; continue;
      }
      s += src[i++];
    }
    i++; return s;
  };
  function skipRegex() { i++; let cls = false; while (i < n && (src[i] !== '/' || cls)) { if (src[i] === '\\') i++; else if (src[i] === '[') cls = true; else if (src[i] === ']') cls = false; i++; } i++; }
  let prev = '';
  while (i < n) {
    if (skipComment()) continue;
    const c = src[i];
    if (c === "'" || c === '"') { out.push(readQuoted(c)); prev = 's'; continue; }
    if (c === '`') { out.push(readTemplate()); prev = 's'; continue; }
    // a regex literal (skip it so quotes inside don't confuse us)
    if (c === '/' && /[(,=:[!&|?{};]|^$/.test(prev)) { skipRegex(); prev = 's'; continue; }
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return out;
}

const ENT = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ', '&middot;': '·', '&times;': '×' };
// a literal -> the separate pieces of text a person sees (split at HTML tags)
export function pieces(lit) {
  const attrs = [...lit.matchAll(/\b(?:title|placeholder|aria-label|alt)="([^"]*)"/g)].map(m => m[1]);
  const text = lit.replace(/<(script|style)[\s\S]*?<\/\1>/g, '\0').replace(/<[^>]*>/g, '\0');
  return [...text.split('\0'), ...attrs].map(s => s.replace(/&[a-z#0-9]+;/g, e => ENT[e] ?? e).replace(/\s+/g, ' ').trim()).filter(Boolean);
}

const MALAY = /\b(dan|yang|untuk|gambar|tak|tiada|ada|ke|dari|dengan|ni|tu|semua|baru|buang|simpan|tekan|klik|pilih|guna|kekal|sedang|boleh|atau|kalau|belum|dah|akan|sini|mana|saiz|warna|muka|orang|folder|tambah|tukar|semula|kunci|kecil|besar|tengah|kiri|kanan|atas|bawah|latar|nama|halaman|bintang|dipilih|diimport|disimpan|dibuang|gagal|berjaya|siap|laras|kawasan|fail|asal|tetapan|katalog|ralat|sila|cuba|lagi|jadi|biar|letak|alih|seret|sapu|berus|kesan|cari|auto|templat|jarak|tarikh|majlis|pengantin|lepas|sebelum|selepas|sebelah|bahagian|terpilih|tunjuk|sorok|padam|batal|teruskan|sahaja|sekarang|dalam|luar|pada|oleh|ini|itu|kami|awak|anda|saya|bila|masa|hari|jam|minit|saat|proxy|mod)\b/i;
const CODE = /=>|function\b|[{;]$|(?<!\{\d+)\}$|^[#.][a-z_-]|^\[|:\/\/|\/api\/|^\S*\.(js|css|png|jpe?g|json|tflite|task|wasm|cube|xmp)$|^[a-z0-9_.:-]+$|^[A-Z0-9_]+$|rgba?\(|var\(--|^\d+(px|%)?$|\d+px\b|^data:|^\$|^[a-z]+(\s[a-z-]+)*\s?[{(]/;

export function isUiText(s) {
  if (s.length < 2 || !/[A-Za-z]{2}/.test(s)) return false;
  if (CODE.test(s)) return false;
  if (/^[a-z][a-zA-Z]*$/.test(s)) return false; // identifiers
  if (/^[\w-]+(\s+[\w-]+)*$/.test(s) && !/[A-Z]/.test(s) && !MALAY.test(s)) return false; // css classes, keys
  return MALAY.test(s) || /^[A-Z][a-z]/.test(s) || /\s/.test(s) && /[a-z]{3}/.test(s);
}

// every distinct piece of UI text in the app
export function uiStrings() {
  const set = new Map();
  for (const f of files()) {
    const src = readFileSync(f, 'utf8');
    const lits = f.endsWith('.html') ? [src] : literals(src);
    for (const lit of lits) for (const p of pieces(lit)) if (isUiText(p) && !set.has(p)) set.set(p, relative(ROOT, f).split('\\').join('/'));
  }
  return set;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { EN } = await import('../public/js/i18n-en.js').catch(() => ({ EN: {} }));
  const all = uiStrings(), missing = [...all].filter(([s]) => !(s in EN));
  console.log(`${all.size} teks, ${missing.length} belum ada English`);
  if (process.argv.includes('--json')) console.log(JSON.stringify(Object.fromEntries(missing.map(([s, f]) => [s, f])), null, 1));
}
