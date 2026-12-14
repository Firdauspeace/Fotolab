export async function geminiFill({ apiKey, model, prompt, imageB64, maskB64, fetchImpl = fetch }) {
  const text =
    'You are editing a photo. The first image is the photo, the second image is a mask. ' +
    `Edit only the area that is white in the mask. Inside it: ${prompt}. ` +
    'Keep everything outside the mask identical, and match the lighting, perspective, colour and grain of the photo. ' +
    'Return the full edited photo at the same size and framing.';
  const r = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{ parts: [
        { text },
        { inline_data: { mime_type: 'image/png', data: imageB64 } },
        { inline_data: { mime_type: 'image/png', data: maskB64 } },
      ] }],
      generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
    }),
    signal: AbortSignal.timeout(120_000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || `HTTP ${r.status}`);
  const parts = j.candidates?.[0]?.content?.parts || [];
  const img = parts.find(p => p.inlineData || p.inline_data);
  if (!img) {
    const why = j.promptFeedback?.blockReason || j.candidates?.[0]?.finishReason || parts.find(p => p.text)?.text || '';
    throw new Error(`Model tak pulangkan gambar (mungkin disekat). ${why}`.trim());
  }
  const d = img.inlineData || img.inline_data;
  return { mime: d.mimeType || d.mime_type || 'image/png', data: Buffer.from(d.data, 'base64') };
}

const RATIOS = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'];
export const closestRatio = a => RATIOS.reduce((b, r) => { const [w, h] = r.split(':').map(Number), [bw, bh] = b.split(':').map(Number); return Math.abs(Math.log(w / h / a)) < Math.abs(Math.log(bw / bh / a)) ? r : b; });

async function call({ apiKey, model, parts, generationConfig, fetchImpl }) {
  const r = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({ contents: [{ parts }], generationConfig }),
    signal: AbortSignal.timeout(120_000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || `HTTP ${r.status}`);
  return j;
}

// New picture from a prompt (and an optional style reference), e.g. an album background.
export async function geminiGenerate({ apiKey, model, prompt, refB64 = null, aspect = 1, fetchImpl = fetch }) {
  const parts = [{ text: prompt }];
  if (refB64) parts.push({ inline_data: { mime_type: 'image/jpeg', data: refB64 } });
  const j = await call({ apiKey, model, parts, fetchImpl, generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: closestRatio(aspect) } } });
  const ps = j.candidates?.[0]?.content?.parts || [];
  const img = ps.find(p => p.inlineData || p.inline_data);
  if (!img) {
    const why = j.promptFeedback?.blockReason || j.candidates?.[0]?.finishReason || ps.find(p => p.text)?.text || '';
    throw new Error(`Model tak pulangkan gambar (mungkin disekat). ${why}`.trim());
  }
  const d = img.inlineData || img.inline_data;
  return { mime: d.mimeType || d.mime_type || 'image/png', data: Buffer.from(d.data, 'base64') };
}

// Reads the layout of an album design picture: photo boxes and text lines, as fractions of the picture.
export async function geminiLayout({ apiKey, model, imageB64, fetchImpl = fetch }) {
  const text =
    'This image is a page or spread of a photo album design (or a hand sketch of one). ' +
    'List every photo area and every text block as boxes. Coordinates are fractions (0 to 1) of the whole image: ' +
    'x, y = top-left corner, w, h = size. kind is "photo" or "text"; shape is "oval" for round/oval photo frames, else "rect". ' +
    'Ignore background textures and small ornaments. Reply with JSON only: {"slots":[{"x":0,"y":0,"w":0,"h":0,"kind":"photo","shape":"rect"}]}';
  const j = await call({ apiKey, model, fetchImpl, parts: [{ text }, { inline_data: { mime_type: 'image/jpeg', data: imageB64 } }],
    generationConfig: { responseMimeType: 'application/json' } });
  const raw = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
  let parsed;
  try { parsed = JSON.parse(raw.replace(/^```(json)?|```$/gm, '')); } catch { throw new Error('Jawapan model bukan JSON'); }
  return cleanSlots(parsed.slots ?? parsed);
}

const c01 = v => Math.max(0, Math.min(1, Number(v) || 0));
export function cleanSlots(slots) {
  if (!Array.isArray(slots)) return [];
  return slots.map(s => {
    const x = c01(s.x), y = c01(s.y);
    return { x, y, w: Math.min(c01(s.w), 1 - x), h: Math.min(c01(s.h), 1 - y), kind: s.kind === 'text' ? 'text' : 'photo', shape: s.shape === 'oval' ? 'oval' : 'rect' };
  }).filter(s => s.w > 0.02 && s.h > 0.02);
}
