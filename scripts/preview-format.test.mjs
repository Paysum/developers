import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { markup, request, requestUrl } from './preview-format.mjs'

test('merchant input stays in a quoted cURL argument and never changes the origin', () => {
  const op = {method:'POST', path:'/v1/orders/{order_id}/events', auth:true, sample:{body:{}}}
  const input = {path:{order_id:'sample / &'}, query:{search:'a & b'}, body:{label:"Sam's order"}}
  assert.equal(requestUrl(op,input),'https://api.paysum.io/v1/orders/sample%20%2F%20%26/events?search=a+%26+b')
  const curl = request(op,input)
  assert.ok(curl.includes("Sam'\"'\"'s order"))
  assert.ok(curl.includes('Bearer YOUR_STORE_API_KEY'))
  assert.throws(() => request(op,{path:{order_id:'..'},body:{}}))
  assert.throws(() => request(op,{...input,body:null}))
})

test('the group creation editor only adds a user-supplied retry key', () => {
  const body = { name: 'New arrivals' }
  const sample = { headers: { 'Idempotency-Key': '' }, body }
  const op = { method: 'POST', path: '/v1/groups', auth: true, sample }
  assert.doesNotMatch(request(op, sample), /Idempotency-Key/)
  const withKey = value => ({ headers: { 'Idempotency-Key': value }, body })
  assert.match(request(op, withKey('groups.import-42')), /-H 'Idempotency-Key: groups.import-42'/)
  for (const bad of [false, null, 5, 'x'.repeat(129), 'two words', 'a\nb']) {
    assert.throws(() => request(op, withKey(bad)))
  }
  assert.throws(() => request(op, { headers: { Authorization: 'other' }, body }))
  assert.throws(() => request({ ...op, sample: { body } }, withKey('key')))
})

test('embed examples escape content and validate product and store identifiers', () => {
  const data = {store:'demo',product:'example',label:'<Offer> & more'}
  assert.ok(markup(data).includes('&lt;Offer&gt; &amp; more'))
  assert.ok(markup({...data,bundle:'bundle-1'}).includes('data-bundle="bundle-1"'))
  assert.throws(() => markup({...data,store:'invalid store'}))
})

test('group requests keep both UUIDs in the path and an empty replacement stays explicit', () => {
  const member = { method: 'PUT', path: '/v1/groups/{group_id}/products/{product_id}', auth: true, sample: {} }
  const group_id = 'c61e0dba-d006-4ca6-933c-11455e4677a4'
  const product_id = '448a2454-5f8e-4fc2-8e88-80bb8014a27e'
  assert.equal(requestUrl(member, { path: { group_id, product_id } }),
    'https://api.paysum.io/v1/groups/' + group_id + '/products/' + product_id)
  assert.throws(() => requestUrl(member, { path: { group_id } }))
  const body = { product_ids: [] }
  const replace = { ...member, path: '/v1/groups/{group_id}/products', sample: { body } }
  assert.match(request(replace, { path: { group_id }, body }), /"product_ids": \[\]/)
  assert.throws(() => request(replace, { path: { group_id } }))
})

