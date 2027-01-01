import assert from 'node:assert/strict'
import SwaggerParser from '@apidevtools/swagger-parser'
import Ajv from 'ajv/dist/2020.js'
import addFormats from 'ajv-formats'

const json = part => part?.content?.['application/json']
const validateDocument = doc => SwaggerParser.validate(structuredClone(doc), { resolve: { external: false } })
function validator() {
  const ajv = new Ajv({ strict: false, allErrors: true })
  addFormats(ajv)
  return ajv
}

// Produce a single import for REST clients. Keep existing public operation
// IDs and examples. Use the registry's request and success schemas on shared
// routes, including constraints that a single example cannot describe.
export async function fullOpenApi(store, reference) {
  const api = structuredClone(store)
  const doc = structuredClone(reference)
  assert.deepEqual(api.servers, doc.servers)
  doc.components = { ...api.components, ...doc.components }
  const tags = new Map(doc.tags.map(tag => [tag.name.toLowerCase(), tag]))
  const ids = new Set()
  for (const [path, methods] of Object.entries(api.paths)) {
    const target = doc.paths[path] ??= {}
    for (const [method, operation] of Object.entries(methods)) {
      const page = target[method]
      const field = operation['x-owner-only'] ? 'x-store-operation' : 'x-mcp-tool'
      const other = operation['x-owner-only'] ? 'x-mcp-tool' : 'x-store-operation'
      assert.equal(operation[other], undefined)
      if (operation[field]) assert.equal(operation[field], operation.operationId)
      operation[field] = operation.operationId
      if (page) {
        assert.equal(page[field], operation.operationId)
        assert.equal(page[other], undefined)
        assert.equal(page['x-owner-only'], operation['x-owner-only'])
        for (const field of ['operationId', 'tags', 'summary', 'description', 'externalDocs'])
          if (page[field] !== undefined) operation[field] = page[field]
        if (page.parameters) {
          for (const field of operation.parameters ?? []) {
            const guide = page.parameters.find(p => p.name === field.name && p.in === field.in)
            if (guide?.description) field.description = guide.description
          }
        }
        const request = json(page.requestBody)
        if (request?.example !== undefined) json(operation.requestBody).example = request.example
        for (const [code, response] of Object.entries(page.responses)) {
          if (code.startsWith('2')) json(operation.responses[code]).example = json(response).example
          else operation.responses[code] = response
        }
      } else {
        operation.tags = operation.tags.map(name => {
          if (!tags.has(name)) tags.set(name, { name: name[0].toUpperCase() + name.slice(1) })
          return tags.get(name).name
        })
      }
      target[method] = operation
    }
  }
  doc.tags = [...tags.values()]
  for (const methods of Object.values(doc.paths)) {
    for (const { operationId } of Object.values(methods)) {
      assert.ok(operationId && !ids.has(operationId), 'Missing or duplicate operation ID ' + operationId)
      ids.add(operationId)
    }
  }
  await validateDocument(doc)
  return doc
}

function jsonCheck() {
  const ajv = validator()
  return (part, value, label) => {
    const schema = json(part)?.schema
    assert.ok(schema, label + ' needs a JSON schema')
    if (!ajv.validate(schema, value)) assert.fail(label + ' — ' + ajv.errorsText())
  }
}

// The seller fixture exercises the same handlers through MCP. Compare their
// successful structured results by stable tool ID, without inventing HTTP input.
export async function storeResultCheck(document) {
  const { paths } = await validateDocument(document)
  const check = jsonCheck()
  const results = new Map()
  for (const { operationId, responses } of Object.values(paths).flatMap(Object.values)) {
    assert.ok(operationId && !results.has(operationId), 'Missing or duplicate operation ID ' + operationId)
    const success = Object.keys(responses).filter(code => /^2\d\d$/.test(code))
    assert.equal(success.length, 1, operationId + ' needs a single success response')
    results.set(operationId, responses[success[0]])
  }
  return (operationId, result) => {
    assert.ok(results.has(operationId), 'Undocumented operation ' + operationId)
    check(results.get(operationId), result, operationId + ' result')
  }
}

// The API's local PostgREST test passes the document served by its own
// gateway. Keep the validator and its dependencies out of the API runtime.
export async function storeExchangeCheck(document) {
  const { paths } = await validateDocument(document)
  const check = jsonCheck()
  const templates = Object.entries(paths).map(([path, methods]) => ({ parts: path.split('/'), methods }))
  return (method, path, status, body, result) => {
    const parts = path.split('/')
    const route = paths[path] ?? templates.find(template => template.parts.length === parts.length &&
      template.parts.every((part, i) => part.startsWith('{') ? !!parts[i] : part === parts[i]))?.methods
    const op = route?.[method.toLowerCase()]
    assert.ok(op, 'Undocumented ' + method + ' ' + path)
    if (status < 400 && (body !== undefined || op.requestBody?.required))
      check(op.requestBody, body, op.operationId + ' request')
    check(op.responses[status], result, op.operationId + ' ' + status)
  }
}

// Work on copies. Dereferencing the document in place would change the
// directory generator's inputs. A release must have no network dependencies.
export async function checkOpenApi(store, reference) {
  const ajv = validator()
  let examples = 0
  let shared = 0
  function check(name, part, sample = part?.example) {
    if (!part && sample === undefined) return
    assert.ok(part?.schema, name + ' needs a JSON schema')
    const validate = ajv.compile(part.schema)
    if (sample === undefined) return
    if (!validate(sample)) assert.fail(name + ' — ' + ajv.errorsText(validate.errors))
    examples++
  }
  const validate = async doc => {
    const spec = await validateDocument(doc)
    for (const [path, methods] of Object.entries(spec.paths)) {
      for (const [method, entry] of Object.entries(methods)) {
        const label = method.toUpperCase() + ' ' + path
        for (const field of entry.parameters ?? []) check(label + ' ' + field.name, field)
        check(label + ' request', json(entry.requestBody))
        for (const [code, response] of Object.entries(entry.responses))
          check(label + ' ' + code, json(response))
      }
    }
    for (const [event, item] of Object.entries(spec.webhooks ?? {}))
      check(event, json(item.post.requestBody))
    return spec
  }
  const api = await validate(store)
  const pages = await validate(reference)
  const published = examples
  for (const [path, methods] of Object.entries(pages.paths)) {
    for (const [method, page] of Object.entries(methods)) {
      const name = page['x-mcp-tool'] ?? page['x-store-operation']
      if (!name) continue
      const operation = api.paths[path]?.[method]
      assert.equal(operation?.operationId, name)
      assert.equal(page['x-owner-only'], operation['x-owner-only'], name)
      assert.equal(page['x-owner-only'] ? page['x-mcp-tool'] : page['x-store-operation'], undefined, name)
      const body = json(page.requestBody)?.example
      if (body !== undefined) check(name + ' request', json(operation.requestBody), body)
      for (const [status, response] of Object.entries(page.responses)) {
        if (!status.startsWith('2')) continue
        const example = json(response)?.example
        assert.notEqual(example, undefined, name + ' needs a success example')
        check(name + ' ' + status, json(operation.responses[status]), example)
      }
      shared++
    }
  }
  return { published, shared, compared: examples - published }
}
