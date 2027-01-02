import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync, readdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { markup, request, requestUrl } from './preview-format.mjs'
import { sampleLines, sampleReplacement } from './sample-lines.mjs'

test('sample addresses come only from the matching published code line or table cell', () => {
  const buyer = readFileSync(new URL('../api/customers/search-buyers.mdx',import.meta.url),'utf8')
  const lines = sampleLines(buyer)
  const token = '[email\u00a0protected]'
  assert.deepEqual(sampleReplacement('    "email": "'+token+'",',lines), {token,value:'buyer@example.com'})
  assert.equal(sampleReplacement('"email": "buyer@example.com",',lines), undefined)
  assert.equal(sampleReplacement('"note": "'+token+'",',lines), undefined)
  assert.equal(sampleReplacement(token,['a@example.org','b@example.org']), undefined)
  assert.equal(sampleReplacement(token,['user@example.org.invalid']), undefined)
  assert.equal(sampleReplacement(token,['owner@invalid.test']), undefined)
  assert.deepEqual(sampleLines('Text buyer@example.com\n| email | `test@example.org` |\n'), ['test@example.org'])
})

test('import examples preserve the escaped CSV newline if a placeholder consumes its n', () => {
  const md = readFileSync(new URL('../api/marketing/import-marketing-contacts.mdx',import.meta.url),'utf8')
  const lines = sampleLines(md)
  for (const source of ['"text": "email,name\\nbuyer@example.com,Alex"','"email,name\\nbuyer@example.com,Alex"']) {
    for (const original of ['nbuyer@example.com', 'buyer@example.com']) {
      const displayed = source.replace(original,'[email protected]')
      const match = sampleReplacement(displayed,lines)
      assert.equal(displayed.replace(match.token, match.value), source)
    }
  }
})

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

test('a zero-based stock index is preserved in the example URL', () => {
  const operation = { path: '/v1/products/{id}/stock-items/{index}' }
  const link = index => requestUrl(operation, { path: { id: 'test', index } })
  assert.equal(link(0), 'https://api.paysum.io/v1/products/test/stock-items/0')
  for (const invalid of [-1, 0.1, null, {}, ['0']]) assert.throws(() => link(invalid))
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
  assert.ok(markup(data).includes('/embed.js?v=3.3.0" defer'))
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
    if (/^customer-balance\/(add|deduct)-balance\.mdx$/.test(file)) {
      assert.match(requests,/```javascript JavaScript\nconst operationId = process\.env\.PAYSUM_IDEMPOTENCY_KEY/,file)
      assert.ok(requests.includes('if (!operationId') && requests.includes('const response = await fetch('),file)
      assert.equal(requests.match(/Idempotency-Key/g)?.length,3,file)
      assert.ok(requests.includes('"Idempotency-Key": operationId'),file)
      assert.ok(requests.includes('"Idempotency-Key": operation_id'),file)
      assert.ok(requests.includes('operation_id = os.environ["PAYSUM_IDEMPOTENCY_KEY"]'),file)
      assert.ok(requests.includes('--fail-with-body') && requests.includes('if (!response.ok)'),file)
      assert.ok(requests.includes('${PAYSUM_IDEMPOTENCY_KEY:?'),file)
      assert.match(md,/\| `Idempotency-Key` \| header \| string \| yes \|/,file)
      assert.match(md,/"error": "idempotency_conflict"/,file)
    } else {
      assert.match(requests,/```javascript JavaScript\nconst response = await fetch\(/,file)
      assert.doesNotMatch(requests,/PAYSUM_IDEMPOTENCY_KEY/,file)
    }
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

test('editing a balance example keeps the saved header outside the request body', () => {
  for (const action of ['add-balance','deduct-balance']) {
    const op = {method:'POST',path:'/v1/customer-balance/customers/'+action,auth:true,
      sample:{body:{}},requiresIdempotencyKey:true}
    const input = {body:{email:'example@example.test',amount:3}}
    const original = request(op,input)
    input.body.amount = 7
    const changed = request(op,input)
    assert.equal(original.split('--data')[0],changed.split('--data')[0])
    assert.equal(changed.match(/Idempotency-Key/g)?.length,1)
    assert.ok(changed.includes('${PAYSUM_IDEMPOTENCY_KEY:?'))
    assert.ok(changed.includes('Bearer $PAYSUM_API_KEY'))
    assert.doesNotMatch(changed.split('--data')[1],/Idempotency/)
  }
  assert.doesNotMatch(request({method:'GET',path:'/v1/customer-balance/customers',sample:{}},{}),/Idempotency/)
})

test('stale balance specifications stop regeneration before any publication file is written', t => {
  const temp = mkdtempSync(join(tmpdir(),'preview-contract-'))
  t.after(() => rmSync(temp,{recursive:true,force:true}))
  const script = fileURLToPath(new URL('./build-previews.mjs',import.meta.url))
  const spec = join(temp,'contract.json')
  for (const [action,parameters] of [
    ['add-balance',[]],
    ['deduct-balance',[{name:'Idempotency-Key',in:'header',required:false}]],
  ]) {
    const path = '/customer-balance/customers/'+action
    writeFileSync(spec,JSON.stringify({servers:[{url:'https://api.paysum.io/v1'}],paths:{
      [path]:{post:{parameters,responses:{}}},
    }}))
    const result = spawnSync(process.execPath,[script,spec],{cwd:temp,encoding:'utf8',timeout:10000})
    assert.equal(result.status,1)
    assert.match(result.stderr,/requires Idempotency-Key in the input specification/)
    assert.deepEqual(readdirSync(temp),['contract.json'])
  }
})
