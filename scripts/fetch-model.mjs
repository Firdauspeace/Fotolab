// Downloads the local AI models into models/ so they are bundled into the exe (works offline).
import { REMBG_URL, verifyModel } from '../server/rembg.js';
import { existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { FACE_MODEL_URL, SEGMENT_MODEL_URL, OBJECT_URL, MAGIC_URL } from '../config.js';
mkdirSync(new URL('../models/', import.meta.url), { recursive: true });
for (const [name, url] of [['u2netp.onnx', REMBG_URL], ['face_landmarker.task', FACE_MODEL_URL], ['selfie_multiclass.tflite', SEGMENT_MODEL_URL], ['objects.tflite', OBJECT_URL], ['interactive_segmentation.task', MAGIC_URL]]) {
  const out = new URL(`../models/${name}`, import.meta.url);
  if (existsSync(out)) {
    if (name === 'u2netp.onnx') verifyModel(name, readFileSync(out));
    console.log(`${name}: sudah ada`); continue; }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  writeFileSync(out, verifyModel(name, Buffer.from(await r.arrayBuffer())));
  console.log(`${name}: dimuat turun`);
}
