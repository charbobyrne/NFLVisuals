import type { NewsItem } from './lib/espnNews'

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
  news: NewsItem[]
}

// ---- Season leaders (NFL Facts tab) ----

interface LeaderBase {
  id: string
  name: string
  team: string
  pos: string
  /** Games played. */
  g: number
  img?: string
}

export interface QbLeader extends LeaderBase {
  rating: number
  cmp: number
  att: number
  pct: number
  yds: number
  ypg: number
  ypa: number
  td: number
  int: number
  sk: number
  long40: number
  epa: number
  rushYds: number
  rushTd: number
  fpts: number
}

export interface RbLeader extends LeaderBase {
  car: number
  yds: number
  ypg: number
  ypc: number
  td: number
  fd: number
  long20: number
  rec: number
  recYds: number
  recTd: number
  scrim: number
  fum: number
  fpts: number
}

export interface RecLeader extends LeaderBase {
  rec: number
  tgt: number
  catchPct: number
  yds: number
  ypg: number
  ypr: number
  td: number
  yac: number
  fd: number
  long20: number
  tgtShare: number
  fpts: number
}

export interface DefLeader extends LeaderBase {
  tkl: number
  solo: number
  tfl: number
  sacks: number
  qbHits: number
  int: number
  pd: number
  ff: number
  fr: number
  td: number
  impact: number
}

export interface KLeader extends LeaderBase {
  fgm: number
  fga: number
  fgMiss: number
  fgPct: number
  long: number
  m40: number
  m50: number
  xpm: number
  xpa: number
  xpMiss: number
  gw: number
  pts: number
}

export interface TeamExtra {
  games: number
  sacks: number
  sacksAllowed: number
  ints: number
  fumRec: number
  takeaways: number
  giveaways: number
  defTds: number
  fgMade: number
  fgAtt: number
  fgMissed: number
  fgLong: number
  xpMade: number
  xpAtt: number
  penalties: number
  penaltyYds: number
}

export interface LeadersData {
  season: number
  throughWeek: number
  qb: QbLeader[]
  rb: RbLeader[]
  wr: RecLeader[]
  te: RecLeader[]
  def: DefLeader[]
  k: KLeader[]
  teams: Record<string, TeamExtra>
}

// ---- Injury history (Fantasy player injury report) ----

export interface InjuryEpisode {
  season: number
  week: number // first week on the injury report
  injury: string // normalized body part, e.g. "Ankle"
  status: 'Out' | 'Doubtful' | 'Questionable' // status that first week
  missed: number // team games missed before the player next recorded stats
  seasonEnding: boolean // never returned that season
}

/** What usually happens with one injury type (QB/RB/WR/TE). */
export interface InjuryTypical {
  n: number // cases
  playedThrough: number // share that missed no games
  median: number // games missed, all cases
  medianIfMissed: number // games missed when the player missed at least one
  p75IfMissed: number
  seasonEnding: number // share that didn't return that season
}

export interface InjuryHistoryData {
  seasons: [number, number]
  typical: Record<string, { all: InjuryTypical; out: InjuryTypical | null }> // `out` = ruled Out the first week
  players: Record<string, InjuryEpisode[]> // ESPN player id -> episodes, newest first
  byName: Record<string, InjuryEpisode[]> // nameKey(name, pos) -> episodes, for other players on this week's report
}

/** Weather during a finished outdoor game (kickoff temp/wind, worst conditions over the game). */
export interface GameWeather {
  temp: number // °F at kickoff
  wind: number // mph at kickoff
  text: string // e.g. "Light rain"
  precip: number // inches over the game window
}

export interface GameWeatherData {
  season: number
  source: string
  games: Record<string, GameWeather> // nflverse game id -> weather
  indoor: string[] // finished games played under a dome or closed roof
}
