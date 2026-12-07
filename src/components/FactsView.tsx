import { useState, type ReactNode } from 'react'
import { LEADERS, TEAM_STATS } from '../data/context'
import { TEAM_BY_ID } from '../data/teams'
import { isFinal } from '../lib/standings'
import type { DefLeader, Game, KLeader, QbLeader, RbLeader, RecLeader, TeamExtra, TeamStatLine } from '../types'
import { SortableTable, type Column } from './SortableTable'
import { TeamChip } from './TeamChip'
import { TeamLogo } from './TeamLogo'

type Section = 'quick' | 'offense' | 'defense' | 'qb' | 'rb' | 'wr' | 'te' | 'def' | 'k' | 'special'

const SECTIONS: { id: Section; label: string }[] = [
  { id: 'quick', label: 'Quick facts' },
  { id: 'offense', label: 'Team offense' },
  { id: 'defense', label: 'Team defense' },
  { id: 'qb', label: 'Quarterbacks' },
  { id: 'rb', label: 'Running backs' },
  { id: 'wr', label: 'Wide receivers' },
  { id: 'te', label: 'Tight ends' },
  { id: 'def', label: 'Defensive players' },
  { id: 'k', label: 'Kickers' },
  { id: 'special', label: 'Sacks, kicking & penalties' },
]

interface TeamRow {
  id: string
  s: TeamStatLine
  x: TeamExtra
}

const TEAM_ROWS: TeamRow[] = Object.entries(TEAM_STATS.current.teams).map(([id, s]) => ({
  id,
  s,
  x: LEADERS.teams[id],
}))

const pct = (made: number, att: number) => (att ? Math.round((made / att) * 1000) / 10 : 0)
const signed = (v: number) => (v > 0 ? `+${v}` : String(v))

// ---------- shared cells ----------

interface Who {
  name: string
  team: string
  pos: string
  img?: string
}

function PlayerCell({ p }: { p: Who }) {
  return (
    <span className="fx-player">
      {p.img ? <img src={p.img} alt="" className="fx-head" loading="lazy" /> : <TeamLogo team={p.team} size={22} />}
      <span className="fx-pname">{p.name}</span>
      <TeamChip teamId={p.team} size={14} className="fx-chip" />
    </span>
  )
}

const playerCol = <T extends Who>(): Column<T> => ({
  key: 'name',
  label: 'Player',
  value: (r) => r.name,
  render: (r) => <PlayerCell p={r} />,
  className: 'left',
})
const gamesCol = <T extends { g: number }>(): Column<T> => ({ key: 'g', label: 'G', title: 'Games played', value: (r) => r.g })
const teamCol: Column<TeamRow> = {
  key: 'team',
  label: 'Team',
  value: (r) => TEAM_BY_ID.get(r.id)?.name ?? r.id,
  render: (r) => <TeamChip teamId={r.id} label="name" size={20} />,
  className: 'left',
}
const search = (r: Who) => `${r.name} ${r.team} ${TEAM_BY_ID.get(r.team)?.fullName ?? ''}`

// ---------- column sets ----------

const QB_COLS: Column<QbLeader>[] = [
  playerCol(),
  gamesCol(),
  { key: 'rating', label: 'Rating', title: 'NFL passer rating (max 158.3); default ranking', value: (r) => r.rating },
  { key: 'cmp', label: 'Cmp/Att', title: 'Completions / attempts', value: (r) => r.cmp, render: (r) => `${r.cmp}/${r.att}` },
  { key: 'pct', label: 'Cmp%', value: (r) => r.pct },
  { key: 'yds', label: 'Yds', title: 'Passing yards', value: (r) => r.yds },
  { key: 'ypg', label: 'Yds/G', value: (r) => r.ypg },
  { key: 'ypa', label: 'Y/A', title: 'Yards per pass attempt', value: (r) => r.ypa },
  { key: 'td', label: 'TD', value: (r) => r.td },
  { key: 'int', label: 'INT', value: (r) => r.int, asc: true },
  { key: 'tdint', label: 'TD:INT', value: (r) => (r.int ? r.td / r.int : r.td), render: (r) => `${r.td}:${r.int}` },
  { key: 'sk', label: 'Sacked', value: (r) => r.sk, asc: true },
  { key: 'long40', label: '40+', title: 'Completions of 40+ yards', value: (r) => r.long40 },
  { key: 'epa', label: 'EPA', title: 'Expected points added on passes: total value added above an average play', value: (r) => r.epa },
  { key: 'rushYds', label: 'Rush Yds', value: (r) => r.rushYds },
  { key: 'rushTd', label: 'Rush TD', value: (r) => r.rushTd },
]

