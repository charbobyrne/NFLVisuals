import { useMemo } from 'react'
import { ConferenceStandings } from './components/ConferenceStandings'
import { DataStatus } from './components/DataStatus'
import { PlayoffBracket } from './components/PlayoffBracket'
import seasonJson from './data/generated/season.json'
import { TEAMS } from './data/teams'
import { buildStandings, isFinal, lastCompletedWeek, recordsFromGames } from './lib/standings'
import type { SeasonData } from './types'

const season = seasonJson as SeasonData

function App() {
  const standings = useMemo(() => buildStandings(TEAMS, recordsFromGames(season.games)), [])
  const completedWeek = useMemo(() => lastCompletedWeek(season.games), [])
  const finalGames = useMemo(() => season.games.filter(isFinal).length, [])

  return (
    <>
      <DataStatus data={season} completedWeek={completedWeek} finalGames={finalGames} />
      <div className="app">
        <header className="app-header">
          <h1>NFL Visuals</h1>
          <p className="subtitle">{season.season} playoff predictor &amp; season visualizer</p>
        </header>

        <main>
          <PlayoffBracket standings={standings} />
          <div className="standings-grid">
            <ConferenceStandings conference="AFC" standings={standings} />
            <ConferenceStandings conference="NFC" standings={standings} />
          </div>
          {/* TODO: weekly schedule / game picker for predicting remaining games */}
        </main>
      </div>
    </>
  )
}

export default App
