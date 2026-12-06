import { DIVISIONS } from '../data/teams'
import { clinchMarker, type TeamClinch } from '../lib/clinching'
import { divisionStandings, formatPct, formatWLT, type Standings } from '../lib/standings'
import type { Conference } from '../types'
import { TeamLogo } from './TeamLogo'

interface Props {
  conference: Conference
  standings: Standings
  clinch: Map<string, TeamClinch>
}

export function ConferenceStandings({ conference, standings, clinch }: Props) {
  return (
    <section className="panel">
      <h2>{conference} Standings</h2>
      <div className="division-grid">
        {DIVISIONS.map((division) => (
          <table key={division} className="division-table">
            <thead>
              <tr>
                <th>{conference} {division}</th>
                <th>W</th>
                <th>L</th>
                <th>T</th>
                <th>Pct</th>
                <th title="Record vs division opponents">Div</th>
                <th title="Record vs conference opponents">Conf</th>
              </tr>
            </thead>
            <tbody>
              {divisionStandings(standings, conference, division).map(({ team, record, winPct, divRecord, confRecord }) => {
                const marker = clinchMarker(clinch.get(team.id))
                return (
                  <tr key={team.id} className={marker === 'e' ? 'eliminated' : ''}>
                    <td className="team-cell">
                      <TeamLogo team={team} />
                      <span>{team.name}</span>
                      {marker && <span className={`marker marker-${marker}`}>{marker}</span>}
                    </td>
                    <td>{record.wins}</td>
                    <td>{record.losses}</td>
                    <td>{record.ties}</td>
                    <td>{formatPct(winPct)}</td>
                    <td className="sub">{formatWLT(divRecord)}</td>
                    <td className="sub">{formatWLT(confRecord)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        ))}
      </div>
      <p className="legend">
        <span className="marker marker-z">z</span> #1 seed <span className="marker marker-y">y</span> division{' '}
        <span className="marker marker-x">x</span> playoff berth <span className="marker marker-e">e</span> eliminated
      </p>
    </section>
  )
}
