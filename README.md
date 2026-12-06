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
  data/generated/        # season.json + teams.json from `npm run update-data`
  lib/standings.ts       # records (overall/div/conf), tiebreakers, playoff seeds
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
- [ ] Full NFL tiebreaker rules (common games, SOV/SOS, multi-team)
- [ ] Past 5 seasons of history
- [ ] Shareable predictions (URL state)
