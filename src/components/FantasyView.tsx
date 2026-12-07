import { Fragment, useMemo, useState } from 'react'
import { FANTASY, INJURIES } from '../data/context'
import { TEAM_BY_ID, TEAMS } from '../data/teams'
import { fiveYear, headToHead, lastSeasonStats, ordinal, teamStats } from '../lib/matchup'
import { isFinal } from '../lib/standings'
import { useIsPhone } from '../lib/useMediaQuery'
import type { FantasyPlayer, FantasyPos, Game } from '../types'
import { InjuryReport } from './InjuryReport'
import { NewsRoundup } from './NewsRoundup'
import { TeamChip } from './TeamChip'
import { TeamLogo } from './TeamLogo'

const POSITIONS: (FantasyPos | 'ALL')[] = ['ALL', 'QB', 'RB', 'WR', 'TE', 'K', 'DST']

/** Position-rank cutoffs for a 12-team league: [start if <=, flex/stream if <=]. */
const TIERS: Record<FantasyPos, [number, number]> = {
  QB: [12, 18],
  RB: [24, 36],
  WR: [24, 36],
  TE: [12, 18],
  K: [12, 16],
  DST: [12, 16],
}

type Verdict = 'START' | 'FLEX' | 'STREAM' | 'SIT' | 'BYE' | 'OUT' | 'PLAYED'

const OUT_STATUSES = new Set(['OUT', 'INJURY_RESERVE', 'SUSPENSION', 'DOUBTFUL'])

interface Row {
  p: FantasyPlayer
  opp: string | null
  home: boolean
  proj: number | null
  posRank: number | null
  verdict: Verdict
  played: number | null // actual points if this week's game is already final
  avg: number | null
  last3: (number | null)[]
}

function matchupFor(p: FantasyPlayer, opp: string | null) {
  if (!opp) return null
  if (p.pos === 'DST') {
    // A defense wants a weak opposing offense.
    const s = teamStats(opp)
    if (!s) return null
    const r = s.rank.scoring
    return { rank: 33 - r, text: `${opp} scores ${s.ppg} ppg (${ordinal(r)})` }
  }
  if (p.pos === 'K') return null
  const a = FANTASY.allowed[opp]?.[p.pos]
  if (!a) return null
  return { rank: a.rank, text: `${opp} allows ${a.pts} PPR pts/g to ${p.pos}s (${ordinal(a.rank)} most)` }
}

const matchupClass = (rank: number) => (rank <= 8 ? 'good' : rank >= 25 ? 'bad' : 'neutral')
const matchupLabel = (rank: number) => (rank <= 8 ? 'Great matchup' : rank >= 25 ? 'Tough matchup' : 'Neutral')

/** Weekly PPR points: real results, plus projections (striped) for upcoming weeks. */
function Bars({ p, lastWeek }: { p: FantasyPlayer; lastWeek: number }) {
  const weeks = Array.from({ length: lastWeek }, (_, i) => i + 1)
  const max = Math.max(10, ...Object.values(p.actual), ...Object.values(p.proj))
  return (
    <div className="ff-bars">
      {weeks.map((w) => {
        const actual = p.actual[w]
        const proj = actual === undefined ? p.proj[w] : undefined
        const v = actual ?? proj
        return (
          <div
            key={w}
            className="ff-bar-col"
            title={`Week ${w}: ${v === undefined ? 'bye / did not play' : `${v} pts${proj !== undefined ? ' (projected)' : ''}`}`}
          >
            <div className="ff-bar-wrap">
              <div className={`ff-bar ${proj !== undefined ? 'proj' : ''}`} style={{ height: `${((v ?? 0) / max) * 100}%` }} />
            </div>
            <span>{w}</span>
          </div>
        )
      })}
    </div>
  )
}

