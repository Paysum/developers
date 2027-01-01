// Only use fictional values already in the published code and parameter tables.
// In-app navigation can leave a placeholder in a snippet and in the copied text.
const fictional = /[a-zA-Z0-9._+-]+@example\.(?:com|org|net)\b/
export function sampleLines(markdown) {
  const lines = new Set()
  let fenced = false
  for (const raw of markdown.split('\n')) {
    if (raw.startsWith('```')) { fenced = !fenced; continue }
    if (!fictional.test(raw)) continue
    if (fenced) lines.add(raw.trim())
    else if (raw.startsWith('|')) {
      for (const [,value] of raw.matchAll(/`([^`]+)`/g)) {
        if (fictional.test(value)) lines.add(value)
      }
    }
  }
  return [...lines]
}

export function sampleReplacement(text, lines) {
  const line = text.trim()
  const token = /\[email[ \u00a0]protected\]/.exec(line)
  if (!token) return
  const before = line.slice(0, token.index)
  const after = line.slice(token.index + token[0].length)
  let value
  for (const original of lines) {
    if (!original.startsWith(before) || !original.endsWith(after)) continue
    const part = original.slice(before.length, original.length - after.length)
    if (fictional.exec(part)?.[0] !== part) continue
    if (value && value !== part) return
    value = part
  }
  if (value) return { token: token[0], value }
}
