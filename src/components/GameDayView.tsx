import { Endzone } from './Endzone'
import { endzoneGames } from '../lib/endzone'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { INJURIES } from '../data/context'
import { TEAM_BY_ID, TEAMS } from '../data/teams'
import {
  fetchScoreboard,
  fetchWeekScoreboard,
  fetchSummary,
  type BoxTable,
  type Drive,
  type GameSummary,
  type GameVideo,
  type LiveGame,
  type Scoreboard,
} from '../lib/espnLive'
import { matchupNotes, profileLine } from '../lib/matchup'
import { applyPicks, computeStandings, formatWLT, isFinal, playoffSeeds } from '../lib/standings'
import { dayTimeCT } from '../lib/time'
import { usePolling } from '../lib/usePolling'
import { useLocalStorage } from '../lib/useLocalStorage'
import { useMediaQuery } from '../lib/useMediaQuery'
import type { Conference, Game, GamePicks, SeasonData, Team } from '../types'
import { sourcesDisagree } from '../lib/lineCheck'
import { isHighlights, matchGameVideos } from '../lib/playVideos'
import { CoachesMindBox, CoachesMindFull } from './CoachesMind'
import { LineDisagreement } from './LineCheck'
import { TeamChip } from './TeamChip'
import { TeamLogo } from './TeamLogo'

// ESPN caches the scoreboard for 10s (Cache-Control: max-age=10), so polling faster gains nothing.
const SCOREBOARD_LIVE_MS = 10_000
const SUMMARY_LIVE_MS = 20_000

// ---------- helpers ----------

/** A team color that reads on the dark background. */
function vivid(t: Team | undefined) {
  if (!t) return '#888'
  const lum = (hex: string) => {
    const m = hex.replace('#', '').match(/.{2}/g)
    if (!m) return 0
    const [r, g, b] = m.map((x) => parseInt(x, 16) / 255)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  return lum(t.color) < 0.12 && lum(t.color2) > lum(t.color) ? t.color2 : t.color
}

const kickoffText = (iso: string) => dayTimeCT(iso)

function agoText(ms: number | null, now: number) {
  if (!ms) return 'never'
  const s = Math.max(0, Math.round((now - ms) / 1000))
  return s < 60 ? `${s}s ago` : `${Math.round(s / 60)} min ago`
}

/** Our nflverse game for an ESPN game (same matchup within two days). */
function matchGame(games: Game[], g: LiveGame): Game | undefined {
  const t = new Date(g.date).getTime()
  return games.find(
    (x) => x.home === g.home.team && x.away === g.away.team && Math.abs(new Date(`${x.gameday}T12:00:00Z`).getTime() - t) < 2.5 * 864e5,
  )
}

const ORDER: Record<LiveGame['state'], number> = { in: 0, pre: 1, post: 2 }

// ---------- scoreboard list ----------

const scrollToGames = () => document.querySelector('.gd-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' })

/** Phones/tablets (list stacked above the details): a floating button back up to the
 *  game list, shown once the list has scrolled out of view. */
function BackToGames() {
  const stacked = useMediaQuery('(max-width: 1100px)')
  const [show, setShow] = useState(false)
  useEffect(() => {
    const list = document.querySelector('.gd-list')
    if (!stacked || !list) return
    const io = new IntersectionObserver(([e]) => setShow(!e.isIntersecting && e.boundingClientRect.top < 0))
    io.observe(list)
    return () => io.disconnect()
  }, [stacked])
  if (!stacked || !show) return null
  return (
    <button className="gd-float-back" onClick={scrollToGames}>
      ↑ Back to games
    </button>
  )
}

