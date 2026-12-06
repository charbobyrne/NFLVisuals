import { buildBracket, chalkPicks, type BracketPicks, type Matchup } from '../lib/bracket'
import { formatWLT } from '../lib/standings'
import type { Conference, Game, PlayoffSeed } from '../types'
import { TeamLogo } from './TeamLogo'

interface Props {
  seeds: Record<Conference, PlayoffSeed[]>
  games: Game[]
  picks: BracketPicks
  setPicks: (p: BracketPicks) => void
  locked: boolean // seeding not final yet
}

function Slot({ seed, m, onPick }: { seed?: PlayoffSeed; m: Matchup; onPick: (teamId: string) => void }) {
  if (!seed) return <div className="slot empty">TBD</div>
  const id = seed.standing.team.id
  const state = m.winner ? (m.winner.standing.team.id === id ? 'won' : 'lost') : ''
  const canPick = !!(m.top && m.bottom) && !m.locked
  return (
    <button className={`slot ${state}`} disabled={!canPick} onClick={() => onPick(id)}>
      <span className="seed-num">{seed.seed}</span>
      <TeamLogo team={seed.standing.team} size={22} title={false} />
      <span className="seed-name">{seed.standing.team.name}</span>
      <span className="seed-record">{formatWLT(seed.standing.record)}</span>
    </button>
  )
}

function MatchupCard({ m, onPick }: { m: Matchup; onPick: (m: Matchup, teamId: string) => void }) {
  return (
    <div className={`matchup ${m.locked ? 'locked' : ''}`}>
      <Slot seed={m.top} m={m} onPick={(id) => onPick(m, id)} />
      <Slot seed={m.bottom} m={m} onPick={(id) => onPick(m, id)} />
    </div>
  )
}

function Column({ title, matchups, onPick }: { title: string; matchups: Matchup[]; onPick: (m: Matchup, id: string) => void }) {
  return (
    <div className="bracket-col">
      <div className="round-title">{title}</div>
      <div className="bracket-col-games">
        {matchups.map((m) => (
          <MatchupCard key={m.slot} m={m} onPick={onPick} />
        ))}
      </div>
    </div>
  )
}

export function BracketView({ seeds, games, picks, setPicks, locked }: Props) {
  const bracket = buildBracket(seeds, picks, games)
  const onPick = (m: Matchup, teamId: string) => {
    const next = { ...picks }
    if (picks[m.slot] === teamId) delete next[m.slot]
    else next[m.slot] = teamId
    setPicks(next)
  }
  const champ = bracket.superBowl.winner

  return (
    <section className="panel">
      <div className="picker-head">
        <h2>Pick your bracket</h2>
        <div className="btn-row">
          <button className="secondary" onClick={() => setPicks(chalkPicks(seeds, games))}>
            Higher seeds win
          </button>
          <button className="secondary" onClick={() => setPicks({})}>
            Reset
          </button>
        </div>
      </div>
      <p className="picker-sub">
        {locked
          ? 'Seeds are the current playoff teams (real results plus your game picks) and will move as the season plays out. '
          : 'Seeding is final. '}
        Click a team to advance it. Real playoff results lock in automatically.
      </p>

      <div className="bracket-board">
        <Column title="AFC Wild Card" matchups={bracket.AFC.wildCard} onPick={onPick} />
        <Column title="AFC Divisional" matchups={bracket.AFC.divisional} onPick={onPick} />
        <Column title="AFC Championship" matchups={[bracket.AFC.championship]} onPick={onPick} />
        <div className="bracket-col sb-col">
          <div className="round-title">Super Bowl</div>
          <div className="bracket-col-games">
            <MatchupCard m={bracket.superBowl} onPick={onPick} />
            <div className="champion">
              {champ ? (
                <>
                  <TeamLogo team={champ.standing.team} size={64} />
                  <div className="champ-name">{champ.standing.team.fullName}</div>
                  <div className="round-title">Champion</div>
                </>
              ) : (
                <div className="muted">Pick a champion</div>
              )}
            </div>
          </div>
        </div>
        <Column title="NFC Championship" matchups={[bracket.NFC.championship]} onPick={onPick} />
        <Column title="NFC Divisional" matchups={bracket.NFC.divisional} onPick={onPick} />
        <Column title="NFC Wild Card" matchups={bracket.NFC.wildCard} onPick={onPick} />
      </div>
    </section>
  )
}
