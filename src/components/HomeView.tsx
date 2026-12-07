// Home: a fast information hub. Upcoming games first (time, favorite, odds,
// weather, dome), then a small version of every other tab with a link into it.
// Everything here uses real results only (no picks or what-ifs).

import { useMemo, useState, type ReactNode } from 'react'
import { FANTASY, GAME_WEATHER, INJURIES, LEADERS } from '../data/context'
import { CONFERENCES, TEAM_BY_ID } from '../data/teams'
import { clinchMarker, GOAL_LABEL, type TeamClinch } from '../lib/clinching'
import { fetchWeekScoreboard, type LiveGame, type Scoreboard } from '../lib/espnLive'
import { fetchNews } from '../lib/espnNews'
import { favorite, formatML, impliedProbs, spreadText } from '../lib/matchup'
import { nameKey } from '../lib/names'
import { formatWLT, isFinal, type Standings } from '../lib/standings'
import { dateCT, kickoffDate, timeCT } from '../lib/time'
import { useIsPhone } from '../lib/useMediaQuery'
import { usePolling } from '../lib/usePolling'
import type { Conference, Game, PlayoffSeed } from '../types'
import { CompactBracket } from './CompactBracket'
import { ConferenceStandings } from './ConferenceStandings'
import { DivisionGrid } from './DivisionGrid'
import { sourcesDisagree, useEspnLine } from '../lib/lineCheck'
import { LineDisagreement } from './LineCheck'
import { InjuryReport } from './InjuryReport'
import { TeamChip } from './TeamChip'
import { TeamLogo } from './TeamLogo'

/** Which game to open in the target tab. */
export interface HomeFocus {
  gameId?: string // nflverse id (Pick'em)
  week?: number
  espnId?: string // ESPN event id (Game Day)
}

export type HomeLink = 'gameday' | 'fantasy' | 'pickem' | 'facts' | 'clinching' | 'bracket'

interface Props {
  season: number
  games: Game[] // real games only
  weeks: number[]
  currentWeek: number
  standings: Standings
  clinch: Map<string, TeamClinch>
  seeds: Record<Conference, PlayoffSeed[]>
  go: (tab: HomeLink, focus?: HomeFocus) => void
}

/** Panel with a title and a "see more" link into the full tab. */
function Card({
  title,
  link,
  go,
  to,
  className = '',
  children,
}: {
  title: ReactNode
  link: string
  to: HomeLink
  go: Props['go']
  className?: string
  children: ReactNode
}) {
  return (
    <section className={`panel home-card ${className}`}>
      <div className="home-card-head">
        <h2 className="caps">{title}</h2>
        <button className="link-btn home-more" onClick={() => go(to)}>
          {link} ›
        </button>
      </div>
      {children}
    </section>
  )
}

// ---------- games ----------

function weatherIcon(text: string) {
  const t = text.toLowerCase()
  if (/thunder|storm/.test(t)) return '⛈️'
  if (/snow|flurr|sleet|ice/.test(t)) return '🌨️'
  if (/rain|shower|drizzle/.test(t)) return '🌧️'
  if (/fog|haze/.test(t)) return '🌫️'
  if (/sunny|clear/.test(t) && !/cloud/.test(t)) return '☀️'
  if (/partly|intermittent|mostly sunny/.test(t)) return '⛅'
  if (/cloud|overcast/.test(t)) return '☁️'
  return '🌤️'
}

/** Home stadiums with a dome or roof, used when ESPN's venue data isn't available. */
const ROOFED = new Set(['ARI', 'ATL', 'DAL', 'DET', 'HOU', 'IND', 'LA', 'LAC', 'LV', 'MIN', 'NO'])