const RB_COLS: Column<RbLeader>[] = [
  playerCol(),
  gamesCol(),
  { key: 'yds', label: 'Rush Yds', title: 'Rushing yards; default ranking', value: (r) => r.yds },
  { key: 'car', label: 'Car', title: 'Carries', value: (r) => r.car },
  { key: 'ypc', label: 'Y/C', title: 'Yards per carry', value: (r) => r.ypc },
  { key: 'ypg', label: 'Yds/G', value: (r) => r.ypg },
  { key: 'td', label: 'TD', title: 'Rushing touchdowns', value: (r) => r.td },
  { key: 'fd', label: '1st', title: 'Rushing first downs', value: (r) => r.fd },
  { key: 'long20', label: '20+', title: 'Runs of 20+ yards', value: (r) => r.long20 },
  { key: 'rec', label: 'Rec', value: (r) => r.rec },
  { key: 'recYds', label: 'Rec Yds', value: (r) => r.recYds },
  { key: 'scrim', label: 'Scrim Yds', title: 'Rushing + receiving yards', value: (r) => r.scrim },
  { key: 'tot', label: 'Tot TD', value: (r) => r.td + r.recTd },
  { key: 'fum', label: 'Fum', title: 'Fumbles lost', value: (r) => r.fum, asc: true },
  { key: 'fpts', label: 'PPR', title: 'Fantasy points (PPR)', value: (r) => r.fpts },
]

const REC_COLS: Column<RecLeader>[] = [
  playerCol(),
  gamesCol(),
  { key: 'yds', label: 'Rec Yds', title: 'Receiving yards; default ranking', value: (r) => r.yds },
  { key: 'rec', label: 'Rec', title: 'Receptions', value: (r) => r.rec },
  { key: 'tgt', label: 'Tgt', title: 'Targets', value: (r) => r.tgt },
  { key: 'catchPct', label: 'Catch%', value: (r) => r.catchPct },
  { key: 'ypr', label: 'Y/R', title: 'Yards per reception', value: (r) => r.ypr },
  { key: 'ypg', label: 'Yds/G', value: (r) => r.ypg },
  { key: 'td', label: 'TD', value: (r) => r.td },
  { key: 'yac', label: 'YAC', title: 'Yards after catch', value: (r) => r.yac },
  { key: 'fd', label: '1st', title: 'Receiving first downs', value: (r) => r.fd },
  { key: 'long20', label: '20+', title: 'Catches of 20+ yards', value: (r) => r.long20 },
  { key: 'tgtShare', label: 'Tgt%', title: "Share of the team's targets", value: (r) => r.tgtShare },
  { key: 'fpts', label: 'PPR', title: 'Fantasy points (PPR)', value: (r) => r.fpts },
]

const DEF_COLS: Column<DefLeader>[] = [
  playerCol(),
  { key: 'pos', label: 'Pos', value: (r) => r.pos },
  gamesCol(),
  {
    key: 'impact',
    label: 'Impact',
    title: 'Default ranking: tackles + 2×TFL + 6×sacks + QB hits + 8×INT + 2×passes defended + 5×forced fumbles + 8×TD',
    value: (r) => r.impact,
  },
  { key: 'tkl', label: 'Tkl', title: 'Combined tackles', value: (r) => r.tkl },
  { key: 'solo', label: 'Solo', value: (r) => r.solo },
  { key: 'tfl', label: 'TFL', title: 'Tackles for loss', value: (r) => r.tfl },
  { key: 'sacks', label: 'Sacks', value: (r) => r.sacks },
  { key: 'qbHits', label: 'QB Hits', value: (r) => r.qbHits },
  { key: 'int', label: 'INT', value: (r) => r.int },
  { key: 'pd', label: 'PD', title: 'Passes defended', value: (r) => r.pd },
  { key: 'ff', label: 'FF', title: 'Forced fumbles', value: (r) => r.ff },
  { key: 'fr', label: 'FR', title: 'Fumble recoveries', value: (r) => r.fr },
  { key: 'td', label: 'TD', title: 'Defensive touchdowns', value: (r) => r.td },
]

