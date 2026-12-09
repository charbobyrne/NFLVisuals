import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { TEAM_BY_ID } from '../data/teams'
import {
  advanceTeam,
  buildBracket,
  chalkPicks,
  favoritePicks,
  playoffOdds,
  prunePicks,
  ROUND_ORDER,
  simulatePlayoffs,
  type AdvanceTarget,
  type BracketPicks,
  type Matchup,
  type PlayoffOdds,
  type Round,
} from '../lib/bracket'
import { teamDragProps, useTeamDrop } from '../lib/dnd'
import { useSpotHint } from '../lib/spots'
import { matchupProb } from '../lib/ratings'
import { useIsPhone } from '../lib/useMediaQuery'
import { formatWLT } from '../lib/standings'
import type { Conference, Game, PlayoffSeed } from '../types'
import type { SeedDrop } from './CompactBracket'
import { PlayoffOddsChart } from './PlayoffOddsChart'
import { TeamChip } from './TeamChip'
import { TeamLogo } from './TeamLogo'

interface Props {
  seeds: Record<Conference, PlayoffSeed[]> // "if the season ended today" (maybe custom)
  ranking: Record<Conference, PlayoffSeed[]> // full 1-16 order, for the "in the hunt" lists
  games: Game[]
  ratings: Map<string, number>
  picks: BracketPicks
  setPicks: (update: BracketPicks | ((prev: BracketPicks) => BracketPicks)) => void
  seedingFinal: boolean
  customSeeds: boolean
  onSeedDrop: SeedDrop
  onResetSeeds: () => void
  /** Phone step flow: a lighter toolbar, and seeds are changed on the Seeds step. */
  flow?: boolean
  onChangeSeeds?: () => void
}

const STEP_MS = 650
const RUNS = 1000
const ROUND_NAME: Record<AdvanceTarget, string> = {
  WC: 'Wild Card',
  DIV: 'Divisional round',
  CON: 'Conference Championship',
  SB: 'Super Bowl',
  CHAMP: 'champion',
}
const teamName = (id: string) => TEAM_BY_ID.get(id)?.name ?? id
const pctText = (p: number) => `${Math.round(p * 100)}%`

// ---------- slots ----------

interface SlotProps {
  m: Matchup
  s?: PlayoffSeed
  isTop: boolean
  prob?: number
  onPick: (m: Matchup, teamId: string) => void
  onDropTeam: (m: Matchup, slotSeed: PlayoffSeed | undefined, isTop: boolean, teamId: string) => void
  /** Phones: tap-to-advance menu instead of drag & drop. */
  onMore?: (m: Matchup, teamId: string) => void
}

function Slot({ m, s, isTop, prob, onPick, onDropTeam, onMore }: SlotProps) {
  const { over, dropProps } = useTeamDrop(m.locked ? undefined : (id) => onDropTeam(m, s, isTop, id))
  // Seed positions: Wild Card games and the #1 seed's bye.
  const seedSlot = !m.locked && (m.round === 'WC' || (m.round === 'DIV' && isTop && s?.seed === 1))
  const hint = useSpotHint(seedSlot ? (m.slot.slice(0, 3) as Conference) : undefined, s?.seed)
  if (!s) {
    return (
      <div className={`ib-slot tbd ${over ? 'drag-over' : ''}`} {...dropProps}>
        <span className="muted">{onMore ? 'Waiting on earlier round' : 'Drop a team here'}</span>
      </div>
    )
  }
  const t = s.standing.team
  const state = m.winner ? (m.winner.standing.team.id === t.id ? 'won' : 'lost') : ''
  const canPick = !!(m.top && m.bottom) && !m.locked
  return (
    <div
      role="button"
      tabIndex={0}
      className={`ib-slot ${state} ${canPick ? 'pickable' : ''} ${over ? 'drag-over' : ''} ${hint ? 'spot-hint' : ''}`}
      style={{ '--team': t.color, '--hl': hint?.color } as CSSProperties}
      onClick={() => canPick && onPick(m, t.id)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && canPick && (e.preventDefault(), onPick(m, t.id))}
      title={canPick ? `Click to pick ${t.name} · drag to a later round to advance them` : t.fullName}
      {...(onMore ? {} : teamDragProps(t.id))}
      {...(onMore ? {} : dropProps)}
    >
      {hint && <span className="spot-tag">{hint.label}</span>}
      <span className="ib-seed">{s.seed}</span>
      <TeamLogo team={t} size={26} title={false} />
      <span className="ib-name">
        {t.name}
        <span className="ib-rec">{formatWLT(s.standing.record)}</span>
      </span>
      {prob !== undefined && !m.winner && <span className="ib-prob">{pctText(prob)}</span>}
      {state === 'won' && <span className="ib-check">✓</span>}
      {onMore && m.round !== 'SB' && state !== 'lost' && (
        <button
          className="ib-more"
          aria-label={`Advance ${t.name} further`}
          onClick={(e) => {
            e.stopPropagation()
            onMore(m, t.id)
          }}
        >
          »
        </button>
      )}
    </div>
  )
}

