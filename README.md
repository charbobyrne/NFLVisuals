# NFL Visuals

An NFL playoff predictor and season visualizer, built with React + TypeScript + Vite.

## Live site

https://football.charlesbobyrne.com (GitHub Pages). The "Refresh data & deploy" workflow rebuilds it on every push to `main`, every 3 hours, and every 30 minutes during NFL game windows.

## Getting started

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

## Project layout

```
src/
  data/teams.ts          # loads generated team info (nflverse colors + logos)
  data/generated/        # season, teams, history, teamstats, injuries, leaders, fantasy JSON
                         # (all built by `npm run update-data`, see scripts/)
  lib/nflverse.ts        # CSV loading for scripts/update-data.ts
  lib/standings.ts       # records (overall/div/conf), NFL tiebreakers, playoff seeds
  lib/ratings.ts         # win probabilities (Vegas lines / point-differential ratings)
  lib/simulate.ts        # Monte Carlo season sim, run in sim.worker.ts
  lib/clinching.ts       # clinched/eliminated checks + this week's clinch scenarios
  lib/bracket.ts         # playoff bracket with re-seeding
  components/            # GamePicker, PlayoffPicture, ConferenceStandings,
                         # ClinchingView, BracketView
  App.tsx                # top-level layout and state
```

## Data sources

| Data | Source | Used for |
|---|---|---|
| Team names, colors, logos | [nflverse-pbp teams_colors_logos.csv](https://github.com/nflverse/nflverse-pbp/blob/master/teams_colors_logos.csv) | Every tab |
| Schedules, scores, betting lines | [nflverse/nfldata games.csv](https://github.com/nflverse/nfldata) | Standings, clinching, bracket, pick'em, 5-year history |
| Team weekly stats | [nflverse-data stats_team](https://github.com/nflverse/nflverse-data/releases/tag/stats_team) | Team ranks, sacks, takeaways, kicking, penalties |
| Player weekly stats | [nflverse-data stats_player](https://github.com/nflverse/nflverse-data/releases/tag/stats_player) | NFL Facts leaders, fantasy points allowed, key injuries |
| Injury reports | [nflverse-data injuries](https://github.com/nflverse/nflverse-data/releases/tag/injuries) | Pick'em, Fantasy |
| Fantasy projections, outlooks, news | ESPN Fantasy / ESPN.com public feeds | Fantasy |
| Live scores, plays, box scores, win probability | ESPN scoreboard + summary public feeds (fetched in the browser) | Game Day |

This is an independent, noncommercial portfolio project, not affiliated with the NFL or its teams. See the in-app About page for the full disclaimer.

## References

- [Pro Football Network: NFL Playoff Predictor](https://www.profootballnetwork.com/nfl-playoff-predictor): reference for the pick-the-games playoff predictor and bracket, and for cross-checking seeds and tiebreakers. No data is taken from it.

## Roadmap

- [x] Live 2026 schedule + scores (nflverse) with last-updated banner
- [x] Week-by-week game picker that drives standings
- [x] Clinching tab: clinched/eliminated, this week's scenarios, blockers
- [x] Bracket picker with live playoff teams
- [x] NFL tiebreaker procedures (H2H, div/conf record, common games, SOV, SOS, multi-team)
- [x] Season simulator: playoff odds + chance to clinch by this/next week
- [x] Playoff randomizer, 1,000x playoff odds, drag-and-drop custom seeds
- [x] Past 5 seasons of team history + head-to-head (lightweight)
- [x] Fantasy & News tab: projections, start/sit, matchups, ESPN outlooks, byes, categorized live news roundup + top weekly scorers
- [x] Pick'em tab: spreads, moneylines, favorites, matchup notes, injuries
- [x] Interactive Bracket tab: click or drag teams to advance, drag seeds in/out, auto-fill (favorites / higher seeds), randomize, simulate 1,000x
- [x] All times shown in US Central, 12-hour clock
- [x] Game Day tab: live scores, situation, win-prob chart, team stats, leaders, drives, box score, playoff picture if scores hold
- [x] NFL Facts tab: quick facts, sortable team & position leader tables (QB/RB/WR/TE/defense/kickers)
- [ ] Shareable predictions (URL state)
- [x] Scheduled GitHub Actions data refresh + rebuild/redeploy (.github/workflows/deploy.yml; generated JSON rebuilt each run, repo copies are fallback)
- [x] Hosted on GitHub Pages at https://football.charlesbobyrne.com, linked from charlesbobyrne.com Hobbies
- [x] Offseason handling (new schedule out, stats files not yet published → last season's stats)