function GameRow({ g, selected, pick, onClick }: { g: LiveGame; selected: boolean; pick?: string; onClick: () => void }) {
  const leader = g.home.score > g.away.score ? g.home.team : g.away.score > g.home.score ? g.away.team : null
  const pickStatus =
    pick && g.state !== 'pre'
      ? leader === pick
        ? g.state === 'post'
          ? 'won'
          : 'winning'
        : leader
          ? g.state === 'post'
            ? 'lost'
            : 'losing'
          : 'tied'
      : null
  return (
    <button className={`gd-row ${g.state} ${selected ? 'sel' : ''} ${g.isRedZone ? 'redzone' : ''}`} onClick={onClick}>
      <div className="gd-row-teams">
        {[g.away, g.home].map((s) => (
          <div key={s.team} className={`gd-row-team ${g.state === 'post' && leader && leader !== s.team ? 'lost' : ''}`}>
            <TeamLogo team={s.team} size={22} />
            <span className="gd-abbr">{s.team}</span>
            {g.possession === s.team && g.state === 'in' && <span className="gd-ball" title="Has the ball" />}
            {pick === s.team && (
              <span className={`gd-pick ${pickStatus ?? ''}`} title="Your Pick’em pick">
                ✓
              </span>
            )}
            <span className="gd-rec muted">{s.record}</span>
            <span className="gd-score">{g.state === 'pre' ? '' : s.score}</span>
          </div>
        ))}
      </div>
      <div className="gd-row-status">
        <span className={g.state === 'in' ? 'live-text' : 'muted'}>{g.state === 'pre' ? kickoffText(g.date) : g.detail}</span>
        {g.state === 'in' && g.downDistance && <span className="gd-dd">{g.downDistance}</span>}
        {g.state === 'pre' && g.broadcast && <span className="muted">{g.broadcast}</span>}
      </div>
      {g.state === 'in' && g.homeWinProb != null && <WinBar g={g} />}
    </button>
  )
}

function WinBar({ g }: { g: LiveGame }) {
  const away = TEAM_BY_ID.get(g.away.team)
  const home = TEAM_BY_ID.get(g.home.team)
  const h = g.homeWinProb ?? 0.5
  return (
    <div className="gd-wpbar" title={`${g.away.team} ${Math.round((1 - h) * 100)}% · ${g.home.team} ${Math.round(h * 100)}%`}>
      <span style={{ width: `${(1 - h) * 100}%`, background: vivid(away) }} />
      <span style={{ width: `${h * 100}%`, background: vivid(home) }} />
    </div>
  )
}

// ---------- game detail ----------

function WinProbChart({ data, game }: { data: GameSummary['winProb']; game: LiveGame }) {
  if (data.length < 2) return <div className="muted small">Win probability appears once the game starts.</div>
  const W = 640
  const H = 170
  const maxT = Math.max(3600, data.at(-1)!.t)
  const x = (t: number) => (t / maxT) * W
  const y = (p: number) => (1 - p) * H // home on top
  const pts = data.map((d) => `${x(d.t).toFixed(1)},${y(d.home).toFixed(1)}`)
  const area = `M0,${H / 2} L${pts.join(' L')} L${x(data.at(-1)!.t).toFixed(1)},${H / 2} Z`
  const home = TEAM_BY_ID.get(game.home.team)
  const away = TEAM_BY_ID.get(game.away.team)
  const cur = data.at(-1)!.home
  const quarters = maxT > 3600 ? [900, 1800, 2700, 3600] : [900, 1800, 2700]
  return (
    <div className="gd-wp">
      <div className="gd-wp-legend">
        <span style={{ color: vivid(home) }}>
          <TeamLogo team={game.home.team} size={16} /> {game.home.team} {Math.round(cur * 100)}%
        </span>
        <span style={{ color: vivid(away) }}>
          <TeamLogo team={game.away.team} size={16} /> {game.away.team} {Math.round((1 - cur) * 100)}%
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="gd-wp-svg" preserveAspectRatio="none" role="img" aria-label="Win probability over the game">
        <defs>
          <clipPath id="wp-top">
            <rect x="0" y="0" width={W} height={H / 2} />
          </clipPath>
          <clipPath id="wp-bot">
            <rect x="0" y={H / 2} width={W} height={H / 2} />
          </clipPath>
        </defs>
        {quarters.map((q) => (
          <line key={q} x1={x(q)} x2={x(q)} y1={0} y2={H} className="gd-wp-grid" />
        ))}
        <line x1={0} x2={W} y1={H / 2} y2={H / 2} className="gd-wp-mid" />
        <path d={area} fill={vivid(home)} opacity={0.35} clipPath="url(#wp-top)" />
        <path d={area} fill={vivid(away)} opacity={0.35} clipPath="url(#wp-bot)" />
        <polyline points={pts.join(' ')} fill="none" stroke="var(--text-h)" strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="gd-wp-axis muted">
        <span>Q1</span>
        <span>Q2</span>
        <span>Q3</span>
        <span>Q4</span>
        {maxT > 3600 && <span>OT</span>}
      </div>
    </div>
  )
}

