import { useCallback, useEffect, useMemo, useState } from 'react'
import { AboutPage } from './components/AboutPage'
import { ClinchingView } from './components/ClinchingView'
import { ConferenceStandings } from './components/ConferenceStandings'
import { DivisionGrid } from './components/DivisionGrid'
import { FactsView } from './components/FactsView'
import { FantasyView } from './components/FantasyView'
import { GameDayView } from './components/GameDayView'
import { HomeView } from './components/HomeView'
import { InteractiveBracket } from './components/InteractiveBracket'
import { GamePicker } from './components/GamePicker'
import { PickemView } from './components/PickemView'
import { PlayoffSidebar } from './components/PlayoffSidebar'
import { TeamPanel } from './components/TeamPanel'
import { TodayPanel } from './components/TodayPanel'
import bundledSeason from './data/generated/season.json'
import { TEAM_BY_ID, TEAMS } from './data/teams'
import type { BracketPicks } from './lib/bracket'
import { computeClinching } from './lib/clinching'
import { teamRatings } from './lib/ratings'
import { applyPicks, computeStandings, conferenceRanking, currentWeek, isFinal, regularSeasonWeeks } from './lib/standings'
import { OpenTeamContext } from './lib/teamPanel'
import { useLocalStorage } from './lib/useLocalStorage'
import { useSeasonSim } from './lib/useSeasonSim'
import type { Conference, GamePick, GamePicks, PlayoffSeed, SeasonData } from './types'

/** Season data baked into this build (the site rebuilds itself on a schedule). */
const SEASON = bundledSeason as SeasonData

// Clear data saved by the old "Update data" button so it can't linger on devices.
try {
  localStorage.removeItem('nflv.seasonCache')
} catch {
  /* storage unavailable */
}

const TABS = [
  { id: 'home', label: 'Home' },
  { id: 'standings', label: 'Standings & Picks' },
  { id: 'gameday', label: 'Game Day' },
  { id: 'fantasy', label: 'Fantasy & News' },
  { id: 'pickem', label: 'Pick’em' },
  { id: 'facts', label: 'NFL Facts' },
  { id: 'clinching', label: 'Clinching' },
  { id: 'bracket', label: 'Interactive Bracket' },
] as const
type TabId = (typeof TABS)[number]['id'] | 'about'

