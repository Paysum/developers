// npm run build:previews -- /path/to/verified/openapi.json
import { readFile, readdir } from 'node:fs/promises'
import { build } from 'esbuild'
import assert from 'node:assert/strict'

const spec = JSON.parse(await readFile(process.argv[2], 'utf8'))
const routes = {}
const operations = {}
const example = media => media?.content?.['application/json']?.example
for (const [path, methods] of Object.entries(spec.paths)) {
  for (const [verb, operation] of Object.entries(methods)) {
    const method = verb.toUpperCase()
    const sample = {}
    for (const p of operation.parameters || []) {
      if (!['query','path'].includes(p.in)) continue
      sample[p.in] ??= {}
      sample[p.in][p.name] = p.example ?? ({limit:10,offset:0,active:true,content:true,
        email:'alex@example.com',status:'completed',session_id:'cs_example',path:'assets/locales/fr.json',
        category:'software',search:'sample',min_balance:10,created_after:'2026-01-01',created_before:'2026-02-01',
        updated_after:'2026-01-01',created_at:'2026-01-01',updated_at:'2026-01-01'}[p.name] ?? p.name.replace(/_id$/, '_123'))
    }
    const body = example(operation.requestBody)
    if (body) sample.body = body
    if (path.endsWith('/theme/port')) sample.body = {archive_base64:'YOUR_BASE64_ZIP'}
    if (method === 'PUT' && path.endsWith('/theme/files')) {
      sample.body = {files:[{path:'assets/locales/fr.json',content:JSON.stringify({storefront:{text:{Home:'Accueil'},pages:{'/':{title:'Ma boutique'}}}})}]}
    }
    const responses = Object.fromEntries(Object.entries(operation.responses).map(([code, value]) =>
      [code, example(value) ?? value.description]))
    operations[method + ' ' + path] = {method,path,auth:!!operation.security?.length,sample,responses}
  }
}
for (const file of await readdir('api',{recursive:true})) {
  if (!file.endsWith('.mdx')) continue
  const path = '/api/'+file.slice(0,-4)
  const md = await readFile('api/'+file,'utf8')
  const operation = md.match(/^`((?:GET|POST|DELETE|PUT|PATCH) [^\s`]+)`/m)?.[1] ||
    (path==='/api/theme/port' && 'POST /api/store-api/theme/port')
  if (!operation) {
    assert.ok(['/api/errors','/api/rate-limits'].includes(path),path)
    continue
  }
  assert.ok(operations[operation],operation)
  routes[path]=operation
}
const events = Object.fromEntries(Object.entries(spec.webhooks).map(([key,v])=>[key,example(v.post.requestBody)]))
await build({
  entryPoints:['scripts/request-preview.mjs'],bundle:true,minify:true,target:'es2021',
  outfile:'request-preview.js',define:{PREVIEW_DATA:JSON.stringify({routes,operations,events})},
})
console.log(Object.keys(operations).length,'operations,',Object.keys(routes).length,'reference pages,',Object.keys(events).length,'webhooks')
