import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CONFERENCES, TEAM_BY_ID, TEAMS } from '../data/teams'
import { computeClinching, GOAL_LABEL, rankedClinch, type ClinchPath, type Goal, type Status, type TeamClinch } from '../lib/clinching'
import { homeWinProb } from '../lib/ratings'
import type { SimResult, TeamOdds } from '../lib/simulate'
import { applyPicks, computeStandings, formatWLT, isFinal, type Standings } from '../lib/standings'
import type { Game, GamePicks } from '../types'
import { TeamChip } from './TeamChip'
import { TeamLogo } from './TeamLogo'

interface Props {
  standings: Standings
  clinch: Map<string, TeamClinch>
  games: Game[] // real results + the user's picks
  ratings: Map<string, number>
  week: number
  pickCount: number
  sim: SimResult | null
  simRunning: boolean
}

const fmtPct = (p: number) => (p >= 0.995 ? '>99%' : p > 0 && p < 0.005 ? '<1%' : `${Math.round(p * 100)}%`)

function OddsBar({ p }: { p: number }) {
  return (
    <div className="odds-bar" title={fmtPct(p)}>
      <div style={{ width: `${Math.round(p * 100)}%` }} />
      <span>{fmtPct(p)}</span>
    </div>
  )
}

/** Simulated chance of having clinched by the end of week `k` (0 = this week, 1 = next). */
function ClinchChance({ c, o, k }: { c: TeamClinch; o?: TeamOdds; k: 0 | 1 }) {
  if (c.status.division === 'clinched') return <span className="pill pill-clinched">Div clinched</span>
  if (!o) return <span className="muted">…</span>
  const div = c.status.division === 'alive' ? o.clinchDivisionBy[k] : 0
  const po = c.status.playoffs === 'clinched' ? 1 : c.status.playoffs === 'alive' ? o.clinchPlayoffsBy[k] : 0
  if (c.status.playoffs === 'eliminated') return <span className="muted">—</span>
  return (
    <div className="clinch-chance">
      <span className={po > 0.005 ? '' : 'muted'}>PO {c.status.playoffs === 'clinched' ? '✓' : fmtPct(po)}</span>
      <span className={div > 0.005 ? '' : 'muted'}>Div {fmtPct(div)}</span>
    </div>
  )
}

const STATUS_TEXT: Record<Status, string> = { clinched: 'Clinched', eliminated: 'Out', alive: 'Alive' }

export function StatusPill({ status }: { status: Status }) {
  return <span className={`pill pill-${status}`}>{STATUS_TEXT[status]}</span>
}

function PathText({ path, opponent }: { path: ClinchPath; opponent: string | null }) {
  const parts: ReactNode[] = []
  if (path.needsWin && opponent) parts.push(<span key="win">win vs {opponent}</span>)
  for (const id of path.needLosses) {
    parts.push(
      <span key={id} className="loss-req">
        <TeamLogo team={id} size={16} /> {id} loss
      </span>,
    )
  }
  return (
    <span className="path">
      {parts.map((p, i) => (
        <span key={i}>
          {i > 0 && ' + '}
          {p}
        </span>
      ))}
    </span>
  )
}

export function Scenarios({ c }: { c: TeamClinch }) {
  if (!c.scenarios.length) {
    const anyAlive = Object.values(c.status).some((s) => s === 'alive')
    return <span className="muted">{anyAlive ? `Can't clinch anything in Week ${c.week}` : '—'}</span>
  }
  return (
    <div className="scenarios">
      {c.scenarios.map((sc) => (
        <div key={sc.goal} className="scenario">
          <strong>Clinches {GOAL_LABEL[sc.goal]}</strong> with:{' '}
          {sc.paths.map((p, i) => (
            <span key={i}>
              {i > 0 && <em className="or"> or </em>}
              <PathText path={p} opponent={c.opponent} />
            </span>
          ))}
        </div>
      ))}
    </div>
  )
}

function Blockers({ c }: { c: TeamClinch }) {
  const ids = [...new Set(c.scenarios.flatMap((s) => s.blockers))]
  if (!ids.length) return null
  return (
    <div className="blockers">
      {ids.map((id) => (
        <TeamLogo key={id} team={id} size={22} />
      ))}
    </div>
  )
}

