// Embeds and the simulated checkout stay on the website origin.
export const origin = 'https://paysum.io'
export const apiOrigin = 'https://api.paysum.io'
export const json = value => JSON.stringify(value, null, 2)
const quote = value => "'" + value.replaceAll("'", "'\"'\"'") + "'"
export const plain = value => !!value && typeof value === 'object' && !Array.isArray(value)
export function requestUrl(op, input) {
  const path = op.path.replace(/{(\w+)}/g, (_, key) => {
    const raw = input.path?.[key]
    const value = Number.isSafeInteger(raw) && raw >= 0 ? String(raw) : raw
    if (typeof value !== 'string' || !value || value==='.' || value==='..') throw Error()
    return encodeURIComponent(value)
  })
  const query = new URLSearchParams(Object.entries(input.query || {}).filter(([,v])=>v!==null&&v!==''))
  return apiOrigin+path+(query.size?'?'+query:'')
}
export function request(op, input) {
  const url = requestUrl(op, input)
  const args = ['curl -X '+op.method+(op.requiresIdempotencyKey?' --fail-with-body ':' ')+quote(url)]
  if (op.auth) args.push(op.requiresIdempotencyKey
    ? '-H "Authorization: Bearer $PAYSUM_API_KEY"'
    : "-H 'Authorization: Bearer YOUR_STORE_API_KEY'")
  if (op.requiresIdempotencyKey)
    args.push('-H "Idempotency-Key: ${PAYSUM_IDEMPOTENCY_KEY:?Set the saved adjustment ID}"')
  if (input.headers !== undefined) {
    if (!plain(input.headers) || !op.sample.headers ||
        Object.keys(input.headers).some(name => name !== 'Idempotency-Key')) throw Error()
    const key = input.headers['Idempotency-Key']
    if (key !== undefined && key !== '') {
      if (typeof key !== 'string' || !/^[a-zA-Z0-9_.:-]{1,128}$/.test(key)) throw Error()
      args.push('-H '+quote('Idempotency-Key: '+key))
    }
  }
  if (op.sample.body) {
    if (!plain(input.body)) throw Error()
    args.push("-H 'Content-Type: application/json'", '--data '+quote(json(input.body).replaceAll('\n', '\n  ')))
  }
  return args.join(' ' + String.fromCharCode(92) + '\n  ')
}
export function markup(data) {
  const kind = data.bundle ? 'bundle' : 'product'
  for (const v of [data[kind],data.store]) if (typeof v!=='string' || !/^[a-zA-Z0-9_-]{1,120}$/.test(v)) throw Error()
  const label = String(data.label || 'Buy now').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  return '<script src="'+origin+'/embed.js?v=3.3.0" defer></script>\n<button type="button" data-'+kind+'="'+data[kind]+'" data-store="'+data.store+'">'+label+'</button>'
}
