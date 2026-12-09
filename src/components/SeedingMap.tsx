// Seeding map: every team still alive in a conference, fenced by what it can
// still win. Each division has its own colored fence (can still win the
// division); a teal Wild Card fence crosses all four, so the overlap holds
// teams that could get in either way. Tap (or drag) a team to light up the
// teams it could replace, here and on every seed slot, with DIV / WC / #1.

import { useState, type CSSProperties } from 'react'
import { CONFERENCES, DIVISIONS, TEAM_BY_ID } from '../data/teams'
import type { TeamClinch } from '../lib/clinching'
import { teamDragProps } from '../lib/dnd'
import { DIV_COLOR, reach, setActiveTeam, spotTargets, TOP_COLOR, useActiveTeam, WC_COLOR } from '../lib/spots'
import { formatWLT } from '../lib/standings'
import { useIsPhone } from '../lib/useMediaQuery'
import type { Conference, PlayoffSeed } from '../types'
import type { SeedDrop } from './CompactBracket'
import { TeamLogo } from './TeamLogo'

interface Props {
  seeds: Record<Conference, PlayoffSeed[]>
  ranking: Record<Conference, PlayoffSeed[]>
  clinch: Map<string, TeamClinch>
  onSeedDrop: SeedDrop
}
interface MapProps extends Props {
  conf?: Conference // controlled from outside (phone flow): one conference, no toggle
}