/** Teams whose win this week stops someone else from clinching. */
function Spoilers({ clinch }: { clinch: Map<string, TeamClinch> }) {
  const byBlocker = new Map<string, { team: string; goal: Goal }[]>()
  for (const c of clinch.values()) {
    for (const sc of c.scenarios) {
      for (const b of sc.blockers) {
        if (!byBlocker.has(b)) byBlocker.set(b, [])
        byBlocker.get(b)!.push({ team: c.standing.team.id, goal: sc.goal })
      }
    }
  }
  const rows = [...byBlocker.entries()].sort((a, b) => b[1].length - a[1].length)
  if (!rows.length) return null
  return (
    <section className="panel">
      <h2>Clinching blockers</h2>
      <p className="picker-sub">A win by these teams this week stops (or makes harder) another team's clinch.</p>
      <div className="spoiler-grid">
        {rows.map(([blocker, targets]) => (
          <div key={blocker} className="spoiler">
            <TeamLogo team={blocker} size={28} />
            <div>
              <div className="spoiler-name">{TEAM_BY_ID.get(blocker)?.fullName}</div>
              <div className="spoiler-targets">
                blocks{' '}
                {targets.map((t, i) => (
                  <span key={i}>
                    {i > 0 && ', '}
                    {t.team} {GOAL_LABEL[t.goal]}
                  </span>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

// ---------- "if the favorites win" ----------

const LAST_REG_WEEK = 18

/** Picks for every unplayed game of `week`: the favorite (Vegas line, else ratings) wins. */
function favoritePicks(games: Game[], week: number, ratings: Map<string, number>): GamePicks {
  const picks: GamePicks = {}
  for (const g of games) {
    if (g.gameType !== 'REG' || g.week !== week || isFinal(g)) continue
    picks[g.id] = homeWinProb(g, ratings) >= 0.5 ? 'home' : 'away'
  }
  return picks
}

/** The teams the favorites' picks for `week` have winning. */
function favoritePicksWinners(games: Game[], week: number, ratings: Map<string, number>): string[] {
  return Object.entries(favoritePicks(games, week, ratings)).map(([id, side]) => {
    const g = games.find((x) => x.id === id)!
    return side === 'home' ? g.home : g.away
  })
}

interface Snapshot {
  games: Game[]
  standings: Standings
  clinch: Map<string, TeamClinch>
  week: number
}

/** Play out `week` with the favorites winning and recompute clinching for the following week. */
function afterFavorites(games: Game[], week: number, ratings: Map<string, number>): Snapshot {
  const next = applyPicks(games, favoritePicks(games, week, ratings))
  const standings = computeStandings(TEAMS, next)
  return { games: next, standings, clinch: computeClinching(standings, next, week + 1), week: week + 1 }
}

const OUTCOMES: { key: string; label: string; test: (b: TeamClinch, a: TeamClinch) => boolean; tone: 'good' | 'bad' }[] = [
  {
    key: 'topSeed',
    label: 'Clinch the #1 seed',
    test: (b, a) => b.status.topSeed !== 'clinched' && a.status.topSeed === 'clinched',
    tone: 'good',
  },
  {
    key: 'division',
    label: 'Clinch the division',
    test: (b, a) => b.status.division !== 'clinched' && a.status.division === 'clinched',
    tone: 'good',
  },
  {
    key: 'playoffs',
    label: 'Clinch a playoff spot',
    test: (b, a) => b.status.playoffs !== 'clinched' && a.status.playoffs === 'clinched',
    tone: 'good',
  },
  {
    key: 'out',
    label: 'Eliminated from the playoffs',
    test: (b, a) => b.status.playoffs !== 'eliminated' && a.status.playoffs === 'eliminated',
    tone: 'bad',
  },
  {
    key: 'divOut',
    label: 'Out of the division race',
    test: (b, a) => b.status.division === 'alive' && a.status.division === 'eliminated' && a.status.playoffs !== 'eliminated',
    tone: 'bad',
  },
]

function FavoritesOutcome({
  before,
  after,
  week,
  winners,
}: {
  before: Map<string, TeamClinch>
  after: Map<string, TeamClinch>
  week: number
  winners: string[]
}) {
  const rows = outcomeRows(before, after)
  return (
    <section className="panel fav-outcome">
      <h2>If the favorites win Week {week}</h2>
      {winners.length === 0 ? (
        <p className="muted small">Every Week {week} game already has a result or one of your picks.</p>
      ) : (
        <>
          <div className="fav-winners">
            <span className="round-title">Favorites</span>
            {winners.map((id) => (
              <TeamLogo key={id} team={id} size={22} />
            ))}
          </div>
          {rows.length ? (
            <div className="fav-rows">
              {rows.map((r) => (
                <div key={r.key} className={`fav-row ${r.tone}`}>
                  <span className="fav-label">{r.label}</span>
                  <span className="fav-teams">
                    {r.teams.map((id) => (
                      <TeamChip key={id} teamId={id} label="name" size={18} />
                    ))}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted small">Nobody clinches anything or is eliminated, even if every favorite wins.</p>
          )}
        </>
      )}
      <p className="muted small fav-note">
        Favorites come from the Vegas line, or team ratings when there's no line yet. Your own game picks are kept.
      </p>
    </section>
  )
}

/** Who changes status between two snapshots, by outcome row. */
function outcomeRows(before: Map<string, TeamClinch>, after: Map<string, TeamClinch>) {
  return OUTCOMES.map((o) => ({
    ...o,
    teams: [...before.values()].filter((b) => o.test(b, after.get(b.standing.team.id)!)).map((b) => b.standing.team.id),
  })).filter((r) => r.teams.length)
}

/** Week-by-week overview of the favorites' path to the end of the regular season. */
function SeasonPath({ chain, selected, onSelect }: { chain: Snapshot[]; selected: number; onSelect: (i: number) => void }) {
  const weeks = chain.slice(0, -1).map((s, i) => ({ s, i, rows: outcomeRows(s.clinch, chain[i + 1].clinch) }))
  return (
    <section className="panel season-path">
      <h2>If the favorites win out</h2>
      <p className="picker-sub">What happens each week through Week {LAST_REG_WEEK} if every favorite wins. Tap a week to see it.</p>
      <div className="sp-list">
        {weeks.map(({ s, i, rows }) => (
          <button key={s.week} className={`sp-row ${i === selected ? 'on' : ''}`} onClick={() => onSelect(i)}>
            <span className="sp-week">Wk {s.week}</span>
            <span className="sp-teams">
              {rows.length === 0 && <span className="muted small">No changes</span>}
              {rows.map((r) => (
                <span key={r.key} className={`sp-group ${r.tone}`} title={r.label}>
                  <span className="sp-tag">{SHORT_LABEL[r.key]}</span>
                  {r.teams.map((id) => (
                    <TeamLogo key={id} team={id} size={18} />
                  ))}
                </span>
              ))}
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}

const SHORT_LABEL: Record<string, string> = { topSeed: '#1 seed', division: 'Division', playoffs: 'In', out: 'Out', divOut: 'Div out' }

export function ClinchingView({ standings, clinch, games, ratings, week, pickCount, sim, simRunning }: Props) {
  const [idx, setIdx] = useState(0)

  // chain[0] = now; chain[i] = Week week+i after the favorites win every week before it.
  // The last entry is the end of the regular season (after Week 18).
  const chain = useMemo(() => {
    const out: Snapshot[] = [{ games, standings, clinch, week }]
    for (let w = week; w <= LAST_REG_WEEK; w++) {
      const prev = out[out.length - 1]
      out.push(afterFavorites(prev.games, prev.week, ratings))
    }
    return out
  }, [games, standings, clinch, week, ratings])
  const lastIdx = chain.length - 2 // the Week 18 view (the final entry is only used for its outcome)
  const sel = Math.min(idx, Math.max(lastIdx, 0))
  const shown = chain[sel]
  const after = chain[sel + 1] as Snapshot | undefined
  const winners = after ? favoritePicksWinners(shown.games, shown.week, ratings) : []
  const ahead = sel > 0
  const simCols = !ahead // the simulation reflects the real current week only
  const cols = simCols ? 11 : 8

  // Keep the selected week's button visible when the toggle scrolls sideways (phones).
  const toggleRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = toggleRef.current
    const btn = el?.querySelector<HTMLElement>('button.on')
    if (el && btn) el.scrollTo({ left: btn.offsetLeft - (el.clientWidth - btn.offsetWidth) / 2, behavior: 'smooth' })
  }, [sel])

  return (
    <>
      <div className="seg clinch-week-toggle" ref={toggleRef}>
        {chain.slice(0, lastIdx + 1).map((s, i) => (
          <button key={s.week} className={i === sel ? 'on' : ''} onClick={() => setIdx(i)}>
            {i === 0 ? `This week · Wk ${s.week}` : `Wk ${s.week}`}
          </button>
        ))}
      </div>

      {ahead && (
        <p className="clinch-next-note">
          Showing Week {shown.week} as if{' '}
          <b>the favorite wins every remaining game {sel === 1 ? `in Week ${week}` : `in Weeks ${week}–${shown.week - 1}`}</b>
          {pickCount ? ' (your own picks are kept)' : ''}. Pick games on the Interactive Bracket tab to change it.
        </p>
      )}

      {after && <FavoritesOutcome before={shown.clinch} after={after.clinch} week={shown.week} winners={winners} />}

      {chain.length > 2 && <SeasonPath chain={chain} selected={sel} onSelect={setIdx} />}

      <section className="panel intro">
        <h2>Clinching scenarios: Week {shown.week}</h2>
        <p>
          Based on real results{pickCount ? ` plus your ${pickCount} game pick${pickCount === 1 ? '' : 's'}` : ''}
          {ahead ? `, with the favorites winning ${sel === 1 ? `Week ${week}` : `Weeks ${week}–${shown.week - 1}`}` : ''}. Pick games on the
          Interactive Bracket tab to move forward a week and see what changes.
        </p>
        <p className="muted small">
          Math is conservative: a team only shows as clinched when no combination of results can catch it, even if every tiebreaker went
          against it, so the NFL may announce some clinches a week earlier. Ties aren't considered in scenarios. Magic # = team wins +
          division-rival losses needed to lock the division.
        </p>
        <p className="muted small">
          <strong>Predictions</strong> come from simulating the rest of the season {sim ? sim.n.toLocaleString() : '1,000'} times (Vegas
          lines where available, otherwise point-differential ratings).{' '}
          {simRunning ? <em>Simulating…</em> : sim ? null : <em>Starting simulation…</em>}
        </p>
      </section>

      <Spoilers clinch={shown.clinch} />

      {CONFERENCES.map((conf) => (
        <section key={conf} className="panel">
          <h2>{conf}</h2>
          <table className="clinch-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Team</th>
                <th>#1 Seed</th>
                <th>Division</th>
                <th>Playoffs</th>
                <th title="Wins + division-rival losses needed to clinch the division">Magic #</th>
                {simCols && (
                  <>
                    <th title="Simulated chance to make the playoffs">Playoff odds</th>
                    <th title="Simulated chance of having clinched by the end of this week">Clinched by Wk {week}</th>
                    <th title="Simulated chance of having clinched by the end of next week">Clinched by Wk {week + 1}</th>
                  </>
                )}
                <th>Week {shown.week} scenarios</th>
                <th>Blockers</th>
              </tr>
            </thead>
            <tbody>
              {rankedClinch(shown.standings, shown.clinch, conf).map(({ seed, clinch: c }) => (
                <Fragment key={c.standing.team.id}>
                  <tr className={seed.seed <= 7 ? 'in-playoffs' : ''}>
                    <td className="seed-num">{seed.seed}</td>
                    <td>
                      <div className="team-cell">
                        <TeamChip teamId={c.standing.team.id} label="name" size={22} />
                        <span className="muted small">{formatWLT(c.standing.record)}</span>
                      </div>
                    </td>
                    <td>
                      <StatusPill status={c.status.topSeed} />
                    </td>
                    <td>
                      <StatusPill status={c.status.division} />
                    </td>
                    <td>
                      <StatusPill status={c.status.playoffs} />
                    </td>
                    <td className="magic">{c.divisionMagic ?? '—'}</td>
                    {simCols && (
                      <>
                        <td>{sim ? <OddsBar p={sim.odds[c.standing.team.id].playoffs} /> : <span className="muted">…</span>}</td>
                        <td>
                          <ClinchChance c={c} o={sim?.odds[c.standing.team.id]} k={0} />
                        </td>
                        <td>
                          <ClinchChance c={c} o={sim?.odds[c.standing.team.id]} k={1} />
                        </td>
                      </>
                    )}
                    <td>
                      <Scenarios c={c} />
                    </td>
                    <td>
                      <Blockers c={c} />
                    </td>
                  </tr>
                  {seed.seed === 7 && (
                    <tr className="playoff-line" aria-hidden="true">
                      <td colSpan={cols}>
                        <span>Playoff line</span>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </>
  )
}
