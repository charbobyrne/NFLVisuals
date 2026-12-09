import { formatWLT } from '../lib/standings'
import { buildBracket, type BracketPicks, type Matchup } from '../lib/bracket'
import { useTeamDrop } from '../lib/dnd'
import { useSpotHint } from '../lib/spots'
import type { CSSProperties } from 'react'
import type { Conference, Game, PlayoffSeed } from '../types'
import { TeamChip } from './TeamChip'
import { TeamLogo } from './TeamLogo'

export type SeedDrop = (conf: Conference, seed: number, teamId: string) => void

interface SlotProps {
  seed?: PlayoffSeed
  m: Matchup
  align: 'left' | 'right'
  onDrop?: (teamId: string) => void // set when this slot is a seed position
  records?: boolean
  conf?: Conference
}

function Slot({ seed, m, align, onDrop, records, conf }: SlotProps) {
  const { over, dropProps } = useTeamDrop(onDrop)
  const hint = useSpotHint(onDrop ? conf : undefined, seed?.seed)
  if (!seed) return <div className="cb-slot tbd">TBD</div>
  const id = seed.standing.team.id
  const state = m.winner ? (m.winner.standing.team.id === id ? 'won' : 'lost') : ''
  return (
    <div
      className={`cb-slot ${align} ${state} ${onDrop ? 'droppable' : ''} ${over ? 'drag-over' : ''} ${hint ? 'spot-hint' : ''}`}
      style={hint ? ({ '--hl': hint.color } as CSSProperties) : undefined}
      {...dropProps}
    >
      {hint && <span className="spot-tag">{hint.label}</span>}
      <span className="cb-seed">{seed.seed}</span>
      <TeamChip teamId={id} />
      {records && <span className="cb-rec">{formatWLT(seed.standing.record)}</span>}
    </div>
  )
}

function Col({
  title,
  matchups,
  align,
  conf,
  onSeedDrop,
  records,
}: {
  records?: boolean
  title: string
  matchups: Matchup[]
  align: 'left' | 'right'
  conf?: Conference
  onSeedDrop?: SeedDrop
}) {
  // Seed positions: every Wild Card slot, plus the #1 seed's bye slot in the Divisional round.
  const dropFor = (m: Matchup, s?: PlayoffSeed, isTop?: boolean) => {
    if (!conf || !onSeedDrop || !s) return undefined
    const seedSlot = m.round === 'WC' || (m.round === 'DIV' && m.slot.endsWith('DIV-0') && isTop && s.seed === 1)
    return seedSlot ? (teamId: string) => onSeedDrop(conf, s.seed, teamId) : undefined
  }
  return (
    <div className="cb-col">
      <div className="round-title">{title}</div>
      <div className="cb-games">
        {matchups.map((m) => (
          <div key={m.slot} className={`cb-matchup ${m.winner ? 'decided' : ''}`}>
            <Slot seed={m.top} m={m} align={align} onDrop={dropFor(m, m.top, true)} records={records} conf={conf} />
            <Slot seed={m.bottom} m={m} align={align} onDrop={dropFor(m, m.bottom, false)} records={records} conf={conf} />
          </div>
        ))}
      </div>
    </div>
  )
}

interface Props {
  seeds: Record<Conference, PlayoffSeed[]>
  games: Game[]
  picks?: BracketPicks // simulated winners to show
  onSeedDrop?: SeedDrop
  records?: boolean // show each team's record (Home)
}

/** "If the season ended today" bracket; seeds accept dragged teams. */
export function CompactBracket({ seeds, games, picks = {}, onSeedDrop, records }: Props) {
  const b = buildBracket(seeds, picks, games)
  const champ = b.superBowl.winner
  return (
    <div className="compact-bracket">
      <div className="cb-conf-labels">
        <span className="afc">AFC</span>
        <span className="nfc">NFC</span>
      </div>
      <div className="cb-board">
        <Col title="Wild Card" matchups={b.AFC.wildCard} align="left" conf="AFC" onSeedDrop={onSeedDrop} records={records} />
        <Col title="Divisional" matchups={b.AFC.divisional} align="left" conf="AFC" onSeedDrop={onSeedDrop} records={records} />
        <Col title="Conference" matchups={[b.AFC.championship]} align="left" />
        <div className="cb-col">
          <div className="round-title">Super Bowl</div>
          <div className="cb-games">
            <div className={`cb-matchup ${b.superBowl.winner ? 'decided' : ''}`}>
              <Slot seed={b.superBowl.top} m={b.superBowl} align="left" />
              <Slot seed={b.superBowl.bottom} m={b.superBowl} align="left" />
            </div>
            {champ && (
              <div key={champ.standing.team.id} className="cb-champion" style={{ borderColor: champ.standing.team.color }}>
                <TeamLogo team={champ.standing.team} size={48} />
                <div className="champ-name">{champ.standing.team.fullName}</div>
                <div className="round-title">Champion</div>
              </div>
            )}
          </div>
        </div>
        <Col title="Conference" matchups={[b.NFC.championship]} align="right" />
        <Col title="Divisional" matchups={b.NFC.divisional} align="right" conf="NFC" onSeedDrop={onSeedDrop} records={records} />
        <Col title="Wild Card" matchups={b.NFC.wildCard} align="right" conf="NFC" onSeedDrop={onSeedDrop} records={records} />
      </div>
    </div>
  )
}
