import { assist } from './server/providers/assist.js';
import http from 'node:http';
import { createReadStream, existsSync, statSync, renameSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, normalize, extname, dirname, sep, isAbsolute } from 'node:path';
import { RAW_EXT } from './public/js/core/rawfiles.js';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { OBJECT_URL, MODELS, PROVIDER_KEYS, FACE_MODEL_URL, SEGMENT_MODEL_URL, MAGIC_URL } from './config.js';
import { REMBG_URL, verifyModel } from './server/rembg.js';
const MODEL_FILES = { 'u2netp.onnx': REMBG_URL, 'objects.tflite': OBJECT_URL, 'face_landmarker.task': FACE_MODEL_URL, 'selfie_multiclass.tflite': SEGMENT_MODEL_URL, 'interactive_segmentation.task': MAGIC_URL };
import { loadEnv } from './server/env.js';
import { handleFill, handleGenerate, handleLayout, readJson } from './server/fill.js';
import { checkProvider } from './server/check.js';
const PKG = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

const ROOT = dirname(fileURLToPath(import.meta.url));
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.woff2': 'font/woff2',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.task': 'application/octet-stream',
};

const IMAGE_EXT = /\.(jpe?g|png|webp|tiff?|heic|heif|avif)$/i;

function sendJson(res, status, obj) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(obj));
}

function serveFile(res, baseDir, relPath) {
  const base = normalize(baseDir + sep);
  const full = normalize(join(base, relPath));
  if (!full.startsWith(base) || !existsSync(full) || !statSync(full).isFile()) {
    res.writeHead(404); res.end('Not found'); return;
  }
  res.writeHead(200, { 'content-type': MIME[extname(full)] || 'application/octet-stream' });
  createReadStream(full).pipe(res);
}

function readSettings(path) {
  try { return path && existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {}; } catch { return {}; }
}

