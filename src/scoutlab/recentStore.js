// Recently viewed players and clubs, kept in this browser only (no account, nothing sent).
const KEY = 'scoutlab.recent.v1', MAX = 8

export function readRecent() {
  try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v.filter(x => x && x.path && x.name) : [] } catch { return [] }
}
/** item: { path, name, sub } — the newest first, one entry per path. */
export function remember(item) {
  try {
    const next = [item, ...readRecent().filter(x => x.path !== item.path)].slice(0, MAX)
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch { /* private mode or full: not worth an error */ }
}
