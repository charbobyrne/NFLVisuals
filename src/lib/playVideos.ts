// Match ESPN's game highlight clips to plays: scoring plays first, then
// interceptions and lost fumbles. ESPN doesn't tag clips with play ids, so this
// reads the headlines: the players' last names, the kind of play, the yardage
// when the headline gives one, and hints like "his 2nd TD". A clip is linked
// only when it clearly fits, and each clip goes to one play.

import type { Drive, GameVideo, ScoringPlay } from './espnLive'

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

type Kind = 'td' | 'fg' | 'safety' | 'int' | 'fumble' | 'other'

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
  int: /\bpicks?\b|pick-off|intercept|\bint\b/,
  fumble: /fumble|strip|punch(es)? (it|the ball) out|recover/,
  other: /$^/,
}

/** "his 2nd TD", "doubles his TD total": the clip is at least this player's nth score. */
function nth(h: string): number {
  // Only when the ordinal is about scores: "scores in 3rd" is the quarter.
  if (/\b(3rd|third) (td|touchdown|rushing td|receiving td|score)|hat[- ]trick/.test(h)) return 3
  if (
    /\b(2nd|second) (td|touchdown|rushing td|receiving td|score|time|pick|int|interception)|\bdoubles\b|\banother (td|touchdown|score|pick)/.test(
      h,
    )
  )
    return 2
  return 1
}

/** How well a clip headline fits a play (0 = not a match). `seen` = scores so far per name, this one included. */
function fit(play: Parsed, seen: Map<string, number>, headline: string): number {
  const h = headline.toLowerCase()
  if (play.kind === 'other' || !KIND_WORDS[play.kind].test(h)) return 0
  const hit = play.names.filter((n) => h.includes(n))
  if (!hit.length) return 0
  const k = nth(h)
  // For turnovers "2nd time" is the defender's count ("Johnson picks off Lawrence for 2nd time").
  const counted = (play.kind === 'int' || play.kind === 'fumble') && hit.includes(play.names[0]) ? [play.names[0]] : hit
  if (k > 1 && !counted.some((n) => seen.get(n) === k)) return 0
  const y = h.match(/(\d+)[- ]yard/)
  if (y && play.yards != null && Number(y[1]) !== play.yards) return 0 // a different play by the same player
  const hasScorer = !!play.names[0] && hit.includes(play.names[0])
  return (y && play.yards != null ? 4 : 0) + (hasScorer ? 2 : 0) + (hit.length > (hasScorer ? 1 : 0) ? 1 : 0)
}

export function isHighlights(v: GameVideo) {
  return /highlights?\b/i.test(v.headline)
}

/** "T.Lawrence pass ... INTERCEPTED by J.Johnson at CHI 36": turnovers, named by ESPN's short names. */
function parseTurnover(text: string): Parsed | null {
  const int = /INTERCEPTED/i.test(text)
  const lost = /RECOVERED by/i.test(text) && /FUMBLE/i.test(text)
  if (!int && !lost) return null
  const names = [...text.replace(/\(.*?\)|\[.*?\]/g, '').matchAll(/\b[A-Z]\.\s?([A-Z][A-Za-z'-]+)/g)].map((m) => m[1].toLowerCase())
  // Defender (interceptor / recoverer) first.
  const by = text.match(/(?:INTERCEPTED|RECOVERED) by (?:[A-Z]{2,3}-)?[A-Z]\.\s?([A-Z][A-Za-z'-]+)/i)?.[1]?.toLowerCase()
  const ordered = by ? [by, ...names.filter((n) => n !== by)] : names
  return { kind: int ? 'int' : 'fumble', yards: null, names: [...new Set(ordered)].filter((n) => n.length > 2) }
}

function assign(parsed: (Parsed | null)[], clips: GameVideo[]): (GameVideo | null)[] {
  // Per name: how many of these plays so far involve them, this one included ("his 2nd TD").
  const counts = new Map<string, number>()
  const seen = parsed.map((pp) => {
    for (const n of new Set(pp?.names ?? [])) counts.set(n, (counts.get(n) ?? 0) + 1)
    return new Map(counts)
  })
  const pairs: { p: number; v: number; s: number }[] = []
  parsed.forEach((pp, p) =>
    clips.forEach((c, v) => {
      const s = pp ? fit(pp, seen[p], c.headline) : 0
      if (s > 0) pairs.push({ p, v, s })
    }),
  )
  // Best fits first; ties keep game order (the earlier play gets the earlier clip).
  pairs.sort((a, b) => b.s - a.s || a.p - b.p || a.v - b.v)
  const out: (GameVideo | null)[] = parsed.map(() => null)
  const used = new Set<number>()
  for (const { p, v } of pairs) {
    if (out[p] || used.has(v)) continue
    out[p] = clips[v]
    used.add(v)
  }
  return out
}

/**
 * Clips by ESPN play id: scoring plays first, then interceptions and lost fumbles
 * from the drives with the clips that are left.
 */
export function matchGameVideos(scoring: ScoringPlay[], drives: Drive[], videos: GameVideo[]): Map<string, GameVideo> {
  const clips = videos.filter((v) => !isHighlights(v)).sort((a, b) => a.published.localeCompare(b.published))
  const out = new Map<string, GameVideo>()
  const sc = assign(scoring.map(parse), clips)
  sc.forEach((v, i) => v && scoring[i].id && out.set(scoring[i].id, v))
  const left = clips.filter((c) => !sc.includes(c))
  const plays = drives.flatMap((d) => d.plays).filter((p) => !p.scoring)
  const to = assign(
    plays.map((p) => parseTurnover(p.text)),
    left,
  )
  to.forEach((v, i) => v && out.set(plays[i].id, v))
  return out
}