const STAT_KEYS = [
  'totalYards',
  'netPassingYards',
  'rushingYards',
  'firstDowns',
  'thirdDownEff',
  'fourthDownEff',
  'redZoneAttempts',
  'yardsPerPlay',
  'turnovers',
  'sacksYardsLost',
  'totalPenaltiesYards',
  'possessionTime',
]

/** Leading number of a stat ("4-10" → 4, "25:12" → 1512). */
function statNum(v: string) {
  if (/^\d+:\d+$/.test(v)) {
    const [m, s] = v.split(':').map(Number)
    return m * 60 + s
  }
  const m = v.match(/-?\d+(\.\d+)?/)
  return m ? Number(m[0]) : 0
}

function TeamStatsCompare({ s, game }: { s: GameSummary; game: LiveGame }) {
  const rows = STAT_KEYS.map((k) => s.stats.find((r) => r.key === k)).filter(Boolean) as GameSummary['stats']
  if (!rows.length) return <div className="muted small">Team stats appear once the game starts.</div>
  const ac = vivid(TEAM_BY_ID.get(game.away.team))
  const hc = vivid(TEAM_BY_ID.get(game.home.team))
  return (
    <div className="gd-stats">
      <div className="gd-stats-head">
        <span>
          <TeamLogo team={game.away.team} size={18} /> {game.away.team}
        </span>
        <span />
        <span>
          {game.home.team} <TeamLogo team={game.home.team} size={18} />
        </span>
      </div>
      {rows.map((r) => {
        const a = statNum(r.away)
        const h = statNum(r.home)
        const tot = a + h || 1
        return (
          <div key={r.key} className="gd-stat">
            <span className="gd-stat-v">{r.away}</span>
            <div className="gd-stat-mid">
              <div className="gd-stat-label">{r.label}</div>
              <div className="gd-stat-bar">
                <span style={{ width: `${(a / tot) * 100}%`, background: ac }} />
                <span style={{ width: `${(h / tot) * 100}%`, background: hc }} />
              </div>
            </div>
            <span className="gd-stat-v right">{r.home}</span>
          </div>
        )
      })}
    </div>
  )
}