export function createServer({ env = process.env, fetchImpl = fetch, modelsDir = join(ROOT, 'models'), settingsPath = null, routes = [] } = {}) {
  const ctx = { env, fetchImpl, modelsDir, settings: readSettings(settingsPath) };
  // keys saved in the app (settings.json) win over .env / environment
  const providers = Object.keys(PROVIDER_KEYS);
  const slots = provider => PROVIDER_KEYS[provider]
    ? Array.from({ length: 5 }, (_, i) => PROVIDER_KEYS[provider] + (i ? '_' + (i + 1) : '')) : [];
  const stored = name => (ctx.settings[name] || ctx.env[name] || '').trim();
  function profile(provider) {
    const used = slots(provider).map(name => !!stored(name));
    const chosen = ctx.settings[provider + 'Slot'] || 1;
    return { slots: used, active: used[chosen - 1] ? chosen : Math.max(1, used.indexOf(true) + 1) };
  }
  ctx.keyFor = provider => stored(slots(provider)[profile(provider).active - 1]);
  ctx.settings = ctx.settings || {};
  const localImageUrl = () => {
    const value = String(ctx.settings.localImageUrl || 'http://127.0.0.1:7860').trim();
    try {
      const u = new URL(value);
      if (u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)) return u.origin;
    } catch {}
    return 'http://127.0.0.1:7860';
  };
  ctx.localImageUrl = localImageUrl;

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      let path;
      try { path = decodeURIComponent(url.pathname); } catch { res.writeHead(400); return res.end(); }

      if (path.startsWith('/api/')) {
        // Only this app may use the API: blocks other websites (CSRF) and DNS rebinding from spending API credits.
        const host = req.headers.host || '';
        if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) return sendJson(res, 403, { error: 'Host tak dibenarkan' });
        const origin = req.headers.origin;
        if (origin && origin !== 'fotolab://app' && origin !== `http://${host}`) return sendJson(res, 403, { error: 'Origin tak dibenarkan' });
        if (req.method === 'POST' && !/^application\/json\b/.test(req.headers['content-type'] || '')) {
          return sendJson(res, 415, { error: 'Perlu JSON' });
        }
      }
      // Original photos by absolute path (desktop app re-reads RAW files). Never writes; images only.
      if (path === '/api/file' && req.method === 'GET') {
        if (req.headers['x-fotolab'] !== '1') return sendJson(res, 403, { error: 'Tak dibenarkan' });
        const p = url.searchParams.get('path') || '';
        if (!p || !isAbsolute(p) || /(^|[\\/])\.\.([\\/]|$)/.test(p) || !(IMAGE_EXT.test(p) || RAW_EXT.test(p))) return sendJson(res, 400, { error: 'Laluan tak sah' });
        let st;
        try { st = statSync(p); } catch { return sendJson(res, 404, { error: 'Fail tiada' }); }
        if (!st.isFile()) return sendJson(res, 404, { error: 'Fail tiada' });
        res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': st.size, 'cache-control': 'no-store' });
        return createReadStream(p).pipe(res);
      }
      // Which of these originals are still where the catalog thinks they are (Tetapan -> Katalog)
      if (path === '/api/exists' && req.method === 'POST') {
        const { paths = [] } = await readJson(req);
        const ok = p => { try { return typeof p === 'string' && isAbsolute(p) && !/(^|[\\/])\.\.([\\/]|$)/.test(p) && (IMAGE_EXT.test(p) || RAW_EXT.test(p)) && statSync(p).isFile(); } catch { return false; } };
        return sendJson(res, 200, { exists: paths.slice(0, 20000).map(ok) });
      }
      for (const r of routes) {
        if (r.method === req.method && r.path === path) return await r.handler(req, res, ctx);
      }
      if (path === '/api/config') {
        return sendJson(res, 200, {
          profiles: Object.fromEntries(providers.map(id => [id, profile(id)])),
          localImageUrl: localImageUrl(),
          version: PKG.version, released: PKG.released ?? null, dataDir: settingsPath ? dirname(settingsPath) : null,
          cloudflareAccountIdConfigured: !!stored('CLOUDFLARE_ACCOUNT_ID'),
          models: MODELS.map(m => ({
            id: m.id, label: m.label, slot: profile(m.provider).active || null,
            enabled: m.provider === 'local-image' || (m.provider === 'cloudflare'
              ? !!ctx.keyFor(m.provider) && /^[a-f0-9]{32}$/i.test(stored('CLOUDFLARE_ACCOUNT_ID') || ctx.env.CLOUDFLARE_ACCOUNT_ID || '')
              : !!ctx.keyFor(m.provider)),
          })),
        });
      }
      if (path === '/api/settings') {
        if (req.method === 'POST') {
          if (!settingsPath) return sendJson(res, 400, { error: 'Tetapan tak boleh disimpan dalam mod ni' });
          const body = await readJson(req).catch(e => ({ __err: e }));
          if (body.__err) return sendJson(res, 400, { error: body.__err.message });
          const next = { ...ctx.settings };
          for (const provider of providers) {
            for (const [i, name] of slots(provider).entries()) {
              const value = body[provider + 'Key' + (i ? i + 1 : '')];
              if (typeof value !== 'string') continue;
              if (value.trim()) next[name] = value.trim(); else delete next[name];
            }
            const slot = body[provider + 'Slot'];
            if (Number.isInteger(slot) && slot >= 1 && slot <= 5) next[provider + 'Slot'] = slot;
          }
          if (typeof body.cloudflareAccountId === 'string') {
            const id = body.cloudflareAccountId.trim();
            if (id && !/^[a-f0-9]{32}$/i.test(id)) return sendJson(res, 400, { error: 'Account ID Cloudflare perlu 32 aksara heksadesimal.' });
            if (id) next.CLOUDFLARE_ACCOUNT_ID = id; else delete next.CLOUDFLARE_ACCOUNT_ID;
          }
          if (typeof body.localImageUrl === 'string') {
            const value = body.localImageUrl.trim();
            try {
              const u = new URL(value);
              if (u.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)) throw new Error();
              next.localImageUrl = u.origin;
            } catch { return sendJson(res, 400, { error: 'Alamat enjin lokal perlu guna http://127.0.0.1 atau localhost.' }); }
          }
          mkdirSync(dirname(settingsPath), { recursive: true });
          writeFileSync(settingsPath + '.tmp', JSON.stringify(next, null, 2), { mode: 0o600 });
          renameSync(settingsPath + '.tmp', settingsPath);
          ctx.settings = next;
        }
        if (url.searchParams.has('slots')) return sendJson(res, 200, { ...profile('gemini'), fal: !!ctx.keyFor('fal') });
        return sendJson(res, 200, { gemini: !!ctx.keyFor('gemini'), fal: !!ctx.keyFor('fal') });
      }
      if (path === '/api/check' && req.method === 'POST') {
        const body = await readJson(req).catch(() => ({}));
        if (!Object.hasOwn(PROVIDER_KEYS, String(body.provider))) return sendJson(res, 400, { error: 'Penyedia tak dikenali' });
        return sendJson(res, 200, await checkProvider(body.provider, ctx));
      }
      if (path === '/api/assist' && req.method === 'POST') {
        try { return sendJson(res, 200, await assist(await readJson(req), ctx)); }
        catch (e) { return sendJson(res, e.status || 502, { error: e.message }); }
      }
      if (path === '/api/fill' && req.method === 'POST') {
        try { const [status, body] = await handleFill(req, ctx); return sendJson(res, status, body); }
        catch (e) { return sendJson(res, e.status || 500, { error: e.message }); }
      }
      for (const [p, fn] of [['/api/generate', handleGenerate], ['/api/layout', handleLayout]]) {
        if (path !== p || req.method !== 'POST') continue;
        try { const [status, body] = await fn(req, ctx); return sendJson(res, status, body); }
        catch (e) { return sendJson(res, e.status || 500, { error: e.message }); }
      }
      if (path.startsWith('/vendor/ort/')) {
        return serveFile(res, join(ROOT, 'node_modules/onnxruntime-web/dist'), path.slice('/vendor/ort/'.length));
      }
      if (path.startsWith('/vendor/libraw/')) {
        return serveFile(res, join(ROOT, 'node_modules/libraw-wasm/dist'), path.slice('/vendor/libraw/'.length));
      }
      if (path.startsWith('/vendor/mediapipe/')) {
        return serveFile(res, join(ROOT, 'node_modules/@mediapipe/tasks-vision'), path.slice('/vendor/mediapipe/'.length));
      }
      const modelName = path.startsWith('/models/') && path.slice('/models/'.length);
      if (modelName && Object.hasOwn(MODEL_FILES, modelName)) {
        const file = join(ctx.modelsDir, modelName);
        if (!existsSync(file)) {
          const r = await ctx.fetchImpl(MODEL_FILES[modelName]);
          if (!r.ok) { res.writeHead(502); return res.end('Model gagal dimuat turun'); }
          mkdirSync(ctx.modelsDir, { recursive: true });
          writeFileSync(file, verifyModel(modelName, Buffer.from(await r.arrayBuffer())));
        }
        return serveFile(res, ctx.modelsDir, modelName);
      }
      if (path.startsWith('/api/')) return sendJson(res, 404, { error: 'Tiada' });
      return serveFile(res, join(ROOT, 'public'), path === '/' ? 'index.html' : path);
    } catch (e) {
      console.error(e);
      if (!res.headersSent) sendJson(res, 500, { error: e.message });
      else res.end();
    }
  });
}

export { sendJson };

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const env = { ...loadEnv(join(ROOT, '.env')), ...process.env };
  const port = Number(env.PORT || 5173);
  createServer({ env, settingsPath: join(ROOT, 'settings.json') }).listen(port, '127.0.0.1', () => console.log(`FotoLab: http://localhost:${port}`));
}
