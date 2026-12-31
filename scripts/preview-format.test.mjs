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

test('embed examples escape content and validate product and store identifiers', () => {
  const data = {store:'demo',product:'example',label:'<Offer> & more'}
  assert.ok(markup(data).includes('&lt;Offer&gt; &amp; more'))
  assert.ok(markup({...data,bundle:'bundle-1'}).includes('data-bundle="bundle-1"'))
  assert.throws(() => markup({...data,store:'invalid store'}))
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
    assert.match(requests,/```javascript JavaScript\nconst response = await fetch\(/,file)
    assert.equal(requests.includes('Authorization'),!file.startsWith('native-licensing/'),file)
    const responses = md.match(/<ResponseExample>([\s\S]+?)<\/ResponseExample>/)?.[1]
    assert.match(responses,/```json 2\d\d\n/,file)
    assert.match(responses,/```json 4\d\d\n/,file)
    for (const [,body] of responses.matchAll(/```json \d{3}\n([\s\S]*?)\n```/g)) {
      assert.equal(typeof JSON.parse(body),'object',file)
    }
  }
})

test('balance examples keep the operation key in a header on both clients', () => {
  for (const [action, key] of [['add','credit-12345'], ['deduct','debit-12345']]) {
    const path = '/v1/customer-balance/customers/'+action+'-balance'
    const op = {method:'POST', path, auth:true, sample:{body:{}}, operationKey:key}
    const input = {body:{email:'demo@example.invalid',amount:3}}
    const header = "-H 'Idempotency-Key: "+key+"'"
    const curl = request(op,input)
    assert.ok(curl.includes(header))
    assert.equal(curl.split(key).length,2)
    assert.equal(requestUrl(op,input),'https://api.paysum.io'+path)
    const page = new URL('../api/customer-balance/'+action+'-balance.mdx',import.meta.url)
    const md = readFileSync(page,'utf8')
    const examples = md.match(/<RequestExample>([\s\S]+?)<\/RequestExample>/)[1]
    assert.ok(examples.includes(header))
    assert.ok(examples.includes('"Idempotency-Key": "'+key+'"'))
    assert.equal(examples.split(key).length,3)
    assert.match(md,/"error": "idempotency_conflict"/)
    assert.match(md,/"error": "update_failed"/)
  }
})
