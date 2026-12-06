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
  data/teams.ts          # all 32 teams, conferences, divisions, colors
  lib/standings.ts       # records -> standings -> playoff seeds (7 per conference)
  components/            # PlayoffBracket, ConferenceStandings, TeamBadge
  App.tsx                # top-level layout and state
```

## Roadmap

- [ ] Real schedule data and a week-by-week game picker
- [ ] Full NFL tiebreaker rules
- [ ] Clickable bracket through the Super Bowl
- [ ] Shareable predictions (URL state)