function useHashTab(): [TabId, (t: TabId) => void] {
  const read = (): TabId => {
    const h = location.hash.slice(1)
    return h === 'about' || TABS.some((t) => t.id === h) ? (h as TabId) : 'home'
  }
  const [tab, setTab] = useState<TabId>(read)
  useEffect(() => {
    const onHash = () => setTab(read())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  return [
    tab,
    (t) => {
      setTab(t)
      location.hash = t
    },
  ]
}

type CustomSeeds = Record<Conference, string[] | null>

function App() {
  const [tab, setTab] = useHashTab()
  const season = SEASON
  const [picks, setPicks] = useLocalStorage<GamePicks>(`nflv.picks.${season.season}`, {})
  const [bracketPicks, setBracketPicks] = useLocalStorage<BracketPicks>(`nflv.bracket.${season.season}`, {})
  const [customSeeds, setCustomSeeds] = useLocalStorage<CustomSeeds>(`nflv.seeds.${season.season}`, {
    AFC: null,
    NFC: null,
  })

  const realWeek = currentWeek(season.games)
  const [pickerWeek, setPickerWeek] = useState(realWeek)
  const [openTeam, setOpenTeam] = useState<string | null>(null)
  const closeTeam = useCallback(() => setOpenTeam(null), [])
  const weeks = useMemo(() => regularSeasonWeeks(season.games), [season])

  // Real results + user picks drive everything below.
  const games = useMemo(() => applyPicks(season.games, picks), [season, picks])
  const standings = useMemo(() => computeStandings(TEAMS, games), [games])
  const realStandings = useMemo(() => computeStandings(TEAMS, season.games), [season])
  // Home shows real results only: no picks or custom seeds.
  const realClinch = useMemo(() => computeClinching(realStandings, season.games, realWeek), [realStandings, season, realWeek])
  const realSeeds = useMemo(
    () => ({ AFC: conferenceRanking(realStandings, 'AFC').slice(0, 7), NFC: conferenceRanking(realStandings, 'NFC').slice(0, 7) }),
    [realStandings],
  )
  const ratings = useMemo(() => teamRatings(games), [games])
  const clinchWeek = currentWeek(games)
  const clinch = useMemo(() => computeClinching(standings, games, clinchWeek), [standings, games, clinchWeek])
  const ranking = useMemo(() => ({ AFC: conferenceRanking(standings, 'AFC'), NFC: conferenceRanking(standings, 'NFC') }), [standings])
  const { result: sim, running: simRunning } = useSeasonSim(games, clinchWeek)

  // Seeds in use: the real top 7, unless the user dragged other teams in.
  const seeds = useMemo(() => {
    const build = (conf: Conference): PlayoffSeed[] => {
      const custom = customSeeds[conf]
      const real = ranking[conf]
      if (!custom) return real.slice(0, 7)
      const leaders = new Set(real.filter((s) => s.divisionWinner).map((s) => s.standing.team.id))
      return custom.map((id, i) => ({ seed: i + 1, standing: standings.byId.get(id)!, divisionWinner: leaders.has(id) }))
    }
    return { AFC: build('AFC'), NFC: build('NFC') }
  }, [customSeeds, ranking, standings])

  /** Put a team at a seed (swapping if it's already seeded). Same conference only. */
  const setSeed = (conf: Conference, seed: number, teamId: string) => {
    if (TEAM_BY_ID.get(teamId)?.conference !== conf) return
    const ids = seeds[conf].map((s) => s.standing.team.id)
    const from = ids.indexOf(teamId)
    if (from === seed - 1) return
    if (from >= 0) ids[from] = ids[seed - 1]
    ids[seed - 1] = teamId
    setCustomSeeds((prev) => ({ ...prev, [conf]: ids }))
  }
  const isCustom = !!(customSeeds.AFC || customSeeds.NFC)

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
    <OpenTeamContext.Provider value={setOpenTeam}>
      <div className="app">
        <header className="app-header">
          <h1>NFL Visuals</h1>
          <a className="home-link" href="https://charlesbobyrne.com">
            ← Go Back to Charlesbobyrne.com
          </a>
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
          {tab === 'home' && (
            <HomeView
              season={season.season}
              games={season.games}
              weeks={weeks}
              currentWeek={realWeek}
              standings={realStandings}
              clinch={realClinch}
              seeds={realSeeds}
              go={(t) => {
                setTab(t)
                window.scrollTo({ top: 0 })
              }}
            />
          )}
          {tab === 'standings' && (
            <>
              <div className="dashboard">
                <GamePicker games={season.games} picks={picks} onPick={onPick} week={pickerWeek} weeks={weeks} onWeek={setPickerWeek} />
                <section className="panel dash-col dash-center">
                  <div className="today-head">
                    <h2 className="caps">Division standings</h2>
                    <button className="link-btn home-more" onClick={() => setTab('bracket')}>
                      Play out the playoffs in the Interactive Bracket ›
                    </button>
                  </div>
                  <DivisionGrid standings={standings} clinch={clinch} />
                </section>
                <PlayoffSidebar seeds={seeds} ranking={ranking} clinch={clinch} sim={sim} onSeedDrop={setSeed} />
              </div>
              <h2 className="section-title">Full standings</h2>
              <div className="standings-grid">
                <ConferenceStandings conference="AFC" standings={standings} clinch={clinch} />
                <ConferenceStandings conference="NFC" standings={standings} clinch={clinch} />
              </div>
            </>
          )}
          {tab === 'clinching' && (
            <ClinchingView
              standings={standings}
              clinch={clinch}
              games={games}
              ratings={ratings}
              week={clinchWeek}
              pickCount={pickCount}
              sim={sim}
              simRunning={simRunning}
            />
          )}
          {tab === 'bracket' && (
            <>
              <div className="bracket-today">
                <TodayPanel
                  key={[...seeds.AFC, ...seeds.NFC].map((s) => s.standing.team.id).join(',')}
                  seeds={seeds}
                  games={games}
                  ratings={ratings}
                  standings={standings}
                  clinch={clinch}
                  customSeeds={isCustom}
                  onSeedDrop={setSeed}
                  onResetSeeds={() => setCustomSeeds({ AFC: null, NFC: null })}
                  hint="Your picks and seeds, played out: 🎲 Randomize one postseason or simulate 1,000. Pick every game yourself below."
                />
              </div>
              <h2 className="section-title">Pick every playoff game</h2>
              <InteractiveBracket
                seeds={seeds}
                ranking={ranking}
                games={games}
                ratings={ratings}
                picks={bracketPicks}
                setPicks={setBracketPicks}
                seedingFinal={seedingFinal}
                customSeeds={isCustom}
                onSeedDrop={setSeed}
                onResetSeeds={() => setCustomSeeds({ AFC: null, NFC: null })}
              />
            </>
          )}
          {tab === 'fantasy' && <FantasyView games={season.games} />}
          {tab === 'facts' && <FactsView games={season.games} />}
          {tab === 'gameday' && <GameDayView season={season} />}
          {tab === 'pickem' && (
            <PickemView season={season.season} games={season.games} standings={realStandings} weeks={weeks} currentWeek={realWeek} />
          )}
          {tab === 'about' && <AboutPage />}
        </main>

        <footer className="site-footer">
          <span>
            Independent, noncommercial portfolio project. Not affiliated with or endorsed by the NFL or its teams. Data from{' '}
            <a href="https://github.com/nflverse" target="_blank" rel="noreferrer">
              nflverse
            </a>
            .
          </span>
          <a href="#about">About</a>
        </footer>
      </div>

      {openTeam && (
        <TeamPanel
          teamId={openTeam}
          onClose={closeTeam}
          games={season.games}
          picks={picks}
          onPick={onPick}
          standings={standings}
          clinch={clinch}
        />
      )}
    </OpenTeamContext.Provider>
  )
}

export default App
