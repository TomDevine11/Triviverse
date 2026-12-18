// Create Content context: what a page knows about its subject, as a plan the Ask engine can
// run. Pages never describe their subject in words: they pass ids and seasons, so the Studio
// works from exactly the same analysis the page shows.

export const plans = {
  player: r => ({ intent: 'player.profile', params: { pid: r.pid, season: r.season ?? null } }),
  development: pid => ({ intent: 'player.development', params: { pid } }),
  similar: (r, season = null) => ({ intent: 'player.similar', params: { pid: r.pid, season, leagues: [], group: null, maxAge: null } }),
  compare: (a, b) => ({ intent: 'player.compare', params: { pids: [a.pid, b.pid], seasons: [a.season ?? null, b.season ?? null], season: null } }),
  team: (tid, season = null) => ({ intent: 'team.style', params: { tid, seasons: season ? [season] : [], peak: false, scoring: false, noNine: false } }),
  teamCompare: (a, b) => ({ intent: 'team.compare', params: { tids: [a.tid, b.tid], seasons: [a.season, b.season] } }),
  sign: (tid, families = []) => ({ intent: 'recruit.sign', params: { tid, families, areaLabel: null, budget: null, maxAge: null } }),
  market: ({ leagues = [], group = null, maxAge = null, budget = null, overvalued = false } = {}) => ({ intent: 'market.value', params: { leagues, group, maxAge, budget, overvalued } }),
}

/** The Studio's address for a context: a plan (preferred) or a question, plus an optional chart focus. */
export function studioPath({ plan = null, q = null, focus = null, from = null } = {}) {
  const sp = new URLSearchParams()
  if (plan) sp.set('plan', JSON.stringify(plan))
  if (q) sp.set('q', q)
  if (focus != null) sp.set('focus', String(focus))
  if (from) sp.set('from', from)
  const s = sp.toString()
  return `/scout-lab/studio${s ? `?${s}` : ''}`
}

/** Reads a Studio address back. Invalid plans are dropped, never half-used. */
export function readContext(sp) {
  let plan = null
  try {
    const raw = sp.get('plan')
    const p = raw ? JSON.parse(raw) : null
    if (p && typeof p.intent === 'string' && p.params && typeof p.params === 'object') plan = { intent: p.intent, params: p.params, assumptions: [] }
  } catch { plan = null }
  const f = sp.get('focus')
  const from = sp.get('from')
  // Only ever a path inside Scout Lab: the Back link must not lead off the site.
  return { plan, q: sp.get('q') || null, focus: f != null && /^\d+$/.test(f) ? Number(f) : null, from: from && /^\/scout-lab(\/|\?|$)/.test(from) && !from.startsWith('/scout-lab/studio') ? from : null }
}

/** The names a storyboard needs, looked up from ids in the plan. */
export function subjectOf(plan, { index, clubs = [] }) {
  const p = plan?.params ?? {}
  const pname = pid => index?.byPlayer.get(pid)?.at(-1)?.name ?? null
  const cname = tid => clubs.find(c => c.id === tid)?.name ?? null
  const pids = p.pids ?? (p.pid ? [p.pid] : []), tids = p.tids ?? (p.tid ? [p.tid] : [])
  return { a: pids[0] ? pname(pids[0]) : null, b: pids[1] ? pname(pids[1]) : null, team: tids[0] ? cname(tids[0]) : null, team2: tids[1] ? cname(tids[1]) : null }
}

const LEAGUE = { PL: 'Premier League', LL: 'La Liga', SA: 'Serie A', BL: 'Bundesliga', L1: 'Ligue 1' }

/**
 * Introduction cards for the context scene: who or what the content is about, from the
 * data (club, season, minutes). Never the answer: that is saved for the discovery.
 */
export function introCards(plan, { index, clubs = [], teams = null }) {
  const p = plan?.params ?? {}
  const pids = p.pids ?? (p.pid ? [p.pid] : []), tids = p.tids ?? (p.tid ? [p.tid] : [])
  const seasonFor = k => p.seasons?.[k] ?? p.season ?? null
  const out = []
  pids.slice(0, 2).forEach((pid, k) => {
    const rows = index?.byPlayer.get(pid) || []
    const r = rows.filter(x => x.season === seasonFor(k)).sort((a, b) => b.min - a.min)[0] || rows.filter(x => x.min >= (index.refMinutes ?? 900)).at(-1) || rows.at(-1)
    if (r) out.push({ label: pids.length > 1 ? `Player ${k + 1}` : 'Player', value: r.name, note: `${r.club} · ${r.season} ${LEAGUE[r.league] ?? ''} · ${r.min.toLocaleString('en-GB')} min` })
  })
  tids.slice(0, 2).forEach((tid, k) => {
    const rows = teams?.byClub.get(tid) || []
    const r = rows.find(x => x.season === seasonFor(k)) || rows.filter(x => !x.current).at(-1) || rows.at(-1)
    const name = r?.name ?? clubs.find(c => c.id === tid)?.name
    if (name) out.push({ label: tids.length > 1 ? `Team ${k + 1}` : 'Team', value: name, note: r ? `${r.season} ${LEAGUE[r.league] ?? ''}${r.pos ? ` · finished ${r.pos}${['th', 'st', 'nd', 'rd'][r.pos % 10 > 3 || [11, 12, 13].includes(r.pos % 100) ? 0 : r.pos % 10]}` : ''}` : null })
  })
  if (pids.length === 1 && !tids.length && index) {
    const rows = index.byPlayer.get(pids[0]) || []
    if (rows.length > 1) out.push({ label: 'In our data', value: `${new Set(rows.map(r => r.season)).size} seasons`, note: `${rows[0].season} to ${rows.at(-1).season}` })
  }
  return out.slice(0, 3)
}