function Conditions({ g, live, final }: { g: Game; live?: LiveGame; final: boolean }) {
  // Finished games: ESPN drops its forecast, so use the weather recorded during the game.
  const recorded = final ? GAME_WEATHER.games[g.id] : undefined
  if (recorded) {
    const roof = ROOFED.has(g.home) ? 'Roof open' : 'Outdoors'
    return (
      <span className="hg-cond" title={`Recorded at the stadium during the game (${GAME_WEATHER.source})`}>
        {weatherIcon(recorded.text)} {roof} · {recorded.temp}° {recorded.text}
        {recorded.wind >= 10 ? ` · ${recorded.wind} mph wind` : ''}
      </span>
    )
  }
  // nflverse's per-game roof beats ESPN's venue flag (ESPN calls SoFi open-air).
  const indoor = (final && GAME_WEATHER.indoor?.includes(g.id)) || (live ? live.indoor : ROOFED.has(g.home))
  if (indoor) return <span className="hg-cond dome">🏟️ Dome · no weather</span>
  if (live?.weather)
    return (
      <span className="hg-cond">
        🌤️ Outdoors · {weatherIcon(live.weather)} {live.weather}
      </span>
    )
  return <span className="hg-cond">🌤️ Outdoors{final ? '' : ' · forecast closer to kickoff'}</span>
}

function GameCard({
  g,
  live,
  current,
  standings,
  go,
}: {
  g: Game
  live?: LiveGame
  current: boolean
  standings: Standings
  go: Props['go']
}) {
  const final = isFinal(g) || live?.state === 'post'
  const inProgress = live?.state === 'in'
  const fav = final ? null : favorite(g)
  const lineFav = favorite(g) // pre-game favorite, kept after the game for the upset note
  const probs = impliedProbs(g)
  const kick = live ? new Date(live.date) : kickoffDate(g)
  const score = (side: 'away' | 'home') =>
    side === 'home'
      ? (g.homeScore ?? (live && live.state !== 'pre' ? live.home.score : null))
      : (g.awayScore ?? (live && live.state !== 'pre' ? live.away.score : null))
  const as = score('away')
  const hs = score('home')
  const winner = final && as != null && hs != null && as !== hs ? (as > hs ? g.away : g.home) : null
  const upset = !!(winner && lineFav && winner !== lineFav)
  // Finished games keep ESPN's line only in its game summary: check it for upsets and close lines,
  // where the two sources are most likely to disagree on the favorite.
  const finalLine = useEspnLine(live?.id, final && (upset || (g.spread != null && Math.abs(g.spread) <= 3)))
  const espnLine = final ? finalLine : live?.line
  const disagree = !!espnLine && sourcesDisagree(g, espnLine)

  const row = (side: 'away' | 'home') => {
    const id = side === 'home' ? g.home : g.away
    const s = standings.byId.get(id)
    const sc = side === 'home' ? hs : as
    const p = probs ? probs[side] : null
    return (
      <div className={`hg-team ${winner === id ? 'won' : winner ? 'lost' : ''} ${fav === id ? 'fav' : ''}`}>
        <TeamChip teamId={id} label="name" size={26} />
        <span className="hg-rec">{s ? formatWLT(s.record) : ''}</span>
        {fav === id && <span className="gp-fav">FAV</span>}
        <span className="hg-right">
          {sc != null ? (
            <b className="hg-score">{sc}</b>
          ) : (
            p != null && <span className={`hg-prob ${fav === id ? 'fav' : ''}`}>{Math.round(p * 100)}%</span>
          )}
        </span>
      </div>
    )
  }

  return (
    <article className={`hg-card ${final ? 'final' : ''} ${inProgress ? 'live' : ''} ${upset ? 'upset' : ''}`}>
      <div className="hg-top">
        {inProgress ? (
          <span className="hg-live">● LIVE · {live!.detail}</span>
        ) : final ? (
          <span className="hg-final">
            Final{g.overtime ? '/OT' : ''} · {dateCT(kick)}
          </span>
        ) : (
          <span>
            <b>{dateCT(kick, { weekday: 'short' })}</b> {dateCT(kick, { month: 'short', day: 'numeric' })} · {timeCT(kick)}
          </span>
        )}
        {live?.broadcast && <span className="hg-tv">{live.broadcast}</span>}
      </div>
      {row('away')}
      {row('home')}
      {!final && (
        <div className="hg-odds">
          <span className="hg-line">{spreadText(g)}</span>
          {g.total != null && <span>O/U {g.total}</span>}
          {g.awayMoneyline != null && g.homeMoneyline != null && (
            <span className="muted">
              ML {g.away} {formatML(g.awayMoneyline)} · {g.home} {formatML(g.homeMoneyline)}
            </span>
          )}
        </div>
      )}
      {disagree && <LineDisagreement g={g} espnLine={espnLine!} winner={winner} />}
      {upset && !disagree && (
        <div className="hg-upset">
          ⚠️ <b>Upset:</b> {TEAM_BY_ID.get(winner!)?.name} won as {g.spread ? `a ${Math.abs(g.spread)}-point` : 'the'} underdog
          {g.spread ? '' : ' by the moneyline'} ({spreadText(g)})
        </div>
      )}
      <div className="hg-foot">
        <Conditions g={g} live={live} final={final} />
        <button
          className="link-btn hg-go"
          onClick={() =>
            inProgress || (final && current) ? go('gameday', { espnId: live?.id }) : go('pickem', { gameId: g.id, week: g.week })
          }
        >
          {inProgress ? 'Watch live ›' : final && current ? 'Box score ›' : 'Matchup ›'}
        </button>
      </div>
    </article>
  )
}

