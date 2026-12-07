import { useEffect, useRef, useState } from 'react'
import { playoffOdds, simulatePlayoffs, type BracketPicks, type PlayoffOdds } from '../lib/bracket'
import type { TeamClinch } from '../lib/clinching'
import type { Standings } from '../lib/standings'
import { useIsPhone } from '../lib/useMediaQuery'
import type { Conference, Game, PlayoffSeed } from '../types'
import { CompactBracket, type SeedDrop } from './CompactBracket'
import { DivisionGrid } from './DivisionGrid'
import { PlayoffOddsChart } from './PlayoffOddsChart'

interface Props {
  seeds: Record<Conference, PlayoffSeed[]>
  games: Game[]
  ratings: Map<string, number>
  standings: Standings
  clinch: Map<string, TeamClinch>
  customSeeds: boolean
  onSeedDrop: SeedDrop
  onResetSeeds: () => void
  /** Replaces the default help line (the Interactive Bracket tab has its own). */
  hint?: string
}

const ROUNDS = ['WC', 'DIV', 'CON', 'SB'] as const
const STEP_MS = 750
const RUNS = 1000

/** Center of the Interactive Bracket tab's top row: bracket + randomizer + simulated odds + divisions. Keyed by seeds in App. */
export function TodayPanel({ seeds, games, ratings, standings, clinch, customSeeds, onSeedDrop, onResetSeeds, hint }: Props) {
  const [shown, setShown] = useState<BracketPicks>({})
  const [animating, setAnimating] = useState(false)
  const [odds, setOdds] = useState<PlayoffOdds[] | null>(null)
  const [view, setView] = useState<'divisions' | 'odds'>('divisions')
  const phone = useIsPhone()
  const timers = useRef<number[]>([])

  const clearTimers = () => {
    timers.current.forEach(clearTimeout)
    timers.current = []
  }

  // (App remounts this panel when the seeds change, which resets simulated results.)
  useEffect(() => clearTimers, [])

  const randomize = () => {
    clearTimers()
    const full = simulatePlayoffs(seeds, ratings, games)
    setShown({})
    setAnimating(true)
    ROUNDS.forEach((round, i) => {
      timers.current.push(
        window.setTimeout(
          () => {
            setShown((prev) => ({
              ...prev,
              ...Object.fromEntries(Object.entries(full).filter(([slot]) => slot.includes(`-${round}`) || slot === round)),
            }))
            if (i === ROUNDS.length - 1) setAnimating(false)
          },
          STEP_MS * (i + 1),
        ),
      )
    })
  }

  const simulateMany = () => {
    setOdds(playoffOdds(seeds, ratings, games, RUNS))
    setView('odds')
  }

  return (
    <section className="panel dash-col dash-center">
      <div className="today-head">
        <h2 className="caps">If the season ended today</h2>
        {customSeeds && (
          <span className="custom-chip">
            Custom seeds
            <button className="link-btn" onClick={onResetSeeds}>
              Reset
            </button>
          </span>
        )}
        <div className="btn-row">
          <button onClick={randomize} disabled={animating} title="Play out one random postseason">
            🎲 Randomize
          </button>
          <button className="secondary" onClick={simulateMany} title={`Simulate these playoffs ${RUNS.toLocaleString()} times`}>
            Simulate {RUNS.toLocaleString()}×
          </button>
          {Object.keys(shown).length > 0 && !animating && (
            <button className="secondary" onClick={() => setShown({})}>
              Clear
            </button>
          )}
        </div>
      </div>
      <p className="today-hint muted small">
        {hint ??
          (phone
            ? 'Change seeds with ✎ Edit seeds in the Playoff Picture, or open the Interactive Bracket tab to pick every game.'
            : 'Drag any team onto a seed to put it in the playoffs.')}
      </p>

      <CompactBracket seeds={seeds} games={games} picks={shown} onSeedDrop={onSeedDrop} />

      <div className="seg view-toggle">
        <button className={view === 'divisions' ? 'on' : ''} onClick={() => setView('divisions')}>
          Divisions
        </button>
        <button className={view === 'odds' ? 'on' : ''} onClick={() => (odds ? setView('odds') : simulateMany())}>
          Playoff odds
        </button>
      </div>
      {view === 'odds' && odds ? <PlayoffOddsChart odds={odds} runs={RUNS} /> : <DivisionGrid standings={standings} clinch={clinch} />}
    </section>
  )
}
