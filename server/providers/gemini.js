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
