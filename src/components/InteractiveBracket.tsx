import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { TEAM_BY_ID } from '../data/teams'
import {
  advanceTeam,
  buildBracket,
  chalkPicks,
  favoritePicks,
  playoffOdds,
  prunePicks,
  ROUND_ORDER,
  simulatePlayoffs,
  type AdvanceTarget,
  type BracketPicks,
  type Matchup,
  type PlayoffOdds,
} from '../lib/bracket'
import { teamDragProps, useTeamDrop } from '../lib/dnd'
import { matchupProb } from '../lib/ratings'
import { formatWLT } from '../lib/standings'
import type { Conference, Game, PlayoffSeed } from '../types'
import type { SeedDrop } from './CompactBracket'
import { PlayoffOddsChart } from './PlayoffOddsChart'
import { TeamChip } from './TeamChip'
import { TeamLogo } from './TeamLogo'

interface Props {
  seeds: Record<Conference, PlayoffSeed[]> // "if the season ended today" (maybe custom)
  ranking: Record<Conference, PlayoffSeed[]> // full 1-16 order, for the "in the hunt" lists
  games: Game[]
  ratings: Map<string, number>
  picks: BracketPicks
  setPicks: (update: BracketPicks | ((prev: BracketPicks) => BracketPicks)) => void
  seedingFinal: boolean
  customSeeds: boolean
  onSeedDrop: SeedDrop
  onResetSeeds: () => void
}

const STEP_MS = 650
const RUNS = 1000
const ROUND_NAME: Record<AdvanceTarget, string> = {
  WC: 'Wild Card',
  DIV: 'Divisional round',
  CON: 'Conference Championship',
  SB: 'Super Bowl',
  CHAMP: 'champion',
}
const teamName = (id: string) => TEAM_BY_ID.get(id)?.name ?? id
const pctText = (p: number) => `${Math.round(p * 100)}%`

// ---------- slots ----------

interface SlotProps {
  m: Matchup
  s?: PlayoffSeed
  isTop: boolean
  prob?: number
  onPick: (m: Matchup, teamId: string) => void
  onDropTeam: (m: Matchup, slotSeed: PlayoffSeed | undefined, isTop: boolean, teamId: string) => void
}

function Slot({ m, s, isTop, prob, onPick, onDropTeam }: SlotProps) {
  const { over, dropProps } = useTeamDrop(m.locked ? undefined : (id) => onDropTeam(m, s, isTop, id))
  if (!s) {
    return (
      <div className={`ib-slot tbd ${over ? 'drag-over' : ''}`} {...dropProps}>
        <span className="muted">Drop a team here</span>
      </div>
    )
  }
  const t = s.standing.team
  const state = m.winner ? (m.winner.standing.team.id === t.id ? 'won' : 'lost') : ''
  const canPick = !!(m.top && m.bottom) && !m.locked
  return (
    <div
      role="button"
      tabIndex={0}
      className={`ib-slot ${state} ${canPick ? 'pickable' : ''} ${over ? 'drag-over' : ''}`}
      style={{ '--team': t.color } as CSSProperties}
      onClick={() => canPick && onPick(m, t.id)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && canPick && (e.preventDefault(), onPick(m, t.id))}
      title={canPick ? `Click to pick ${t.name} · drag to a later round to advance them` : t.fullName}
      {...teamDragProps(t.id)}
      {...dropProps}
    >
      <span className="ib-seed">{s.seed}</span>
      <TeamLogo team={t} size={26} title={false} />
      <span className="ib-name">
        {t.name}
        <span className="ib-rec">{formatWLT(s.standing.record)}</span>
      </span>
      {prob !== undefined && !m.winner && <span className="ib-prob">{pctText(prob)}</span>}
      {state === 'won' && <span className="ib-check">✓</span>}
    </div>
  )
}

