// Preserve provider diagnostics without exposing credentials in the renderer.
export async function providerError(response, apiKey = '') {
  const body = await response.json().catch(() => ({}));
  const source = body.error || body;
  const code = typeof source.code === 'string' ? source.code : '';
  const type = typeof source.type === 'string' ? source.type : '';
  let detail = typeof source.message === 'string' ? source.message : '';
  if (apiKey) detail = detail.split(apiKey).join('[key disembunyikan]');
  detail = detail.replace(/sk-[a-zA-Z0-9_-]+/g, '[key disembunyikan]').slice(0, 700);
  let message;
  if (code === 'credit_balance_exhausted') {
    message = 'Kredit API habis. Semak baki kredit dalam Billing OpenAI.';
  } else if (['organization_spend_limit_exceeded', 'project_spend_limit_exceeded'].includes(code)) {
    message = 'Had perbelanjaan API dicapai. Semak Billing dan had projek atau organisasi.';
  } else if (code === 'organization_usage_limit_exceeded') {
    message = 'Had penggunaan bulanan organisasi dicapai. Semak Limits OpenAI.';
  } else if (['rate_limit_exceeded', 'slow_down'].includes(code) || type === 'rate_limit_error') {
    message = 'Had permintaan sementara dicapai. Tunggu sebelum mencuba semula dan semak Limits.';
  } else if (code === 'insufficient_quota' || type === 'insufficient_quota') {
    message = 'Kuota API tidak mencukupi. Semak baki kredit serta had penggunaan dan perbelanjaan dalam akaun API.';
  } else if (response.status === 429) {
    message = 'Permintaan disekat oleh had atau kuota API. Semak butiran penyedia di bawah.';
  } else if (response.status === 401) {
    message = 'API key ditolak. Semak key dan slot aktif untuk penyedia ini.';
  } else if (response.status === 403) {
    message = 'Akses model ditolak. Semak kebenaran projek dan akses model.';
  } else {
    message = 'Permintaan API gagal.';
  }
  const error = new Error(message + ' (HTTP ' + response.status + (code ? ', ' + code : '') + ')' + (detail ? '\n' + detail : ''));
  error.providerStatus = response.status;
  error.providerCode = code;
  error.providerType = type;
  return error;
}
