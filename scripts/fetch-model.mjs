// Downloads the local AI models into models/ so they are bundled into the exe (works offline).
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { FACE_MODEL_URL, SEGMENT_MODEL_URL, OBJECT_URL, MAGIC_URL } from '../config.js';
mkdirSync(new URL('../models/', import.meta.url), { recursive: true });
for (const [name, url] of [['face_landmarker.task', FACE_MODEL_URL], ['selfie_multiclass.tflite', SEGMENT_MODEL_URL], ['objects.tflite', OBJECT_URL], ['interactive_segmentation.task', MAGIC_URL]]) {
  const out = new URL(`../models/${name}`, import.meta.url);
  if (existsSync(out)) { console.log(`${name}: sudah ada`); continue; }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  writeFileSync(out, Buffer.from(await r.arrayBuffer()));
  console.log(`${name}: dimuat turun`);
}
