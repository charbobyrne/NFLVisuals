import { DIVISIONS } from '../data/teams'
import { divisionStandings } from '../lib/standings'
import type { Conference, TeamStanding } from '../types'
import { TeamBadge } from './TeamBadge'

interface Props {
  conference: Conference
  standings: TeamStanding[]
}

export function ConferenceStandings({ conference, standings }: Props) {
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
              </tr>
            </thead>
            <tbody>
              {divisionStandings(standings, conference, division).map(({ team, record, winPct }) => (
                <tr key={team.id}>
                  <td className="team-cell">
                    <TeamBadge team={team} /> {team.name}
                  </td>
                  <td>{record.wins}</td>
                  <td>{record.losses}</td>
                  <td>{record.ties}</td>
                  <td>{winPct.toFixed(3).replace(/^0/, '')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>
    </section>
  )
}
