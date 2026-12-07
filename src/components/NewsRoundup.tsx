import { useMemo, useState } from 'react'
import { FANTASY } from '../data/context'
import { CATEGORY_INFO, categorize, fetchNews, isTopPlays, summarize, type NewsCategory, type NewsItem } from '../lib/espnNews'
import { dateCT, timeCT } from '../lib/time'
import { useIsPhone } from '../lib/useMediaQuery'
import { usePolling } from '../lib/usePolling'
import { TeamLogo } from './TeamLogo'

const ORDER: NewsCategory[] = ['injuries', 'performances', 'recaps', 'plays', 'fantasy', 'league']
const REFRESH_MS = 10 * 60_000

const KIND_LABEL: Record<string, string> = { Media: 'Video', Recap: 'Recap', HeadlineNews: 'News', Story: 'Story' }

function NewsCard({ n }: { n: NewsItem }) {
  return (
    <a href={n.link} target="_blank" rel="noreferrer" className="nr-card">
      {n.image && <img src={n.image} alt="" className="nr-img" loading="lazy" />}
      <div className="nr-body">
        <div className="nr-meta">
          <span className={`nr-kind ${n.kind}`}>{KIND_LABEL[n.kind] ?? n.kind}</span>
          {isTopPlays(n) && <span className="nr-kind top">Top plays</span>}
          {n.teams.slice(0, 2).map((t) => (
            <TeamLogo key={t} team={t} size={16} />
          ))}
          <span className="muted small nr-time">
            {dateCT(n.published, { month: 'short', day: 'numeric' })} · {timeCT(n.published)}
          </span>
        </div>
        <div className="nr-headline">{n.headline}</div>
        {n.description && <div className="nr-desc">{n.description}</div>}
      </div>
    </a>
  )
}

/** Highest actual PPR scores in the most recent week with results. */
function topScorers() {
  const weeks = FANTASY.players.flatMap((p) => Object.keys(p.actual).map(Number)).filter((w) => w <= FANTASY.week)
  if (!weeks.length) return null
  const week = Math.max(...weeks)
  const list = FANTASY.players
    .filter((p) => p.actual[week] != null)
    .map((p) => ({ p, pts: p.actual[week] }))
    .sort((a, b) => b.pts - a.pts)
    .slice(0, 10)
  return { week, list }
}

export function NewsRoundup() {
  const live = usePolling(fetchNews, () => REFRESH_MS)
  const items = live.data ?? FANTASY.news
  const [cat, setCat] = useState<NewsCategory>('injuries')
  const [all, setAll] = useState(false)
  const SHOW = useIsPhone() ? 3 : 6

  const groups = useMemo(() => {
    const g = Object.fromEntries(ORDER.map((c) => [c, [] as NewsItem[]])) as Record<NewsCategory, NewsItem[]>
    for (const n of [...items].sort((a, b) => b.published.localeCompare(a.published))) g[categorize(n)].push(n)
    return g
  }, [items])
  const scorers = useMemo(() => topScorers(), [])
  const list = groups[cat]
  const shown = all ? list : list.slice(0, SHOW)

  return (
    <section className="panel news-roundup">
      <div className="picker-head">
        <h2 className="caps">News roundup</h2>
        <span className="muted small">
          {live.data ? `Live from ESPN · refreshes every ${REFRESH_MS / 60_000} min` : 'Saved ESPN headlines (live feed unavailable)'}
        </span>
      </div>

      <div className="nr-tiles">
        {ORDER.map((c) => (
          <button
            key={c}
            className={`nr-tile ${c === cat ? 'on' : ''}`}
            onClick={() => {
              setCat(c)
              setAll(false)
            }}
          >
            <span className="nr-tile-top">
              <span className="nr-icon">{CATEGORY_INFO[c].icon}</span>
              <span className="nr-count">{groups[c].length + (c === 'performances' && scorers ? scorers.list.length : 0)}</span>
            </span>
            <span className="nr-tile-label">{CATEGORY_INFO[c].label}</span>
          </button>
        ))}
      </div>

      <p className="nr-summary">
        <b>
          {CATEGORY_INFO[cat].icon} {CATEGORY_INFO[cat].label}:
        </b>{' '}
        {summarize(cat, list)}
      </p>

      {cat === 'performances' && scorers && (
        <div className="nr-scorers">
          <div className="round-title">Top fantasy scores · Week {scorers.week} (PPR)</div>
          <div className="nr-scorer-grid">
            {scorers.list.map(({ p, pts }, i) => (
              <div key={p.id} className="nr-scorer">
                <span className="nr-rank">{i + 1}</span>
                <TeamLogo team={p.team} size={18} />
                <span className="nr-sname">
                  {p.name} <span className="muted small">{p.pos}</span>
                </span>
                <b>{pts.toFixed(1)}</b>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="nr-grid">
        {shown.map((n) => (
          <NewsCard key={n.id} n={n} />
        ))}
      </div>
      {list.length > SHOW && (
        <button className="link-btn" onClick={() => setAll((a) => !a)}>
          {all ? 'Show fewer' : `Show all ${list.length}`}
        </button>
      )}
      <div className="muted small nr-foot">
        Headlines, recaps and highlight videos from ESPN, sorted into categories automatically by keyword. ESPN’s Top
        10 / best-plays videos appear under Highlights &amp; top plays when ESPN posts them to its NFL feed.
      </div>
    </section>
  )
}
