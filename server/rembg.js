import { createHash } from 'node:crypto';

export const REMBG_URL = 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx';
export function verifyModel(name, bytes) {
  if (name === 'u2netp.onnx' && createHash('sha256').update(bytes).digest('hex') !==
      '309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8') {
    throw new Error('Invalid U2NetP model');
  }
  return bytes;
}