const K_COLS: Column<KLeader>[] = [
  playerCol(),
  gamesCol(),
  { key: 'fgm', label: 'FGM', title: 'Field goals made; default ranking', value: (r) => r.fgm },
  { key: 'fga', label: 'FGA', value: (r) => r.fga },
  { key: 'fgPct', label: 'FG%', value: (r) => r.fgPct },
  { key: 'fgMiss', label: 'Missed FG', value: (r) => r.fgMiss, asc: true },
  { key: 'long', label: 'Long', value: (r) => r.long },
  { key: 'm40', label: '40-49', title: 'Made from 40-49 yards', value: (r) => r.m40 },
  { key: 'm50', label: '50+', title: 'Made from 50+ yards', value: (r) => r.m50 },
  { key: 'xp', label: 'XP', title: 'Extra points made/attempted', value: (r) => pct(r.xpm, r.xpa), render: (r) => `${r.xpm}/${r.xpa}` },
  { key: 'xpMiss', label: 'Missed XP', value: (r) => r.xpMiss, asc: true },
  { key: 'gw', label: 'GW FG', title: 'Game-winning field goals', value: (r) => r.gw },
  { key: 'pts', label: 'Pts', title: 'Points scored (3×FG + XP)', value: (r) => r.pts },
]

const OFF_COLS: Column<TeamRow>[] = [
  teamCol,
  { key: 'yds', label: 'Yds/G', title: 'Total yards per game; default ranking', value: (r) => r.s.ydsPg },
  { key: 'ppg', label: 'Pts/G', value: (r) => r.s.ppg },
  { key: 'pass', label: 'Pass Yds/G', value: (r) => r.s.passYdsPg },
  { key: 'rush', label: 'Rush Yds/G', value: (r) => r.s.rushYdsPg },
  { key: 'give', label: 'Giveaways', value: (r) => r.x?.giveaways ?? 0, asc: true },
  { key: 'skA', label: 'Sacks Allowed', value: (r) => r.x?.sacksAllowed ?? 0, asc: true },
  { key: 'to', label: 'TO Diff', title: 'Turnover differential', value: (r) => r.s.turnoverDiff, render: (r) => signed(r.s.turnoverDiff) },
  { key: 'pr', label: 'Pass Rk', value: (r) => r.s.rank.passOffense, asc: true },
  { key: 'rr', label: 'Rush Rk', value: (r) => r.s.rank.rushOffense, asc: true },
]

const DEF_TEAM_COLS: Column<TeamRow>[] = [
  teamCol,
  { key: 'yds', label: 'Yds/G Allowed', title: 'Total yards allowed per game; default ranking', value: (r) => r.s.ydsAllowedPg, asc: true },
  { key: 'pa', label: 'Pts/G Allowed', value: (r) => r.s.papg, asc: true },
  { key: 'pass', label: 'Pass Yds/G', value: (r) => r.s.passAllowedPg, asc: true },
  { key: 'rush', label: 'Rush Yds/G', value: (r) => r.s.rushAllowedPg, asc: true },
  { key: 'sacks', label: 'Sacks', value: (r) => r.x?.sacks ?? 0 },
  { key: 'ints', label: 'INT', value: (r) => r.x?.ints ?? 0 },
  { key: 'take', label: 'Takeaways', value: (r) => r.x?.takeaways ?? 0 },
  { key: 'dtd', label: 'Def TD', value: (r) => r.x?.defTds ?? 0 },
  { key: 'pr', label: 'Pass D Rk', value: (r) => r.s.rank.passDefense, asc: true },
  { key: 'rr', label: 'Run D Rk', value: (r) => r.s.rank.rushDefense, asc: true },
]

const SPECIAL_COLS: Column<TeamRow>[] = [
  teamCol,
  { key: 'sacks', label: 'Sacks', title: 'Sacks by the defense; default ranking', value: (r) => r.x?.sacks ?? 0 },
  { key: 'skA', label: 'Sacks Allowed', value: (r) => r.x?.sacksAllowed ?? 0, asc: true },
  { key: 'fgm', label: 'FGM', value: (r) => r.x?.fgMade ?? 0 },
  { key: 'fga', label: 'FGA', value: (r) => r.x?.fgAtt ?? 0 },
  { key: 'fgp', label: 'FG%', value: (r) => pct(r.x?.fgMade ?? 0, r.x?.fgAtt ?? 0) },
  { key: 'fgmiss', label: 'Missed FG', value: (r) => r.x?.fgMissed ?? 0, asc: true },
  { key: 'long', label: 'Long FG', value: (r) => r.x?.fgLong ?? 0 },
  { key: 'xp', label: 'XP', value: (r) => pct(r.x?.xpMade ?? 0, r.x?.xpAtt ?? 0), render: (r) => `${r.x?.xpMade ?? 0}/${r.x?.xpAtt ?? 0}` },
  { key: 'pen', label: 'Penalties', value: (r) => r.x?.penalties ?? 0, asc: true },
  { key: 'penY', label: 'Pen Yds', value: (r) => r.x?.penaltyYds ?? 0, asc: true },
]

