import type { Team } from '../types'

export const TEAMS: Team[] = [
  // AFC East
  { id: 'BUF', city: 'Buffalo', name: 'Bills', conference: 'AFC', division: 'East', color: '#00338D' },
  { id: 'MIA', city: 'Miami', name: 'Dolphins', conference: 'AFC', division: 'East', color: '#008E97' },
  { id: 'NE', city: 'New England', name: 'Patriots', conference: 'AFC', division: 'East', color: '#002244' },
  { id: 'NYJ', city: 'New York', name: 'Jets', conference: 'AFC', division: 'East', color: '#125740' },
  // AFC North
  { id: 'BAL', city: 'Baltimore', name: 'Ravens', conference: 'AFC', division: 'North', color: '#241773' },
  { id: 'CIN', city: 'Cincinnati', name: 'Bengals', conference: 'AFC', division: 'North', color: '#FB4F14' },
  { id: 'CLE', city: 'Cleveland', name: 'Browns', conference: 'AFC', division: 'North', color: '#311D00' },
  { id: 'PIT', city: 'Pittsburgh', name: 'Steelers', conference: 'AFC', division: 'North', color: '#FFB612' },
  // AFC South
  { id: 'HOU', city: 'Houston', name: 'Texans', conference: 'AFC', division: 'South', color: '#03202F' },
  { id: 'IND', city: 'Indianapolis', name: 'Colts', conference: 'AFC', division: 'South', color: '#002C5F' },
  { id: 'JAX', city: 'Jacksonville', name: 'Jaguars', conference: 'AFC', division: 'South', color: '#006778' },
  { id: 'TEN', city: 'Tennessee', name: 'Titans', conference: 'AFC', division: 'South', color: '#4B92DB' },
  // AFC West
  { id: 'DEN', city: 'Denver', name: 'Broncos', conference: 'AFC', division: 'West', color: '#FB4F14' },
  { id: 'KC', city: 'Kansas City', name: 'Chiefs', conference: 'AFC', division: 'West', color: '#E31837' },
  { id: 'LV', city: 'Las Vegas', name: 'Raiders', conference: 'AFC', division: 'West', color: '#A5ACAF' },
  { id: 'LAC', city: 'Los Angeles', name: 'Chargers', conference: 'AFC', division: 'West', color: '#0080C6' },
  // NFC East
  { id: 'DAL', city: 'Dallas', name: 'Cowboys', conference: 'NFC', division: 'East', color: '#003594' },
  { id: 'NYG', city: 'New York', name: 'Giants', conference: 'NFC', division: 'East', color: '#0B2265' },
  { id: 'PHI', city: 'Philadelphia', name: 'Eagles', conference: 'NFC', division: 'East', color: '#004C54' },
  { id: 'WAS', city: 'Washington', name: 'Commanders', conference: 'NFC', division: 'East', color: '#5A1414' },
  // NFC North
  { id: 'CHI', city: 'Chicago', name: 'Bears', conference: 'NFC', division: 'North', color: '#0B162A' },
  { id: 'DET', city: 'Detroit', name: 'Lions', conference: 'NFC', division: 'North', color: '#0076B6' },
  { id: 'GB', city: 'Green Bay', name: 'Packers', conference: 'NFC', division: 'North', color: '#203731' },
  { id: 'MIN', city: 'Minnesota', name: 'Vikings', conference: 'NFC', division: 'North', color: '#4F2683' },
  // NFC South
  { id: 'ATL', city: 'Atlanta', name: 'Falcons', conference: 'NFC', division: 'South', color: '#A71930' },
  { id: 'CAR', city: 'Carolina', name: 'Panthers', conference: 'NFC', division: 'South', color: '#0085CA' },
  { id: 'NO', city: 'New Orleans', name: 'Saints', conference: 'NFC', division: 'South', color: '#D3BC8D' },
  { id: 'TB', city: 'Tampa Bay', name: 'Buccaneers', conference: 'NFC', division: 'South', color: '#D50A0A' },
  // NFC West
  { id: 'ARI', city: 'Arizona', name: 'Cardinals', conference: 'NFC', division: 'West', color: '#97233F' },
  { id: 'LAR', city: 'Los Angeles', name: 'Rams', conference: 'NFC', division: 'West', color: '#003594' },
  { id: 'SF', city: 'San Francisco', name: '49ers', conference: 'NFC', division: 'West', color: '#AA0000' },
  { id: 'SEA', city: 'Seattle', name: 'Seahawks', conference: 'NFC', division: 'West', color: '#002244' },
]

export const CONFERENCES = ['AFC', 'NFC'] as const
export const DIVISIONS = ['East', 'North', 'South', 'West'] as const
