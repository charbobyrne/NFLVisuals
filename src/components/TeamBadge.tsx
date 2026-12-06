import type { Team } from '../types'

export function TeamBadge({ team }: { team: Team }) {
  return (
    <span className="team-badge" style={{ background: team.color }} title={`${team.city} ${team.name}`}>
      {team.id}
    </span>
  )
}
