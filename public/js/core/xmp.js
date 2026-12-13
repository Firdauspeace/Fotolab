// Lightroom / Camera Raw preset (.xmp) -> DevelopSettings.
// Regex-based so it runs in the browser, in workers and in Node tests.

export const COLORS = ['Red', 'Orange', 'Yellow', 'Green', 'Aqua', 'Blue', 'Purple', 'Magenta'];
const ID_CURVE = [[0, 0], [255, 255]];

export function defaultSettings() {
  const zero = () => Object.fromEntries(COLORS.map(c => [c, 0]));
  return {
    exposure: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0,
    temperature: 0, tint: 0, vibrance: 0, saturation: 0, grayscale: false,
    hue: zero(), sat: zero(), lum: zero(),
    curve: ID_CURVE, curveR: ID_CURVE, curveG: ID_CURVE, curveB: ID_CURVE,
    shadowHue: 0, shadowSat: 0, highlightHue: 0, highlightSat: 0,
    midHue: 0, midSat: 0, globalHue: 0, globalSat: 0, gradeBalance: 0,
  };
}

const SIMPLE = {
  Exposure2012: 'exposure', Contrast2012: 'contrast', Highlights2012: 'highlights', Shadows2012: 'shadows',
  Whites2012: 'whites', Blacks2012: 'blacks', IncrementalTemperature: 'temperature', IncrementalTint: 'tint',
  Tint: 'tint', Vibrance: 'vibrance', Saturation: 'saturation',
  SplitToningShadowHue: 'shadowHue', SplitToningShadowSaturation: 'shadowSat',
  SplitToningHighlightHue: 'highlightHue', SplitToningHighlightSaturation: 'highlightSat',
  SplitToningBalance: 'gradeBalance', ColorGradeMidtoneHue: 'midHue', ColorGradeMidtoneSat: 'midSat',
  ColorGradeGlobalHue: 'globalHue', ColorGradeGlobalSat: 'globalSat',
};
const CURVES = { ToneCurvePV2012: 'curve', ToneCurvePV2012Red: 'curveR', ToneCurvePV2012Green: 'curveG', ToneCurvePV2012Blue: 'curveB' };
const HSL = { HueAdjustment: 'hue', SaturationAdjustment: 'sat', LuminanceAdjustment: 'lum' };

// Keys that describe the preset, not the look.
const META = new Set(('Version ProcessVersion PresetType UUID SupportsAmount SupportsAmount2 SupportsColor SupportsMonochrome ' +
  'SupportsHighDynamicRange SupportsNormalDynamicRange SupportsSceneReferred SupportsOutputReferred RequiresRGBTables ' +
  'CameraModelRestriction Copyright ContactInfo Name ShortName SortName Group Description Cluster HasSettings HasCrop ' +
  'AlreadyApplied ToneCurveName ToneCurveName2012 WhiteBalance CameraProfile CameraProfileDigest LookTable Look ' +
  'OverrideLookVignette Temperature ConvertToGrayscale ColorGradeBlending ToneCurve ToneCurveRed ToneCurveGreen ToneCurveBlue').split(' '));

export function parseXmp(text) {
  const raw = {};
  const src = String(text);
  for (const m of src.matchAll(/crs:(\w+)="([^"]*)"/g)) raw[m[1]] = m[2];
  for (const m of src.matchAll(/<crs:(\w+)>([\s\S]*?)<\/crs:\1>/g)) raw[m[1]] = m[2];
  if (!Object.keys(raw).length) throw new Error('Fail .xmp tak sah: tiada setting Lightroom (crs:) dijumpai');

  const s = defaultSettings();
  const unsupported = [];
  let name = 'Preset';

  for (const [key, val] of Object.entries(raw)) {
    if (key === 'Name') {
      const li = val.match(/<rdf:li[^>]*>([^<]*)<\/rdf:li>/);
      name = (li ? li[1] : val).trim() || name;
      continue;
    }
    if (CURVES[key]) {
      const pts = [...val.matchAll(/<rdf:li>\s*([\d.]+)\s*,\s*([\d.]+)\s*<\/rdf:li>/g)].map(m => [+m[1], +m[2]]);
      if (pts.length >= 2) s[CURVES[key]] = pts;
      continue;
    }
    if (key === 'Temperature') {
      const k = Number(val);
      if (k > 1000) s.temperature = Math.max(-100, Math.min(100, Math.round((k - 5500) / 40)));
      continue;
    }
    if (key === 'ConvertToGrayscale') { s.grayscale = /true/i.test(val); continue; }
    const num = Number(val);
    if (SIMPLE[key]) { if (!Number.isNaN(num)) s[SIMPLE[key]] = num; continue; }
    const hsl = key.match(/^(HueAdjustment|SaturationAdjustment|LuminanceAdjustment)(\w+)$/);
    if (hsl && COLORS.includes(hsl[2])) { if (!Number.isNaN(num)) s[HSL[hsl[1]]][hsl[2]] = num; continue; }
    if (META.has(key) || key.startsWith('Supports')) continue;
    if (!Number.isNaN(num) && val.trim() !== '' && num !== 0) unsupported.push(key);
  }
  return { name, settings: s, unsupported };
}
