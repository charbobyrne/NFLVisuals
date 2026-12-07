// Match ESPN's game highlight clips to scoring plays. ESPN doesn't tag clips
// with play ids, so this reads the headlines: the scorer's (or passer's) last
// name, the kind of score, the yardage when the headline gives one, and hints
// like "his 2nd TD". A clip is linked only when it clearly fits, and each clip
// goes to one play.

import type { GameVideo, ScoringPlay } from './espnLive'

const SUFFIX = /^(jr|sr|ii|iii|iv|v)\.?$/i

function lastName(name: string): string | null {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((w) => !SUFFIX.test(w))
  return parts.length
    ? parts
        .at(-1)!
        .toLowerCase()
        .replace(/[^a-z'-]/g, '')
    : null
}

/** Capitalized words in play text that aren't names. */
const PLAY_WORDS = new Set([
  'sacked',
  'safety',
  'pass',
  'rush',
  'field',
  'goal',
  'kick',
  'blocked',
  'punt',
  'fumble',
  'recovery',
  'return',
  'interception',
  'two-point',
  'conversion',
  'failed',
  'yd',
  'pat',
  'the',
  'for',
  'by',
  'in',
  'endzone',
  'end',
  'zone',
  'jr.',
  'sr.',
  'ii',
  'iii',
  'iv',
])

type Kind = 'td' | 'fg' | 'safety' | 'other'

interface Parsed {
  kind: Kind
  yards: number | null
  names: string[] // scorer first, then passer (or every name, for plays without yardage)
}

function parse(p: ScoringPlay): Parsed {
  const text = p.text ?? ''
  const t = `${p.type} ${text}`.toLowerCase()
  const kind: Kind = /field goal|\bfg\b/.test(t)
    ? 'fg'
    : /safety|\bsf\b/.test(t)
      ? 'safety'
      : /\btd\b|\byd\b|touchdown/.test(t)
        ? 'td'
        : 'other'
  const yards = text.match(/(\d+)\s*Yd/i)
  // "Rome Odunze 49 Yd pass from Caleb Williams (...)" / "Cairo Santos 47 Yd Field Goal"
  const scorer = text.match(/^(.+?)\s+\d+\s*Yd/i)?.[1]
  const passer = text.match(/pass from\s+(.+?)(?:\s*\(|$)/i)?.[1]
  // No yardage ("Jared Goff Sacked by Za'Darius Smith in the endzone for Safety"): every "First Last" name.
  const loose = scorer
    ? []
    : [...text.replace(/\(.*?\)/g, '').matchAll(/\b[A-Z][\w.'-]+/g)].map((m) => m[0].toLowerCase()).filter((w) => !PLAY_WORDS.has(w))
  const names = [...[scorer, passer].map((n) => (n ? lastName(n) : null)), ...loose].filter((n): n is string => !!n && n.length > 2)
  return { kind, yards: yards ? Number(yards[1]) : null, names }
}

const KIND_WORDS: Record<Kind, RegExp> = {
  td: /\btd\b|touchdown|\bscores?\b|end ?zone|pick-six|pick six|pay dirt|goal line|\bextends?\b|\bpads?\b|\blead\b|go-ahead|game-winning/,
  fg: /field goal|\bfg\b|\bkicks?\b|\bboots?\b/,
  safety: /safety/,
  other: /$^/,
}

/** "his 2nd TD", "doubles his TD total": the clip is at least this player's nth score. */
function nth(h: string): number {
  // Only when the ordinal is about scores: "scores in 3rd" is the quarter.
  if (/\b(3rd|third) (td|touchdown|rushing td|receiving td|score)|hat[- ]trick/.test(h)) return 3
  if (/\b(2nd|second) (td|touchdown|rushing td|receiving td|score)|\bdoubles\b|\banother (td|touchdown|score)/.test(h)) return 2
  return 1
}

/** How well a clip headline fits a play (0 = not a match). `seen` = scores so far per name, this one included. */
function fit(play: Parsed, seen: Map<string, number>, headline: string): number {
  const h = headline.toLowerCase()
  if (play.kind === 'other' || !KIND_WORDS[play.kind].test(h)) return 0
  const hit = play.names.filter((n) => h.includes(n))
  if (!hit.length) return 0
  const k = nth(h)
  if (k > 1 && !hit.some((n) => seen.get(n) === k)) return 0
  const y = h.match(/(\d+)[- ]yard/)
  if (y && play.yards != null && Number(y[1]) !== play.yards) return 0 // a different play by the same player
  const hasScorer = !!play.names[0] && hit.includes(play.names[0])
  return (y && play.yards != null ? 4 : 0) + (hasScorer ? 2 : 0) + (hit.length > (hasScorer ? 1 : 0) ? 1 : 0)
}

export function isHighlights(v: GameVideo) {
  return /highlights?\b/i.test(v.headline)
}

/** Clip for each scoring play (same order), or null. */
export function matchScoringVideos(scoring: ScoringPlay[], videos: GameVideo[]): (GameVideo | null)[] {
  const clips = videos.filter((v) => !isHighlights(v)).sort((a, b) => a.published.localeCompare(b.published))
  const parsed = scoring.map(parse)
  const counts = new Map<string, number>()
  const seen = parsed.map((pp) => {
    for (const n of new Set(pp.names)) counts.set(n, (counts.get(n) ?? 0) + 1)
    return new Map(counts)
  })
  const pairs: { p: number; v: number; s: number }[] = []
  parsed.forEach((pp, p) =>
    clips.forEach((c, v) => {
      const s = fit(pp, seen[p], c.headline)
      if (s > 0) pairs.push({ p, v, s })
    }),
  )
  // Best fits first; ties keep game order (the earlier play gets the earlier clip).
  pairs.sort((a, b) => b.s - a.s || a.p - b.p || a.v - b.v)
  const out: (GameVideo | null)[] = scoring.map(() => null)
  const used = new Set<number>()
  for (const { p, v } of pairs) {
    if (out[p] || used.has(v)) continue
    out[p] = clips[v]
    used.add(v)
  }
  return out
}
