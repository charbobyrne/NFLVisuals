// Dev log: what changed on the site, newest first. Add new entries at the top.

export type DevTab = 'home' | 'gameday' | 'fantasy' | 'pickem' | 'facts' | 'clinching' | 'bracket'

export interface DevEntry {
  date: string // YYYY-MM-DD
  title: string
  text: string
  tab?: DevTab
  tag?: 'New' | 'Improved' | 'Fix'
}

/**
 * Coaches Mind backtest, 2026 weeks 1–13 (27,132 plays), trained only on earlier seasons:
 * the original situation table vs the boosted-tree model now live. Share of plays where
 * the top predicted call (run, pass, punt, field goal...) was the one made.
 */
export const ML_BACKTEST: { label: string; plays: number; old: number; now: number }[] = [
  { label: 'All plays', plays: 27132, old: 69.1, now: 72.0 },
  { label: '1st down', plays: 10909, old: 59.0, now: 62.0 },
  { label: '2nd down', plays: 8227, old: 69.4, now: 70.7 },
  { label: '3rd down', plays: 5223, old: 85.3, now: 85.9 },
  { label: '4th down', plays: 2773, old: 77.7, now: 88.6 },
  { label: 'Critical plays (3rd/4th down, red zone, 2-minute)', plays: 12862, old: 77.3, now: 81.3 },
  { label: 'Last 2 minutes of a half', plays: 3563, old: 70.4, now: 76.9 },
  { label: '4th down, 4th quarter, 9+ point game', plays: 371, old: 52.8, now: 82.2 },
  { label: '4th & short in field goal range', plays: 272, old: 57.0, now: 65.4 },
  { label: 'Backup QB in', plays: 2913, old: 68.7, now: 72.7 },
]

export const DEVLOG: DevEntry[] = [
  {
    date: '2026-12-08',
    tag: 'Improved',
    title: 'Interactive Bracket rebuilt for phones',
    text: 'On phones the bracket tab is now four steps (Season, Seeds, Playoffs, Team) switched from a bar at the bottom of the screen, instead of one long page that showed the seeds three times. A summary card keeps both conferences’ seeds and your champion in view, “Favorites win the rest” fills the season in one tap, and the extra bracket tools tuck under More.',
    tab: 'bracket',
  },
  {
    date: '2026-12-08',
    tag: 'Improved',
    title: 'Who can take which spot',
    text: 'Interactive Bracket has a seeding map: a colored fence around the teams that can still win each division, crossed by a Wild Card fence, so teams in the overlap could get in either way. Tap or drag a team and every spot it could take lights up, tagged DIV, WC or #1, here and on the seeds and brackets, with one-tap moves on phones.',
    tab: 'bracket',
  },
  {
    date: '2026-12-08',
    tag: 'New',
    title: 'Team what-if',
    text: 'A new sub tab in Interactive Bracket follows one team: its playoff, division and #1 seed odds, where it lands as a seed, what record it needs, and which other games to root for. Lock its remaining games as wins or losses (or Win out / Lose out), then see how deep it goes in the playoffs and its most likely first opponent.',
    tab: 'bracket',
  },
  {
    date: '2026-12-08',
    tag: 'Improved',
    title: 'Faster live updates on Game Day',
    text: 'Live games refresh every 10 seconds (as often as ESPN updates), and the drives and Coaches Mind reload the moment a new play shows up. Refreshing also recovers on its own after the phone sleeps or the connection drops.',
    tab: 'gameday',
  },
  {
    date: '2026-12-08',
    tag: 'New',
    title: 'Coaches Mind: machine-learning play prediction',
    text: 'Gradient-boosted decision trees trained on three seasons of NFL plays now call 4th downs (go, punt or kick), pass vs run, and deep vs short. A new “Who’s playing” panel shows each team’s regulars and their chance to play from the injury report.',
    tab: 'gameday',
  },
  {
    date: '2026-12-08',
    tag: 'New',
    title: 'Pick’em Predictions',
    text: 'A Predictions sub tab with six confidence-point presets, from Safe to Upsets plus a Pool edge order built to beat other players. Each pick has notes; orders lock when first opened and flag games worth moving before kickoff; every preset is scored by week and season. Copy a preset into My picks, or as a list for your pool’s site.',
    tab: 'pickem',
  },
  {
    date: '2026-12-07',
    tag: 'Fix',
    title: 'iPhone home-screen app',
    text: 'The title and tabs no longer slide under the notch or status bar when the site is opened from the home screen.',
  },
  {
    date: '2026-12-07',
    tag: 'New',
    title: 'Highlights on Game Day',
    text: 'Scoring plays, drives and turnovers link to ESPN video clips when one is available, plus a game highlights link.',
    tab: 'gameday',
  },
  {
    date: '2026-12-07',
    tag: 'Improved',
    title: 'Open any game from anywhere',
    text: 'Tap a finished game in a team’s schedule, or any Pick’em card, to open it in Game Day with the box score, drives and highlights.',
  },
  {
    date: '2026-12-07',
    tag: 'Improved',
    title: 'Weather stays after the final',
    text: 'Home keeps each outdoor game’s conditions after it ends (temperature, sky and wind at kickoff), and labels dome games correctly.',
    tab: 'home',
  },
  {
    date: '2026-12-07',
    tag: 'New',
    title: 'ENDZONE, Coaches Mind and injury reports',
    text: 'ENDZONE shows every live game at once, sorted by what’s most worth watching. Coaches Mind predicts the next play call and grades itself on every play. Key injuries on Home open the full injury report.',
    tab: 'gameday',
  },
  {
    date: '2026-12-07',
    tag: 'Improved',
    title: 'Betting line check',
    text: 'When nflverse and ESPN disagree on the favorite, Pick’em and Game Day show both lines.',
    tab: 'pickem',
  },
  {
    date: '2026-12-06',
    tag: 'New',
    title: 'Home hub',
    text: 'Upcoming games with odds, weather and dome, full standings, and a small version of every tab in one place.',
    tab: 'home',
  },
  {
    date: '2026-12-06',
    tag: 'New',
    title: 'Game Day, Interactive Bracket, NFL Facts and Clinching',
    text: 'Live scores and game details from ESPN, a drag-and-drop playoff bracket, season leaders and team rankings, and what each team needs to clinch, all on a phone-friendly layout.',
  },
]
