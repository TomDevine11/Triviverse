// The question engine in the browser: loads only the data an intent needs (the player index
// is already loaded for every Scout Lab page; recruitment and team data load on demand),
// applies the report's "adjust" controls to a plan, and remembers recent questions for
// follow-ups. Everything runs locally: no question ever leaves the page.

import { loadIndex, loadPlayer } from '../lab'
import { loadClub, loadClubs, loadTeamShots, loadTeams } from '../teams'
import { loadRecruit, loadSquad } from '../recruit'
import { buildCatalog } from './parse'

let catalogP
export function loadCatalog() {
  catalogP ??= Promise.all([loadIndex(), loadClubs()]).then(([index, clubs]) => buildCatalog({ people: index.people, clubs, seasons: index.seasons }))
  return catalogP
}

export const browserContext = {
  async load(needs) {
    const [index, recruit, teams] = await Promise.all([loadIndex(), needs.includes('recruit') ? loadRecruit() : null, needs.includes('teams') ? loadTeams() : null])
    return { index, recruit, teams }
  },
  loaders: { player: loadPlayer, club: loadClub, squad: loadSquad, shots: loadTeamShots },
}

/** Applies one "adjust" control to a plan's parameters. Empty means "any". */
export function applyControl(params, key, value) {
  const p = { ...params }
  const v = value === '' ? null : value
  if (key === 'leagues') p.leagues = v ? [v] : []
  else if (key === 'families') { p.families = v ? [v] : []; p.areaLabel = null }
  else if (key === 'seasons') p.seasons = v ? [v] : []
  else if (key === 'seasonA') p.seasons = [v, p.seasons?.[1] ?? v]
  else if (key === 'seasonB') p.seasons = [p.seasons?.[0] ?? v, v]
  else if (['age', 'maxAge', 'budget'].includes(key)) p[key] = v == null ? null : Number(v)
  else if (['over', 'allValues'].includes(key)) p[key] = v === '1'
  else p[key] = v
  return p
}

/** Overrides travel in the URL (p.key=value) so an adjusted report can be shared. */
export function overridesFrom(sp) {
  const o = []
  for (const [k, v] of sp.entries()) if (k.startsWith('p.')) o.push([k.slice(2), v])
  return o
}

const KEY = 'scoutlab.ask.history.v1'
export const history = {
  get() { try { return JSON.parse(sessionStorage.getItem(KEY) || '[]') } catch { return [] } },
  push(q) { try { const h = history.get().filter(x => x !== q); sessionStorage.setItem(KEY, JSON.stringify([q, ...h].slice(0, 8))) } catch { /* private mode */ } },
}