function MatchupCard({
  m,
  ratings,
  onPick,
  onDropTeam,
}: {
  m: Matchup
  ratings: Map<string, number>
  onPick: SlotProps['onPick']
  onDropTeam: SlotProps['onDropTeam']
}) {
  const p = m.top && m.bottom ? matchupProb(m.top.standing.team.id, m.bottom.standing.team.id, ratings, m.round === 'SB') : undefined
  return (
    <div className={`ib-matchup ${m.locked ? 'locked' : ''} ${m.winner ? 'decided' : ''}`}>
      {m.locked && <span className="ib-final">FINAL</span>}
      <Slot m={m} s={m.top} isTop prob={p} onPick={onPick} onDropTeam={onDropTeam} />
      <Slot m={m} s={m.bottom} isTop={false} prob={p === undefined ? undefined : 1 - p} onPick={onPick} onDropTeam={onDropTeam} />
    </div>
  )
}

function Column({
  title,
  sub,
  matchups,
  ...rest
}: {
  title: string
  sub?: string
  matchups: Matchup[]
  ratings: Map<string, number>
  onPick: SlotProps['onPick']
  onDropTeam: SlotProps['onDropTeam']
}) {
  return (
    <div className="ib-col">
      <div className="ib-col-head">
        <div className="round-title">{title}</div>
        {sub && <div className="muted small">{sub}</div>}
      </div>
      <div className="ib-col-games">
        {matchups.map((m) => (
          <MatchupCard key={m.slot} m={m} {...rest} />
        ))}
      </div>
    </div>
  )
}

function ChampionDrop({ champ, onDrop }: { champ?: PlayoffSeed; onDrop: (teamId: string) => void }) {
  const { over, dropProps } = useTeamDrop(onDrop)
  const t = champ?.standing.team
  return (
    <div
      key={t?.id ?? 'none'}
      className={`ib-champion ${t ? 'set' : ''} ${over ? 'drag-over' : ''}`}
      style={t ? ({ '--team': t.color } as CSSProperties) : undefined}
      {...dropProps}
    >
      {t ? (
        <>
          <div className="ib-trophy">🏆</div>
          <TeamLogo team={t} size={72} />
          <div className="champ-name">{t.fullName}</div>
          <div className="round-title">Super Bowl champion</div>
        </>
      ) : (
        <>
          <div className="ib-trophy dim">🏆</div>
          <div className="muted small">Drag a team here to make them champion, or pick every round.</div>
        </>
      )}
    </div>
  )
}

function HuntList({ conf, teams }: { conf: Conference; teams: PlayoffSeed[] }) {
  return (
    <div className="ib-hunt">
      <div className="round-title">
        {conf} in the hunt <span className="muted">· drag onto a {conf} Wild Card team to swap them in</span>
      </div>
      <div className="ib-hunt-list">
        {teams.map((s) => (
          <span key={s.standing.team.id} className="ib-hunt-chip" {...teamDragProps(s.standing.team.id)}>
            <span className="ib-seed small">{s.seed}</span>
            <TeamChip teamId={s.standing.team.id} size={18} />
            <span className="muted small">{formatWLT(s.standing.record)}</span>
          </span>
        ))}
      </div>
    </div>
  )
}

// ---------- view ----------

