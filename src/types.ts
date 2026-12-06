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
  homeMoneyline?: number | null
  awayMoneyline?: number | null
  total?: number | null // over/under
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

// ---------- generated context datasets (scripts/update-data.ts) ----------

export type PlayoffFinish = 'WC' | 'DIV' | 'CON' | 'SB' | 'CHAMP' | null

/** One team-season, lightweight (5-year history). */
export interface TeamSeason {
  season: number
  w: number
  l: number
  t: number
  pf: number
  pa: number
  playoffs: PlayoffFinish // deepest round reached
}

/** [season, gameType, away, home, awayScore, homeScore] — compact on purpose. */
export type HistoryGame = [number, GameType, string, string, number, number]

export interface HistoryData {
  seasons: number[]
  teams: Record<string, TeamSeason[]>
  games: HistoryGame[]
}

/** Per-game averages and league ranks (1 = best) for one team-season. */
export interface TeamStatLine {
  games: number
  ppg: number
  papg: number
  ydsPg: number // offense yards per game
  passYdsPg: number
  rushYdsPg: number
  ydsAllowedPg: number
  passAllowedPg: number
  rushAllowedPg: number
  turnoverDiff: number
  sacks: number
  rank: {
    offense: number // yards per game
    scoring: number // points per game
    defense: number // yards allowed per game
    scoringDefense: number // points allowed per game
    passOffense: number
    rushOffense: number
    passDefense: number
    rushDefense: number
  }
}

export interface TeamStatsData {
  current: { season: number; teams: Record<string, TeamStatLine> }
  last: { season: number; teams: Record<string, TeamStatLine> }
}

export interface InjuryEntry {
  name: string
  pos: string
  status: 'Out' | 'Doubtful' | 'Questionable'
  injury: string
  key: boolean // meaningful contributor this season (from stats)
}

export interface InjuryData {
  season: number
  week: number // latest injury report week
  teams: Record<string, InjuryEntry[]>
}

export type FantasyPos = 'QB' | 'RB' | 'WR' | 'TE' | 'K' | 'DST'

export interface FantasyPlayer {
  id: number // ESPN id
  name: string
  team: string // nflverse abbreviation
  pos: FantasyPos
  injury: string | null // ESPN injury status, e.g. QUESTIONABLE
  rostered: number // % rostered in ESPN leagues
  proj: Record<string, number> // week -> projected PPR points
  actual: Record<string, number> // week -> actual PPR points
  outlook: { week: number; text: string } | null // ESPN analyst write-up (news + matchup)
  lastSeason: { pts: number; games: number } | null // PPR, from nflverse
}

export interface FantasyData {
  season: number
  week: number
  fetchedAt: string
  players: FantasyPlayer[]
  /** Avg PPR points each defense allows to a position, with rank (1 = allows the most = best matchup). */
  allowed: Record<string, Partial<Record<FantasyPos, { pts: number; rank: number }>>>
  news: { headline: string; description: string; link: string; published: string; teams: string[] }[]
}
