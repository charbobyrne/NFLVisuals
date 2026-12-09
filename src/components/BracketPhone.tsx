// Interactive Bracket on phones: one step on screen at a time instead of every
// view stacked (it was ~8 screens tall). A summary card keeps the big picture
// (both conferences' seeds and the champion) in view; a bar pinned to the
// bottom (thumb reach) switches between the steps:
//   Season   → pick the games left; they set the seeds
//   Seeds    → the playoff picture, who can take which spot, everyone's odds
//   Playoffs → pick the bracket round by round
//   Team     → one team's what-if

import { useEffect, useState, type CSSProperties } from 'react'
import { CONFERENCES } from '../data/teams'
import { buildBracket, type BracketPicks } from '../lib/bracket'
import type { TeamClinch } from '../lib/clinching'
import { homeWinProb } from '../lib/ratings'
import type { SimResult } from '../lib/simulate'
import { setActiveTeam } from '../lib/spots'
import { formatWLT, isFinal, type Standings } from '../lib/standings'
import { useLocalStorage } from '../lib/useLocalStorage'
import type { Conference, Game, GamePick, GamePicks, PlayoffSeed } from '../types'
import type { SeedDrop } from './CompactBracket'
import { GamePicker } from './GamePicker'
import { InteractiveBracket } from './InteractiveBracket'
import { SeedingMap } from './SeedingMap'
import { TeamLogo } from './TeamLogo'
import { TeamWhatIf } from './TeamWhatIf'

export type Step = 'season' | 'seeds' | 'playoffs' | 'team'
const STEPS: { id: Step; label: string; icon: string }[] = [
  { id: 'season', label: 'Season', icon: '📅' },
  { id: 'seeds', label: 'Seeds', icon: '🔢' },
  { id: 'playoffs', label: 'Playoffs', icon: '🏆' },
  { id: 'team', label: 'Team', icon: '🔍' },
]
const pct = (p: number | undefined) => (p == null ? '' : p >= 0.995 ? '>99%' : p > 0 && p < 0.005 ? '<1%' : `${Math.round(p * 100)}%`)

interface Props {
  seasonGames: Game[] // real results
  games: Game[] // real results + picks
  picks: GamePicks
  onPick: (gameId: string, pick: GamePick | null) => void
  setPicks: (p: GamePicks) => void
  week: number
  weeks: number[]
  onWeek: (w: number) => void
  seeds: Record<Conference, PlayoffSeed[]>
  ranking: Record<Conference, PlayoffSeed[]>
  standings: Standings
  clinch: Map<string, TeamClinch>
  ratings: Map<string, number>
  sim: SimResult | null
  bracketPicks: BracketPicks
  setBracketPicks: (update: BracketPicks | ((prev: BracketPicks) => BracketPicks)) => void
  seedingFinal: boolean
  customSeeds: boolean
  onSeedDrop: SeedDrop
  onResetSeeds: () => void
}

/** Always-visible big picture: both conferences' seeds, the champion, and what's been changed. */
function Glance({
  seeds,
  champ,
  picked,
  playoffPicked,
  customSeeds,
  onResetSeeds,
  go,
}: {
  seeds: Props['seeds']
  champ?: PlayoffSeed
  picked: number
  playoffPicked: number
  customSeeds: boolean
  onResetSeeds: () => void
  go: (s: Step, conf?: Conference) => void
}) {
  return (
    <section className="panel bp-glance">
      <div className="bp-glance-rows">
        {CONFERENCES.map((c) => (
          <button key={c} className="bp-glance-row" onClick={() => go('seeds', c)} aria-label={`${c} seeds`}>
            <span className={`bp-conf ${c.toLowerCase()}`}>{c}</span>
            {seeds[c].map((s) => (
              <span key={s.seed} className={`bp-mini ${s.seed === 1 ? 'top' : ''} ${s.seed >= 5 ? 'wc' : ''}`}>
                <TeamLogo team={s.standing.team} size={22} title={false} />
                <span>{s.seed}</span>
              </span>
            ))}
          </button>
        ))}
        <button className="bp-champ" onClick={() => go('playoffs')} aria-label="Champion">
          {champ ? <TeamLogo team={champ.standing.team} size={34} title={false} /> : <span className="bp-champ-q">?</span>}
          <span>🏆</span>
        </button>
      </div>
      <div className="bp-glance-meta small">
        <span>
          {picked ? `${picked} game pick${picked === 1 ? '' : 's'}` : 'Real results'} · {playoffPicked}/13 playoff picks
        </span>
        {customSeeds && (
          <span className="custom-chip">
            Custom seeds
            <button className="link-btn" onClick={onResetSeeds}>
              Reset
            </button>
          </span>
        )}
      </div>
    </section>
  )
}

