// Shared pieces for report builders: population filters, season choice, dimension percentiles
// and the small vocabulary of report blocks. Everything numeric comes from the loaded data.

import { dimScores, surname } from '../lab'
import { metricWeights, neighbours } from '../engine'
import { percentileOf, summary } from '../viz/scale'
import { LEAGUE_COLOR } from '../palette'

export const seasonOf = start => `${start}/${String((start + 1) % 100).padStart(2, '0')}`
export const startOf = label => +label.slice(0, 4)
export const LEAGUE_SHORT = { PL: 'Premier League', LL: 'La Liga', SA: 'Serie A', BL: 'Bundesliga', L1: 'Ligue 1' }
export const POS_WORD = { DEF: 'defenders', MID: 'midfielders', FWD: 'forwards' }
export const list = items => items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`
export const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`

/** Seasons that finished. The in-progress season is used only when asked for. */
export const completeSeasons = index => new Set(index.seasons.filter(s => s.complete).map(s => s.season))

/** A footballer's season to analyse: the asked season if he has it, else his latest complete regular one. */
export function pickRow(index, pid, { season = null, age = null, min = index.refMinutes } = {}) {
  const rows = (index.byPlayer.get(pid) || []).slice()
  if (!rows.length) return { row: null, note: null }
  const done = completeSeasons(index)
  if (season) {
    const inSeason = rows.filter(r => r.season === season).sort((a, b) => b.min - a.min)[0]
    if (inSeason) return { row: inSeason, exact: true }
  }
  if (age != null) {
    const exact = rows.filter(r => r.age === age).sort((a, b) => b.min - a.min)[0]
    if (exact) return { row: exact, exact: true }
    const near = rows.slice().sort((a, b) => Math.abs(a.age - age) - Math.abs(b.age - age) || b.min - a.min)[0]
    return { row: near, exact: false }
  }
  const regular = rows.filter(r => r.min >= min)
  const pick = regular.filter(r => done.has(r.season)).at(-1) || regular.at(-1) || rows.slice().sort((a, b) => b.min - a.min)[0]
  return { row: pick, exact: false }
}

/** Dimension scores for every row of a population, and a percentile function per dimension. */
export function dimPercentiles(index, rows) {
  const dims = index.dims, scores = rows.map(r => dimScores(r.z, index.metrics, dims))
  const cols = dims.map((_, k) => scores.map(s => s[k]).filter(v => v != null).sort((a, b) => a - b))
  return { dims, pct: z => dimScores(z, index.metrics, dims).map((v, k) => percentileOf(v, cols[k])) }
}

/** Ranked nearest neighbours with the site's default weighting. */
export function nearest(index, subject, pool) {
  const w = metricWeights(index.metrics)
  return { w, results: neighbours(subject, pool, { w, metrics: index.metrics }) }
}

export const short = p => surname(p.name)
export const seasonTag = r => `${r.season} ${({ PL: 'PL', LL: 'La Liga', SA: 'Serie A', BL: 'Bundesliga', L1: 'Ligue 1' })[r.league] ?? ''}`.trim()
export const sub = r => `${r.club} · ${seasonTag(r)} · ${r.min.toLocaleString('en-GB')} min${r.age ? ` · age ${r.age}` : ''}`

/** A population for a map or distribution: one entry per player-season with what charts need. */
export const popEntry = r => ({ id: r.id, name: r.name, short: short(r), sub: sub(r), z: r.z })

/** How far to trust a similarity score, judged against a player matched with his own other half-season. */
export function similarityConfidence(score, self, minutes, refMinutes) {
  const small = minutes < refMinutes
  if (score >= self && !small) return { level: 'high', text: `A score of ${Math.round(score)} is at least as close as a player typically scores against his own other half-season (${self}). That is a strong match.` }
  if (score >= self * 0.75 && !small) return { level: 'medium', text: `A score of ${Math.round(score)} is a good match, if short of the ${self} a player typically scores against his own other half-season.` }
  return { level: 'low', text: small ? `Only ${minutes} minutes in this season: the profile itself is noisy, so treat the match as a lead, not a finding.` : `The best score, ${Math.round(score)}, is well below the ${self} a player scores against himself: nobody in this population plays much like him. The list shows the least unlike, not true lookalikes.` }
}

/** A metric's z-score distribution in a population, for distribution rows. */
export function zColumn(rows, k) { return rows.map(r => r.z[k]).filter(v => v != null) }

export const fmtZ = v => v == null ? 'n/a' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)} sd`

/** Ranked "the stats that set him apart": largest absolute standard scores. */
export function standout(index, r, n = 8) {
  return index.metrics.map((m, k) => ({ m, k, z: r.z[k] })).filter(x => x.z != null).sort((a, b) => Math.abs(b.z) - Math.abs(a.z)).slice(0, n)
}

/** A five-number caption for a population column. */
export const describe = values => { const s = summary(values); return s ? { median: s.median, q1: s.q1, q3: s.q3, n: s.n } : null }

/** Report building blocks. */
export const block = {
  stats: items => ({ kind: 'stats', items: items.filter(Boolean) }),
  findings: (items, title = 'Key findings') => ({ kind: 'findings', title, items: items.filter(Boolean) }),
  figure: (chart, meta) => ({ kind: 'figure', chart, ...meta }),
  table: (meta) => ({ kind: 'table', ...meta }),
  contrast: (alike, different, names) => ({ kind: 'contrast', alike, different, names }),
  text: (title, paragraphs) => ({ kind: 'text', title, paragraphs: paragraphs.filter(Boolean) }),
}

export const SOURCE = 'Data: TheStatsAPI league match events; values and contracts: Transfermarkt. Scout Lab analysis.'

/** Legend for charts coloured by league. */
export const LEAGUE_LEGEND = Object.entries(LEAGUE_COLOR).map(([k, color]) => ({ label: LEAGUE_SHORT[k], color }))
