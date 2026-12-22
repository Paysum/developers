import { readFile, readdir, writeFile } from 'node:fs/promises'
import sharp from 'sharp'

// Mintlify places custom CSS in the HTML. Keep small logos available at first paint.
const seen = new Map()
const rules = []
for (const file of (await readdir('.', { recursive: true })).sort()) {
  if (!file.endsWith('.mdx') || file.startsWith('node_modules/')) continue
  const content = await readFile(file, 'utf8')
  for (const match of content.matchAll(/(?:icon: |icon=|<Icon src=)"(?:https:\/\/(?:docs\.)?paysum\.io)?\/(images\/(?:brands|sidebar)|docs-icons\/sidebar)\/([\w./-]+\.(?:png|svg|webp))"/g)) {
    const [, directory, name] = match
    const path = '/' + directory + '/' + name
    if (seen.has(path)) continue
    const source = path.slice(1).replace(/^docs-icons\//, 'images/')
    const data = await sharp(source, { density: 160 }).resize(36, 36, { fit:'contain', background:'#0000' })
      .webp({quality:86}).toBuffer()
    seen.set(path, data.toString('base64'))
  }
}
for (const [path, data] of [...seen].sort()) {
  rules.push(`img[src$="${path}"] { content:url("data:image/webp;base64,${data}"); }`)
}
await writeFile('brand-icons.css', rules.join('\n')+'\n')
console.log('Bundled', seen.size, 'brand icons')
