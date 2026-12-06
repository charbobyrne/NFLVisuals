import type { Team } from '../types'
import teamsJson from './generated/teams.json'

/** All 32 teams, generated from nflverse by `npm run update-data`. */
export const TEAMS = teamsJson as Team[]
export const TEAM_BY_ID = new Map(TEAMS.map((t) => [t.id, t]))

export const CONFERENCES = ['AFC', 'NFC'] as const
export const DIVISIONS = ['East', 'North', 'South', 'West'] as const
