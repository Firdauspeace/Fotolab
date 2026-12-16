// Tukar nama model di sini bila ada versi baru (contoh Flux baru).
export const MODELS = [
  { id: 'nano-banana', label: 'Nano Banana', provider: 'gemini', model: 'gemini-2.5-flash-image' },
  { id: 'nano-banana-pro', label: 'Nano Banana Pro (Gemini 3)', provider: 'gemini', model: 'gemini-3-pro-image' },
  { id: 'nano-banana-2', label: 'Nano Banana 2 (Gemini 3.1 Flash)', provider: 'gemini', model: 'gemini-3.1-flash-image' },
  { id: 'openai-image', label: 'OpenAI · GPT Image 2.6 Sunburst', provider: 'openai', model: 'gpt-image-2.6-sunburst' },
  { id: 'chatgpt-image', label: 'ChatGPT · GPT Image 2.6 Sunburst (OpenAI API)', provider: 'chatgpt', model: 'gpt-image-2.6-sunburst' },
  { id: 'router-image', label: 'OpenRouter · Nano Banana Pro', provider: 'openrouter', model: 'google/gemini-3-pro-image' },
  { id: 'flux-fill', label: 'Flux Fill', provider: 'fal', model: 'fal-ai/flux-pro/v1/fill' },
  { id: 'cloudflare-fill', label: 'Cloudflare · FLUX Fill Pro', provider: 'cloudflare', model: 'black-forest-labs/flux-fill-pro' },
  { id: 'local-forge-fill', label: 'Lokal · Stable Diffusion WebUI / Forge', provider: 'local-image', model: 'local-inpaint' },
];

// Model Gemini (teks + penglihatan) untuk membaca contoh design album. Tukar bila ada versi baru.
export const LAYOUT_MODEL = 'gemini-2.5-flash';

export const PROVIDER_KEYS = { gemini: 'GEMINI_API_KEY', fal: 'FAL_KEY',
  openai: 'OPENAI_API_KEY', chatgpt: 'CHATGPT_API_KEY', anthropic: 'ANTHROPIC_API_KEY',
  groq: 'GROQ_API_KEY', ollama: 'OLLAMA_API_KEY', openrouter: 'OPENROUTER_API_KEY',
  deepseek: 'DEEPSEEK_API_KEY', zai: 'ZAI_API_KEY', nvidia: 'NVIDIA_API_KEY',
  cloudflare: 'CLOUDFLARE_API_TOKEN', 'local-image': null };

export const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

// Person cut-out for "Buang latar" (runs locally in the browser, downloaded once on first use, ~16 MB).
export const SEGMENT_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';

// Click / brush on a thing to select it (masks, Latar). ~6 MB.
export const MAGIC_URL = 'https://storage.googleapis.com/mediapipe-models/interactive_segmenter_v2/magic_touch/int8/1/interactive_segmentation.task';
export const OBJECT_URL = 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float32/1/efficientdet_lite0.tflite';