function WeekGames({
  season,
  week,
  current,
  games,
  standings,
  go,
}: {
  season: number
  week: number
  current: boolean
  games: Game[]
  standings: Standings
  go: Props['go']
}) {
  const espn = usePolling<Scoreboard>(
    (signal) => fetchWeekScoreboard(season, week, signal),
    (d) => (d?.games.some((x) => x.state === 'in') ? 30_000 : 10 * 60_000),
  )
  const byTeams = useMemo(() => new Map((espn.data?.games ?? []).map((x) => [`${x.away.team}@${x.home.team}`, x])), [espn.data])
  const weekGames = games
    .filter((g) => g.gameType === 'REG' && g.week === week)
    .sort((a, b) => kickoffDate(a).getTime() - kickoffDate(b).getTime())
  const phone = useIsPhone()
  const [all, setAll] = useState(false)
  const SHOW = 6
  // Live games, then upcoming, then finished, so the useful ones are on screen first.
  const rank = (g: Game) => {
    const l = byTeams.get(`${g.away}@${g.home}`)
    return l?.state === 'in' ? 0 : isFinal(g) || l?.state === 'post' ? 2 : 1
  }
  const ordered = [...weekGames].sort((a, b) => rank(a) - rank(b))
  const shown = phone && !all ? ordered.slice(0, SHOW) : ordered
  const byes = espn.data?.byes ?? []

  return (
    <>
      <div className="hg-grid">
        {shown.map((g) => (
          <GameCard key={g.id} g={g} live={byTeams.get(`${g.away}@${g.home}`)} current={current} standings={standings} go={go} />
        ))}
      </div>
      {phone && ordered.length > SHOW && (
        <button className="secondary home-showall" onClick={() => setAll((a) => !a)}>
          {all ? 'Show fewer games ▴' : `Show all ${ordered.length} games ▾`}
        </button>
      )}
      <div className="hg-note muted small">
        {byes.length > 0 && <>Bye: {byes.join(', ')} · </>}
        <span className="gp-fav">FAV</span> = betting favorite · % = win chance implied by the moneyline · ⚠️ Upset = the underdog won ·
        times in Central
        {espn.error && ' · live scores and weather unavailable right now'}
      </div>
    </>
  )
}

