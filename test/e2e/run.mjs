// End-to-end checks in real Chromium. Usage: npm run e2e [-- library|editor]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // global install (NODE_PATH) or local
import { createServer } from '../../server.js';
import { fileURLToPath } from 'node:url';

const only = process.argv[2];
const fx = f => fileURLToPath(new URL(`../fixtures/${f}`, import.meta.url));
const shots = fileURLToPath(new URL('./shots/', import.meta.url));
const suites = {
  adjustments: (await import('./adjustments.spec.mjs')).default,
  'library-tree': (await import('./library-tree.spec.mjs')).default,
  precision: (await import('./precision.spec.mjs')).default,
  library: (await import('./library.spec.mjs')).default,
  editor: (await import('./editor.spec.mjs').catch(() => ({ default: null }))).default,
  album: (await import('./album.spec.mjs')).default,
  'album-extra': (await import('./album-extra.spec.mjs')).default,
  pick: (await import('./pick.spec.mjs')).default,
  compose: (await import('./compose.spec.mjs')).default,
  'effect-brush': (await import('./effect-brush.spec.mjs')).default,
  transform: (await import('./transform.spec.mjs')).default,
  rembg: (await import('./rembg.spec.mjs')).default,
  layer: (await import('./layer.spec.mjs')).default,
  raw: (await import('./raw.spec.mjs')).default,
  undo: (await import('./undo.spec.mjs')).default,
  'album-design': (await import('./album-design.spec.mjs')).default,
  settings: (await import('./settings.spec.mjs')).default,
  develop: (await import('./develop.spec.mjs')).default,
  sort: (await import('./sort.spec.mjs')).default,
  sync: (await import('./sync.spec.mjs')).default,
  paste: (await import('./paste.spec.mjs')).default,
  export: (await import('./export.spec.mjs')).default,
  skin: (await import('./skin.spec.mjs')).default,
  pick2: (await import('./pick2.spec.mjs')).default,
  album13: (await import('./album13.spec.mjs')).default,
  print: (await import('./print.spec.mjs')).default,
  turn: (await import('./turn.spec.mjs')).default,
  polish: (await import('./polish.spec.mjs')).default,
  catalog: (await import('./catalog.spec.mjs')).default,
  develop2: (await import('./develop2.spec.mjs')).default,
  lrlayout: (await import('./lrlayout.spec.mjs')).default,
  keys: (await import('./keys.spec.mjs')).default,
  proxy: (await import('./proxy.spec.mjs')).default,
  english: (await import('./english.spec.mjs')).default,
  zoom: (await import('./zoom.spec.mjs')).default,
  explore: (await import('./explore.spec.mjs')).default,
  cullsharp: (await import('./cullsharp.spec.mjs')).default,
  folders: (await import('./folders.spec.mjs')).default,
  filemenu: (await import('./filemenu.spec.mjs')).default,
  story: (await import('./story.spec.mjs')).default,
};

const srv = createServer({ env: { GEMINI_API_KEY: 'test-key' }, settingsPath: null });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const browser = await chromium.launch();
let failed = 0;
for (const [name, fn] of Object.entries(suites)) {
  if (!fn || (only && only !== name)) continue;
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { window.showDirectoryPicker = undefined; });
  try {
    await fn({ page, base, fx, shots });
    if (errors.length) throw new Error('Page errors: ' + errors.join(' | '));
    console.log(`ok - ${name}`);
  } catch (e) {
    failed++;
    console.log(`not ok - ${name}\n  ${e.stack || e}`);
    await page.screenshot({ path: `${shots}${name}-fail.png` }).catch(() => {});
  }
  await ctx.close();
}
await browser.close(); srv.close();
console.log(failed ? `# fail ${failed}` : '# pass');
process.exit(failed ? 1 : 0);
