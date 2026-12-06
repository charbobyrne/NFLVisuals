import { useMemo, useState } from 'react'
import { ConferenceStandings } from './components/ConferenceStandings'
import { PlayoffBracket } from './components/PlayoffBracket'
import { TEAMS } from './data/teams'
import { buildStandings, randomRecords } from './lib/standings'
import type { Record } from './types'

function App() {
  const [records, setRecords] = useState<Map<string, Record>>(() => randomRecords(TEAMS))
  const standings = useMemo(() => buildStandings(TEAMS, records), [records])

  return (
    <div className="app">
      <header className="app-header">
        <h1>NFL Visuals</h1>
        <p className="subtitle">Playoff predictor &amp; season visualizer</p>
        <button onClick={() => setRecords(randomRecords(TEAMS))}>Simulate random season</button>
      </header>

      <main>
        <PlayoffBracket standings={standings} />
        <div className="standings-grid">
          <ConferenceStandings conference="AFC" standings={standings} />
          <ConferenceStandings conference="NFC" standings={standings} />
        </div>
        {/* TODO: weekly schedule / game picker that drives `records` */}
      </main>
    </div>
  )
}

export default App