function Conf({ conf, seeds, ranking, clinch, onSeedDrop }: Props & { conf: Conference }) {
  const active = useActiveTeam()
  const seedOf = new Map(seeds[conf].map((s) => [s.standing.team.id, s]))
  const activeHere = active && TEAM_BY_ID.get(active)?.conference === conf ? active : null
  const targets = activeHere ? spotTargets(activeHere, seeds, clinch) : []
  const targetOf = new Map(targets.map((t) => [seeds[conf][t.seed - 1]?.standing.team.id, t]))

  // Row 1: division only, row 2: division or Wild Card (the overlap), row 3: Wild Card only.
  const cells = new Map<string, PlayoffSeed[]>()
  const out: PlayoffSeed[] = []
  for (const s of ranking[conf]) {
    const r = reach(clinch.get(s.standing.team.id))
    const row = r.div && r.wc ? 2 : r.div ? 1 : r.wc ? 3 : 0
    if (!row) {
      out.push(s)
      continue
    }
    const key = `${s.standing.team.division}|${row}`
    cells.set(key, [...(cells.get(key) ?? []), s])
  }

  const chip = (s: PlayoffSeed) => {
    const t = s.standing.team
    const seeded = seedOf.get(t.id)
    const tgt = targetOf.get(t.id)
    const isActive = activeHere === t.id
    return (
      <button
        key={t.id}
        type="button"
        className={`sm-chip ${seeded ? 'seeded' : ''} ${isActive ? 'active' : ''} ${tgt ? 'target' : ''} ${activeHere && !isActive && !tgt ? 'dim' : ''}`}
        style={{ '--hl': tgt?.color ?? '' } as CSSProperties}
        onClick={() => setActiveTeam(isActive ? null : t.id)}
        title={`${t.fullName}: tap to see which spots it could take`}
        {...teamDragProps(t.id)}
      >
        {seeded && <span className={`sm-seed ${seeded.divisionWinner ? 'div' : ''}`}>{seeded.seed}</span>}
        <TeamLogo team={t} size={20} title={false} />
        <span className="sm-abbr">{t.id}</span>
        <span className="sm-rec">{formatWLT(s.standing.record)}</span>
        {tgt && <span className="sm-tag">{tgt.label}</span>}
      </button>
    )
  }

  const activeTeam = activeHere ? TEAM_BY_ID.get(activeHere) : undefined
  return (
    <div className="sm-conf">
      <div className="sm-grid">
        {DIVISIONS.map((d, i) => (
          <div
            key={`f-${d}`}
            className="sm-fence div"
            style={{ gridColumn: i + 1, gridRow: '1 / 3', '--fc': DIV_COLOR[d] } as CSSProperties}
          >
            <span className="sm-fence-label">
              {conf} {d}
            </span>
          </div>
        ))}
        <div className="sm-fence wc" style={{ gridColumn: '1 / 5', gridRow: '2 / 4', '--fc': WC_COLOR } as CSSProperties}>
          <span className="sm-fence-label">Wild Card</span>
        </div>
        {DIVISIONS.map((d, i) =>
          [1, 2, 3].map((row) => (
            <div key={`${d}${row}`} className={`sm-cell r${row}`} style={{ gridColumn: i + 1, gridRow: row }}>
              {(cells.get(`${d}|${row}`) ?? []).map(chip)}
            </div>
          )),
        )}
      </div>
      {out.length > 0 && <div className="sm-out muted small">Out of the race: {out.map((s) => s.standing.team.id).join(', ')}</div>}
      {activeTeam && (
        <div className="sm-actions">
          <div className="sm-actions-head">
            <b>{activeTeam.name}</b> could take
            <button className="link-btn" onClick={() => setActiveTeam(null)} aria-label="Clear">
              ✕
            </button>
          </div>
          {targets.length === 0 ? (
            <span className="muted small">
              {seedOf.has(activeTeam.id) ? 'No other spot: it stays where it is.' : 'No spot in the current seeds.'}
            </span>
          ) : (
            <div className="sm-moves">
              {targets.map((tg) => {
                const h = seeds[conf][tg.seed - 1].standing
                return (
                  <button
                    key={tg.seed}
                    className="sm-move"
                    style={{ '--hl': tg.color } as CSSProperties}
                    onClick={() => {
                      onSeedDrop(conf, tg.seed, activeTeam.id)
                      setActiveTeam(null)
                    }}
                  >
                    <span className="sm-tag">{tg.label}</span>
                    <span>
                      #{tg.seed} seed, replacing <b>{h.team.name}</b> <span className="muted">{formatWLT(h.record)}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export function SeedingMap({ conf: fixed, ...props }: MapProps) {
  const phone = useIsPhone()
  const [own, setConf] = useState<Conference>('AFC')
  const conf = fixed ?? own
  const shown = phone || fixed ? [conf] : CONFERENCES
  return (
    <section className="panel sm">
      <div className="picker-head">
        <h2 className="caps">Who can take which spot</h2>
        {phone && !fixed && (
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
        )}
      </div>
      {fixed ? (
        <p className="muted small sm-help">
          Fences show what each team can still win: its <b>division</b> (colored) or a <b>Wild Card</b> (teal). Tap a team to see who it
          could replace.
        </p>
      ) : (
        <p className="muted small sm-help">
          Each colored fence holds the teams that can still <b>win that division</b> (DIV); the teal fence holds the teams that can still
          get a <b>Wild Card</b> (WC). Teams where the fences overlap could get in either way. {phone ? 'Tap' : 'Tap or drag'} a team to
          light up the teams it could replace{phone ? '' : ', here and on the seeds above'}. Numbers are current seeds (
          <span className="sm-seed div inline">#</span> division leader).
        </p>
      )}
      <div className="sm-legend small">
        {Object.entries(DIV_COLOR).map(([d, c]) => (
          <span key={d} style={{ '--fc': c } as CSSProperties}>
            {d}
          </span>
        ))}
        <span style={{ '--fc': WC_COLOR } as CSSProperties}>Wild Card</span>
        <span style={{ '--fc': TOP_COLOR } as CSSProperties}>#1 seed</span>
      </div>
      <div className="sm-confs">
        {shown.map((c) => (
          <div key={c}>
            {!phone && !fixed && <h3 className="sm-conf-title">{c}</h3>}
            <Conf conf={c} {...props} />
          </div>
        ))}
      </div>
    </section>
  )
}
