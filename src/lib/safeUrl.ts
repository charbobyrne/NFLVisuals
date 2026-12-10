/**
 * Only lets https:// links through. Links and image URLs from ESPN's API are outside data:
 * anything else (javascript:, data:, http:) becomes undefined, so it's never put in an href or src.
 */
export function safeUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  try {
    const u = new URL(raw)
    return u.protocol === 'https:' ? u.href : undefined
  } catch {
    return undefined
  }
}
