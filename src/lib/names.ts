/** Lowercase, no punctuation or Jr./III suffixes, plus position: matches ESPN and nflverse player names. */
export const nameKey = (name: string, pos: string) =>
  `${name
    .toLowerCase()
    .replace(/[.'’-]/g, '')
    .replace(/\b(jr|sr|ii|iii|iv|v)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim()}|${pos}`
