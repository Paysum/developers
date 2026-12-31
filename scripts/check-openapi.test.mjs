import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkOpenApi, fullOpenApi, storeExchangeCheck, storeResultCheck } from './check-openapi.mjs'

const operation = 'replace_group_products'
const path = '/groups/{group_id}/products'
const links = {
  type: 'object', additionalProperties: false, required: ['product_ids'],
  properties: { product_ids: { type: 'array', uniqueItems: true, items: { type: 'string', format: 'uuid' } } },
}
const media = (schema, example) => ({ content: { 'application/json': { schema, ...(example && { example }) } } })
function document(reference = false) {
  const part = media(links, reference && { product_ids: [] })
  return {
    openapi: '3.1.0',
    info: { title: 'Local test', version: '1' },
    servers: [{ url: 'https://api.paysum.io/v1' }],
    tags: [{ name: 'Groups' }],
    paths: {
      [path]: { put: {
        operationId: operation,
        tags: ['Groups'],
        ...(reference && { 'x-mcp-tool': operation }),
        parameters: [{ name: 'group_id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: { required: true, ...structuredClone(part) },
        responses: {
          200: { description: 'OK', ...part },
          400: { $ref: '#/components/responses/Error' },
        },
      } },
    },
    components: { responses: { Error: { description: 'Invalid', ...media({ type: 'object', required: ['error'] }) } } },
  }
}

test('the public examples must also match the Store API contract', async () => {
  const api = document(), reference = document(true)
  assert.deepEqual(await checkOpenApi(api, reference), { published: 2, compared: 2, shared: 1 })
  assert.ok(api.paths[path].put.responses[400].$ref)
  const response = reference.paths[path].put.responses[200].content['application/json']
  response.example = { product_ids: ['wrong'] }
  await assert.rejects(checkOpenApi(api, reference), /PUT .* 200 .*uuid/)
  response.schema = { type: 'object' }
  await assert.rejects(checkOpenApi(api, reference), /replace_group_products 200 .*uuid/)
})

test('gateway checks distinguish a rejected request from an undocumented response', async () => {
  const check = await storeExchangeCheck(document())
  const endpoint = '/groups/123/products'
  const valid = { product_ids: [] }
  check('PUT', endpoint, 200, valid, valid)
  check('PUT', endpoint, 400, {}, { error: 'invalid' })
  assert.throws(() => check('PUT', endpoint, 200, {}, valid), /request .*product_ids/)
  assert.throws(() => check('PUT', endpoint, 200, valid, {}), /200 .*product_ids/)
  assert.throws(() => check('PUT', endpoint, 400, {}, {}), /400 .*error/)
  assert.throws(() => check('PUT', endpoint, 201, valid, valid), /201 needs a JSON schema/)
  assert.throws(() => check('PATCH', endpoint, 200, valid, valid), /Undocumented/)
})

test('seller results must match the one documented success schema for their operation', async () => {
  const api = document()
  const check = await storeResultCheck(api)
  check(operation, { product_ids: [] })
  assert.throws(() => check('other', { product_ids: [] }), /Undocumented operation/)
  assert.throws(() => check(operation, { product_ids: ['wrong'] }), /result .*uuid/)
  assert.throws(() => check(operation, { product_ids: [], store_id: 'other' }), /additional properties/)
  api.paths[path].put.responses[201] = api.paths[path].put.responses[200]
  await assert.rejects(storeResultCheck(api), /single success response/)
})

test('one client import retains API constraints, published IDs, examples and standalone operations', async () => {
  const api = document(), reference = document(true)
  reference.paths[path].put.operationId = 'api_groups_replace_group_products'
  reference.components = { securitySchemes: {} }
  delete reference.paths[path].put.responses[400]
  const read = (operationId, tag) => ({
    get: { operationId, tags: [tag], responses: { 200: { description: 'OK' } } },
  })
  api.paths['/more'] = read('list_more', 'more')
  reference.paths['/other'] = read('other', 'Groups')
  reference.paths[path].put.requestBody.content['application/json'].schema = { type: 'object' }
  const doc = await fullOpenApi(api, reference)
  assert.equal(Object.keys(doc.paths).length, 3)
  const fields = doc.paths[path].put
  assert.equal(fields.operationId, 'api_groups_replace_group_products')
  assert.equal(fields['x-mcp-tool'], operation)
  assert.deepEqual(fields.requestBody.content['application/json'].schema, links)
  assert.deepEqual(fields.responses[200].content['application/json'].example, { product_ids: [] })
  assert.ok(fields.responses[400].$ref)
  assert.equal(doc.paths['/more'].get['x-mcp-tool'], 'list_more')
  assert.equal(doc.paths['/other'].get['x-mcp-tool'], undefined)
  assert.equal(api.paths[path].put.operationId, operation)
  reference.paths['/other'].get.operationId = 'list_more'
  await assert.rejects(fullOpenApi(api, reference), /duplicate operation ID/)
})

test('owner grants keep their REST ID and never appear as an MCP tool', async () => {
  const api = document(), reference = document(true)
  for (const spec of [api, reference]) {
    const item = spec.paths[path].put
    delete item['x-mcp-tool']
    item['x-store-operation'] = operation
    item['x-owner-only'] = true
  }
  assert.equal((await checkOpenApi(api, reference)).shared, 1)
  const merged = (await fullOpenApi(api, reference)).paths[path].put
  assert.equal(merged['x-store-operation'], operation)
  assert.equal(merged['x-owner-only'], true)
  assert.equal(merged['x-mcp-tool'], undefined)
  reference.paths[path].put['x-mcp-tool'] = operation
  await assert.rejects(fullOpenApi(api, reference))
  await assert.rejects(checkOpenApi(api, reference))
})
