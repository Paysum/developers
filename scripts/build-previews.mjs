// npm run build:previews -- /path/to/verified/openapi.json
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { apiOrigin, json, request, requestUrl } from './preview-format.mjs'
import { build } from 'esbuild'
import assert from 'node:assert/strict'

const spec = JSON.parse(await readFile(process.argv[2], 'utf8'))
const base = new URL(spec.servers[0].url)
assert.equal(base.href, apiOrigin+'/v1', 'Use the public v1 OpenAPI specification')
const routes = {}
const operations = {}
const balanceWrites = new Set([
  'POST /v1/customer-balance/customers/add-balance',
  'POST /v1/customer-balance/customers/deduct-balance',
])
const example = media => media?.content?.['application/json']?.example
// Reuse IDs from the corresponding GET responses, including nested resources.
const ids = {}
for (const [path, methods] of Object.entries(spec.paths)) {
  const key = path.match(/\{(\w+_id)\}$/)?.[1]
  if (!key || !methods.get) continue
  const data = example(methods.get.responses[200])
  ids[key] = data.id ?? data[key.slice(0,-3)]?.id
  assert.ok(ids[key], 'Missing sample ID in ' + path)
}
for (const [suffix, methods] of Object.entries(spec.paths)) {
  const path = base.pathname + suffix
  for (const [verb, operation] of Object.entries(methods)) {
    const method = verb.toUpperCase()
    const sample = {}
    for (const p of operation.parameters || []) {
      if (!['query','path'].includes(p.in)) continue
      // Show a usable subset of optional filters. Some represent ranges,
      // not literal parameter names (e.g. created_at[gte]).
      const value = p.example ?? ids[p.name] ?? ({
        limit:10, offset:0, active:true, content:true, status:'completed', path:'assets/locales/fr.json',
      })[p.name]
      if (value === undefined && !p.required) continue
      assert.notEqual(value, undefined, 'Missing sample for '+p.name)
      sample[p.in] ??= {}
      sample[p.in][p.name] = value
    }
    const body = example(operation.requestBody)
    if (body) sample.body = body
    if (path.endsWith('/theme/port')) sample.body = {archive_base64:'YOUR_BASE64_ZIP'}
    if (method === 'PUT' && path.endsWith('/theme/files')) {
      sample.body = {files:[{path:'assets/locales/fr.json',content:JSON.stringify({storefront:{text:{Home:'Accueil'},pages:{'/':{title:'Ma boutique'}}}})}]}
    }
    const responses = Object.fromEntries(Object.entries(operation.responses).map(([code, value]) =>
      [code, example(value) ?? value.description]))
    const id = method + ' ' + path
    const op = {method,path,auth:!!operation.security?.length,sample,responses}
    if (balanceWrites.has(id)) {
      const key = operation.parameters?.find(p => p.in === 'header' && p.name === 'Idempotency-Key')
      assert.equal(key?.required, true, id + ' requires Idempotency-Key in the input specification')
      op.requiresIdempotencyKey = true
    }
    operations[id] = op
  }
}
// These are ordinary Mintlify components. Only the optional editor requires
// custom JS. Keep the two views in sync from the same OpenAPI examples.
const block = (language, title, source) => {
  assert.ok(!source.includes('```') && !title.includes('\n'))
  return '```'+language+' '+title+'\n'+source+'\n```'
}
function panel(type, blocks) {
  return '<'+type+'>\n\n'+blocks.join('\n\n')+'\n\n</'+type+'>'
}
function javascript(op) {
  const options = ['  method: '+JSON.stringify(op.method)]
  const headers = []
  if (op.auth) headers.push('    Authorization: "Bearer " + process.env.PAYSUM_API_KEY')
  if (op.requiresIdempotencyKey) headers.push('    "Idempotency-Key": operationId')
  if (op.sample.body) headers.push('    "Content-Type": "application/json"')
  if (headers.length) options.push('  headers: {\n'+headers.join(',\n')+'\n  }')
  if (op.sample.body) options.push('  body: JSON.stringify('+json(op.sample.body).replaceAll('\n', '\n  ')+')')
  const setup = op.requiresIdempotencyKey ? [
    'const operationId = process.env.PAYSUM_IDEMPOTENCY_KEY',
    'if (!operationId || !/^[a-zA-Z0-9_.:-]{1,128}$/.test(operationId)) {',
    '  throw new Error("Set the saved adjustment ID in PAYSUM_IDEMPOTENCY_KEY")',
    '}',
    '',
  ].join('\n') : ''
  return setup+'const response = await fetch('+JSON.stringify(requestUrl(op,op.sample))+', {\n'+
    options.join(',\n')+'\n})\nconst data = await response.json()\n'+
    (op.requiresIdempotencyKey ? 'if (!response.ok) throw new Error(data.message || data.error || "Adjustment unconfirmed")\n' : '')+
    'console.log(response.status, data)'
}
function panels(op) {
  const curl = request(op,op.sample).replace("'Authorization: Bearer YOUR_STORE_API_KEY'",'"Authorization: Bearer $PAYSUM_API_KEY"')
  const requests = [block('bash','cURL',curl),block('javascript','JavaScript',javascript(op))]
  const responses = Object.entries(op.responses).map(([code, value])=>block('json',code,json(value)))
  const editor = Object.keys(op.sample).length
    ? '<Accordion title="'+(op.path==='/v1/checkout/sessions' && op.method==='POST'?'Preview checkout':'Edit JSON')+
      '" icon="pen-to-square">\n  <div id="paysum-preview-editor" />\n</Accordion>\n\n'
    : ''
  return editor+panel('RequestExample',requests)+'\n\n'+panel('ResponseExample',responses)
}
const generated = /(?:<Accordion [^>]+>\n  <div id="paysum-preview-editor" \/>\n<\/Accordion>\n\n)?<RequestExample>[\s\S]*?<\/ResponseExample>/
const updates = new Map()
for (const file of await readdir('api',{recursive:true})) {
  if (!file.endsWith('.mdx')) continue
  const path = '/api/'+file.slice(0,-4)
  const md = await readFile('api/'+file,'utf8')
  const operation = md.match(/^`((?:GET|POST|DELETE|PUT|PATCH) [^\s`]+)`/m)?.[1] ||
    (path==='/api/theme/port' && 'POST /v1/theme/port')
  if (!operation) {
    assert.ok(['/api/errors','/api/rate-limits','/api/migration'].includes(path),path)
    continue
  }
  assert.ok(operations[operation],operation)
  routes[path]=operation
  const content = panels(operations[operation])
  const updated = generated.test(md) ? md.replace(generated,()=>content)
    : md.replace(/^(---\n[\s\S]*?\n---\n\n[^\n]+)/, intro=>intro+'\n\n'+content)
  assert.ok(updated.includes(content), 'Missing request and response panels for '+file)
  updates.set('api/'+file, updated)
}
const events = Object.fromEntries(Object.entries(spec.webhooks).map(([key,v])=>[key,example(v.post.requestBody)]))
assert.deepEqual(Object.values(routes).sort(),Object.keys(operations).sort(), 'Every operation needs a reference page')
const overview = await readFile('api.mdx','utf8')
updates.set('api.mdx',overview.replace(generated,()=>panels(operations['GET /v1/store'])))
const quickstart = await readFile('quickstart.mdx','utf8')
const checkout = panels(operations['POST /v1/checkout/sessions'])
updates.set('quickstart.mdx',quickstart.replace(generated,()=>checkout))
const webhook = await readFile('webhooks.mdx','utf8')
// Use title tabs. The language dropdown labels every payload as JSON.
const payloads = Object.entries(events).map(([name,value])=>block('json',name,json(value)))
updates.set('webhooks.mdx',webhook.replace(/<RequestExample>[\s\S]*?<\/RequestExample>/,
  ()=>panel('RequestExample',payloads)))
for (const [file,md] of updates) {
  assert.equal(md.match(/<RequestExample[ >]/g)?.length,1,file)
  if (file !== 'webhooks.mdx') assert.equal(md.match(/<ResponseExample>/g)?.length,1,file)
  if (await readFile(file,'utf8') !== md) await writeFile(file,md)
}
await build({
  entryPoints:['scripts/request-preview.mjs'],bundle:true,minify:true,target:'es2021',
  outfile:'request-preview.js',define:{PREVIEW_DATA:JSON.stringify({routes,operations,events})},
})
console.log(Object.keys(operations).length,'operations,',Object.keys(routes).length,'reference pages,',Object.keys(events).length,'webhooks')
