// Which playoff spots a team could still take, for the seeding map and the
// drop-target highlights. A team being dragged (or tapped in the map) is the
// "active" team; every seed slot it could take over lights up with a keyword:
// DIV (win its division, replacing the current leader), WC (Wild Card), #1.

import { createContext, createElement, useContext, useSyncExternalStore, type ReactNode } from 'react'
import { TEAM_BY_ID } from '../data/teams'
import type { Conference, Division, PlayoffSeed } from '../types'
import type { TeamClinch } from './clinching'

export const DIV_COLOR: Record<Division, string> = { East: '#60a5fa', North: '#c084fc', South: '#fb923c', West: '#f472b6' }
export const WC_COLOR = '#2dd4bf'
export const TOP_COLOR = '#f5c542'

/** What a team can still reach: its division title, a Wild Card, the #1 seed. */
export function reach(c: TeamClinch | undefined) {
  if (!c) return { div: false, wc: false, top: false }
  const div = c.status.division !== 'eliminated'
  const wc = c.status.playoffs !== 'eliminated' && c.status.division !== 'clinched'
  return { div, wc, top: c.status.topSeed !== 'eliminated' }
}

export type SpotKey = 'DIV' | 'WC' | '#1'
export interface SpotTarget {
  seed: number
  keys: SpotKey[]
  color: string
  label: string // "DIV", "WC", "DIV · #1"
}

/** Seed slots in the team's conference that it could take over (not its own). */
export function spotTargets(teamId: string, seeds: Record<Conference, PlayoffSeed[]>, clinch: Map<string, TeamClinch>): SpotTarget[] {
  const t = TEAM_BY_ID.get(teamId)
  if (!t) return []
  const r = reach(clinch.get(teamId))
  const out: SpotTarget[] = []
  for (const s of seeds[t.conference]) {
    const h = s.standing.team
    if (h.id === teamId) continue
    const keys: SpotKey[] = []
    if (r.div && s.seed <= 4 && h.division === t.division) keys.push('DIV')
    if (r.top && s.seed === 1) keys.push('#1')
    if (r.wc && s.seed >= 5) keys.push('WC')
    if (!keys.length) continue
    const color = keys.includes('DIV') ? DIV_COLOR[t.division] : keys.includes('WC') ? WC_COLOR : TOP_COLOR
    out.push({ seed: s.seed, keys, color, label: keys.join(' · ') })
  }
  return out
}

// ---- active team (being dragged, or tapped in the seeding map) ----

let active: string | null = null
const subs = new Set<() => void>()
export function setActiveTeam(id: string | null) {
  if (active === id) return
  active = id
  subs.forEach((f) => f())
}
const subscribe = (f: () => void) => {
  subs.add(f)
  return () => subs.delete(f)
}
export const useActiveTeam = () => useSyncExternalStore(subscribe, () => active)

// ---- seeds + clinch for the slots that show hints ----

interface SpotData {
  seeds: Record<Conference, PlayoffSeed[]>
  clinch: Map<string, TeamClinch>
}
const SpotContext = createContext<SpotData | null>(null)
export function SpotProvider({ value, children }: { value: SpotData; children: ReactNode }) {
  return createElement(SpotContext.Provider, { value }, children)
}

/** The hint for one seed slot while a team is active, or null. */
export function useSpotHint(conf: Conference | null | undefined, seed: number | undefined): SpotTarget | null {
  const id = useActiveTeam()
  const ctx = useContext(SpotContext)
  if (!id || !ctx || !conf || seed == null) return null
  if (TEAM_BY_ID.get(id)?.conference !== conf) return null
  return spotTargets(id, ctx.seeds, ctx.clinch).find((x) => x.seed === seed) ?? null
}
