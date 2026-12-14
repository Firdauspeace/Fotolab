import http from 'node:http';
import { createReadStream, existsSync, statSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, normalize, extname, dirname, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { MODELS, PROVIDER_KEYS, FACE_MODEL_URL, SEGMENT_MODEL_URL } from './config.js';
const MODEL_FILES = { 'face_landmarker.task': FACE_MODEL_URL, 'selfie_multiclass.tflite': SEGMENT_MODEL_URL };
import { loadEnv } from './server/env.js';
import { handleFill, handleGenerate, handleLayout, readJson } from './server/fill.js';

const ROOT = dirname(fileURLToPath(import.meta.url));
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.woff2': 'font/woff2',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.task': 'application/octet-stream',
};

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
  ctx.keyFor = provider => (ctx.settings[PROVIDER_KEYS[provider]] || ctx.env[PROVIDER_KEYS[provider]] || '').trim();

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
      for (const r of routes) {
        if (r.method === req.method && r.path === path) return await r.handler(req, res, ctx);
      }
      if (path === '/api/config') {
        return sendJson(res, 200, {
          models: MODELS.map(m => ({ id: m.id, label: m.label, enabled: !!ctx.keyFor(m.provider) })),
        });
      }
      if (path === '/api/settings') {
        if (req.method === 'POST') {
          if (!settingsPath) return sendJson(res, 400, { error: 'Tetapan tak boleh disimpan dalam mod ni' });
          const body = await readJson(req).catch(e => ({ __err: e }));
          if (body.__err) return sendJson(res, 400, { error: body.__err.message });
          const next = { ...ctx.settings };
          for (const [field, key] of [['geminiKey', 'GEMINI_API_KEY'], ['falKey', 'FAL_KEY']]) {
            if (typeof body[field] !== 'string') continue;
            if (body[field].trim()) next[key] = body[field].trim(); else delete next[key];
          }
          mkdirSync(dirname(settingsPath), { recursive: true });
          writeFileSync(settingsPath, JSON.stringify(next, null, 2));
          ctx.settings = next;
        }
        return sendJson(res, 200, { gemini: !!ctx.keyFor('gemini'), fal: !!ctx.keyFor('fal') });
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
          writeFileSync(file, Buffer.from(await r.arrayBuffer()));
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
