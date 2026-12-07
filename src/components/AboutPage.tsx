import bundledSeason from '../data/generated/season.json'
import { dateTimeCT } from '../lib/time'
import type { SeasonData } from '../types'

const SEASON = bundledSeason as SeasonData

const SOURCES = [
  {
    label: 'Team names, colors & logos',
    name: 'nflverse/nflverse-pbp (teams_colors_logos.csv)',
    href: 'https://github.com/nflverse/nflverse-pbp/blob/master/teams_colors_logos.csv',
    used: 'Every tab',
  },
  {
    label: 'Schedules, scores & betting lines',
    name: 'nflverse/nfldata (games.csv)',
    href: 'https://github.com/nflverse/nfldata',
    used: 'Home, Clinching, Bracket, Pick’em, 5-year history, NFL Facts game records',
  },
  {
    label: 'Team weekly stats',
    name: 'nflverse/nflverse-data (stats_team)',
    href: 'https://github.com/nflverse/nflverse-data/releases/tag/stats_team',
    used: 'Team offense/defense ranks, sacks, takeaways, kicking & penalties (Pick’em, Fantasy & News, NFL Facts)',
  },
  {
    label: 'Player weekly stats',
    name: 'nflverse/nflverse-data (stats_player)',
    href: 'https://github.com/nflverse/nflverse-data/releases/tag/stats_player',
    used: 'NFL Facts leader tables, fantasy points allowed, key-player flags on injury reports',
  },
  {
    label: 'Injury reports',
    name: 'nflverse/nflverse-data (injuries)',
    href: 'https://github.com/nflverse/nflverse-data/releases/tag/injuries',
    used: 'Pick’em and Fantasy & News',
  },
  {
    label: 'Fantasy projections, analyst outlooks & headlines',
    name: 'ESPN Fantasy / ESPN.com (public feeds)',
    href: 'https://fantasy.espn.com/football/',
    used: 'Fantasy (player data at build time; news refreshed live in your browser every 10 minutes)',
  },
  {
    label: 'Live scores, play-by-play, box scores & win probability',
    name: 'ESPN scoreboard & game summary (public feeds)',
    href: 'https://www.espn.com/nfl/scoreboard',
    used: 'Game Day (loaded directly in your browser, refreshed every 15–20 seconds while games are live)',
  },
  {
    label: 'Project source code',
    name: 'charbobyrne/NFLVisuals',
    href: 'https://github.com/charbobyrne/NFLVisuals',
  },
]

/** Other tools consulted for ideas and for cross-checking results (no data is taken from them). */
const REFERENCES = [
  {
    label: 'Playoff predictor & bracket simulator',
    name: 'Pro Football Network: NFL Playoff Predictor',
    href: 'https://www.profootballnetwork.com/nfl-playoff-predictor',
    used: 'Reference for the pick-the-games playoff predictor and bracket; useful for cross-checking seeds and tiebreakers',
  },
]

const FEATURES = [
  [
    'Home',
    'a quick look at everything: games for any week with kickoff time, TV, the favorite, odds, weather or dome, and live scores, plus the playoff picture, clinching, key injuries, news, fantasy projections, season leaders and division standings.',
  ],
  [
    'Game Day',
    'live scores, down & distance, last play, win probability, team stats, leaders, drives and box scores, plus the playoff picture if current scores hold.',
  ],
  [
    'Fantasy & News',
    'top fantasy players with start/sit calls, matchups, projections and outlooks, plus a live news roundup sorted into injuries, big performances, game recaps, highlights & top plays, fantasy advice and league news.',
  ],
  ['Pick’em', 'spreads, moneylines, the favored team, matchup notes, history and significant injuries for every game.'],
  [
    'NFL Facts',
    'season leaders at a glance, grouped leaderboards, and sortable rankings for teams, quarterbacks, running backs, receivers, tight ends, defenders and kickers.',
  ],
  ['Clinching', 'who has clinched, who can clinch this week, what has to happen, and simulated odds of clinching in future weeks.'],
  [
    'Interactive Bracket',
    'pick any regular-season game to see how the seeds, divisions and playoff picture change; the “if the season ended today” bracket (randomize or simulate it); then the main bracket: click a team to pick it, drag teams to any later round (or the trophy) to advance them (on phones: one round at a time, tap » to advance), drag teams in or out of the seeds, auto-fill with favorites or higher seeds, randomize a postseason, or simulate it 1,000 times. Seeds follow “if the season ended today.”',
  ],
]

const METHODS = [
  'All times are US Central (CST/CDT).',
  'Standings follow the official NFL tiebreaking procedures (head-to-head, division, common games, conference, strength of victory, strength of schedule).',
  'Win probabilities for simulations come from the Vegas spread when a line exists, otherwise from point-differential team ratings plus home field.',
  'Quarterbacks are ranked by the NFL passer rating formula; leader tables only include qualified players (minimums scale with games played).',
  'Defensive “impact” is this site’s own weighting of tackles, tackles for loss, sacks, QB hits, interceptions, passes defended, forced fumbles and touchdowns.',
  'Live win probabilities on Game Day are ESPN’s; the live feed can run a few seconds to about 30 seconds behind the broadcast.',
  'Fantasy verdicts summarize ESPN’s projections and analyst outlooks; they are not this site’s own predictions.',
]

export function AboutPage() {
  return (
    <section className="panel about">
      <h2>About</h2>
      <p>
        This website is an independent, noncommercial portfolio project developed for educational and informational purposes. It is not
        affiliated with, endorsed by, or sponsored by the National Football League (NFL) or any of its member teams. All team names, logos,
        and trademarks belong to their respective owners and are displayed solely for identification and informational purposes.
      </p>

      <h3>What’s here</h3>
      <ul className="sources">
        {FEATURES.map(([name, desc]) => (
          <li key={name}>
            <b>{name}</b>: {desc}
          </li>
        ))}
      </ul>

      <h3>Data sources</h3>
      <ul className="sources">
        {SOURCES.map((s) => (
          <li key={s.href}>
            <span className="muted">{s.label}:</span>{' '}
            <a href={s.href} target="_blank" rel="noreferrer">
              {s.name}
            </a>
            {s.used && <div className="muted small source-used">Used for: {s.used}</div>}
          </li>
        ))}
      </ul>

      <h3>References</h3>
      <ul className="sources">
        {REFERENCES.map((s) => (
          <li key={s.href}>
            <span className="muted">{s.label}:</span>{' '}
            <a href={s.href} target="_blank" rel="noreferrer">
              {s.name}
            </a>
            <div className="muted small source-used">{s.used}</div>
          </li>
        ))}
      </ul>

      <h3>How the numbers work</h3>
      <ul className="sources methods">
        {METHODS.map((m) => (
          <li key={m}>{m}</li>
        ))}
      </ul>

      <p className="muted small">
        Data is pulled by <code>npm run update-data</code>, which the site runs on its own every few hours (every 30 minutes during games);
        Game Day scores come live from ESPN. Last refreshed {dateTimeCT(SEASON.fetchedAt)}. Betting lines are shown for information only.
        Thanks to the nflverse project for making NFL data openly available.
      </p>
    </section>
  )
}
