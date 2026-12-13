import { createServer } from '../server.js';
export async function withServer(opts, fn) {
  const srv = createServer(opts);
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try { return await fn(base); } finally { srv.close(); }
}
