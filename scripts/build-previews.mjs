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
const example = media => media?.content?.['application/json']?.example
const resolve = part => part.$ref ? spec.components.responses[part.$ref.split('/').at(-1)] : part
for (const [suffix, methods] of Object.entries(spec.paths)) {
  const path = base.pathname + suffix
  for (const [verb, operation] of Object.entries(methods)) {
    const method = verb.toUpperCase()
    const sample = {}
    for (const p of operation.parameters || []) {
      if (p.in === 'header' && p.name === 'Idempotency-Key') {
        // Let the reader supply a unique key. A fixed example could replay
        // an earlier creation when the snippet is copied a second time.
        sample.headers = { 'Idempotency-Key': '' }
        continue
      }
      if (!['query','path'].includes(p.in)) continue
      // Show a usable subset of optional filters. Some represent ranges,
      // not literal parameter names (e.g. created_at[gte]).
      // Do not constrain a list to a sample ID or require a second grant
      // just because a matching resource has a detail example.
      const value = p.example ?? (operation['x-mcp-tool'] ? undefined : ({ limit: 10, offset: 0 })[p.name])
      if (value === undefined && !p.required) continue
      assert.notEqual(value, undefined, 'Missing sample for '+p.name)
      sample[p.in] ??= {}
      sample[p.in][p.name] = value
    }
    const body = example(operation.requestBody)
    if (operation.requestBody) assert.ok(body, 'Missing JSON request for ' + method + ' ' + path)
    if (body) sample.body = body
    const responses = {}
    for (const [code, part] of Object.entries(operation.responses)) {
      const value = example(resolve(part))
      if (code.startsWith('2')) assert.ok(value, 'Missing success example for ' + method + ' ' + path)
      if (value) responses[code] = value
    }
    assert.ok(Object.keys(responses).some(code => code.startsWith('4')), method + ' ' + path)
    operations[method + ' ' + path] = {
      method,path,auth:!!operation.security?.length,sample,responses,
      reference: new URL(operation.externalDocs.url).pathname,
      editable: operation['x-required-permission'] !== 'store:delete',
    }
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
// A pasted key would reuse somebody else's example for the next adjustment.
// The editor takes a user-supplied key. Static clients read it from the environment.
function balanceAdjustment(op) {
  return op.sample.headers && /^\/v1\/customer-balance\/customers\/(add|deduct)-balance$/.test(op.path)
}
function javascript(op) {
  const options = ['  method: '+JSON.stringify(op.method)]
  const headers = []
  if (op.auth) headers.push('    Authorization: "Bearer " + process.env.PAYSUM_API_KEY')
  if (balanceAdjustment(op)) headers.push('    "Idempotency-Key": adjustmentId')
  if (op.sample.body) headers.push('    "Content-Type": "application/json"')
  if (headers.length) options.push('  headers: {\n'+headers.join(',\n')+'\n  }')
  if (op.sample.body) options.push('  body: JSON.stringify('+json(op.sample.body).replaceAll('\n', '\n  ')+')')
  const prelude = balanceAdjustment(op)
    ? 'const adjustmentId = process.env.PAYSUM_ADJUSTMENT_ID\nif (!adjustmentId) throw new Error("Set PAYSUM_ADJUSTMENT_ID")\n'
    : ''
  return prelude+'const response = await fetch('+JSON.stringify(requestUrl(op,op.sample))+', {\n'+
    options.join(',\n')+'\n})\nconst data = await response.json()\n'+
    'if (!response.ok) throw new Error(data.message || data.error || String(response.status))'
}
function python(op) {
  const lines = []
  if (op.auth) lines.push('import os')
  lines.push('import requests', '', 'response = requests.' + op.method.toLowerCase() + '(',
    '    ' + JSON.stringify(requestUrl(op,op.sample)) + ',')
  if (balanceAdjustment(op)) {
    lines.push('    headers={', '        "Authorization": "Bearer " + os.environ["PAYSUM_API_KEY"],',
      '        "Idempotency-Key": os.environ["PAYSUM_ADJUSTMENT_ID"],', '    },')
  } else if (op.auth) lines.push('    headers={"Authorization": "Bearer " + os.environ["PAYSUM_API_KEY"]},')
  if (op.sample.body) {
    // Translate literals outside strings so the sample stays editable as a Python dictionary.
    const body = json(op.sample.body).replace(/"(?:\\.|[^"\\])*"|true|false|null/g, token => {
      if (token === 'null') return 'None'
      if (token === 'true') return 'True'
      if (token === 'false') return 'False'
      return token
    })
    lines.push('    json=' + body.replaceAll('\n', '\n    ') + ',')
  }
  lines.push('    timeout=30,', ')', 'response.raise_for_status()', 'data = response.json()')
  return lines.join('\n')
}
function panels(op) {
  const auth = '"Authorization: Bearer $PAYSUM_API_KEY"'
  const headers = balanceAdjustment(op)
    ? auth+' -H "Idempotency-Key: ${PAYSUM_ADJUSTMENT_ID:?Set PAYSUM_ADJUSTMENT_ID}"'
    : auth
  const curl = request(op,op.sample).replace("'Authorization: Bearer YOUR_STORE_API_KEY'",headers)
  const requests = [block('bash','cURL',curl),block('javascript','JavaScript',javascript(op)),block('python','Python',python(op))]
  const responses = Object.entries(op.responses).map(([code, value])=>block('json',code,json(value)))
  const editor = op.editable && Object.keys(op.sample).length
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
    assert.ok(['/api/errors','/api/rate-limits','/api/migration','/api/operations','/api/group-quickstart'].includes(path),path)
    continue
  }
  assert.ok(operations[operation],operation)
  assert.equal(operations[operation].reference, path, operation + ' reference page')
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