test('every group mutation and lookup is discoverable in the Store API directory', () => {
  const root = new URL('../api/', import.meta.url)
  const directory = readFileSync(new URL('operations.mdx', root), 'utf8')
  const tools = readFileSync(new URL('../mcp/tools.mdx', root), 'utf8')
  const files = readdirSync(new URL('groups/', root)).filter(name => name.endsWith('.mdx'))
  assert.equal(files.length, 9)
  for (const [file, filter] of [['groups/list-groups.mdx', 'product_id='], ['products/list-products.mdx', 'group_id=']]) {
    const md = readFileSync(new URL(file, root), 'utf8')
    assert.ok(!md.split('</RequestExample>')[0].includes(filter), file)
  }
  for (const name of files) {
    const href = '/api/groups/' + name.slice(0, -4)
    const md = readFileSync(new URL('groups/' + name, root), 'utf8')
    const operation = md.match(/^`((?:GET|DELETE|PUT|POST|PATCH) \/v1\/groups[^`]*)`$/m)?.[1]
    assert.ok(operation, name)
    const permission = operation.startsWith('GET ') ? 'groups:read' : 'groups:write'
    assert.ok(directory.includes('[`' + operation + '`](' + href + ') | `' + permission + '`'), name)
    assert.ok(tools.includes('](' + href + ') | `' + permission + '`'), name)
  }
})

test('published endpoint pages have native copyable requests and JSON status examples', () => {
  const root = new URL('../', import.meta.url)
  const pages = JSON.stringify(JSON.parse(readFileSync(new URL('docs.json',root))).navigation)
  const files = readdirSync(new URL('api/',root),{recursive:true}).filter(file=>file.endsWith('.mdx') && file.includes('/'))
  assert.ok(files.includes('orders/create-order-event.mdx'))
  for (const file of files) {
    const md = readFileSync(new URL('api/'+file,root),'utf8')
    assert.ok(pages.includes('"api/'+file.slice(0,-4)+'"'),file)
    const requests = md.match(/<RequestExample>([\s\S]+?)<\/RequestExample>/)?.[1]
    assert.ok(requests.includes('https://api.paysum.io/v1/'),file)
    assert.ok(!requests.includes('/v1/v1/'),file)
    assert.match(requests,/```bash cURL\ncurl -X /,file)
    const adjustment = /^customer-balance\/(add|deduct)-balance\.mdx$/.test(file)
    const start = adjustment
      ? /```javascript JavaScript\nconst adjustmentId = process\.env\.PAYSUM_ADJUSTMENT_ID\nif \(!adjustmentId\) throw new Error\("Set PAYSUM_ADJUSTMENT_ID"\)\nconst response = await fetch\(/
      : /```javascript JavaScript\nconst response = await fetch\(/
    assert.match(requests,start,file)
    assert.match(requests,/```python Python\n[\s\S]*?response\.raise_for_status\(\)/,file)
    assert.doesNotMatch(requests, /json=json\.loads\(/,file)
    if (['categories/add-category-product.mdx','categories/remove-category-product.mdx'].includes(file))
      assert.match(md, /\[Rate limits\].*?`1000` \/ `1h`/,file)
    const catalog = file === 'products/public-catalog.mdx'
    const guest = catalog || file.startsWith('native-licensing/') ||
      ['checkout/public-session.mdx','checkout/session-status.mdx'].includes(file)
    assert.equal(requests.includes('Authorization'), !guest,file)
    assert.equal((requests.match(/PAYSUM_API_KEY/g) ?? []).length,guest ? 0 : 3,file)
    if (['store/deletion-code.mdx','store/delete-store.mdx'].includes(file)) assert.doesNotMatch(md,/paysum-preview-editor/)
    if (catalog) {
      assert.match(requests, /\/v1\/catalog\/demo-store\?include=groups/)
      assert.doesNotMatch(requests, /PAYSUM_API_KEY|license_key/)
    }
    const responses = md.match(/<ResponseExample>([\s\S]+?)<\/ResponseExample>/)?.[1]
    assert.match(responses,/```json 2\d\d\n/,file)
    assert.match(responses,/```json 4\d\d\n/,file)
    for (const [,body] of responses.matchAll(/```json \d{3}\n([\s\S]*?)\n```/g)) {
      assert.equal(typeof JSON.parse(body),'object',file)
    }
  }
})

test('balance examples keep the operation key in a header in each client', () => {
  for (const [action, key] of [['add','credit-12345'], ['deduct','debit-12345']]) {
    const path = '/v1/customer-balance/customers/'+action+'-balance'
    const op = {method:'POST', path, auth:true, sample:{headers:{'Idempotency-Key':''},body:{}}}
    const input = {headers:{'Idempotency-Key':key},body:{email:'demo@example.invalid',amount:3}}
    const header = "-H 'Idempotency-Key: "+key+"'"
    const curl = request(op,input)
    assert.ok(curl.includes(header))
    assert.equal(curl.split(key).length,2)
    assert.equal(requestUrl(op,input),'https://api.paysum.io'+path)
    const page = new URL('../api/customer-balance/'+action+'-balance.mdx',import.meta.url)
    const md = readFileSync(page,'utf8')
    const examples = md.match(/<RequestExample>([\s\S]+?)<\/RequestExample>/)[1]
    assert.ok(examples.includes('-H "Idempotency-Key: ${PAYSUM_ADJUSTMENT_ID:?Set PAYSUM_ADJUSTMENT_ID}"'))
    assert.ok(examples.includes('"Idempotency-Key": adjustmentId'))
    assert.ok(examples.includes('"Idempotency-Key": os.environ["PAYSUM_ADJUSTMENT_ID"]'))
    assert.equal(examples.split('Idempotency-Key').length,4)
    assert.ok(!examples.includes(key))
    assert.match(md,/"error": "idempotency_conflict"/)
    assert.match(md,/"error": "update_failed"/)
  }
})