function GamesSection({ season, games, weeks, currentWeek, standings, go }: Omit<Props, 'clinch' | 'seeds'>) {
  const [week, setWeek] = useState(currentWeek)
  const i = weeks.indexOf(week)
  const label = week === currentWeek ? 'This week' : week === currentWeek + 1 ? 'Next week' : week === currentWeek - 1 ? 'Last week' : null
  return (
    <section className="panel home-games">
      <div className="home-card-head">
        <h2 className="caps">Games</h2>
        <div className="hg-weeknav">
          <button className="icon-btn" disabled={i <= 0} onClick={() => setWeek(weeks[i - 1])} aria-label="Previous week">
            ‹
          </button>
          <select value={week} onChange={(e) => setWeek(Number(e.target.value))} aria-label="Week">
            {weeks.map((w) => (
              <option key={w} value={w}>
                Week {w}
                {w === currentWeek ? ' (now)' : ''}
              </option>
            ))}
          </select>
          <button className="icon-btn" disabled={i >= weeks.length - 1} onClick={() => setWeek(weeks[i + 1])} aria-label="Next week">
            ›
          </button>
          {label && <span className="hg-weeklabel">{label}</span>}
          {week !== currentWeek && (
            <button className="link-btn" onClick={() => setWeek(currentWeek)}>
              Back to now
            </button>
          )}
        </div>
      </div>
      <WeekGames key={week} season={season} week={week} current={week === currentWeek} games={games} standings={standings} go={go} />
    </section>
  )
}

// ---------- playoff picture ----------

function SeedList({ conf, seeds, clinch }: { conf: Conference; seeds: PlayoffSeed[]; clinch: Map<string, TeamClinch> }) {
  const s = (n: number) => seeds[n - 1]
  const pairs: [number, number][] = [
    [2, 7],
    [3, 6],
    [4, 5],
  ]
  const team = (p: PlayoffSeed | undefined) => {
    if (!p) return <span className="muted">TBD</span>
    const m = clinchMarker(clinch.get(p.standing.team.id))
    return (
      <span className="hp-team">
        <span className={`hp-seed ${p.divisionWinner ? 'gold' : ''}`}>{p.seed}</span>
        <TeamChip teamId={p.standing.team.id} size={20} />
        <span className="muted small">{formatWLT(p.standing.record)}</span>
        {m && <span className={`marker marker-${m}`}>{m}</span>}
      </span>
    )
  }
  return (
    <div className="hp-conf">
      <div className={`hp-conf-head ${conf.toLowerCase()}`}>{conf}</div>
      <div className="hp-bye">
        {team(s(1))} <span className="muted small">bye</span>
      </div>
      {pairs.map(([a, b]) => (
        <div key={a} className="hp-match">
          {team(s(a))}
          <span className="hp-vs">vs</span>
          {team(s(b))}
        </div>
      ))}
    </div>
  )
}

function PlayoffPicture({ seeds, games, clinch, go }: Pick<Props, 'seeds' | 'games' | 'clinch' | 'go'>) {
  const phone = useIsPhone()
  return (
    <Card
      title="Playoff picture · if the season ended today"
      link={phone ? 'Open bracket' : 'Interactive bracket'}
      to="bracket"
      go={go}
      className="home-playoffs"
    >
      {phone ? (
        <>
          <div className="hp-confs">
            {CONFERENCES.map((c) => (
              <SeedList key={c} conf={c} seeds={seeds[c]} clinch={clinch} />
            ))}
          </div>
          <button className="home-cta" onClick={() => go('bracket')}>
            <span className="home-cta-icon">🏆</span>
            <span className="home-cta-text">
              <b>Explore the full bracket</b>
              <span>Tap through each round and pick who advances</span>
            </span>
            <span className="home-cta-arrow">›</span>
          </button>
        </>
      ) : (
        <CompactBracket seeds={seeds} games={games} records />
      )}
      <div className="muted small home-legend">
        Gold seed = division leader · <span className="marker marker-z">z</span> clinched division ·{' '}
        <span className="marker marker-x">x</span> clinched playoffs · real results only
      </div>
    </Card>
  )
}

// ---------- mini tabs ----------

function ClinchMini({ clinch, week, go }: { clinch: Map<string, TeamClinch>; week: number; go: Props['go'] }) {
  const can = [...clinch.values()].filter((c) => c.scenarios.length)
  return (
    <Card title={`Can clinch in Week ${week}`} link="Clinching" to="clinching" go={go}>
      {can.length === 0 ? (
        <p className="muted small">No team can clinch anything this week.</p>
      ) : (
        <div className="home-list">
          {can.slice(0, 8).map((c) => (
            <div key={c.standing.team.id} className="home-row">
              <TeamChip teamId={c.standing.team.id} label="name" size={20} />
              <span className="home-row-sub">{c.scenarios.map((s) => GOAL_LABEL[s.goal]).join(', ')}</span>
            </div>
          ))}
          {can.length > 8 && <div className="muted small">+{can.length - 8} more</div>}
        </div>
      )}
    </Card>
  )
}