function SeedList({ conf, seeds, sim }: { conf: Conference; seeds: PlayoffSeed[]; sim: SimResult | null }) {
  return (
    <div className="bp-seeds">
      {seeds.map((s) => {
        const t = s.standing.team
        return (
          <button
            key={s.seed}
            className={`bp-seed-row ${s.seed === 5 ? 'first-wc' : ''}`}
            style={{ '--team': t.color } as CSSProperties}
            onClick={() => {
              setActiveTeam(t.id)
              document.querySelector('.sm')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }}
          >
            <span className={`bp-seed-num ${s.divisionWinner ? 'div' : ''}`}>{s.seed}</span>
            <TeamLogo team={t} size={28} title={false} />
            <span className="bp-seed-name">
              <b>{t.name}</b>
              <span className="muted small">
                {formatWLT(s.standing.record)} · {s.divisionWinner ? `${conf} ${t.division} leader` : 'Wild Card'}
              </span>
            </span>
            {sim && <span className="bp-seed-odds">{pct(sim.odds[t.id]?.playoffs)}</span>}
          </button>
        )
      })}
      <div className="muted small bp-note">
        {conf} seeds if the season ended today{sim ? ' · % = chance to make the playoffs' : ''}. Tap a team to see which spots it could
        take.
      </div>
    </div>
  )
}

