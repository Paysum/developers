// Compare the release specifications before publishing the directory. All inputs are local.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { apiOrigin } from './preview-format.mjs'
import { checkOpenApi, fullOpenApi } from './check-openapi.mjs'

const read = file => readFile(file, 'utf8')
const load = async file => {
  const spec = JSON.parse(await read(file))
  assert.equal(spec.openapi, '3.1.0')
  assert.equal(spec.servers[0].url, apiOrigin + '/v1')
  return spec
}
const [store, reference] = await Promise.all(process.argv.slice(2, 4).map(load))
assert.ok(store && reference, 'Pass the unfiltered Store API specification and the public reference')
const coverage = await checkOpenApi(store, reference)
console.log('OpenAPI 3.1 validated', coverage.published, 'examples and', coverage.compared, 'shared examples')
const media = item => item?.content?.['application/json']
// The two references can describe a constraint in different words.
function constraints(value) {
  if (Array.isArray(value)) return value.map(constraints)
  if (value === null || typeof value !== 'object') return value
  const result = {}
  for (const [k,v] of Object.entries(value)) {
    if (k === 'description' && typeof v === 'string') continue
    if (k === 'required' && Array.isArray(v) && !v.length) continue
    result[k] = constraints(v)
  }
  return result
}
const entries = new Map()
const catalog = new Set()
for (const [path, methods] of Object.entries(store.paths)) {
  for (const [method, operation] of Object.entries(methods)) {
    const name = operation.operationId
    assert.match(name, /^[a-z][a-z0-9_]*$/)
    assert.ok(!entries.has(name), name)
    const endpoint = method.toUpperCase() + ' /v1' + path
    entries.set(name, { endpoint, permission: operation['x-required-permission'] })
    if (/^\/(groups|categories)(\/|$)/.test(path)) catalog.add(name)
  }
}
let shared = 0
for (const [path, methods] of Object.entries(reference.paths)) {
  for (const [method, page] of Object.entries(methods)) {
    const name = page['x-mcp-tool']
    if (!name) continue
    shared++
    const operation = store.paths[path]?.[method]
    assert.equal(operation?.operationId, name, method + ' ' + path)
    assert.equal(operation['x-required-permission'], page['x-required-permission'], name)
    assert.deepEqual(operation.security, page.security, name)
    const status = Object.keys(operation.responses).find(code => code.startsWith('2'))
    assert.ok(page.responses[status], name + ' must document ' + status)
    if (!catalog.delete(name)) continue
    assert.deepEqual(constraints(page.parameters), constraints(operation.parameters), name)
    assert.deepEqual(constraints(media(page.requestBody)?.schema), constraints(media(operation.requestBody)?.schema), name)
    assert.deepEqual(media(page.responses[status]).schema, media(operation.responses[status]).schema, name)
  }
}
assert.deepEqual([...catalog], [], 'Missing catalog reference pages')
assert.equal(coverage.shared, shared)
assert.ok(shared > 0)

const docs = JSON.stringify(JSON.parse(await read('docs.json')).navigation)
const lines = [
  '---',
  'title: "Store API directory"',
  'description: "Find the method, path and permission for each store operation."',
  'icon: "list"',
  '---',
  '',
  '[Store API specification](https://api.paysum.io/v1/openapi.json) · [Authentication](/authentication) · [MCP tools](/mcp/tools)',
  '',
  'The Store API specification lists every scoped store operation. Send your bearer key with the request to see only the operations it allows.',
  '',
  'Send filters in the query string and changes in a JSON body. Replace path parameters with IDs from your store.',
  '',
  '[Product groups](/api/groups/list-groups) · [Categories](/api/products/list-categories) · [List products](/api/products/list-products)',
]
// Reuse the reviewed tool descriptions and their translations. Method, path
// and permission come from the API registry, including tools with no detail page.
let heading = ''
const tick = String.fromCharCode(96)
const code = text => tick + text + tick
for (const line of (await read('mcp/tools.mdx')).split('\n')) {
  if (line.startsWith('## ')) heading = line
  const row = line.match(/^\| (?:\[)?`(\w+)`(?:\]\((\/api\/[\w/-]+)\))? \| `([\w:]+)` \| (.+) \|$/)
  if (!row) continue
  const [, name, href, permission, purpose] = row
  const item = entries.get(name)
  assert.ok(item, 'Unknown or duplicate tool ' + name)
  assert.equal(item.permission, permission, name)
  entries.delete(name)
  let link = code(item.endpoint)
  if (href) {
    assert.ok(docs.includes('"' + href.slice(1) + '"'), href + ' missing from navigation')
    const page = await read(href.slice(1) + '.mdx')
    assert.ok(page.split('\n').includes(link) || (name === 'port_sellauth_theme' && href === '/api/theme/port'), href)
    link = '[' + link + '](' + href + ')'
  }
  if (heading) {
    lines.push('', heading, '', '| Endpoint | Permission | Purpose |', '| --- | --- | --- |')
    heading = ''
  }
  lines.push('| ' + link + ' | ' + code(permission) + ' | ' + purpose + ' |')
}
assert.deepEqual([...entries.keys()], [], 'Document missing operations in mcp/tools.mdx')
const directory = lines.join('\n') + '\n'
const combined = await fullOpenApi(store, reference)
const operations = Object.values(combined.paths).flatMap(Object.values).length
console.log(operations, 'unique operations in the combined OpenAPI document')
if (process.argv[5]) await writeFile(process.argv[5], JSON.stringify(combined, null, 2) + '\n')
await writeFile('api/operations.mdx', directory)
// The web app also renders these pages under /docs on the apex site.
// Keep links on the docs host when a reader opens that copy.
if (process.argv[4]) {
  const web = directory.replaceAll('](/', '](https://docs.paysum.io/')
  await writeFile(process.argv[4] + '/api/operations.mdx', web)
}
console.log(lines.filter(line => line.startsWith('| ') && line.includes('/v1/')).length,
  'scoped operations and', shared, 'shared reference operations verified')
