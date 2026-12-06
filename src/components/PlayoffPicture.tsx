import { CONFERENCES } from '../data/teams'
import { clinchMarker, type TeamClinch } from '../lib/clinching'
import { conferenceRanking, formatWLT, type Standings } from '../lib/standings'
import type { PlayoffSeed } from '../types'
import { TeamLogo } from './TeamLogo'

function SeedRow({ seed, marker }: { seed: PlayoffSeed; marker: string }) {
  const { team, record } = seed.standing
  return (
    <div className={`seed-row ${seed.divisionWinner ? 'div-winner' : ''} ${marker === 'e' ? 'eliminated' : ''}`}>
      <span className="seed-num">{seed.seed}</span>
      <TeamLogo team={team} />
      <span className="seed-name">{team.name}</span>
      {marker && <span className={`marker marker-${marker}`}>{marker}</span>}
      <span className="seed-record">{formatWLT(record)}</span>
    </div>
  )
}

interface Props {
  standings: Standings
  clinch: Map<string, TeamClinch>
}

/** Current seeds 1-7 per conference plus the next teams in the hunt. */
export function PlayoffPicture({ standings, clinch }: Props) {
  return (
    <section className="panel">
      <h2>Playoff Picture</h2>
      <div className="picture-grid">
        {CONFERENCES.map((conf) => {
          const ranking = conferenceRanking(standings, conf)
          return (
            <div key={conf}>
              <h3 className="conf-label">{conf}</h3>
              <div className="seed-list">
                {ranking.slice(0, 7).map((s) => (
                  <SeedRow key={s.standing.team.id} seed={s} marker={clinchMarker(clinch.get(s.standing.team.id))} />
                ))}
              </div>
              <div className="round-title hunt-title">In the hunt</div>
              <div className="seed-list hunt">
                {ranking.slice(7, 10).map((s) => (
                  <SeedRow key={s.standing.team.id} seed={s} marker={clinchMarker(clinch.get(s.standing.team.id))} />
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
