// Compile only pages present in the published navigation. The edge resolves text
// against the same catalogue as the browser. Code, IDs and URLs are never labels.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { unified } from 'unified'
import parse from 'remark-parse'
import mdx from 'remark-mdx'
import gfm from 'remark-gfm'

const root = path.resolve(import.meta.dirname, '..')
const parser = unified().use(parse).use(mdx).use(gfm)
const read = file => fs.readFileSync(file, 'utf8')
const output = process.argv[2]
assert(output, 'Pass the directory containing the public Docs language files')
const available = fs.readdirSync(output).filter(file => /^[a-z-]+\.json$/.test(file) && file !== 'articles.json' && file !== 'markdown.json')
assert(available.length, 'No language catalogues found')
const keys = new Set(Object.keys(JSON.parse(read(path.join(output, available[0])))))
const routes = new Set()
function extractRoutes(node) {
  if (!node || typeof node !== 'object') return
  for (const page of node.pages ?? []) {
    if (typeof page !== 'string') continue
    assert.match(page, /^[a-z0-9-]+(?:\/[a-z0-9-]+)*$/)
    routes.add(page)
  }
  for (const child of Object.values(node)) extractRoutes(child)
}
extractRoutes(JSON.parse(read(path.join(root, 'docs.json'))).navigation)
assert(routes.has('index'))
const missing = new Set()
const normalize = text => text.replace(/[\s\u200b]+/gu, ' ').trim()

