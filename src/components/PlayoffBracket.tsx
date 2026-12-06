import { playoffSeeds } from '../lib/standings'
import type { Conference, PlayoffSeed, TeamStanding } from '../types'
import { TeamBadge } from './TeamBadge'

function SeedRow({ seed }: { seed: PlayoffSeed }) {
  const { team, record } = seed.standing
  return (
    <div className={`seed-row ${seed.divisionWinner ? 'div-winner' : ''}`}>
      <span className="seed-num">{seed.seed}</span>
      <TeamBadge team={team} />
      <span className="seed-name">{team.name}</span>
      <span className="seed-record">
        {record.wins}-{record.losses}
        {record.ties ? `-${record.ties}` : ''}
      </span>
    </div>
  )
}

function ConferenceBracket({ conference, standings }: { conference: Conference; standings: TeamStanding[] }) {
  const seeds = playoffSeeds(standings, conference)
  const bySeed = (n: number) => seeds.find((s) => s.seed === n)!
  // Wild Card round: 1 seed has a bye; 2v7, 3v6, 4v5.
  const matchups: [number, number][] = [
    [2, 7],
    [3, 6],
    [4, 5],
  ]

  return (
    <div className="conf-bracket">
      <h3>{conference}</h3>
      <div className="round">
        <div className="round-title">Bye</div>
        <div className="matchup">
          <SeedRow seed={bySeed(1)} />
        </div>
      </div>
      <div className="round">
        <div className="round-title">Wild Card</div>
        {matchups.map(([a, b]) => (
          <div key={a} className="matchup">
            <SeedRow seed={bySeed(a)} />
            <SeedRow seed={bySeed(b)} />
          </div>
        ))}
      </div>
      {/* TODO: Divisional, Conference Championship rounds with clickable winners */}
    </div>
  )
}

export function PlayoffBracket({ standings }: { standings: TeamStanding[] }) {
  return (
    <section className="panel">
      <h2>Playoff Picture</h2>
      <div className="bracket">
        <ConferenceBracket conference="AFC" standings={standings} />
        <div className="super-bowl">
          <div className="round-title">Super Bowl</div>
          <div className="tbd">TBD</div>
        </div>
        <ConferenceBracket conference="NFC" standings={standings} />
      </div>
    </section>
  )
}
