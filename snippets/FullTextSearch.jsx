export function FullTextSearch({ index }) {
  const [query, setQuery] = useState('')
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean).slice(0, 12)
  const results = terms.length ? index.flatMap(([href, title, body]) => {
    const text = body.toLowerCase()
    const heading = title.toLowerCase()
    if (!terms.every(term => heading.includes(term) || text.includes(term))) return []
    const hits = terms.map(term => text.indexOf(term)).filter(position => position >= 0)
    const start = hits.length ? Math.max(0, Math.min(...hits) - 48) : 0
    const excerpt = body.slice(start, start + 210)
    return [{ href, title, excerpt, start, truncated: start + 210 < body.length,
      score: terms.reduce((sum, term) => sum + (heading.includes(term) ? 4 : 1), 0) }]
  }).sort((a, b) => b.score - a.score).slice(0, 20) : []

  function highlight(text) {
    if (!terms.length) return text
    const escaped = terms.map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    return text.split(new RegExp('(' + escaped.join('|') + ')', 'gi')).map((part, i) =>
      i % 2 ? <mark key={i} style={{ background: '#2563eb30', color: 'inherit' }}>{part}</mark> : part
    )
  }

  return <section>
    <label htmlFor="paysum-docs-query">Search all published guides</label>
    <input id="paysum-docs-query" type="search" autoFocus value={query} onChange={event => setQuery(event.target.value)}
      placeholder="Search for a feature, error, or phrase"
      className="mt-2 mb-4 w-full rounded-lg border border-gray-300 bg-transparent px-3 py-2 dark:border-gray-600" />
    <div role="status">{terms.length > 0 && !results.length ? 'No matching documentation.' : ''}</div>
    <div className="grid gap-3">
      {results.map(({ href, title, excerpt, start, truncated }) => <a key={href} href={href}
        className="block rounded-lg border border-gray-200 p-3 dark:border-gray-700">
        <strong>{highlight(title)}</strong>
        <span className="mt-1 block text-sm">{start ? '…' : ''}{highlight(excerpt)}{truncated ? '…' : ''}</span>
      </a>)}
    </div>
  </section>
}