// ---------- quick facts ----------

interface FactEntry {
  key: string
  who: ReactNode
  value: string
}

function FactCard({ title, entries, note }: { title: string; entries: FactEntry[]; note?: string }) {
  if (!entries.length) return null
  const [first, ...rest] = entries
  return (
    <div className="fx-card">
      <div className="round-title">{title}</div>
      <div className="fx-top">
        <div className="fx-top-who">{first.who}</div>
        <div className="fx-top-val">{first.value}</div>
      </div>
      {rest.map((e) => (
        <div key={e.key} className="fx-row">
          <span className="fx-row-who">{e.who}</span>
          <span className="fx-row-val">{e.value}</span>
        </div>
      ))}
      {note && <div className="muted small fx-note">{note}</div>}
    </div>
  )
}

function topPlayers<T extends Who & { id: string }>(list: T[], val: (r: T) => number, fmt: (r: T) => string, n = 3): FactEntry[] {
  return [...list]
    .sort((a, b) => val(b) - val(a))
    .slice(0, n)
    .map((p) => ({ key: p.id, who: <PlayerCell p={p} />, value: fmt(p) }))
}

function topTeams(val: (r: TeamRow) => number, fmt: (r: TeamRow) => string, low = false, n = 3): FactEntry[] {
  return [...TEAM_ROWS]
    .sort((a, b) => (low ? val(a) - val(b) : val(b) - val(a)))
    .slice(0, n)
    .map((r) => ({ key: r.id, who: <TeamChip teamId={r.id} label="name" size={20} />, value: fmt(r) }))
}

function gameEntry(g: Game, value: string): FactEntry {
  const homeWon = g.homeScore! >= g.awayScore!
  const [w, l] = homeWon ? [g.home, g.away] : [g.away, g.home]
  const [ws, ls] = homeWon ? [g.homeScore, g.awayScore] : [g.awayScore, g.homeScore]
  return {
    key: g.id,
    who: (
      <span className="fx-game">
        <TeamChip teamId={w} size={18} /> {ws}–{ls} <TeamChip teamId={l} size={18} />
        <span className="muted small"> Wk {g.week}</span>
      </span>
    ),
    value,
  }
}

/** Active win / loss streaks from finished regular-season games. */
function streaks(games: Game[]) {
  const byTeam = new Map<string, ('W' | 'L' | 'T')[]>()
  const finals = games.filter((g) => g.gameType === 'REG' && isFinal(g)).sort((a, b) => a.week - b.week)
  for (const g of finals) {
    for (const [me, mine, theirs] of [
      [g.home, g.homeScore!, g.awayScore!],
      [g.away, g.awayScore!, g.homeScore!],
    ] as const) {
      const list = byTeam.get(me) ?? []
      list.push(mine > theirs ? 'W' : mine < theirs ? 'L' : 'T')
      byTeam.set(me, list)
    }
  }
  return [...byTeam.entries()].map(([id, res]) => {
    const last = res.at(-1)!
    let len = 0
    for (let i = res.length - 1; i >= 0 && res[i] === last; i--) len++
    return { id, kind: last, len }
  })
}

