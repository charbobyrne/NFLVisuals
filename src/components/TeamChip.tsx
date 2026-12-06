import type { ReactNode } from 'react'
import { TEAM_BY_ID } from '../data/teams'
import { teamDragProps } from '../lib/dnd'
import { useOpenTeam } from '../lib/teamPanel'
import { TeamLogo } from './TeamLogo'

interface Props {
  teamId: string
  label?: 'abbr' | 'name' | 'none'
  size?: number
  className?: string
  children?: ReactNode
}

/** Team logo + label that opens the team's schedule panel when clicked. */
export function TeamChip({ teamId, label = 'abbr', size = 20, className = '', children }: Props) {
  const openTeam = useOpenTeam()
  const team = TEAM_BY_ID.get(teamId)
  if (!team) return null
  return (
    <button
      type="button"
      className={`team-chip ${className}`}
      {...teamDragProps(teamId)}
      onClick={(e) => {
        e.stopPropagation()
        openTeam(teamId)
      }}
      title={`${team.fullName}: click for schedule, drag onto a playoff seed`}
    >
      <TeamLogo team={team} size={size} title={false} />
      {label === 'abbr' && <span className="chip-label">{team.id}</span>}
      {label === 'name' && <span className="chip-label">{team.name}</span>}
      {children}
    </button>
  )
}
