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

export type GameType = 'REG' | 'WC' | 'DIV' | 'CON' | 'SB'

export interface Game {
  id: string
  gameType: GameType
  week: number
  gameday: string // YYYY-MM-DD
  gametime: string // HH:MM, US Eastern
  away: string
  home: string
  awayScore: number | null // null = not played yet
  homeScore: number | null
  overtime: boolean
  divGame: boolean
}

export interface SeasonData {
  season: number
  fetchedAt: string // ISO time our script pulled the data
  sourceUpdatedAt: string | null // ISO time nflverse last updated it
  source: string
  games: Game[]
}