function QuickFacts({ games }: { games: Game[] }) {
  const receivers = [...LEADERS.wr, ...LEADERS.te]
  const finals = games.filter((g) => g.gameType === 'REG' && isFinal(g))
  const margin = (g: Game) => Math.abs(g.homeScore! - g.awayScore!)
  const total = (g: Game) => g.homeScore! + g.awayScore!
  const st = streaks(games)
  const streakEntries = (kind: 'W' | 'L') =>
    st
      .filter((s) => s.kind === kind)
      .sort((a, b) => b.len - a.len)
      .slice(0, 3)
      .map((s) => ({ key: s.id, who: <TeamChip teamId={s.id} label="name" size={20} />, value: `${s.len} ${kind === 'W' ? 'W' : 'L'}` }))
  const kickMisses = LEADERS.k.map((k) => ({ ...k, misses: k.fgMiss + k.xpMiss }))
  const minFga = Math.max(5, Math.round(LEADERS.throughWeek * 1.2))

  return (
    <div className="fx-cards">
      <FactCard title="Passing yards" entries={topPlayers(LEADERS.qb, (r) => r.yds, (r) => `${r.yds.toLocaleString()}`)} />
      <FactCard title="Passing touchdowns" entries={topPlayers(LEADERS.qb, (r) => r.td, (r) => `${r.td} TD`)} />
      <FactCard title="Best passer rating" entries={topPlayers(LEADERS.qb, (r) => r.rating, (r) => r.rating.toFixed(1))} />
      <FactCard title="Most interceptions thrown" entries={topPlayers(LEADERS.qb, (r) => r.int, (r) => `${r.int} INT`)} />
      <FactCard title="Rushing yards" entries={topPlayers(LEADERS.rb, (r) => r.yds, (r) => r.yds.toLocaleString())} note="Running backs" />
      <FactCard title="Rushing touchdowns" entries={topPlayers(LEADERS.rb, (r) => r.td, (r) => `${r.td} TD`)} note="Running backs" />
      <FactCard title="Receiving yards" entries={topPlayers(receivers, (r) => r.yds, (r) => r.yds.toLocaleString())} />
      <FactCard title="Receptions" entries={topPlayers(receivers, (r) => r.rec, (r) => `${r.rec}`)} />
      <FactCard title="Receiving touchdowns" entries={topPlayers(receivers, (r) => r.td, (r) => `${r.td} TD`)} />
      <FactCard title="Sacks (player)" entries={topPlayers(LEADERS.def, (r) => r.sacks, (r) => `${r.sacks}`)} />
      <FactCard title="Interceptions (player)" entries={topPlayers(LEADERS.def, (r) => r.int, (r) => `${r.int}`)} />
      <FactCard title="Tackles" entries={topPlayers(LEADERS.def, (r) => r.tkl, (r) => `${r.tkl}`)} />
      <FactCard title="Forced fumbles" entries={topPlayers(LEADERS.def, (r) => r.ff, (r) => `${r.ff}`)} />
      <FactCard title="Sacks (team)" entries={topTeams((r) => r.x?.sacks ?? 0, (r) => `${r.x?.sacks ?? 0}`)} />
      <FactCard title="Most sacks allowed" entries={topTeams((r) => r.x?.sacksAllowed ?? 0, (r) => `${r.x?.sacksAllowed ?? 0}`)} />
      <FactCard title="Takeaways (team)" entries={topTeams((r) => r.x?.takeaways ?? 0, (r) => `${r.x?.takeaways ?? 0}`)} />
      <FactCard title="Field goals made" entries={topPlayers(LEADERS.k, (r) => r.fgm, (r) => `${r.fgm}/${r.fga}`)} />
      <FactCard title="Longest field goal" entries={topPlayers(LEADERS.k, (r) => r.long, (r) => `${r.long} yds`)} />
      <FactCard title="50+ yard field goals" entries={topPlayers(LEADERS.k, (r) => r.m50, (r) => `${r.m50}`)} />
      <FactCard
        title="Most missed kicks"
        entries={topPlayers(kickMisses, (r) => r.misses, (r) => `${r.fgMiss} FG · ${r.xpMiss} XP`)}
        note="Missed field goals + extra points"
      />
      <FactCard
        title="Most accurate kicker"
        entries={topPlayers(
          LEADERS.k.filter((k) => k.fga >= minFga),
          (r) => r.fgPct + r.fgm / 1000,
          (r) => `${r.fgPct}%`,
        )}
        note={`Min. ${minFga} attempts`}
      />
      <FactCard title="Highest-scoring offense" entries={topTeams((r) => r.s.ppg, (r) => `${r.s.ppg} ppg`)} />
      <FactCard title="Stingiest defense" entries={topTeams((r) => r.s.papg, (r) => `${r.s.papg} allowed`, true)} />
      <FactCard title="Best turnover margin" entries={topTeams((r) => r.s.turnoverDiff, (r) => signed(r.s.turnoverDiff))} />
      <FactCard title="Most penalized" entries={topTeams((r) => r.x?.penaltyYds ?? 0, (r) => `${r.x?.penalties ?? 0} for ${r.x?.penaltyYds ?? 0} yds`)} />
      <FactCard
        title="Biggest blowouts"
        entries={[...finals].sort((a, b) => margin(b) - margin(a)).slice(0, 3).map((g) => gameEntry(g, `+${margin(g)}`))}
      />
      <FactCard
        title="Highest-scoring games"
        entries={[...finals].sort((a, b) => total(b) - total(a)).slice(0, 3).map((g) => gameEntry(g, `${total(g)} pts`))}
      />
      <FactCard title="Longest active win streak" entries={streakEntries('W')} />
      <FactCard title="Longest active losing streak" entries={streakEntries('L')} />
    </div>
  )
}

