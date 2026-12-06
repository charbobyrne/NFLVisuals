import { TEAM_BY_ID } from '../data/teams'
import type { Team } from '../types'

interface Props {
  team: Team | string // team or team id
  size?: number
  title?: boolean
}

export function TeamLogo({ team, size = 22, title = true }: Props) {
  const t = typeof team === 'string' ? TEAM_BY_ID.get(team) : team
  if (!t) return null
  return (
    <img
      className="team-logo"
      src={t.logo}
      alt={t.id}
      title={title ? t.fullName : undefined}
      width={size}
      height={size}
      loading="lazy"
      draggable={false}
    />
  )
}
