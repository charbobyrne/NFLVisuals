import { useState, type ReactNode } from 'react'

export interface Column<T> {
  key: string
  label: string
  /** Tooltip explaining the stat. */
  title?: string
  /** Sort value. Columns without one aren't sortable. */
  value?: (row: T) => number | string
  /** Cell content; defaults to the sort value. */
  render?: (row: T) => ReactNode
  /** Lower is better (sorts ascending first), e.g. interceptions thrown. */
  asc?: boolean
  className?: string
}

interface Props<T> {
  rows: T[]
  columns: Column<T>[]
  rowKey: (row: T) => string
  defaultSort: string
  /** Show this many rows until "Show all" is clicked. */
  limit?: number
  /** Text used by the search box; omit to hide the search box. */
  searchText?: (row: T) => string
  caption?: ReactNode
}

/** Click a header to rank by that stat; click again to flip the order. */
export function SortableTable<T>({ rows, columns, rowKey, defaultSort, limit, searchText, caption }: Props<T>) {
  const initial = columns.find((c) => c.key === defaultSort)
  const [sort, setSort] = useState({ key: defaultSort, asc: !!initial?.asc })
  const [all, setAll] = useState(false)
  const [query, setQuery] = useState('')

  const col = columns.find((c) => c.key === sort.key)
  const sorted = [...rows].sort((a, b) => {
    if (!col?.value) return 0
    const x = col.value(a)
    const y = col.value(b)
    const d = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))
    return sort.asc ? d : -d
  })
  // Ranks follow the sort (ties share a rank), and are computed before searching.
  const rank = new Map<T, number>()
  sorted.forEach((r, i) => {
    const prev = sorted[i - 1]
    rank.set(r, i > 0 && col?.value && col.value(prev) === col.value(r) ? rank.get(prev)! : i + 1)
  })
  const q = query.trim().toLowerCase()
  const filtered = q && searchText ? sorted.filter((r) => searchText(r).toLowerCase().includes(q)) : sorted
  const shown = limit && !all && !q ? filtered.slice(0, limit) : filtered

  const clickHeader = (c: Column<T>) => {
    if (!c.value) return
    setSort((s) => (s.key === c.key ? { key: c.key, asc: !s.asc } : { key: c.key, asc: !!c.asc }))
  }

  return (
    <div className="st-wrap">
      {(caption || searchText) && (
        <div className="st-bar">
          {caption && <div className="st-caption">{caption}</div>}
          {searchText && (
            <input
              className="st-search"
              type="search"
              enterKeyHint="search"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              aria-label="Search player or team"
              placeholder="Search player or team"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
        </div>
      )}
      <div className="st-scroll">
        <table className="st">
          <thead>
            <tr>
              <th className="st-rank">#</th>
              {columns.map((c) => (
                <th
                  key={c.key}
                  title={c.title}
                  className={`${c.className ?? ''} ${c.value ? 'sortable' : ''} ${sort.key === c.key ? 'sorted' : ''}`}
                  onClick={() => clickHeader(c)}
                  aria-sort={sort.key === c.key ? (sort.asc ? 'ascending' : 'descending') : undefined}
                >
                  {c.label}
                  {sort.key === c.key && <span className="st-arrow">{sort.asc ? '▲' : '▼'}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={rowKey(r)}>
                <td className="st-rank">{rank.get(r)}</td>
                {columns.map((c) => (
                  <td key={c.key} className={`${c.className ?? ''} ${sort.key === c.key ? 'sorted' : ''}`}>
                    {c.render ? c.render(r) : c.value?.(r)}
                  </td>
                ))}
              </tr>
            ))}
            {!shown.length && (
              <tr>
                <td colSpan={columns.length + 1} className="muted">
                  No matches
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {limit && !q && filtered.length > limit && (
        <button className="link-btn st-more" onClick={() => setAll((a) => !a)}>
          {all ? `Show top ${limit}` : `Show all ${filtered.length}`}
        </button>
      )}
    </div>
  )
}