function MatchupCard({
  m,
  ratings,
  onPick,
  onDropTeam,
  onMore,
}: {
  m: Matchup
  ratings: Map<string, number>
  onPick: SlotProps['onPick']
  onDropTeam: SlotProps['onDropTeam']
  onMore?: SlotProps['onMore']
}) {
  const p = m.top && m.bottom ? matchupProb(m.top.standing.team.id, m.bottom.standing.team.id, ratings, m.round === 'SB') : undefined
  return (
    <div className={`ib-matchup ${m.locked ? 'locked' : ''} ${m.winner ? 'decided' : ''}`}>
      {m.locked && <span className="ib-final">FINAL</span>}
      <Slot m={m} s={m.top} isTop prob={p} onPick={onPick} onDropTeam={onDropTeam} onMore={onMore} />
      <Slot
        m={m}
        s={m.bottom}
        isTop={false}
        prob={p === undefined ? undefined : 1 - p}
        onPick={onPick}
        onDropTeam={onDropTeam}
        onMore={onMore}
      />
    </div>
  )
}

function Column({
  title,
  sub,
  matchups,
  ...rest
}: {
  title: string
  sub?: string
  matchups: Matchup[]
  ratings: Map<string, number>
  onPick: SlotProps['onPick']
  onDropTeam: SlotProps['onDropTeam']
}) {
  return (
    <div className="ib-col">
      <div className="ib-col-head">
        <div className="round-title">{title}</div>
        {sub && <div className="muted small">{sub}</div>}
      </div>
      <div className="ib-col-games">
        {matchups.map((m) => (
          <MatchupCard key={m.slot} m={m} {...rest} />
        ))}
      </div>
    </div>
  )
}

function ChampionDrop({ champ, onDrop, phone }: { champ?: PlayoffSeed; onDrop: (teamId: string) => void; phone?: boolean }) {
  const { over, dropProps } = useTeamDrop(onDrop)
  const t = champ?.standing.team
  return (
    <div
      key={t?.id ?? 'none'}
      className={`ib-champion ${t ? 'set' : ''} ${over ? 'drag-over' : ''}`}
      style={t ? ({ '--team': t.color } as CSSProperties) : undefined}
      {...dropProps}
    >
      {t ? (
        <>
          <div className="ib-trophy">🏆</div>
          <TeamLogo team={t} size={72} />
          <div className="champ-name">{t.fullName}</div>
          <div className="round-title">Super Bowl champion</div>
        </>
      ) : (
        <>
          <div className="ib-trophy dim">🏆</div>
          <div className="muted small">
            {phone
              ? 'Pick the Super Bowl winner, or tap » on any team to send them all the way.'
              : 'Drag a team here to make them champion, or pick every round.'}
          </div>
        </>
      )}
    </div>
  )
}