function Leaders({ s, game }: { s: GameSummary; game: LiveGame }) {
  return (
    <div className="gd-leaders">
      {(['away', 'home'] as const).map((side) => (
        <div key={side}>
          <div className="gd-sub">
            <TeamLogo team={game[side].team} size={16} /> {TEAM_BY_ID.get(game[side].team)?.name}
          </div>
          {s.leaders[side].length === 0 && <div className="muted small">No stats yet</div>}
          {s.leaders[side].map((l) => (
            <div key={l.category} className="gd-leader">
              {l.img ? <img src={l.img} alt="" className="fx-head" loading="lazy" /> : <span className="fx-head" />}
              <div>
                <div className="muted small">{l.category}</div>
                <div>
                  <b>{l.name}</b> <span className="muted">{l.value}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

const PERIOD = (p: number) => (p <= 4 ? `Q${p}` : p === 5 ? 'OT' : `${p - 4}OT`)

const clipLen = (secs: number) => (secs ? `${Math.floor(secs / 60)}:${String(Math.round(secs % 60)).padStart(2, '0')}` : '')

/** Small "▶ Video 0:18" link to an ESPN clip. */
function ClipLink({ v }: { v: GameVideo | undefined }) {
  if (!v) return null
  return (
    <a className="gd-clip" href={v.url} target="_blank" rel="noopener noreferrer" title={v.headline} onClick={(e) => e.stopPropagation()}>
      ▶ Video {clipLen(v.duration)}
    </a>
  )
}

function Scoring({ s, clips }: { s: GameSummary; clips: Map<string, GameVideo> }) {
  const highlights = s.videos.find(isHighlights)
  if (!s.scoring.length) return <div className="muted small">No scoring yet.</div>
  return (
    <div className="gd-scoring">
      {highlights && (
        <a className="gd-clip gd-clip-all" href={highlights.url} target="_blank" rel="noopener noreferrer">
          ▶ Game highlights <span className="muted">{clipLen(highlights.duration)} · ESPN</span>
        </a>
      )}
      {s.scoring.map((p, i) => (
        <div key={i} className="gd-score-play">
          <TeamLogo team={p.team} size={18} />
          <span className="gd-score-type">{p.type}</span>
          <span className="muted small gd-score-when">
            {PERIOD(p.period)} {p.clock}
          </span>
          <span className="gd-score-text">
            {p.text}
            <ClipLink v={clips.get(p.id)} />
          </span>
          <span className="gd-score-tally">
            {p.away}–{p.home}
          </span>
        </div>
      ))}
      {s.videos.length > 0 && <div className="muted small gd-clip-note">Videos open on ESPN.com when a clip of the play is available.</div>}
    </div>
  )
}

function DriveList({ drives, clips }: { drives: Drive[]; clips: Map<string, GameVideo> }) {
  const [open, setOpen] = useState<string | null>(null)
  if (!drives.length) return <div className="muted small">No drives yet.</div>
  return (
    <div className="gd-drives">
      {[...drives].reverse().map((d) => (
        <div key={d.id} className={`gd-drive ${d.isScore ? 'score' : ''}`}>
          <button className="gd-drive-head" onClick={() => setOpen(open === d.id ? null : d.id)}>
            <TeamLogo team={d.team} size={18} />
            <span className="gd-drive-result">{d.result || 'In progress'}</span>
            <span className="muted small">
              {d.description}
              {d.start && ` · from ${d.start}`}
            </span>
            {d.plays.some((p) => clips.has(p.id)) && (
              <span className="gd-clip-dot" title="Has video">
                ▶
              </span>
            )}
            <span className="muted small gd-caret">{open === d.id ? '▾' : '▸'}</span>
          </button>
          {open === d.id && <PlayList plays={d.plays} clips={clips} />}
        </div>
      ))}
    </div>
  )
}

function PlayList({ plays, limit, clips }: { plays: Drive['plays']; limit?: number; clips: Map<string, GameVideo> }) {
  const list = [...plays].reverse().slice(0, limit)
  return (
    <ol className="gd-plays">
      {list.map((p) => (
        <li key={p.id} className={p.scoring ? 'score' : ''}>
          <span className="muted small gd-play-when">
            {PERIOD(p.period)} {p.clock}
            {p.downDistance && ` · ${p.downDistance}`}
          </span>
          <span>
            {p.text}
            <ClipLink v={clips.get(p.id)} />
          </span>
        </li>
      ))}
    </ol>
  )
}

function BoxScore({ s, game }: { s: GameSummary; game: LiveGame }) {
  const [side, setSide] = useState<'away' | 'home'>('away')
  const tables: BoxTable[] = s.box[side]
  if (!s.box.away.length && !s.box.home.length) return <div className="muted small">Box score appears once the game starts.</div>
  return (
    <div>
      <div className="btn-row gd-box-toggle">
        {(['away', 'home'] as const).map((k) => (
          <button key={k} className={`fx-pill ${side === k ? 'on' : ''}`} onClick={() => setSide(k)}>
            <TeamLogo team={game[k].team} size={16} /> {game[k].team}
          </button>
        ))}
      </div>
      <div className="gd-box">
        {tables.map((t) => (
          <table key={t.category} className="st gd-box-table">
            <thead>
              <tr>
                <th className="left">{t.category}</th>
                {t.labels.map((l) => (
                  <th key={l}>{l}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {t.rows.map((r) => (
                <tr key={r.name}>
                  <td className="left">{r.name}</td>
                  {r.stats.map((v, i) => (
                    <td key={i}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>
    </div>
  )
}

function Pregame({ game }: { game: LiveGame }) {
  const notes = matchupNotes(game.away.team, game.home.team)
  return (
    <div className="gd-pregame">
      {[game.away.team, game.home.team].map((id) => {
        const inj = (INJURIES.teams[id] ?? []).filter((i) => i.key && i.status !== 'Questionable')
        return (
          <div key={id}>
            <div className="gd-sub">
              <TeamLogo team={id} size={16} /> {TEAM_BY_ID.get(id)?.name}
            </div>
            <div className="small">{profileLine(id)}</div>
            {inj.length > 0 && <div className="small muted">Out/doubtful: {inj.map((i) => `${i.name} (${i.pos})`).join(', ')}</div>}
          </div>
        )
      })}
      {notes.length > 0 && (
        <ul className="pk-notes">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

function GameDetail({ game, ours, pick, now }: { game: LiveGame; ours?: Game; pick?: string; now: number }) {
  const summary = usePolling(
    (signal) => fetchSummary(game.id, signal),
    () =>
      game.state === 'in'
        ? SUMMARY_LIVE_MS
        : game.state === 'pre'
          ? new Date(game.date).getTime() - Date.now() < 30 * 60_000
            ? 60_000
            : 5 * 60_000
          : null,
  )
  // The scoreboard moved on (new play, quarter or kickoff/final): load the plays now
  // so Coaches Mind and the drives keep up with the score.
  const refreshSummary = summary.refresh
  const playKey = `${game.state}|${game.period}|${game.lastPlay ?? ''}`
  const lastKey = useRef(playKey)
  useEffect(() => {
    if (lastKey.current === playKey) return
    lastKey.current = playKey
    refreshSummary()
  }, [playKey, refreshSummary])
  const s = summary.data
  const home = TEAM_BY_ID.get(game.home.team)
  const away = TEAM_BY_ID.get(game.away.team)
  const periods = Math.max(4, game.home.linescores.length, game.away.linescores.length)
  const recentPlays = s?.currentDrive?.plays.length ? s.currentDrive.plays : (s?.drives.at(-1)?.plays ?? [])
  const [mind, setMind] = useState(false)
  const allDrives = useMemo(() => (s ? [...s.drives, ...(s.currentDrive ? [s.currentDrive] : [])] : []), [s])
  const clips = useMemo(() => (s ? matchGameVideos(s.scoring, allDrives, s.videos) : new Map<string, GameVideo>()), [s, allDrives])
  const openMind = () => {
    setMind(true)
    requestAnimationFrame(() => document.querySelector('.gd-main')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  if (mind && s) {
    return (
      <div className="gd-detail">
        <CoachesMindFull game={game} drives={allDrives} ours={ours} homeWinProb={game.homeWinProb} onClose={() => setMind(false)} />
      </div>
    )
  }

  return (
    <div className="gd-detail">
      <section className="panel gd-hero" style={{ '--away': vivid(away), '--home': vivid(home) } as CSSProperties}>
        <div className="gd-hero-side">
          <TeamLogo team={game.away.team} size={64} />
          <div>
            <TeamChip teamId={game.away.team} label="name" size={0} className="gd-hero-name" />
            <div className="muted small">
              {game.away.record} · Away
              {game.state === 'in' && game.away.timeouts != null && <Timeouts n={game.away.timeouts} />}
            </div>
          </div>
          <span className={`gd-hero-score ${game.possession === game.away.team ? 'poss' : ''}`}>
            {game.state === 'pre' ? '' : game.away.score}
          </span>
        </div>
        <div className="gd-hero-mid">
          <div className={game.state === 'in' ? 'live-text gd-hero-status' : 'gd-hero-status'}>
            {game.state === 'in' && <span className="live-dot" />}
            {game.state === 'pre' ? kickoffText(game.date) : game.detail}
          </div>
          {game.state === 'in' && game.downDistance && (
            <div className={`gd-hero-dd ${game.isRedZone ? 'redzone' : ''}`}>
              {game.possession && <TeamLogo team={game.possession} size={16} />} {game.downDistance}
              {game.isRedZone && <span className="tag rz">RED ZONE</span>}
            </div>
          )}
          <div className="muted small">{[game.broadcast, game.venue, game.weather].filter(Boolean).join(' · ')}</div>
          {s?.line && (
            <div className="muted small">
              Line {s.line}
              {s.overUnder != null && ` · O/U ${s.overUnder}`}
            </div>
          )}
          {s?.line && ours && sourcesDisagree(ours, s.line) && (
            <LineDisagreement
              g={ours}
              espnLine={s.line}
              winner={
                game.state === 'post' && game.home.score !== game.away.score
                  ? game.home.score > game.away.score
                    ? game.home.team
                    : game.away.team
                  : null
              }
            />
          )}
          {pick && (
            <div className="small">
              Your pick: <TeamLogo team={pick} size={14} /> <b>{pick}</b>
            </div>
          )}
        </div>
        <div className="gd-hero-side right">
          <span className={`gd-hero-score ${game.possession === game.home.team ? 'poss' : ''}`}>
            {game.state === 'pre' ? '' : game.home.score}
          </span>
          <div>
            <TeamChip teamId={game.home.team} label="name" size={0} className="gd-hero-name" />
            <div className="muted small">
              {game.state === 'in' && game.home.timeouts != null && <Timeouts n={game.home.timeouts} />}
              {game.home.record} · Home
            </div>
          </div>
          <TeamLogo team={game.home.team} size={64} />
        </div>
      </section>

      {game.state !== 'pre' && (
        <section className="panel gd-linescore-wrap">
          <table className="st gd-linescore">
            <thead>
              <tr>
                <th className="left">Team</th>
                {Array.from({ length: periods }, (_, i) => (
                  <th key={i}>{PERIOD(i + 1)}</th>
                ))}
                <th>T</th>
              </tr>
            </thead>
            <tbody>
              {[game.away, game.home].map((t) => (
                <tr key={t.team}>
                  <td className="left">
                    <TeamLogo team={t.team} size={16} /> {t.team}
                  </td>
                  {Array.from({ length: periods }, (_, i) => (
                    <td key={i}>{t.linescores[i] ?? '–'}</td>
                  ))}
                  <td className="sorted">{t.score}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {game.state === 'in' && game.lastPlay && (
            <div className="gd-lastplay">
              <span className="round-title">Last play</span> {game.lastPlay}
            </div>
          )}
        </section>
      )}

      {summary.error && !s && <div className="panel muted">Couldn’t load game details ({summary.error}). Retrying…</div>}
      {!s && !summary.error && <div className="panel muted">Loading game details…</div>}

      {s && game.state === 'pre' && (
        <section className="panel">
          <div className="round-title">Pregame</div>
          <Pregame game={game} />
        </section>
      )}
      {s && game.state === 'pre' && <CoachesMindBox game={game} drives={allDrives} ours={ours} onOpen={openMind} />}

      {s && game.state !== 'pre' && (
        <div className="gd-grid">
          <section className="panel">
            <div className="round-title">Win probability</div>
            <WinProbChart data={s.winProb} game={game} />
          </section>
          {/* Live: right under win probability on phones, full width below the first row on desktop. Final: the last box. */}
          {game.state === 'in' && <CoachesMindBox game={game} drives={allDrives} ours={ours} onOpen={openMind} />}
          <section className="panel gd-drive-panel">
            <div className="round-title">{game.state === 'in' ? 'Current drive' : 'Final drive'}</div>
            {s.currentDrive && game.state === 'in' && (
              <div className="small gd-drive-now">
                <TeamLogo team={s.currentDrive.team} size={16} /> {s.currentDrive.description}
                {s.currentDrive.start && ` · started at ${s.currentDrive.start}`}
              </div>
            )}
            <PlayList plays={recentPlays} limit={6} clips={clips} />
          </section>
          <section className="panel">
            <div className="round-title">Team stats</div>
            <TeamStatsCompare s={s} game={game} />
          </section>
          <section className="panel">
            <div className="round-title">Game leaders</div>
            <Leaders s={s} game={game} />
          </section>
          <section className="panel">
            <div className="round-title">Scoring summary</div>
            <Scoring s={s} clips={clips} />
          </section>
          <section className="panel">
            <div className="round-title">Drives</div>
            <DriveList drives={s.drives} clips={clips} />
          </section>
          <section className="panel gd-span">
            <div className="round-title">Box score</div>
            <BoxScore s={s} game={game} />
          </section>
          {game.state === 'post' && <CoachesMindBox game={game} drives={allDrives} ours={ours} onOpen={openMind} />}
        </div>
      )}
      <div className="muted small gd-detail-foot">
        Game details {game.state === 'in' ? `refresh every ${SUMMARY_LIVE_MS / 1000}s` : 'loaded'} · updated{' '}
        {agoText(summary.updatedAt, now)}
      </div>
    </div>
  )
}

function Timeouts({ n }: { n: number }) {
  return (
    <span className="gd-tos" title={`${n} timeout${n === 1 ? '' : 's'} left`}>
      {[0, 1, 2].map((i) => (
        <span key={i} className={i < n ? 'on' : ''} />
      ))}
    </span>
  )
}

// ---------- "if the scores hold" playoff picture ----------

function IfScoresHold({ season, board }: { season: SeasonData; board: Scoreboard }) {
  const result = useMemo(() => {
    const picks: GamePicks = {}
    for (const g of board.games) {
      if (g.state === 'pre') continue
      const ours = matchGame(season.games, g)
      if (!ours || isFinal(ours)) continue
      picks[ours.id] = g.home.score > g.away.score ? 'home' : g.away.score > g.home.score ? 'away' : 'tie'
    }
    if (!Object.keys(picks).length) return null
    const now = computeStandings(TEAMS, season.games)
    const then = computeStandings(TEAMS, applyPicks(season.games, picks))
    const conf = (c: Conference) => {
      const before = new Map(playoffSeeds(now, c).map((s) => [s.standing.team.id, s.seed]))
      return playoffSeeds(then, c).map((s) => ({ ...s, before: before.get(s.standing.team.id) ?? null }))
    }
    const out = (c: Conference) => {
      const after = new Set(playoffSeeds(then, c).map((s) => s.standing.team.id))
      return playoffSeeds(now, c)
        .filter((s) => !after.has(s.standing.team.id))
        .map((s) => s.standing.team.id)
    }
    return { AFC: conf('AFC'), NFC: conf('NFC'), outAFC: out('AFC'), outNFC: out('NFC'), games: Object.keys(picks).length }
  }, [season, board])

  if (!result) return null
  return (
    <section className="panel gd-hold">
      <div className="round-title">Playoff picture if current scores hold</div>
      <p className="muted small">
        Applies {result.games} in-progress or just-finished game{result.games === 1 ? '' : 's'} to the standings.
      </p>
      <div className="gd-hold-grid">
        {(['AFC', 'NFC'] as const).map((c) => (
          <div key={c}>
            <div className="gd-sub">{c}</div>
            {result[c].map((s) => {
              const id = s.standing.team.id
              const move = s.before == null ? 'in' : s.before > s.seed ? 'up' : s.before < s.seed ? 'down' : ''
              return (
                <div key={id} className="gd-hold-row">
                  <span className="seed-num">{s.seed}</span>
                  <TeamChip teamId={id} size={18} />
                  <span className="muted small">{formatWLT(s.standing.record)}</span>
                  {move && (
                    <span className={`gd-move ${move}`}>
                      {move === 'in' ? 'IN' : move === 'up' ? `▲${s.before! - s.seed}` : `▼${s.seed - s.before!}`}
                    </span>
                  )}
                </div>
              )
            })}
            {(c === 'AFC' ? result.outAFC : result.outNFC).map((id) => (
              <div key={id} className="gd-hold-row out">
                <span className="seed-num">–</span>
                <TeamChip teamId={id} size={18} />
                <span className="gd-move down">OUT</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  )
}

// ---------- view ----------

/** 10s while games are live, 30s just before kickoff, otherwise every 5 minutes. */
function scoreboardInterval(b: Scoreboard | null) {
  if (!b) return 30_000 // retry after an error
  if (b.games.some((g) => g.state === 'in')) return SCOREBOARD_LIVE_MS
  const soon = b.games.some((g) => g.state === 'pre' && new Date(g.date).getTime() - Date.now() < 30 * 60_000)
  return soon ? 30_000 : 5 * 60_000
}

/** A finished game to open, from a team's schedule (any week). */
export interface GameDayMatch {
  week: number
  away: string
  home: string
}

export function GameDayView({
  season,
  initialGame,
  initialMatch,
}: {
  season: SeasonData
  initialGame?: string
  initialMatch?: GameDayMatch
}) {
  // null = ESPN's current scoreboard; a number = that regular-season week.
  const [week, setWeek] = useState<number | null>(initialMatch?.week ?? null)
  const board = usePolling(
    (signal) => (week == null ? fetchScoreboard(signal) : fetchWeekScoreboard(season.season, week, signal)),
    scoreboardInterval,
  )
  const [picks] = useLocalStorage<Record<string, string>>(`nflv.pickem.${season.season}`, {})
  const [selected, setSelected] = useState<string | null>(initialGame ?? null)
  // On phones the game list sits above the details, so jump down to the game that was tapped.
  const pickGame = (id: string) => {
    setSelected(id)
    if (window.matchMedia('(max-width: 1100px)').matches) {
      requestAnimationFrame(() => document.querySelector('.gd-main')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    }
  }
  // Opened from Home with a game: once the scoreboard loads, jump to that game's details.
  const jumped = useRef(!initialGame && !initialMatch)
  const loaded = !!board.data
  useEffect(() => {
    if (jumped.current || !loaded) return
    jumped.current = true
    requestAnimationFrame(() => document.querySelector('.gd-main')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }, [loaded])
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  const b = board.data
  const games = useMemo(() => [...(b?.games ?? [])].sort((x, y) => ORDER[x.state] - ORDER[y.state] || x.date.localeCompare(y.date)), [b])
  const pickFor = (g: LiveGame) => {
    const ours = matchGame(season.games, g)
    return ours ? picks[ours.id] : undefined
  }
  const matched = initialMatch && games.find((g) => g.away.team === initialMatch.away && g.home.team === initialMatch.home)
  const current =
    games.find((g) => g.id === selected) ??
    (selected == null ? matched : undefined) ??
    games.find((g) => g.state === 'in') ??
    games.find((g) => g.state === 'pre') ??
    games.at(-1)
  const live = games.filter((g) => g.state === 'in').length
  // ENDZONE only exists when several games are on at once.
  const ezGames = useMemo(() => endzoneGames(games), [games])
  const [view, setView] = useState<'games' | 'endzone'>('games')
  const showEz = view === 'endzone' && ezGames.length > 0
  const openFromEz = (id: string) => {
    setView('games')
    setSelected(id)
    requestAnimationFrame(() => document.querySelector('.gd-main')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }
  const groups: [string, LiveGame[]][] = [
    ['Live', games.filter((g) => g.state === 'in')],
    ['Upcoming', games.filter((g) => g.state === 'pre')],
    ['Final', games.filter((g) => g.state === 'post')],
  ]

  return (
    <div className="gameday">
      <section className="panel gd-toolbar">
        <div className="gd-toolbar-row">
          <h2>
            {b ? `${b.seasonType === 3 ? 'Playoffs' : 'Week'} ${b.week}` : 'Game Day'}
            {live > 0 && (
              <span className="gd-live-badge">
                <span className="live-dot" /> {live} live
              </span>
            )}
          </h2>
          <span className="muted small">
            {board.loading ? 'Refreshing…' : `Updated ${agoText(board.updatedAt, now)}`}
            {' · '}
            {live > 0 ? `auto-refresh every ${SCOREBOARD_LIVE_MS / 1000}s` : 'refreshes faster when games are live'}
            {board.error && <span className="gd-err"> · {board.error}</span>}
          </span>
          {ezGames.length > 0 && (
            <div className="gd-viewtoggle" role="tablist" aria-label="View">
              <button role="tab" aria-selected={!showEz} className={!showEz ? 'on' : ''} onClick={() => setView('games')}>
                Games
              </button>
              <button role="tab" aria-selected={showEz} className={`ez-btn ${showEz ? 'on' : ''}`} onClick={() => setView('endzone')}>
                ENDZONE
              </button>
            </div>
          )}
          {week != null && (
            <button
              className="secondary"
              onClick={() => {
                setWeek(null)
                setSelected(null)
                board.refresh()
              }}
            >
              ← This week’s games
            </button>
          )}
          <button className="secondary" style={{ marginLeft: 'auto' }} onClick={board.refresh}>
            ↻ Refresh
          </button>
        </div>
        {b && b.byes.length > 0 && (
          <div className="muted small gd-byes">
            Bye:{' '}
            {b.byes.map((t) => (
              <TeamChip key={t} teamId={t} size={16} />
            ))}
          </div>
        )}
      </section>

      {!b && !board.error && <div className="panel muted">Loading this week’s games…</div>}
      {!b && board.error && <div className="panel muted">Couldn’t reach the live scoreboard ({board.error}). Retrying…</div>}

      {b && showEz && <Endzone games={ezGames} onOpen={openFromEz} />}

      {b && !showEz && (
        <div className="gd-layout">
          <aside className="gd-list">
            {groups.map(
              ([label, list]) =>
                list.length > 0 && (
                  <div key={label}>
                    <div className="round-title gd-group">{label}</div>
                    {list.map((g) => (
                      <GameRow key={g.id} g={g} selected={g.id === current?.id} pick={pickFor(g)} onClick={() => pickGame(g.id)} />
                    ))}
                  </div>
                ),
            )}
          </aside>
          <BackToGames />
          <main className="gd-main">
            <button className="secondary gd-back" onClick={scrollToGames}>
              ↑ All games
            </button>
            {current && (
              <GameDetail key={current.id} game={current} ours={matchGame(season.games, current)} pick={pickFor(current)} now={now} />
            )}
            <IfScoresHold season={season} board={b} />
            <p className="muted small">
              Live data from ESPN’s public scoreboard; it can run a few seconds to ~30 seconds behind the broadcast.
            </p>
          </main>
        </div>
      )}
    </div>
  )
}
