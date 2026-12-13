// Tukar nama model di sini bila ada versi baru (contoh Flux baru).
export const MODELS = [
  { id: 'nano-banana', label: 'Nano Banana', provider: 'gemini', model: 'gemini-2.5-flash-image' },
  { id: 'nano-banana-pro', label: 'Nano Banana Pro', provider: 'gemini', model: 'gemini-3-pro-image-preview' },
  { id: 'flux-fill', label: 'Flux Fill', provider: 'fal', model: 'fal-ai/flux-pro/v1/fill' },
];

export const PROVIDER_KEYS = { gemini: 'GEMINI_API_KEY', fal: 'FAL_KEY' };

export const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