function NewsMini({ go }: { go: Props['go'] }) {
  const live = usePolling(fetchNews, () => 10 * 60_000)
  const items = [...(live.data ?? FANTASY.news)].sort((a, b) => b.published.localeCompare(a.published)).slice(0, 4)
  return (
    <Card title="Latest news" link="All news" to="fantasy" go={go}>
      <div className="home-news">
        {items.map((n) => (
          <a key={n.id} href={n.link} target="_blank" rel="noreferrer" className="home-news-item">
            {n.image && <img src={n.image} alt="" loading="lazy" />}
            <span>
              <span className="home-news-head">{n.headline}</span>
              <span className="muted small">
                {dateCT(n.published, { month: 'short', day: 'numeric' })} · {timeCT(n.published)}
              </span>
            </span>
          </a>
        ))}
      </div>
    </Card>
  )
}

const POS_ORDER = ['QB', 'RB', 'WR', 'TE']

function InjuriesMini({ games, week, go }: { games: Game[]; week: number; go: Props['go'] }) {
  const playing = new Set(games.filter((g) => g.gameType === 'REG' && g.week === week && !isFinal(g)).flatMap((g) => [g.away, g.home]))
  const list = Object.entries(INJURIES.teams)
    .filter(([team]) => playing.has(team))
    .flatMap(([team, l]) => l.filter((i) => i.key && i.status !== 'Questionable').map((i) => ({ ...i, team })))
    .sort((a, b) => {
      const pa = POS_ORDER.indexOf(a.pos)
      const pb = POS_ORDER.indexOf(b.pos)
      return (pa < 0 ? 9 : pa) - (pb < 0 ? 9 : pb) || a.status.localeCompare(b.status)
    })
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  const fantasyId = (name: string, pos: string) => FANTASY.players.find((p) => nameKey(p.name, p.pos) === nameKey(name, pos))?.id
  return (
    <Card title={`Key injuries · Week ${INJURIES.week}`} link="Matchups" to="pickem" go={go} className="home-injuries">
      {list.length === 0 ? (
        <p className="muted small">No key players ruled out for the games left this week.</p>
      ) : (
        <div className="home-list">
          {(all ? list : list.slice(0, 8)).map((i) => {
            const k = i.team + i.name
            const open = openKey === k
            return (
              <div key={k} className={`home-inj-item ${open ? 'open' : ''}`}>
                <button className="home-row home-row-btn" onClick={() => setOpenKey(open ? null : k)} aria-expanded={open}>
                  <TeamLogo team={i.team} size={18} />
                  <span className="home-row-main">
                    {i.name} <span className="muted small">{i.pos}</span>
                  </span>
                  <span className={`inj-status home-inj ${i.status.toLowerCase()}`}>{i.status}</span>
                  <span className="muted small home-row-end">{i.injury}</span>
                  <span className="home-row-chev">{open ? '▴' : '▾'}</span>
                </button>
                {open && <InjuryReport p={{ id: fantasyId(i.name, i.pos), name: i.name, pos: i.pos, injury: i.status }} />}
              </div>
            )
          })}
          {list.length > 8 && (
            <button className="link-btn home-inj-more" onClick={() => setAll((a) => !a)}>
              {all ? 'Show fewer' : `Show all ${list.length} key players out or doubtful`}
            </button>
          )}
        </div>
      )}
      <div className="muted small">Tap a player for the full injury report: latest news, typical recovery time and past injuries.</div>
    </Card>
  )
}

