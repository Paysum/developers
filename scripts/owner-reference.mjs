// Regenerate the owner-only reference from the same public document as the examples.
// Run before build:directory and build:previews. Editorial walkthroughs live in api/dashboard.mdx.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const read = file => readFileSync(file, 'utf8')
const json = file => JSON.parse(read(file))
const write = (file, text) => {
  if (existsSync(file) && read(file) === text) return
  if (process.argv.includes('--check')) throw Error('Stale reference ' + file)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, text)
}
const [, , source, web] = process.argv
assert(source && web, 'Pass the public OpenAPI JSON and the Web apps/web directory')
const api = json(source)
assert.deepEqual(api.servers.map(server => server.url), ['https://api.paysum.io/v1'])
const config = read('docs.json')
const docs = JSON.parse(config)
const mint = docs.navigation.tabs.find(tab => tab.tab === 'API Reference')
const navigation = join(web, 'src/data/docsNavigation.json')
const mirror = json(navigation)
const site = mirror.tabs.find(tab => tab.id === 'api')
const areas = new Map()
const endpointSlugs = new Set()
for (const group of site.groups) {
  for (const folder of group.items) {
    if (!folder.items) continue
    const peers = mint.groups.find(section => section.group === folder.title)
    assert(peers, folder.title)
    // Keep the existing hand-authored categories URL under /products.
    const area = folder.title === 'Categories' ? 'categories' : folder.items[0].slug.split('/')[1]
    areas.set(area, { folder, peers })
  }
}
const guide = {
  slug: 'api/dashboard', title: 'Dashboard actions in v1', icon: 'List',
  description: 'Find the API calls behind dashboard tasks and learn which steps need a signed-in owner.',
}
function upsert(list, value, index, same = (a, b) => a === b) {
  const pos = list.findIndex(existing => same(existing, value))
  if (pos < 0) list.splice(index ?? list.length, 0, value)
  else list[pos] = value
}
const sameSlug = (a, b) => a.slug === b.slug
upsert(mint.groups[0].pages, guide.slug, 2)
upsert(site.groups[0].items, guide, 2, sameSlug)
const code = value => String.fromCharCode(96) + String(value).replaceAll('|', ',') + String.fromCharCode(96)
const link = item => '[' + item.title + '](/' + item.slug + ')'
const all = []
for (const [path, methods] of Object.entries(api.paths)) {
  for (const [method, operation] of Object.entries(methods)) {
    const slug = new URL(operation.externalDocs.url).pathname.slice(1)
    assert.match(slug, /^api\/[a-z0-9-]+\/[a-z0-9-]+$/)
    assert(!endpointSlugs.has(slug), slug)
    endpointSlugs.add(slug)
    all.push({
      method: method.toUpperCase(), path: '/v1' + path, slug, permission: operation['x-required-permission'],
      title: operation.summary, operation,
    })
  }
}
const owners = all.filter(item => item.operation['x-owner-only'])
assert(owners.length && owners.some(item => item.path === '/v1/owner/stores'))
function typeLabel(schema) {
  const nullable = Array.isArray(schema.type) && schema.type.includes('null')
  const base = nullable ? schema.type[0] : schema.type
  const type = schema.const != null ? String(schema.const) :
    schema.enum ? schema.enum.filter(x => x !== null).map(x => x === '' ? '""' : x).join(', ') :
    schema.items ? typeLabel(schema.items) + '[]' :
    schema.format === 'uuid' ? 'UUID' : schema.format || base
  const bounds = schema.minimum != null ? ' [' + schema.minimum + ', ' + schema.maximum + ']' :
    schema.maxLength ? ' (≤ ' + schema.maxLength + ')' :
    schema.maxItems ? ' (' + (schema.minItems || 0) + '–' + schema.maxItems + ')' : ''
  return type + bounds + (nullable ? ', null' : '')
}
function parameters(operation) {
  const rows = []
  function add(name, where, schema, required, value) {
    const short = value === null || (value !== undefined && typeof value !== 'object' && String(value).length <= 80)
    const hint = schema.writeOnly ? code('writeOnly') : short ? code(JSON.stringify(value)) : '—'
    rows.push([code(name), where, code(typeLabel(schema)), required ? 'yes' : 'no', hint])
    const child = schema.items ?? schema
    const sample = schema.items ? value?.[0] : value
    for (const [field, shape] of Object.entries(child.properties ?? {}))
      add(name + (schema.items ? '[].' : '.') + field, where, shape, child.required?.includes(field), sample?.[field])
  }
  for (const p of operation.parameters) add(p.name, p.in, p.schema, p.required, p.example)
  const json = operation.requestBody?.content['application/json']
  for (const [field, schema] of Object.entries(json?.schema.properties ?? {}))
    add(field, 'body', schema, json.schema.required?.includes(field), json.example[field])
  if (!rows.length) return []
  return ['', '| Name | In | Type | Required | Example |', '| --- | --- | --- | --- | --- |',
    ...rows.map(row => '| ' + row.join(' | ') + ' |')]
}
const keyHelp = 'Only the current store owner can grant this permission. Full access, OAuth and MCP exclude it.'
const scopes = new Map()
for (const entry of owners) {
  const { operation: op, method, path, title, slug, permission } = entry
  assert(op['x-store-operation'] && !op['x-mcp-tool'] && permission)
  const { folder, peers } = areas.get(slug.split('/')[1])
  upsert(folder.items, { slug, title, method }, null, sameSlug)
  upsert(peers.pages, slug)
  const icon = folder.icon.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase().replace(/^integrations$/, 'blocks')
  const file = slug + '.mdx'
  const firstLine = code(method + ' ' + path)
  const original = existsSync(file) ? read(file) : ''
  assert(!original || original.includes(firstLine), 'Review conflicting page ' + file)
  const examples = original.match(/(?:<Accordion [^>]+>\n  <div id="paysum-preview-editor" \/>\n<\/Accordion>\n\n)?<RequestExample>[\s\S]*?<\/ResponseExample>/)?.[0]
  const lines = [
    '---', 'title: ' + JSON.stringify(title), 'description: ' + JSON.stringify(op.description),
    'icon: ' + JSON.stringify(icon), '---', '', firstLine, '',
    ...(examples ? [examples, ''] : []),
    'Requires ' + code(permission) + '. ' + keyHelp, '',
    '[Rate limits](/api/rate-limits) · ' + code(op['x-rate-limit'].match(/\d+/)[0]) + ' / ' + code('1h') +
      (op['x-additional-hourly-limit'] ? ' · ' + code(op['x-additional-hourly-limit']) + ' / ' + code('1h') : ''),
  ]
  if (op.requestBody?.content['multipart/form-data']) {
    lines.push('', 'Upload a single file as multipart form data or use the JSON example.', '',
      '~~~bash', 'curl --fail-with-body "https://api.paysum.io' + path + '" ' + String.fromCharCode(92),
      '  -H "Authorization: Bearer $PAYSUM_API_KEY" -F "file=@cover.png"', '~~~')
  }
  if (JSON.stringify(op.requestBody ?? {}).includes('"writeOnly":true'))
    lines.push('', 'Use a secret from your server environment. Keep real credentials out of examples, logs and client code.')
  if (/expected_(updated|rotated)_at/.test(JSON.stringify([op.requestBody, op.parameters])))
    lines.push('', 'Read the latest version before editing. On a conflict, read it again and reconcile the change before retrying.')
  lines.push(...parameters(op))
  const parent = path.replace(/\/\{[^}]+\}$/, '')
  const related = all.filter(item => item !== entry && (item.path === path || item.path === parent ||
    (item.method === 'GET' && (path.startsWith(item.path + '/') ||
      permission.split(':')[0] === item.permission?.split(':')[0]))))
    .sort((a, b) => Number(b.method === 'GET') - Number(a.method === 'GET') || b.path.length - a.path.length)
  if (related.length) lines.push('', related.slice(0, 4).map(link).join(' · '))
  lines.push('', '[Dashboard actions in v1](/api/dashboard) · [Store API directory](/api/operations) · [Authentication](/authentication) · [Errors](/api/errors)', '')
  write(file, lines.join('\n'))
  if (!scopes.has(permission)) scopes.set(permission, [])
  scopes.get(permission).push(entry)
}
const begin = config.indexOf('      {\n        "tab": "API Reference"')
const end = config.indexOf('      {\n        "tab": "CLI"', begin)
assert(begin > 0 && end > begin)
const revised = config.slice(0, begin) + JSON.stringify(mint, null, 2).split('\n').map(line => '      ' + line).join('\n') + ',\n' + config.slice(end)
assert.deepEqual(JSON.parse(revised), docs)
write('docs.json', revised)
write(navigation, JSON.stringify(mirror, null, 2) + '\n')
const title = '## Owner permissions'
const grants = [title, '',
  'Create a key as the store owner and search for the exact permission. Grant it separately even if you selected Full access. OAuth and MCP cannot use these routes.',
  '', 'Permissions under Account-wide apply to the owner across stores. Keep the key on your server.',
  '', link(guide), '', '| Permission | Operations |', '| --- | --- |',
  ...[...scopes].sort(([a],[b]) => a.localeCompare(b)).map(([scope, links]) =>
    '| ' + code(scope) + ' | ' + links.map(link).join(' · ') + ' |'), '', ''
].join('\n')
for (const file of ['authentication.mdx', join(web, 'content/docs/authentication.mdx')]) {
  const previous = read(file)
  const end = previous.indexOf('## Key lifecycle')
  assert(end > 0)
  const before = previous.includes(title) ? previous.slice(0, previous.indexOf(title)) : previous.slice(0, end)
  write(file, before + (file === 'authentication.mdx' ? grants : grants.replaceAll('](/', '](https://docs.paysum.io/')) + previous.slice(end))
}
console.log(owners.length, 'owner operations and', scopes.size, 'explicit permissions')