// ---------- view ----------

const BLURB: Record<Exclude<Section, 'quick'>, string> = {
  offense: 'All 32 teams, ranked by total yards per game. Click any column to re-rank by it.',
  defense: 'All 32 teams, ranked by fewest yards allowed per game, with sacks and takeaways.',
  qb: 'Ranked by NFL passer rating, which combines completion %, yards per attempt, TD rate and INT rate. Qualified passers only (about 14 attempts per team game).',
  rb: 'Ranked by rushing yards. Yards per carry, touchdowns, first downs and receiving work show why. Qualified backs only (about 4 carries per team game).',
  wr: 'Top 60 receivers by receiving yards. Targets, catch rate, yards after catch and target share show how they get there.',
  te: 'Top 35 tight ends by receiving yards.',
  def: 'Top 150 defenders by an impact score that weighs tackles, sacks, takeaways and big plays. Sort by any column for pure tackles, sacks, INTs and more.',
  k: 'Every kicker with an attempt, ranked by field goals made. Sort by Missed FG or FG% to see who’s struggling.',
  special: 'All 32 teams: pass rush, protection, kicking and discipline. Ranked by sacks.',
}

export function FactsView({ games }: { games: Game[] }) {
  const [section, setSection] = useState<Section>('quick')
  const rowLimit = 25

  return (
    <div className="facts">
      <section className="panel fx-toolbar">
        <div className="fx-nav">
          {SECTIONS.map((s) => (
            <button key={s.id} className={`fx-pill ${section === s.id ? 'on' : ''}`} onClick={() => setSection(s.id)}>
              {s.label}
            </button>
          ))}
        </div>
        <p className="muted small">
          {LEADERS.season} regular season through Week {LEADERS.throughWeek} · nflverse stats.{' '}
          {section !== 'quick' && BLURB[section]}
        </p>
      </section>

      <section className="panel">
        {section === 'quick' && <QuickFacts games={games} />}
        {section === 'offense' && <SortableTable rows={TEAM_ROWS} columns={OFF_COLS} rowKey={(r) => r.id} defaultSort="yds" />}
        {section === 'defense' && <SortableTable rows={TEAM_ROWS} columns={DEF_TEAM_COLS} rowKey={(r) => r.id} defaultSort="yds" />}
        {section === 'special' && <SortableTable rows={TEAM_ROWS} columns={SPECIAL_COLS} rowKey={(r) => r.id} defaultSort="sacks" />}
        {section === 'qb' && (
          <SortableTable rows={LEADERS.qb} columns={QB_COLS} rowKey={(r) => r.id} defaultSort="rating" searchText={search} />
        )}
        {section === 'rb' && (
          <SortableTable rows={LEADERS.rb} columns={RB_COLS} rowKey={(r) => r.id} defaultSort="yds" limit={rowLimit} searchText={search} />
        )}
        {section === 'wr' && (
          <SortableTable rows={LEADERS.wr} columns={REC_COLS} rowKey={(r) => r.id} defaultSort="yds" limit={rowLimit} searchText={search} />
        )}
        {section === 'te' && (
          <SortableTable rows={LEADERS.te} columns={REC_COLS} rowKey={(r) => r.id} defaultSort="yds" limit={rowLimit} searchText={search} />
        )}
        {section === 'def' && (
          <SortableTable rows={LEADERS.def} columns={DEF_COLS} rowKey={(r) => r.id} defaultSort="impact" limit={50} searchText={search} />
        )}
        {section === 'k' && <SortableTable rows={LEADERS.k} columns={K_COLS} rowKey={(r) => r.id} defaultSort="fgm" searchText={search} />}
      </section>
    </div>
  )
}