function HuntList({ conf, teams, onTap }: { conf: Conference; teams: PlayoffSeed[]; onTap?: (teamId: string) => void }) {
  return (
    <div className="ib-hunt">
      <div className="round-title">
        {conf} in the hunt{' '}
        <span className="muted">
          · {onTap ? 'tap a team to put it in the playoffs' : `drag onto a ${conf} Wild Card team to swap them in`}
        </span>
      </div>
      <div className="ib-hunt-list">
        {teams.map((s) =>
          onTap ? (
            <button key={s.standing.team.id} className="ib-hunt-chip" onClick={() => onTap(s.standing.team.id)}>
              <span className="ib-seed small">{s.seed}</span>
              <TeamLogo team={s.standing.team} size={18} title={false} />
              <span className="ib-hunt-name">{s.standing.team.name}</span>
              <span className="muted small">{formatWLT(s.standing.record)}</span>
            </button>
          ) : (
            <span key={s.standing.team.id} className="ib-hunt-chip" {...teamDragProps(s.standing.team.id)}>
              <span className="ib-seed small">{s.seed}</span>
              <TeamChip teamId={s.standing.team.id} size={18} />
              <span className="muted small">{formatWLT(s.standing.record)}</span>
            </span>
          ),
        )}
      </div>
    </div>
  )
}

// ---------- phone pieces ----------

const PHONE_ROUND_LABEL: Record<Round, string> = {
  WC: 'Wild Card',
  DIV: 'Divisional',
  CON: 'Conference',
  SB: 'Super Bowl',
}
const ADVANCE_LABEL: Record<AdvanceTarget, string> = {
  WC: 'Wild Card',
  DIV: 'Reach the Divisional round',
  CON: 'Reach the Conference Championship',
  SB: 'Reach the Super Bowl',
  CHAMP: 'Win the Super Bowl 🏆',
}

type Sheet = { kind: 'advance'; teamId: string; from: Round } | { kind: 'seed'; teamId: string; conf: Conference }

/** Bottom sheet with a short list of choices (phones). */
function ChoiceSheet({
  title,
  options,
  onClose,
}: {
  title: string
  options: { label: string; sub?: string; onChoose: () => void }[]
  onClose: () => void
}) {
  return (
    <div className="ib-sheet-backdrop" onClick={onClose}>
      <div className="ib-sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="ib-sheet-title">{title}</div>
        {options.map((o) => (
          <button key={o.label} className="ib-sheet-opt" onClick={o.onChoose}>
            {o.label}
            {o.sub && <span className="muted small">{o.sub}</span>}
          </button>
        ))}
        <button className="secondary ib-sheet-cancel" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  )
}

// ---------- view ----------

