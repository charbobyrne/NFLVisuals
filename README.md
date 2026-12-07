# NFL Visuals

An NFL playoff predictor and season visualizer, built with React + TypeScript + Vite.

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
  lib/nflverse.ts        # CSV loading (shared by the script and the Update data button)
  lib/standings.ts       # records (overall/div/conf), NFL tiebreakers, playoff seeds
  lib/ratings.ts         # win probabilities (Vegas lines / point-differential ratings)
  lib/simulate.ts        # Monte Carlo season sim, run in sim.worker.ts
  lib/clinching.ts       # clinched/eliminated checks + this week's clinch scenarios
  lib/bracket.ts         # playoff bracket with re-seeding
  components/            # GamePicker, PlayoffPicture, ConferenceStandings,
                         # ClinchingView, BracketView, DataStatus
  App.tsx                # top-level layout and state
```

## Roadmap

- [x] Live 2026 schedule + scores (nflverse) with last-updated banner
- [x] Week-by-week game picker that drives standings
- [x] Clinching tab: clinched/eliminated, this week's scenarios, blockers
- [x] Bracket picker with live playoff teams
- [x] NFL tiebreaker procedures (H2H, div/conf record, common games, SOV, SOS, multi-team)
- [x] Season simulator: playoff odds + chance to clinch by this/next week
- [x] Playoff randomizer, 1,000x playoff odds, drag-and-drop custom seeds
- [x] Update data button in the banner (fetches nflverse in the browser)
- [x] Past 5 seasons of team history + head-to-head (lightweight)
- [x] Fantasy tab: projections, start/sit, matchups, ESPN outlooks, byes, news
- [x] Pick'em tab: spreads, moneylines, favorites, matchup notes, injuries
- [x] NFL Facts tab: quick facts, sortable team & position leader tables (QB/RB/WR/TE/defense/kickers)
- [ ] Shareable predictions (URL state)
