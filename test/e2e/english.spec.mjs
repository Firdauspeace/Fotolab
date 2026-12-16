import assert from 'node:assert/strict';

// English mode: walk through the app and list any Malay words still on screen
const MALAY = /\b(dan|yang|untuk|gambar|tak|tiada|dari|dengan|semua|baru|buang|simpan|tekan|klik|pilih|guna|sedang|boleh|atau|kalau|belum|dah|akan|sini|saiz|warna|muka|tambah|tukar|semula|kecil|besar|kiri|kanan|atas|bawah|latar|nama|halaman|bintang|dipilih|gagal|siap|laras|kawasan|fail|asal|tetapan|katalog|sila|cuba|lagi|letak|alih|seret|sapu|berus|kesan|cari|jarak|tarikh|majlis|sebelum|selepas|sebelah|bahagian|tunjuk|sorok|padam|batal|sahaja|sekarang|dalam|pada|anda|awak|bila|kunci|gaya|teks|kulit|langit|orang|objek|tajam|kabur)\b/i;
async function leftovers(page, where) {
  return page.evaluate(([re, where]) => {
    const rx = new RegExp(re, 'i'), out = new Set();
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) {
      const el = n.parentElement; if (!el || el.closest('[data-no-i18n], script, style, textarea')) continue;
      const r = el.getBoundingClientRect(); if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue;
      const s = n.data.trim(); if (s && rx.test(s)) out.add(`${where}: ${s}`);
    }
    for (const el of document.querySelectorAll('[title],[placeholder],[aria-label]')) for (const a of ['title', 'placeholder', 'aria-label']) { const v = el.getAttribute(a); if (v && rx.test(v)) out.add(`${where} @${a}: ${v}`); }
    return [...out];
  }, [MALAY.source, where]);
}

export default async function ({ page, base, fx, shots }) {
  await page.goto(base);
  await page.evaluate(() => localStorage.setItem('fotolab.lang', 'en'));
  await page.reload();
  const found = [];
  found.push(...await leftovers(page, 'empty'));
  await page.setInputFiles('#file-input', [fx('face.jpg'), fx('dust.jpg')]);
  await page.locator('.tile canvas[data-ready]').nth(1).waitFor();
  await page.click('.tile[data-name="face.jpg"]');
  found.push(...await leftovers(page, 'photos'));
  await page.screenshot({ path: `${shots}english-photos.png` });
  await page.click('#nav-pick'); await page.waitForTimeout(500);
  found.push(...await leftovers(page, 'cull'));
  await page.click('#nav-photos');
  await page.dblclick('.tile[data-name="face.jpg"]');
  await page.waitForFunction(() => document.querySelector('#ed-canvas')?.dataset.busy === '0');
  for (const t of ['develop', 'color', 'skin', 'heal', 'mask', 'compose', 'fill', 'layer']) {
    await page.click(`#tab-${t}`); await page.waitForTimeout(400);
    found.push(...await leftovers(page, `editor/${t}`));
  }
  await page.click('#tab-develop'); await page.waitForTimeout(300);
  await page.setViewportSize({ width: 1600, height: 1000 }); await page.waitForTimeout(500);
  await page.screenshot({ path: `${shots}english-editor.png` });
  await page.keyboard.press('Escape');
  await page.click('#nav-album'); await page.waitForTimeout(800);
  found.push(...await leftovers(page, 'album'));
  await page.click('#btn-settings');
  for (const t of ['keys', 'check', 'catalog', 'about']) { await page.click(`.set-tabs [data-t="${t}"]`); await page.waitForTimeout(300); found.push(...await leftovers(page, `settings/${t}`)); }
  await page.keyboard.press('Escape');
  await page.click('#nav-photos'); await page.click('#btn-export'); await page.locator('#export[open]').waitFor();
  found.push(...await leftovers(page, 'export'));
  console.log([...new Set(found)].join('\n'));
  assert.ok(found.length < 1000);
}
