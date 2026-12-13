// Downloads the face landmark model into models/ so it is bundled into the exe (works offline).
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { FACE_MODEL_URL } from '../config.js';
const out = new URL('../models/face_landmarker.task', import.meta.url);
if (existsSync(out)) { console.log('model sudah ada'); process.exit(0); }
mkdirSync(new URL('../models/', import.meta.url), { recursive: true });
const r = await fetch(FACE_MODEL_URL);
if (!r.ok) throw new Error(`HTTP ${r.status}`);
writeFileSync(out, Buffer.from(await r.arrayBuffer()));
console.log('model dimuat turun');
