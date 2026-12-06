import { useEffect, useMemo, useState } from 'react'
import { BracketView } from './components/BracketView'
import { ClinchingView } from './components/ClinchingView'
import { ConferenceStandings } from './components/ConferenceStandings'
import { DataStatus } from './components/DataStatus'
import { GamePicker } from './components/GamePicker'
import { PlayoffPicture } from './components/PlayoffPicture'
import seasonJson from './data/generated/season.json'
import { TEAMS } from './data/teams'
import type { BracketPicks } from './lib/bracket'
import { computeClinching } from './lib/clinching'
import {
  applyPicks,
  computeStandings,
  currentWeek,
  isFinal,
  lastCompletedWeek,
  playoffSeeds,
  regularSeasonWeeks,
} from './lib/standings'
import { useLocalStorage } from './lib/useLocalStorage'
import type { GamePick, GamePicks, SeasonData } from './types'

const season = seasonJson as SeasonData

const TABS = [
  { id: 'standings', label: 'Standings & Picks' },
  { id: 'clinching', label: 'Clinching' },
  { id: 'bracket', label: 'Bracket' },
] as const
type TabId = (typeof TABS)[number]['id']

function useHashTab(): [TabId, (t: TabId) => void] {
  const read = (): TabId => {
    const h = location.hash.slice(1)
    return TABS.some((t) => t.id === h) ? (h as TabId) : 'standings'
  }
  const [tab, setTab] = useState<TabId>(read)
  useEffect(() => {
    const onHash = () => setTab(read())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  return [tab, (t) => (location.hash = t)]
}

function App() {
  const [tab, setTab] = useHashTab()
  const [picks, setPicks] = useLocalStorage<GamePicks>(`nflv.picks.${season.season}`, {})
  const [bracketPicks, setBracketPicks] = useLocalStorage<BracketPicks>(`nflv.bracket.${season.season}`, {})

  const realWeek = currentWeek(season.games)
  const [pickerWeek, setPickerWeek] = useState(realWeek)
  const weeks = useMemo(() => regularSeasonWeeks(season.games), [])

  // Real results + user picks drive everything below.
  const games = useMemo(() => applyPicks(season.games, picks), [picks])
  const standings = useMemo(() => computeStandings(TEAMS, games), [games])
  const clinchWeek = currentWeek(games)
  const clinch = useMemo(() => computeClinching(standings, games, clinchWeek), [standings, games, clinchWeek])
  const seeds = useMemo(() => ({ AFC: playoffSeeds(standings, 'AFC'), NFC: playoffSeeds(standings, 'NFC') }), [standings])

  const finalGames = season.games.filter(isFinal).length
  const pickCount = games.filter((g) => g.picked).length
  const seedingFinal = games.filter((g) => g.gameType === 'REG').every(isFinal)

  const onPick = (gameId: string, pick: GamePick | null) => {
    setPicks((prev) => {
      const next = { ...prev }
      if (pick) next[gameId] = pick
      else delete next[gameId]
      return next
    })
  }

  return (
    <>
      <DataStatus data={season} completedWeek={lastCompletedWeek(season.games)} finalGames={finalGames} />
      <div className="app">
        <header className="app-header">
          <h1>NFL Visuals</h1>
          <p className="subtitle">{season.season} playoff predictor &amp; season visualizer</p>
          {pickCount > 0 && (
            <div className="picks-chip">
              {pickCount} game pick{pickCount === 1 ? '' : 's'} applied
              <button className="link-btn" onClick={() => setPicks({})}>
                Reset all
              </button>
            </div>
          )}
        </header>

        <nav className="tabs">
          {TABS.map((t) => (
            <button key={t.id} className={`tab ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>

        <main>
          {tab === 'standings' && (
            <div className="main-grid">
              <div>
                <PlayoffPicture standings={standings} clinch={clinch} />
                <ConferenceStandings conference="AFC" standings={standings} clinch={clinch} />
                <ConferenceStandings conference="NFC" standings={standings} clinch={clinch} />
              </div>
              <GamePicker
                games={season.games}
                picks={picks}
                onPick={onPick}
                week={pickerWeek}
                weeks={weeks}
                onWeek={setPickerWeek}
                firstOpenWeek={realWeek}
              />
            </div>
          )}
          {tab === 'clinching' && (
            <ClinchingView standings={standings} clinch={clinch} week={clinchWeek} pickCount={pickCount} />
          )}
          {tab === 'bracket' && (
            <BracketView seeds={seeds} games={games} picks={bracketPicks} setPicks={setBracketPicks} locked={!seedingFinal} />
          )}
        </main>
      </div>
    </>
  )
}

export default App