function phrase(raw) {
  const key = normalize(raw)
  if (!key || !/\p{L}/u.test(key)) return key
  if (keys.has(key)) return key
  const smart = key.replace(/'/g, '’').replace(/"([^"]+)"/g, '“$1”').replace(/\.\.\./g, '…')
  if (keys.has(smart)) return smart
  missing.add(key)
  return key
}

function article(file) {
  const source = read(file)
  const front = /^---\n([\s\S]*?)\n---\n/.exec(source)
  assert(front, 'Missing frontmatter in ' + file)
  const field = name => phrase(JSON.parse(front[1].match(new RegExp('^' + name + ': (.*)$', 'm'))[1]))
  const title = field('title')
  const description = field('description')
  const body = []
  function emit(value) {
    if (!value) return
    if (typeof value === 'string' && typeof body.at(-1) === 'string') body[body.length - 1] += value
    else body.push(value)
  }
  function text(value) {
    if (!value) return
    const key = phrase(value)
    if (/^\s/u.test(value)) emit(' ')
    if (key) emit(/\p{L}/u.test(key) ? { text: key } : key)
    if (key && /\s$/u.test(value)) emit(' ')
  }
  function newline(count = 2) {
    if (!body.length) return
    const last = body.at(-1)
    if (typeof last === 'string') body[body.length - 1] = last.trimEnd()
    emit('\n'.repeat(count))
  }
  function link(href, render, image = false) {
    if (!href) return render()
    const url = new URL(href, 'https://docs.paysum.io')
    assert(['https:', 'http:', 'mailto:'].includes(url.protocol), 'Unexpected link in ' + file)
    emit(image ? '![' : '[')
    render()
    emit('](')
    if (image && url.origin === 'https://docs.paysum.io' &&
        /^\/images\/(?:dashboard|guides)\/[a-z0-9./-]+\.webp$/.test(url.pathname)) {
      emit({ image: url.pathname })
    } else if (!image && url.origin === 'https://docs.paysum.io' &&
        (url.pathname === '/' || routes.has(url.pathname.slice(1)))) {
      emit({ route: url.pathname + url.search + url.hash })
    } else {
      emit(url.href.replaceAll('(', '%28').replaceAll(')', '%29'))
    }
    emit(')')
  }
  function inlineCode(value) {
    const fence = '`'.repeat(Math.max(0, ...[...value.matchAll(/`+/g)].map(m => m[0].length)) + 1)
    const pad = /^`|`$/.test(value) ? ' ' : ''
    emit(fence + pad + value + pad + fence)
  }
  function table(rows) {
    newline()
    rows.forEach((row, i) => {
      emit('|')
      const cells = row.type === 'tableRow' ? row.children : row.children
        .flatMap(cell => cell.type === 'paragraph' ? cell.children : [cell])
        .filter(cell => cell.name === 'td' || cell.name === 'th')
      assert(cells.length, 'Empty row in ' + file)
      for (const cell of cells) {
        emit(' ')
        children(cell, true)
        emit(' |')
      }
      emit('\n')
      if (!i) emit('|' + ' --- |'.repeat(cells.length) + '\n')
    })
    newline()
  }
  function children(node, inline = false) {
    node.children.forEach((entry, index) => visit(entry, inline, index))
  }
  function visit(node, inline, index) {
    switch (node.type) {
      case 'root': return children(node)
      case 'text': return text(node.value)
      case 'paragraph':
        children(node, true)
        if (!inline) newline()
        return
      case 'strong':
        emit('**')
        children(node, true)
        return emit('**')
      case 'link': return link(node.url, () => children(node, true))
      case 'image': return link(node.url, () => text(node.alt), true)
      case 'inlineCode': return inlineCode(node.value)
      case 'code': {
        const fence = node.value.includes('```') ? '````' : '```'
        newline()
        emit(fence + (node.lang ?? '') + (node.meta ? ' ' + node.meta : '') + '\n' + node.value + '\n' + fence)
        return newline()
      }
      case 'heading':
        newline()
        emit('#'.repeat(node.depth) + ' ')
        children(node, true)
        return newline()
      case 'list':
        newline()
        for (const [i, entry] of node.children.entries()) {
          emit(node.ordered ? (i + (node.start ?? 1)) + '. ' : '- ')
          children(entry, true)
          newline(1)
        }
        return newline()
      case 'table': return table(node.children)
      case 'mdxJsxFlowElement':
      case 'mdxJsxTextElement': break
      default: throw new Error('Unsupported node ' + node.type + ' in ' + file)
    }
    const attrs = Object.fromEntries(node.attributes.map(attr => [attr.name, attr.value]))
    switch (node.name) {
      case 'Icon': return
      case 'img':
        if (attrs.className?.includes('hidden dark:block')) return
        link(attrs.src, () => text(attrs.alt), true)
        if (!inline) newline()
        return
      case 'a': return link(attrs.href, () => children(node, true))
      case 'code': return inlineCode(node.children.map(child => child.value).join(''))
      case 'table': return table(node.children.flatMap(group => group.children))
      case 'strong': return visit({ ...node, type: 'strong' }, inline)
      case 'ul':
      case 'ol': {
        const items = node.children.flatMap(n => n.type === 'paragraph' ? n.children : [n]).filter(n => n.name === 'li')
        assert(items.length, 'Empty list in ' + file)
        return visit({ type: 'list', ordered: node.name === 'ol', children: items }, inline)
      }
      case 'p': return visit({ ...node, type: 'paragraph' }, inline)
      case 'Frame':
        children(node)
        text(attrs.caption)
        return newline()
      case 'Card':
      case 'Step':
      case 'Accordion':
      case 'Tab':
        // Only the interactive editor is browser-only. Keep its actual examples.
        if (node.name === 'Accordion' && node.children.some(child => child.name === 'div' &&
          child.attributes.some(attr => attr.name === 'id' && attr.value === 'paysum-preview-editor'))) return
        newline()
        emit('### ' + (node.name === 'Step' ? (index + 1) + '. ' : ''))
        link(attrs.href, () => text(attrs.title))
        newline()
        children(node)
        return newline()
      case 'Note':
      case 'Warning':
      case 'Tip':
        newline()
        if (attrs.title) {
          emit('**')
          text(attrs.title)
          emit('**')
          newline()
        }
        children(node)
        return newline()
      case 'CardGroup':
      case 'AccordionGroup':
      case 'Steps':
      case 'Tabs':
      case 'RequestExample':
      case 'ResponseExample':
      case 'CodeGroup': return children(node)
      default: throw new Error('Unsupported tag ' + node.name + ' in ' + file)
    }
  }
  visit(parser.parse(source.slice(front[0].length)))
  return { title, description, body }
}

const pages = Object.fromEntries([...routes].map(page => [
  page === 'index' ? '/' : '/' + page, article(path.join(root, page + '.mdx')),
]))
if (missing.size) {
  console.error(JSON.stringify([...missing], null, 2))
  process.exitCode = 1
} else {
  const search = Object.entries(pages).map(([route, page]) => {
    const sections = page.body.filter(item => item.text).map(item => item.text)
    return [route, page.title, [...new Set([page.description, ...sections])]]
  })
  fs.writeFileSync(path.join(output, 'articles.json'), JSON.stringify(search, null, 2) + '\n')
  const rows = Object.entries(pages).map(([route, page]) => '  ' + JSON.stringify(route) + ': ' + JSON.stringify(page))
  fs.writeFileSync(path.join(output, 'markdown.json'), '{\n' + rows.join(',\n') + '\n}\n')
  console.log('Prepared ' + routes.size + ' published Docs pages for localized Markdown')
}