export function InteractiveBracket({
  seeds,
  ranking,
  games,
  ratings,
  picks,
  setPicks,
  seedingFinal,
  customSeeds,
  onSeedDrop,
  onResetSeeds,
}: Props) {
  const [message, setMessage] = useState<string | null>(null)
  const [animating, setAnimating] = useState(false)
  const [odds, setOdds] = useState<PlayoffOdds[] | null>(null)
  const timers = useRef<number[]>([])
  const clearTimers = () => {
    timers.current.forEach(clearTimeout)
    timers.current = []
  }
  useEffect(() => clearTimers, [])

  // Odds belong to one set of seeds; drop them when the seeds change.
  const seedKey = [...seeds.AFC, ...seeds.NFC].map((s) => s.standing.team.id).join(',')
  const [oddsKey, setOddsKey] = useState(seedKey)
  if (oddsKey !== seedKey) {
    setOddsKey(seedKey)
    setOdds(null)
  }

  const b = buildBracket(seeds, picks, games)
  const say = (msg: string | null) => setMessage(msg)

  const onPick = (m: Matchup, teamId: string) => {
    clearTimers()
    setAnimating(false)
    const next = { ...picks }
    if (picks[m.slot] === teamId) delete next[m.slot]
    else next[m.slot] = teamId
    setPicks(prunePicks(seeds, next, games))
    say(null)
  }

  /** The stronger team by rating (home field for the higher seed; neutral Super Bowl). */
  const favoriteOf = (m: Matchup) => {
    const a = m.top!.standing.team.id
    const c = m.bottom!.standing.team.id
    return matchupProb(a, c, ratings, m.round === 'SB') >= 0.5 ? a : c
  }

  const advance = (teamId: string, target: AdvanceTarget) => {
    const r = advanceTeam(seeds, picks, games, teamId, target, favoriteOf)
    if (!r) {
      say(`${teamName(teamId)} can’t reach the ${ROUND_NAME[target]} from here.`)
      return false
    }
    setPicks(r.picks)
    const parts = [
      r.complete ? `${teamName(teamId)} ${target === 'CHAMP' ? 'win it all' : `advance to the ${ROUND_NAME[target]}`}.` : `${teamName(teamId)} advanced as far as real results allow.`,
      r.autoFilled
        ? `${r.autoFilled} other open game${r.autoFilled === 1 ? ' was' : 's were'} filled with the favorite so the re-seeded matchups could be set; click a team to change it.`
        : '',
    ]
    say(parts.filter(Boolean).join(' '))
    return true
  }

  const conferenceOf = (m: Matchup): Conference | null => (m.slot.startsWith('AFC') ? 'AFC' : m.slot.startsWith('NFC') ? 'NFC' : null)

  const onDropTeam = (m: Matchup, slotSeed: PlayoffSeed | undefined, isTop: boolean, teamId: string) => {
    clearTimers()
    setAnimating(false)
    const team = TEAM_BY_ID.get(teamId)
    const conf = conferenceOf(m)
    if (!team) return
    if (conf && team.conference !== conf) {
      say(`${team.name} play in the ${team.conference}; drop them on the ${team.conference} side.`)
      return
    }
    const inMatchup = [m.top, m.bottom].some((s) => s?.standing.team.id === teamId)
    if (m.round === 'WC') {
      if (inMatchup) return
      if (slotSeed && conf) {
        onSeedDrop(conf, slotSeed.seed, teamId)
        say(`${team.name} moved to the #${slotSeed.seed} seed.`)
      }
      return
    }
    if (inMatchup) return // already in this game
    if (advance(teamId, m.round)) return
    // Not in the bracket: the #1 seed's bye slot also works as a seed position.
    if (m.round === 'DIV' && isTop && slotSeed?.seed === 1 && conf) {
      onSeedDrop(conf, 1, teamId)
      say(`${team.name} moved to the #1 seed.`)
    }
  }

  const fill = (p: BracketPicks, msg: string) => {
    clearTimers()
    setAnimating(false)
    setPicks(p)
    say(msg)
  }

  const randomize = () => {
    clearTimers()
    const full = simulatePlayoffs(seeds, ratings, games)
    setPicks({})
    setAnimating(true)
    say('Playing out a random postseason…')
    ROUND_ORDER.forEach((round, i) => {
      timers.current.push(
        window.setTimeout(() => {
          setPicks((prev) => ({
            ...prev,
            ...Object.fromEntries(Object.entries(full).filter(([slot]) => slot.includes(`-${round}`) || slot === round)),
          }))
          if (i === ROUND_ORDER.length - 1) {
            setAnimating(false)
            say('One random postseason, weighted by team strength. Randomize again for a different result.')
          }
        }, STEP_MS * (i + 1)),
      )
    })
  }

  const simulate = () => {
    setOdds(playoffOdds(seeds, ratings, games, RUNS))
    say(null)
  }

  const champ = b.superBowl.winner
  const picked = Object.keys(picks).length
  const colProps = { ratings, onPick, onDropTeam }
  const hunt = (c: Conference) => {
    const inIds = new Set(seeds[c].map((s) => s.standing.team.id))
    return ranking[c].filter((s) => !inIds.has(s.standing.team.id)).slice(0, 9)
  }

  return (
    <div className="ib">
      <section className="panel ib-toolbar">
        <div className="picker-head">
          <h2>Interactive Bracket</h2>
          {customSeeds && (
            <span className="custom-chip">
              Custom seeds
              <button className="link-btn" onClick={onResetSeeds}>
                Reset
              </button>
            </span>
          )}
          <div className="btn-row">
            <button onClick={randomize} disabled={animating} title="Play out one random postseason">
              🎲 Randomize
            </button>
            <button className="secondary" onClick={() => fill(favoritePicks(seeds, ratings, games), 'Filled with the stronger team (by rating, with home field) winning every game.')}>
              Favorites win
            </button>
            <button className="secondary" onClick={() => fill(chalkPicks(seeds, games), 'Filled with the higher seed winning every game.')}>
              Higher seeds win
            </button>
            <button className="secondary" onClick={simulate} title={`Simulate these playoffs ${RUNS.toLocaleString()} times`}>
              Simulate {RUNS.toLocaleString()}×
            </button>
            <button className="secondary" onClick={() => fill({}, 'Bracket cleared.')} disabled={!picked}>
              Reset picks
            </button>
          </div>
        </div>
        <p className="muted small ib-help">
          <b>Click</b> a team to pick it to win that game, or <b>drag</b> a team to any later round (or the trophy) to
          advance it all the way there. Drag a team onto a Wild Card spot (or from the lists below) to change the seeds.
          {seedingFinal
            ? ' Seeding is final; real playoff results lock in automatically.'
            : ' Seeds are “if the season ended today”: real results plus your Standings & Picks game picks, and they update as the season plays out.'}{' '}
          Percentages are each team’s chance to win that game.
        </p>
        {message && <div className="ib-message">{message}</div>}
      </section>

      <section className="panel ib-board-wrap">
        <div className="ib-conf-labels">
          <span className="afc">AFC</span>
          <span className="nfc">NFC</span>
        </div>
        <div className="ib-board">
          <Column title="Wild Card" sub="2v7 · 3v6 · 4v5" matchups={b.AFC.wildCard} {...colProps} />
          <Column title="Divisional" sub="#1 hosts lowest seed" matchups={b.AFC.divisional} {...colProps} />
          <Column title="AFC Championship" matchups={[b.AFC.championship]} {...colProps} />
          <div className="ib-col ib-sb">
            <div className="ib-col-head">
              <div className="round-title">Super Bowl</div>
              <div className="muted small">Neutral site</div>
            </div>
            <div className="ib-col-games">
              <MatchupCard m={b.superBowl} {...colProps} />
              <ChampionDrop champ={champ} onDrop={(id) => advance(id, 'CHAMP')} />
            </div>
          </div>
          <Column title="NFC Championship" matchups={[b.NFC.championship]} {...colProps} />
          <Column title="Divisional" sub="#1 hosts lowest seed" matchups={b.NFC.divisional} {...colProps} />
          <Column title="Wild Card" sub="2v7 · 3v6 · 4v5" matchups={b.NFC.wildCard} {...colProps} />
        </div>
        <div className="ib-hunts">
          <HuntList conf="AFC" teams={hunt('AFC')} />
          <HuntList conf="NFC" teams={hunt('NFC')} />
        </div>
      </section>

      {odds && (
        <section className="panel">
          <div className="picker-head">
            <h2>Playoff odds</h2>
            <button className="link-btn" onClick={() => setOdds(null)}>
              Hide
            </button>
          </div>
          <PlayoffOddsChart odds={odds} runs={RUNS} />
        </section>
      )}
    </div>
  )
}