export function InteractiveBracket({
  seeds,
  ranking,
  games,
  ratings,
  picks,
  setPicks,
  seedingFinal,
  customSeeds,
  onSeedDrop,
  onResetSeeds,
  flow,
  onChangeSeeds,
}: Props) {
  const [moreTools, setMoreTools] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [animating, setAnimating] = useState(false)
  const [odds, setOdds] = useState<PlayoffOdds[] | null>(null)
  const phone = useIsPhone()
  const [round, setRound] = useState<Round>('WC')
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const timers = useRef<number[]>([])
  const clearTimers = () => {
    timers.current.forEach(clearTimeout)
    timers.current = []
  }
  useEffect(() => clearTimers, [])

  // Odds belong to one set of seeds; drop them when the seeds change.
  const seedKey = [...seeds.AFC, ...seeds.NFC].map((s) => s.standing.team.id).join(',')
  const [oddsKey, setOddsKey] = useState(seedKey)
  if (oddsKey !== seedKey) {
    setOddsKey(seedKey)
    setOdds(null)
  }

  const b = buildBracket(seeds, picks, games)
  const say = (msg: string | null) => setMessage(msg)

  const onPick = (m: Matchup, teamId: string) => {
    clearTimers()
    setAnimating(false)
    const next = { ...picks }
    if (picks[m.slot] === teamId) delete next[m.slot]
    else next[m.slot] = teamId
    setPicks(prunePicks(seeds, next, games))
    say(null)
  }

  /** The stronger team by rating (home field for the higher seed; neutral Super Bowl). */
  const favoriteOf = (m: Matchup) => {
    const a = m.top!.standing.team.id
    const c = m.bottom!.standing.team.id
    return matchupProb(a, c, ratings, m.round === 'SB') >= 0.5 ? a : c
  }

  const advance = (teamId: string, target: AdvanceTarget) => {
    const r = advanceTeam(seeds, picks, games, teamId, target, favoriteOf)
    if (!r) {
      say(`${teamName(teamId)} can’t reach the ${ROUND_NAME[target]} from here.`)
      return false
    }
    setPicks(r.picks)
    const parts = [
      r.complete
        ? `${teamName(teamId)} ${target === 'CHAMP' ? 'win it all' : `advance to the ${ROUND_NAME[target]}`}.`
        : `${teamName(teamId)} advanced as far as real results allow.`,
      r.autoFilled
        ? `${r.autoFilled} other open game${r.autoFilled === 1 ? ' was' : 's were'} filled with the favorite so the re-seeded matchups could be set; ${phone ? 'tap' : 'click'} a team to change it.`
        : '',
    ]
    say(parts.filter(Boolean).join(' '))
    return true
  }

  const conferenceOf = (m: Matchup): Conference | null => (m.slot.startsWith('AFC') ? 'AFC' : m.slot.startsWith('NFC') ? 'NFC' : null)

  const onDropTeam = (m: Matchup, slotSeed: PlayoffSeed | undefined, isTop: boolean, teamId: string) => {
    clearTimers()
    setAnimating(false)
    const team = TEAM_BY_ID.get(teamId)
    const conf = conferenceOf(m)
    if (!team) return
    if (conf && team.conference !== conf) {
      say(`${team.name} play in the ${team.conference}; drop them on the ${team.conference} side.`)
      return
    }
    const inMatchup = [m.top, m.bottom].some((s) => s?.standing.team.id === teamId)
    if (m.round === 'WC') {
      if (inMatchup) return
      if (slotSeed && conf) {
        onSeedDrop(conf, slotSeed.seed, teamId)
        say(`${team.name} moved to the #${slotSeed.seed} seed.`)
      }
      return
    }
    if (inMatchup) return // already in this game
    if (advance(teamId, m.round)) return
    // Not in the bracket: the #1 seed's bye slot also works as a seed position.
    if (m.round === 'DIV' && isTop && slotSeed?.seed === 1 && conf) {
      onSeedDrop(conf, 1, teamId)
      say(`${team.name} moved to the #1 seed.`)
    }
  }

  const fill = (p: BracketPicks, msg: string) => {
    clearTimers()
    setAnimating(false)
    setPicks(p)
    say(msg)
  }

  const randomize = () => {
    clearTimers()
    const full = simulatePlayoffs(seeds, ratings, games)
    setPicks({})
    setAnimating(true)
    say('Playing out a random postseason…')
    ROUND_ORDER.forEach((round, i) => {
      timers.current.push(
        window.setTimeout(
          () => {
            setPicks((prev) => ({
              ...prev,
              ...Object.fromEntries(Object.entries(full).filter(([slot]) => slot.includes(`-${round}`) || slot === round)),
            }))
            if (i === ROUND_ORDER.length - 1) {
              setAnimating(false)
              say('One random postseason, weighted by team strength. Randomize again for a different result.')
            }
          },
          STEP_MS * (i + 1),
        ),
      )
    })
  }

  const simulate = () => {
    setOdds(playoffOdds(seeds, ratings, games, RUNS))
    say(null)
  }

  const champ = b.superBowl.winner
  const picked = Object.keys(picks).length
  const colProps = { ratings, onPick, onDropTeam }
  const phoneProps = {
    ...colProps,
    onMore: (m: Matchup, teamId: string) => setSheet({ kind: 'advance', teamId, from: m.round }),
  }
  const roundGames = (r: Round): Matchup[] =>
    r === 'SB'
      ? [b.superBowl]
      : (['AFC', 'NFC'] as const).flatMap((c) => (r === 'WC' ? b[c].wildCard : r === 'DIV' ? b[c].divisional : [b[c].championship]))
  const roundIdx = ROUND_ORDER.indexOf(round)

  const sheetView = (() => {
    if (!sheet) return null
    const name = teamName(sheet.teamId)
    if (sheet.kind === 'advance') {
      const targets: AdvanceTarget[] = [...ROUND_ORDER.filter((r) => ROUND_ORDER.indexOf(r) > ROUND_ORDER.indexOf(sheet.from)), 'CHAMP']
      return (
        <ChoiceSheet
          title={`Send the ${name} to…`}
          onClose={() => setSheet(null)}
          options={targets.map((t) => ({
            label: ADVANCE_LABEL[t],
            onChoose: () => {
              setSheet(null)
              if (advance(sheet.teamId, t)) setRound(t === 'CHAMP' ? 'SB' : t)
            },
          }))}
        />
      )
    }
    const conf = sheet.conf
    return (
      <ChoiceSheet
        title={`Put the ${name} in the ${conf} playoffs as…`}
        onClose={() => setSheet(null)}
        options={seeds[conf].map((s) => ({
          label: `#${s.seed} seed`,
          sub: `replaces ${s.standing.team.name} (${formatWLT(s.standing.record)})`,
          onChoose: () => {
            setSheet(null)
            clearTimers()
            setAnimating(false)
            onSeedDrop(conf, s.seed, sheet.teamId)
            say(`${name} moved to the #${s.seed} seed.`)
          },
        }))}
      />
    )
  })()
  const hunt = (c: Conference) => {
    const inIds = new Set(seeds[c].map((s) => s.standing.team.id))
    return ranking[c].filter((s) => !inIds.has(s.standing.team.id)).slice(0, 9)
  }

  return (
    <div className="ib">
      <section className="panel ib-toolbar">
        <div className="picker-head">
          {!flow && <h2>Interactive Bracket</h2>}
          {!flow && customSeeds && (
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
            <button
              className="secondary"
              onClick={() =>
                fill(favoritePicks(seeds, ratings, games), 'Filled with the stronger team (by rating, with home field) winning every game.')
              }
            >
              Favorites win
            </button>
            {flow && !moreTools ? (
              <button className="secondary" onClick={() => setMoreTools(true)} aria-label="More bracket tools">
                More…
              </button>
            ) : (
              <>
                <button
                  className="secondary"
                  onClick={() => fill(chalkPicks(seeds, games), 'Filled with the higher seed winning every game.')}
                >
                  Higher seeds win
                </button>
                <button className="secondary" onClick={simulate} title={`Simulate these playoffs ${RUNS.toLocaleString()} times`}>
                  Simulate {RUNS.toLocaleString()}×
                </button>
                <button className="secondary" onClick={() => fill({}, 'Bracket cleared.')} disabled={!picked}>
                  Reset picks
                </button>
              </>
            )}
          </div>
        </div>
        {flow ? (
          <p className="muted small ib-help">
            Tap a team to pick it. <b>»</b> sends it further.
          </p>
        ) : phone ? (
          <p className="muted small ib-help">
            <b>Tap</b> a team to pick it to win. Tap <b>»</b> to send a team further, all the way to the title if you like. Use the round
            buttons to move through the bracket.
          </p>
        ) : (
          <p className="muted small ib-help">
            <b>Click</b> a team to pick it to win that game, or <b>drag</b> a team to any later round (or the trophy) to advance it all the
            way there. Drag a team onto a Wild Card spot (or from the lists below) to change the seeds.
            {seedingFinal
              ? ' Seeding is final; real playoff results lock in automatically.'
              : ' Seeds are “if the season ended today”: real results plus your game picks (above), and they update as the season plays out.'}{' '}
            Percentages are each team’s chance to win that game.
          </p>
        )}
        {message && <div className="ib-message">{message}</div>}
      </section>

      {phone ? (
        <section className="panel ib-phone">
          <div className="ib-rounds">
            {ROUND_ORDER.map((r) => {
              const gs = roundGames(r)
              const done = gs.filter((m) => m.winner).length
              return (
                <button key={r} className={`ib-round-btn ${r === round ? 'on' : ''}`} onClick={() => setRound(r)}>
                  {PHONE_ROUND_LABEL[r]}
                  <span className={`ib-round-count ${done === gs.length ? 'full' : ''}`}>
                    {done}/{gs.length}
                  </span>
                </button>
              )
            })}
          </div>

          {round === 'SB' ? (
            <div className="ib-phone-conf">
              <div className="ib-phone-head">
                Super Bowl <span className="muted small">· neutral site</span>
              </div>
              <MatchupCard m={b.superBowl} {...phoneProps} />
              <ChampionDrop champ={champ} onDrop={(id) => advance(id, 'CHAMP')} phone />
            </div>
          ) : (
            (['AFC', 'NFC'] as const).map((c) => {
              const gs = round === 'WC' ? b[c].wildCard : round === 'DIV' ? b[c].divisional : [b[c].championship]
              return (
                <div key={c} className="ib-phone-conf">
                  <div className={`ib-phone-head ${c.toLowerCase()}`}>
                    {c} {round === 'CON' ? 'Championship' : PHONE_ROUND_LABEL[round]}
                    {round === 'WC' && <span className="muted small"> · #1 seed has a bye</span>}
                    {round === 'DIV' && <span className="muted small"> · #1 hosts lowest seed</span>}
                  </div>
                  {gs.map((m) => (
                    <MatchupCard key={m.slot} m={m} {...phoneProps} />
                  ))}
                </div>
              )
            })
          )}

          <div className="ib-phone-nav">
            <button className="secondary" disabled={roundIdx === 0} onClick={() => setRound(ROUND_ORDER[roundIdx - 1])}>
              ← {roundIdx > 0 ? PHONE_ROUND_LABEL[ROUND_ORDER[roundIdx - 1]] : 'Back'}
            </button>
            {roundIdx < ROUND_ORDER.length - 1 && (
              <button
                className={roundGames(round).every((m) => m.winner) ? '' : 'secondary'}
                onClick={() => {
                  setRound(ROUND_ORDER[roundIdx + 1])
                  document.querySelector('.ib-phone')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }}
              >
                {PHONE_ROUND_LABEL[ROUND_ORDER[roundIdx + 1]]} →
              </button>
            )}
          </div>

          {round === 'WC' && flow && onChangeSeeds && (
            <button className="link-btn bp-change-seeds" onClick={onChangeSeeds}>
              Change who’s in or the seeds ›
            </button>
          )}
          {round === 'WC' && !flow && (
            <div className="ib-hunts">
              <HuntList conf="AFC" teams={hunt('AFC')} onTap={(id) => setSheet({ kind: 'seed', teamId: id, conf: 'AFC' })} />
              <HuntList conf="NFC" teams={hunt('NFC')} onTap={(id) => setSheet({ kind: 'seed', teamId: id, conf: 'NFC' })} />
            </div>
          )}
          {sheetView}
        </section>
      ) : (
        <section className="panel ib-board-wrap">
          <div className="ib-conf-labels">
            <span className="afc">AFC</span>
            <span className="nfc">NFC</span>
          </div>
          <div className="ib-board">
            <Column title="Wild Card" sub="2v7 · 3v6 · 4v5" matchups={b.AFC.wildCard} {...colProps} />
            <Column title="Divisional" sub="#1 hosts lowest seed" matchups={b.AFC.divisional} {...colProps} />
            <Column title="AFC Championship" matchups={[b.AFC.championship]} {...colProps} />
            <div className="ib-col ib-sb">
              <div className="ib-col-head">
                <div className="round-title">Super Bowl</div>
                <div className="muted small">Neutral site</div>
              </div>
              <div className="ib-col-games">
                <MatchupCard m={b.superBowl} {...colProps} />
                <ChampionDrop champ={champ} onDrop={(id) => advance(id, 'CHAMP')} />
              </div>
            </div>
            <Column title="NFC Championship" matchups={[b.NFC.championship]} {...colProps} />
            <Column title="Divisional" sub="#1 hosts lowest seed" matchups={b.NFC.divisional} {...colProps} />
            <Column title="Wild Card" sub="2v7 · 3v6 · 4v5" matchups={b.NFC.wildCard} {...colProps} />
          </div>
          <div className="ib-hunts">
            <HuntList conf="AFC" teams={hunt('AFC')} />
            <HuntList conf="NFC" teams={hunt('NFC')} />
          </div>
        </section>
      )}

      {odds && (
        <section className="panel">
          <div className="picker-head">
            <h2>Playoff odds</h2>
            <button className="link-btn" onClick={() => setOdds(null)}>
              Hide
            </button>
          </div>
          <PlayoffOddsChart odds={odds} runs={RUNS} />
        </section>
      )}
    </div>
  )
}
