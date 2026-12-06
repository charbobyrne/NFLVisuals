export type Conference = 'AFC' | 'NFC'
export type Division = 'East' | 'North' | 'South' | 'West'

export interface Team {
  id: string // abbreviation, e.g. "KC"
  city: string
  name: string
  conference: Conference
  division: Division
  color: string // primary brand-ish color for visuals
}

export interface Record {
  wins: number
  losses: number
  ties: number
}

export interface TeamStanding {
  team: Team
  record: Record
  winPct: number
}

export interface PlayoffSeed {
  seed: number
  standing: TeamStanding
  divisionWinner: boolean
}
