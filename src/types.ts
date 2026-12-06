export type Conference = 'AFC' | 'NFC'
export type Division = 'East' | 'North' | 'South' | 'West'

/** From nflverse teams_colors_logos.csv (see scripts/update-data.mjs). */
export interface Team {
  id: string // nflverse abbreviation, e.g. "KC", "LA"
  fullName: string // "Kansas City Chiefs"
  name: string // "Chiefs"
  conference: Conference
  division: Division
  color: string
  color2: string
  logo: string
  wordmark: string
}

/** Win-loss-tie record. */
export interface WLT {
  wins: number
  losses: number
  ties: number
}

export interface TeamStanding {
  team: Team
  record: WLT
  divRecord: WLT // games vs own division
  confRecord: WLT // games vs own conference
  winPct: number
  remaining: number // regular-season games left (after picks)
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
  spread: number | null // Vegas line, positive = home team favored (null if none)
  picked?: boolean // result comes from a user pick, not a real score
}

export type GamePick = 'home' | 'away' | 'tie'
export type GamePicks = Record<string, GamePick> // game id -> pick

export interface SeasonData {
  season: number
  fetchedAt: string // ISO time our script pulled the data
  sourceUpdatedAt: string | null // ISO time nflverse last updated it
  source: string
  games: Game[]
}