function Detail({ r, week, injuryOpen, onInjury }: { r: Row; week: number; injuryOpen: boolean; onInjury: (open: boolean) => void }) {
  const { p, opp } = r
  const team = TEAM_BY_ID.get(p.team)
  const own = teamStats(p.team)
  const oppStats = opp ? teamStats(opp) : undefined
  const last = lastSeasonStats(p.team)
  const h2h = opp ? headToHead(p.team, opp) : null
  const fy = fiveYear(p.team)
  const oppInj = opp ? (INJURIES.teams[opp] ?? []).filter((i) => i.key && i.status !== 'Questionable') : []
  const m = matchupFor(p, opp)

  return (
    <div className="ff-detail">
      <div className="ff-inj-toggle" id={`ff-inj-${p.id}`}>
        <button className={injuryOpen ? 'on' : 'secondary'} onClick={() => onInjury(!injuryOpen)} aria-expanded={injuryOpen}>
          🩹 {injuryOpen ? 'Hide injury report' : p.injury ? 'Full injury report' : 'Injury report & history'}
        </button>
      </div>
      {injuryOpen && <InjuryReport p={{ id: p.id, name: p.name, pos: p.pos, injury: p.injury }} />}
      <div className="ff-outlook">
        <div className="round-title">News &amp; matchup outlook {p.outlook ? `· Week ${p.outlook.week}` : ''}</div>
        <p>{p.outlook?.text ?? 'No analyst write-up published for this week yet.'}</p>
        {p.outlook && <div className="muted small">Source: ESPN Fantasy weekly outlook</div>}
      </div>
      <div className="ff-facts">
        <div>
          <div className="round-title">Fantasy points by week (PPR)</div>
          <Bars p={p} lastWeek={Math.min(week + 1, 18)} />
        </div>
        <ul>
          {p.lastSeason && (
            <li>
              <b>Last season:</b> {p.lastSeason.pts} pts in {p.lastSeason.games} games ({(p.lastSeason.pts / p.lastSeason.games).toFixed(1)}
              /g)
            </li>
          )}
          {own && (
            <li>
              <b>{team?.name} offense:</b> {ordinal(own.rank.offense)} in yards, {ordinal(own.rank.scoring)} in scoring ({own.ppg} ppg)
              {last ? `; last season ${ordinal(last.rank.offense)}` : ''}
            </li>
          )}
          {opp && oppStats && (
            <li>
              <b>{TEAM_BY_ID.get(opp)?.name} defense:</b> {ordinal(oppStats.rank.defense)} in yards allowed (
              {ordinal(oppStats.rank.passDefense)} vs pass, {ordinal(oppStats.rank.rushDefense)} vs run)
            </li>
          )}
          {m && (
            <li>
              <b>Matchup:</b> {m.text}
            </li>
          )}
          {oppInj.length > 0 && (
            <li>
              <b>{opp} key injuries:</b> {oppInj.map((i) => `${i.name} (${i.pos}, ${i.status})`).join(', ')}
            </li>
          )}
          {h2h && h2h.aWins + h2h.bWins + h2h.ties > 0 && (
            <li>
              <b>
                {p.team} vs {opp} since 2021:
              </b>{' '}
              {h2h.aWins}-{h2h.bWins}
              {h2h.ties ? `-${h2h.ties}` : ''}
            </li>
          )}
          {fy && (
            <li>
              <b>{p.team} last 5 seasons:</b> {fy.w}-{fy.l}
              {fy.t ? `-${fy.t}` : ''}, {fy.playoffs} playoff trips, best finish: {fy.bestFinish}
            </li>
          )}
        </ul>
      </div>
    </div>
  )
}

interface Props {
  games: Game[]
}