function FantasyMini({ go }: { go: Props['go'] }) {
  const week = FANTASY.week
  const [pos, setPos] = useState('RB')
  const top = FANTASY.players
    .filter((p) => p.pos === pos && p.proj[week] != null)
    .sort((a, b) => b.proj[week] - a.proj[week])
    .slice(0, 5)
  return (
    <Card title={`Fantasy · top Week ${week} projections`} link="Fantasy" to="fantasy" go={go}>
      <div className="seg home-seg">
        {POS_ORDER.map((p) => (
          <button key={p} className={p === pos ? 'on' : ''} onClick={() => setPos(p)}>
            {p}
          </button>
        ))}
      </div>
      <div className="home-list">
        {top.map((p, i) => (
          <div key={p.id} className="home-row">
            <span className="home-rank">{i + 1}</span>
            <TeamLogo team={p.team} size={18} />
            <span className="home-row-main">
              {p.name}
              {p.injury && <span className="home-flag"> {p.injury.slice(0, 1)}</span>}
            </span>
            <b className="home-row-end">{p.proj[week].toFixed(1)}</b>
          </div>
        ))}
      </div>
      <div className="muted small">ESPN PPR projections</div>
    </Card>
  )
}

function LeadersMini({ go }: { go: Props['go'] }) {
  const top = <T,>(list: T[], v: (p: T) => number) => {
    const p = [...list].sort((a, b) => v(b) - v(a))[0]
    return p ? { p: p as T & { name: string; team: string }, val: v(p) } : null
  }
  const rows = [
    { label: 'Passing yards', r: top(LEADERS.qb, (p) => p.yds) },
    { label: 'Rushing yards', r: top(LEADERS.rb, (p) => p.yds) },
    { label: 'Receiving yards', r: top([...LEADERS.wr, ...LEADERS.te], (p) => p.yds) },
    { label: 'Sacks', r: top(LEADERS.def, (p) => p.sacks) },
  ]
  return (
    <Card title={`Season leaders · through Week ${LEADERS.throughWeek}`} link="NFL Facts" to="facts" go={go}>
      <div className="home-list">
        {rows.map(
          ({ label, r }) =>
            r && (
              <div key={label} className="home-row">
                <span className="home-row-label muted small">{label}</span>
                <TeamLogo team={r.p.team} size={18} />
                <span className="home-row-main">{r.p.name}</span>
                <b className="home-row-end">{r.val.toLocaleString()}</b>
              </div>
            ),
        )}
      </div>
    </Card>
  )
}

function StandingsMini({ standings, clinch }: Pick<Props, 'standings' | 'clinch'>) {
  const [full, setFull] = useState(false)
  return (
    <section className="panel home-card home-standings">
      <div className="home-card-head">
        <h2 className="caps">Standings</h2>
        <div className="seg">
          <button className={!full ? 'on' : ''} onClick={() => setFull(false)}>
            Divisions
          </button>
          <button className={full ? 'on' : ''} onClick={() => setFull(true)}>
            Full standings
          </button>
        </div>
      </div>
      {full ? (
        <div className="standings-grid">
          <ConferenceStandings conference="AFC" standings={standings} clinch={clinch} />
          <ConferenceStandings conference="NFC" standings={standings} clinch={clinch} />
        </div>
      ) : (
        <DivisionGrid standings={standings} clinch={clinch} />
      )}
    </section>
  )
}

const TEAM_COUNT = TEAM_BY_ID.size

export function HomeView(props: Props) {
  const { games, currentWeek, standings, clinch, seeds, go } = props
  return (
    <div className="home">
      <GamesSection {...props} />
      <PlayoffPicture seeds={seeds} games={games} clinch={clinch} go={go} />
      <div className="home-grid">
        <ClinchMini clinch={clinch} week={currentWeek} go={go} />
        <InjuriesMini games={games} week={currentWeek} go={go} />
        <NewsMini go={go} />
        <FantasyMini go={go} />
        <LeadersMini go={go} />
      </div>
      <StandingsMini standings={standings} clinch={clinch} />
      <p className="muted small home-foot">
        Real results for all {TEAM_COUNT} teams. Pick games and play out the postseason in the Interactive Bracket.
      </p>
    </div>
  )
}
