import { useState, type CSSProperties } from 'react'
import { CONFERENCES } from '../data/teams'
import { clinchMarker, type TeamClinch } from '../lib/clinching'
import { useTeamDrop } from '../lib/dnd'
import { useSpotHint } from '../lib/spots'
import type { SimResult } from '../lib/simulate'
import { formatWLT } from '../lib/standings'
import { useIsPhone } from '../lib/useMediaQuery'
import type { Conference, PlayoffSeed } from '../types'
import type { SeedDrop } from './CompactBracket'
import { TeamChip } from './TeamChip'

interface RowProps {
  s: PlayoffSeed
  marker: string
  odds?: number
  onDrop?: (teamId: string) => void
  editOptions?: PlayoffSeed[] // conference teams, when editing
  hintConf?: Conference // seed rows: show DIV / WC / #1 while a team is dragged or tapped
}

function Row({ s, marker, odds, onDrop, editOptions, hintConf }: RowProps) {
  const { over, dropProps } = useTeamDrop(onDrop)
  const hint = useSpotHint(hintConf, hintConf ? s.seed : undefined)
  const { team, record } = s.standing
  const sub = s.divisionWinner ? `${team.conference} ${team.division} leader` : s.seed <= 7 ? 'Wild Card' : ''
  return (
    <div
      className={`ps-row ${marker === 'e' ? 'eliminated' : ''} ${over ? 'drag-over' : ''} ${hint ? 'spot-hint' : ''}`}
      style={hint ? ({ '--hl': hint.color } as CSSProperties) : undefined}
      {...dropProps}
    >
      {hint && <span className="spot-tag">{hint.label}</span>}
      <span className={`ps-seed ${s.divisionWinner ? 'gold' : ''}`}>{s.seed}</span>
      <TeamChip teamId={team.id} size={26} label="none" />
      <div className="ps-info">
        {editOptions && onDrop ? (
          <select value={team.id} onChange={(e) => onDrop(e.target.value)} aria-label={`Team at seed ${s.seed}`}>
            {editOptions.map((o) => (
              <option key={o.standing.team.id} value={o.standing.team.id}>
                {o.standing.team.id} ({formatWLT(o.standing.record)})
              </option>
            ))}
          </select>
        ) : (
          <>
            <div className="ps-abbr">
              {team.id} {marker && <span className={`marker marker-${marker}`}>{marker}</span>}
            </div>
            {sub && <div className="ps-sub">{sub}</div>}
          </>
        )}
      </div>
      <span className="ps-rec">
        {formatWLT(record)}
        {odds !== undefined && <span className="ps-odds">{Math.round(odds * 100)}%</span>}
      </span>
    </div>
  )
}

interface Props {
  seeds: Record<Conference, PlayoffSeed[]> // seeds 1-7 in use (maybe custom)
  ranking: Record<Conference, PlayoffSeed[]> // real 1-16 order
  clinch: Map<string, TeamClinch>
  sim: SimResult | null
  onSeedDrop: SeedDrop
}

export function PlayoffSidebar({ seeds, ranking, clinch, sim, onSeedDrop }: Props) {
  const [conf, setConf] = useState<Conference>('AFC')
  const [editing, setEditing] = useState(false)
  const phone = useIsPhone()
  const inSeeds = new Set(seeds[conf].map((s) => s.standing.team.id))
  const hunt = ranking[conf].filter((s) => !inSeeds.has(s.standing.team.id))
  const marker = (id: string) => clinchMarker(clinch.get(id))
  const odds = (id: string) => sim?.odds[id]?.playoffs

  return (
    <section className="panel dash-col playoff-sidebar">
      <div className="picker-head">
        <h2 className="caps">Playoff Picture</h2>
        <div className="seg">
          {CONFERENCES.map((c) => (
            <button key={c} className={c === conf ? 'on' : ''} onClick={() => setConf(c)}>
              {c}
            </button>
          ))}
        </div>
      </div>
      <div className="ps-tools">
        <button className="link-btn" onClick={() => setEditing((e) => !e)}>
          {editing ? 'Done' : '✎ Edit seeds'}
        </button>
        {sim && <span className="muted small">% = playoff odds</span>}
      </div>
      <div className="ps-list">
        {seeds[conf].map((s) => (
          <Row
            key={s.seed}
            s={s}
            marker={marker(s.standing.team.id)}
            odds={odds(s.standing.team.id)}
            onDrop={(teamId) => onSeedDrop(conf, s.seed, teamId)}
            editOptions={editing ? ranking[conf] : undefined}
            hintConf={conf}
          />
        ))}
      </div>
      <div className="round-title hunt-title">In the hunt · {phone ? 'tap ✎ Edit seeds to add one' : 'drag up to add'}</div>
      <div className="ps-list hunt">
        {hunt.map((s) => (
          <Row key={s.standing.team.id} s={{ ...s, seed: s.seed }} marker={marker(s.standing.team.id)} odds={odds(s.standing.team.id)} />
        ))}
      </div>
    </section>
  )
}
