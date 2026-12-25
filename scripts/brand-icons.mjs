import { readFile, readdir, writeFile } from 'node:fs/promises'
import sharp from 'sharp'

// Give every logo a local fallback in the first render, even when the image host is slow.
const seen = new Map()
const rules = []
for (const file of (await readdir('.', { recursive: true })).sort()) {
  if (!file.endsWith('.mdx') || file.startsWith('node_modules/')) continue
  const content = await readFile(file, 'utf8')
  for (const match of content.matchAll(/(?:icon: |icon=|<Icon src=)"(?:https:\/\/(?:docs\.)?paysum\.io)?\/(images\/(?:brands|sidebar|lunicons)|docs-icons\/sidebar)\/([\w./-]+\.(?:png|svg|webp))"/g)) {
    const [, directory, name] = match
    const path = '/' + directory + '/' + name
    if (seen.has(path)) continue
    const source = path.slice(1).replace(/^docs-icons\//, 'images/')
    if (directory === 'images/lunicons') {
      const svg = (await readFile(source)).toString('base64')
      rules.push(`img[src*="${path}"] { content:url("data:image/svg+xml;base64,${svg}"); }`)
      seen.set(path, null)
      continue
    }
    const data = await sharp(source, { density: 160 }).resize(28, 28, { fit:'contain', background:'#0000' })
      .webp({quality:81, effort:6}).toBuffer()
    seen.set(path, data.toString('base64'))
  }
}
for (const [path, data] of [...seen].sort()) {
  if (!data) continue
  rules.push(`img[src*="${path}"] { content:url("data:image/webp;base64,${data}"); }`)
}
await writeFile('brand-icons.css', rules.join('\n')+'\n')
console.log('Bundled', seen.size, 'brand icons')