export function FantasyView({ games }: Props) {
  const [week, setWeek] = useState(FANTASY.week)
  const [pos, setPos] = useState<FantasyPos | 'ALL'>('ALL')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<number | null>(null)
  const [injuryOpen, setInjuryOpen] = useState<number | null>(null)
  const toggleRow = (id: number) => {
    setOpen(open === id ? null : id)
    // Injured players open with their injury report showing.
    setInjuryOpen(FANTASY.players.find((x) => x.id === id)?.injury ? id : null)
  }
  /** Injury watch: show the player's row with the injury report open, and scroll to it. */
  const openInjury = (id: number) => {
    setPos('ALL')
    setQuery('')
    setOpen(id)
    setInjuryOpen(id)
    setTimeout(() => document.getElementById(`ff-row-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  }

  const weekGames = useMemo(() => games.filter((g) => g.gameType === 'REG' && g.week === week), [games, week])
  const byes = TEAMS.filter((t) => !weekGames.some((g) => g.home === t.id || g.away === t.id))

  const rows: Row[] = useMemo(() => {
    const base = FANTASY.players.map((p) => {
      const g = weekGames.find((x) => x.home === p.team || x.away === p.team)
      const proj = p.proj[week] ?? null
      const played = Object.values(p.actual)
      const avg = played.length ? played.reduce((a, v) => a + v, 0) / played.length : null
      const recent = Object.keys(p.actual)
        .map(Number)
        .sort((a, b) => a - b)
        .slice(-3)
      return {
        p,
        opp: g ? (g.home === p.team ? g.away : g.home) : null,
        home: g?.home === p.team,
        proj,
        posRank: null as number | null,
        verdict: 'SIT' as Verdict,
        played: g && isFinal(g) ? (p.actual[week] ?? 0) : null,
        avg,
        last3: recent.map((w) => p.actual[w] ?? null),
      }
    })
    // Rank by projection within each position, then apply the tiers.
    for (const position of Object.keys(TIERS) as FantasyPos[]) {
      const list = base.filter((r) => r.p.pos === position && r.opp && r.proj !== null).sort((a, b) => b.proj! - a.proj!)
      list.forEach((r, i) => (r.posRank = i + 1))
    }
    for (const r of base) {
      const [start, flex] = TIERS[r.p.pos]
      if (!r.opp) r.verdict = 'BYE'
      else if (r.played !== null) r.verdict = 'PLAYED'
      else if (r.p.injury && OUT_STATUSES.has(r.p.injury)) r.verdict = 'OUT'
      else if (r.posRank && r.posRank <= start) r.verdict = 'START'
      else if (r.posRank && r.posRank <= flex) r.verdict = ['RB', 'WR', 'TE'].includes(r.p.pos) ? 'FLEX' : 'STREAM'
      else r.verdict = 'SIT'
    }
    return base.sort((a, b) => (b.proj ?? -1) - (a.proj ?? -1))
  }, [weekGames, week])

  const phone = useIsPhone()
  const q = query.trim().toLowerCase()
  const shown = rows.filter(
    (r) => (pos === 'ALL' || r.p.pos === pos) && (!q || r.p.name.toLowerCase().includes(q) || r.p.team.toLowerCase() === q),
  )
  const injuryWatch = rows.filter((r) => r.p.injury && r.p.rostered >= 50 && r.opp).slice(0, 12)

  return (
    <div className="fantasy">
      <div className="ff-main">
        <section className="panel ff-toolbar">
          <div className="gp-head">
            <select value={week} onChange={(e) => setWeek(Number(e.target.value))}>
              {[FANTASY.week, FANTASY.week + 1]
                .filter((w) => w <= 18)
                .map((w) => (
                  <option key={w} value={w}>
                    Week {w}
                  </option>
                ))}
            </select>
            <div className="seg">
              {POSITIONS.map((p) => (
                <button key={p} className={p === pos ? 'on' : ''} onClick={() => setPos(p)}>
                  {p}
                </button>
              ))}
            </div>
            <input
              className="ff-search"
              type="search"
              enterKeyHint="search"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              aria-label="Search players"
              placeholder={phone ? 'Search player or team' : 'Search player or team (e.g. KC)'}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="ff-byes">
            <span className="round-title">On bye, Week {week}:</span>
            {byes.length ? byes.map((t) => <TeamChip key={t.id} teamId={t.id} />) : <span className="muted small">No byes</span>}
          </div>
        </section>

        <NewsRoundup />

        <section className="panel ff-table-wrap">
          <table className="ff-table">
            <thead>
              <tr>
                <th>Rank</th>
                <th>Player</th>
                <th>Opponent</th>
                <th title="ESPN projected PPR points">Proj</th>
                <th title="Average PPR points this season">Avg</th>
                <th>Last 3</th>
                <th title="% rostered in ESPN leagues">Rost%</th>
                <th>Verdict</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const m = matchupFor(r.p, r.opp)
                return (
                  <Fragment key={r.p.id}>
                    <tr id={`ff-row-${r.p.id}`} className={`ff-row ${open === r.p.id ? 'open' : ''}`} onClick={() => toggleRow(r.p.id)}>
                      <td className="muted">{r.posRank ? `${r.p.pos}${r.posRank}` : '—'}</td>
                      <td>
                        <div className="ff-player">
                          <TeamLogo team={r.p.team} size={24} />
                          <div>
                            <div className="ff-name">
                              {r.p.name}
                              {r.p.injury && <span className={`ff-inj ${r.p.injury.toLowerCase()}`}>{r.p.injury.replace('_', ' ')}</span>}
                            </div>
                            <div className="muted small">
                              {r.p.pos} · {r.p.team}
                              <span className="ff-phone-only">
                                {r.avg != null && ` · avg ${r.avg.toFixed(1)}`} · {r.p.rostered.toFixed(0)}% rostered
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        {r.opp ? (
                          <div className="ff-opp">
                            <span className="muted">{r.home ? 'vs' : '@'}</span>
                            <TeamLogo team={r.opp} size={20} />
                            <span>{r.opp}</span>
                            {m && (
                              <span className={`ff-match ${matchupClass(m.rank)}`} title={m.text}>
                                {matchupLabel(m.rank)}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="ff-verdict BYE">BYE</span>
                        )}
                      </td>
                      <td className="num strong">
                        {r.proj?.toFixed(1) ?? '—'}
                        {r.played !== null && <div className="ff-actual">scored {r.played.toFixed(1)}</div>}
                      </td>
                      <td className="num">{r.avg?.toFixed(1) ?? '—'}</td>
                      <td className="num muted">{r.last3.map((v) => (v === null ? '–' : v.toFixed(0))).join(' · ')}</td>
                      <td className="num muted">{r.p.rostered.toFixed(0)}</td>
                      <td>
                        <span className={`ff-verdict ${r.verdict}`}>{r.verdict}</span>
                      </td>
                    </tr>
                    {open === r.p.id && (
                      <tr className="ff-detail-row">
                        <td colSpan={8}>
                          <Detail r={r} week={week} injuryOpen={injuryOpen === r.p.id} onInjury={(o) => setInjuryOpen(o ? r.p.id : null)} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
          <p className="muted small">
            Verdicts use ESPN’s projected points: START = top-{TIERS.RB[0]} RB/WR or top-12 QB/TE/K/DST this week; FLEX / STREAM = next
            tier; Doubtful/Out/IR players are OUT; PLAYED = this week’s game is already final. Tap or click a player for the analyst’s news
            &amp; matchup write-up and their injury report.
          </p>
        </section>
      </div>

      <aside className="ff-side">
        <section className="panel">
          <h2 className="caps">Injury watch</h2>
          <p className="muted small">
            Players rostered in 50%+ of leagues with an injury designation. Tap one for their summary and full injury report.
          </p>
          {injuryWatch.map((r) => (
            <button key={r.p.id} className="ff-watch" onClick={() => openInjury(r.p.id)} title={`${r.p.name}: summary and injury report`}>
              <TeamLogo team={r.p.team} size={20} />
              <span>
                {r.p.name} <span className="muted small">{r.p.pos}</span>
              </span>
              <span className={`ff-inj ${r.p.injury!.toLowerCase()}`}>{r.p.injury!.replace('_', ' ')}</span>
              <span className="ff-watch-go">›</span>
            </button>
          ))}
        </section>
      </aside>
    </div>
  )
}
