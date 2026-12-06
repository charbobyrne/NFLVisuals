import { buildBracket, type Matchup } from '../lib/bracket'
import type { Conference, Game, PlayoffSeed } from '../types'
import { TeamChip } from './TeamChip'

function Slot({ seed, align }: { seed?: PlayoffSeed; align: 'left' | 'right' }) {
  if (!seed) return <div className="cb-slot tbd">TBD</div>
  return (
    <div className={`cb-slot ${align}`}>
      <span className="cb-seed">{seed.seed}</span>
      <TeamChip teamId={seed.standing.team.id} />
    </div>
  )
}

function Col({ title, matchups, align }: { title: string; matchups: Matchup[]; align: 'left' | 'right' }) {
  return (
    <div className="cb-col">
      <div className="round-title">{title}</div>
      <div className="cb-games">
        {matchups.map((m) => (
          <div key={m.slot} className="cb-matchup">
            <Slot seed={m.top} align={align} />
            <Slot seed={m.bottom} align={align} />
          </div>
        ))}
      </div>
    </div>
  )
}

interface Props {
  seeds: Record<Conference, PlayoffSeed[]>
  games: Game[]
}

/** Read-only "if the season ended today" bracket. */
export function CompactBracket({ seeds, games }: Props) {
  const b = buildBracket(seeds, {}, games)
  return (
    <div className="compact-bracket">
      <div className="cb-conf-labels">
        <span className="afc">AFC</span>
        <span className="nfc">NFC</span>
      </div>
      <div className="cb-board">
        <Col title="Wild Card" matchups={b.AFC.wildCard} align="left" />
        <Col title="Divisional" matchups={b.AFC.divisional} align="left" />
        <Col title="Conference" matchups={[b.AFC.championship]} align="left" />
        <Col title="Super Bowl" matchups={[b.superBowl]} align="left" />
        <Col title="Conference" matchups={[b.NFC.championship]} align="right" />
        <Col title="Divisional" matchups={b.NFC.divisional} align="right" />
        <Col title="Wild Card" matchups={b.NFC.wildCard} align="right" />
      </div>
    </div>
  )
}