function OddsTable({ ranking, sim }: { ranking: PlayoffSeed[]; sim: SimResult }) {
  return (
    <table className="bp-odds">
      <thead>
        <tr>
          <th>Team</th>
          <th>Playoffs</th>
          <th>Division</th>
          <th>#1 seed</th>
          <th>Title</th>
        </tr>
      </thead>
      <tbody>
        {ranking.map((s) => {
          const o = sim.odds[s.standing.team.id]
          return (
            <tr key={s.standing.team.id}>
              <td>
                <TeamLogo team={s.standing.team} size={18} title={false} /> {s.standing.team.id}{' '}
                <span className="muted">{formatWLT(s.standing.record)}</span>
              </td>
              <td>
                <b>{pct(o?.playoffs)}</b>
              </td>
              <td>{pct(o?.division)}</td>
              <td>{pct(o?.topSeed)}</td>
              <td>{pct(o?.champion)}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

export function BracketPhone(p: Props) {
  const [step, setStep] = useLocalStorage<Step>('nflv.bracket.step', 'seeds')
  const [conf, setConf] = useState<Conference>('AFC')
  const b = buildBracket(p.seeds, p.bracketPicks, p.games)
  const champ = b.superBowl.winner
  const picked = Object.keys(p.picks).filter((id) => {
    const g = p.seasonGames.find((x) => x.id === id)
    return g && !isFinal(g)
  }).length
  const open = p.seasonGames.filter((g) => g.gameType === 'REG' && !isFinal(g))

  const go = (s: Step, c?: Conference) => {
    setStep(s)
    if (c) setConf(c)
    setActiveTeam(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  // Room for the bottom bar.
  useEffect(() => {
    document.body.classList.add('has-bp-bar')
    return () => document.body.classList.remove('has-bp-bar')
  }, [])

  const favoritesRest = () => {
    const next: GamePicks = { ...p.picks }
    for (const g of open) if (!next[g.id]) next[g.id] = homeWinProb(g, p.ratings) >= 0.5 ? 'home' : 'away'
    p.setPicks(next)
  }

  const next = (s: Step, label: string) => (
    <button className="bp-next" onClick={() => go(s)}>
      {label} →
    </button>
  )

  return (
    <div className="bp">
      {step !== 'team' && (
        <Glance
          seeds={p.seeds}
          champ={champ}
          picked={picked}
          playoffPicked={
            [...CONFERENCES.flatMap((c) => [...b[c].wildCard, ...b[c].divisional, b[c].championship]), b.superBowl].filter((m) => m.winner)
              .length
          }
          customSeeds={p.customSeeds}
          onResetSeeds={p.onResetSeeds}
          go={go}
        />
      )}

      {step === 'season' && (
        <>
          <section className="panel bp-intro">
            <h2>Pick the rest of the season</h2>
            {open.length === 0 ? (
              <p className="muted small">The regular season is over: the seeds are final.</p>
            ) : (
              <>
                <p className="muted small">
                  {open.length} games left. Pick winners and the seeds above update right away. Games you skip stay open (the odds play them
                  out).
                </p>
                <div className="btn-row">
                  <button onClick={favoritesRest}>Favorites win the rest</button>
                  <button className="secondary" onClick={() => p.setPicks({})} disabled={!picked}>
                    Clear my picks
                  </button>
                </div>
              </>
            )}
          </section>
          {open.length > 0 && (
            <GamePicker games={p.seasonGames} picks={p.picks} onPick={p.onPick} week={p.week} weeks={p.weeks} onWeek={p.onWeek} />
          )}
          {next('seeds', 'See the seeds')}
        </>
      )}

      {step === 'seeds' && (
        <>
          <section className="panel">
            <div className="picker-head">
              <h2>Playoff picture</h2>
              <div className="seg">
                {CONFERENCES.map((c) => (
                  <button
                    key={c}
                    className={c === conf ? 'on' : ''}
                    onClick={() => {
                      setConf(c)
                      setActiveTeam(null)
                    }}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
            <SeedList conf={conf} seeds={p.seeds[conf]} sim={p.sim} />
          </section>
          <SeedingMap seeds={p.seeds} ranking={p.ranking} clinch={p.clinch} onSeedDrop={p.onSeedDrop} conf={conf} />
          {p.sim && (
            <details className="panel bp-more">
              <summary>Every {conf} team’s odds</summary>
              <OddsTable ranking={p.ranking[conf]} sim={p.sim} />
              <p className="muted small">From {p.sim.n.toLocaleString()} simulated seasons, including your game picks.</p>
            </details>
          )}
          {next('playoffs', 'Pick the playoffs')}
        </>
      )}

      {step === 'playoffs' && (
        <InteractiveBracket
          seeds={p.seeds}
          ranking={p.ranking}
          games={p.games}
          ratings={p.ratings}
          picks={p.bracketPicks}
          setPicks={p.setBracketPicks}
          seedingFinal={p.seedingFinal}
          customSeeds={p.customSeeds}
          onSeedDrop={p.onSeedDrop}
          onResetSeeds={p.onResetSeeds}
          flow
          onChangeSeeds={() => go('seeds')}
        />
      )}

      {step === 'team' && <TeamWhatIf seasonGames={p.seasonGames} picks={p.picks} standings={p.standings} clinch={p.clinch} />}

      <nav className="bp-bar" aria-label="Bracket steps">
        {STEPS.map((s) => (
          <button key={s.id} className={step === s.id ? 'on' : ''} onClick={() => go(s.id)} aria-current={step === s.id}>
            <span className="bp-bar-icon">{s.icon}</span>
            {s.label}
          </button>
        ))}
      </nav>
    </div>
  )
}
