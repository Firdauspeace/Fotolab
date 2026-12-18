// U²-NetP preprocessing and output scaling from rembg's session contract.
export function modelInput(rgba) {
  const n = rgba.length / 4, input = new Float32Array(n * 3);
  let max = 1;
  for (let i = 0; i < rgba.length; i += 4) max = Math.max(max, rgba[i], rgba[i+1], rgba[i+2]);
  for (let i = 0; i < n; i++) {
    input[i] = (rgba[i*4] / max - 0.485) / 0.229;
    input[n+i] = (rgba[i*4+1] / max - 0.456) / 0.224;
    input[n*2+i] = (rgba[i*4+2] / max - 0.406) / 0.225;
  }
  return input;
}

export function saliency(data) {
  let min = Infinity, max = -Infinity;
  for (const x of data) { min = Math.min(min, x); max = Math.max(max, x); }
  if (!(max - min > 1e-5)) return null;
  return data.map(x => (x - min) / (max - min));
}

const animals = new Set('bird cat dog horse sheep cow elephant bear zebra giraffe'.split(' '));
export const category = box => box.person ? 'person' : animals.has(box.label) ? 'animal' : 'object';
