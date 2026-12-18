// Recruitment Lab's data layer and scoring. Data: scripts/scout-lab/build_recruit.py.
// Ranking runs here because the user's filters and weights change it; every function mirrors
// the pipeline's reference implementation, and test/scoutlab-recruit.test.js checks they agree.
// Missing stays missing: a component with no data drops out of the weighted average and is
// reported as missing, never scored as zero.

import { useEffect, useState, useSyncExternalStore } from 'react'
import { baseline, cityBlock } from './engine'
import { LEAGUES, crc32, loadIndex } from './lab'
import { loadTeams } from './teams'

let recruitP
const tmFiles = import.meta.glob('./data/recruit/tm/*.json')
const squadFiles = import.meta.glob('./data/recruit/squads/*.json')
const cache = new Map()
const load = (files, file) => {
  if (!files[file]) return Promise.resolve(null)
  if (!cache.has(file)) cache.set(file, files[file]().then(m => m.default))
  return cache.get(file)
}

export const STAGES = [
  { key: 'any', label: 'Any age', band: null },
  { key: 'young', label: 'Up to 23', band: [17, 23] },
  { key: 'peak', label: '24 to 28', band: [24, 28] },
  { key: 'experienced', label: '29 and over', band: [29, 40] },
]
export const COMPONENTS = [
  { key: 'role', label: 'Role and style', blurb: 'How closely his role mix and his whole statistical profile match the target’s.' },
  { key: 'perf', label: 'Performance', blurb: 'How well he does the target’s role: his percentile among that role’s regulars on its key numbers.' },
  { key: 'age', label: 'Age', blurb: 'How well his age fits the age band you chose.' },
  { key: 'value', label: 'Affordability', blurb: 'His estimated market value against your budget (or the target’s value). An estimate, not a price.' },
  { key: 'context', label: 'Team context', blurb: 'How alike his team played to yours (or the target’s), from Team Lab.' },
]
export const DEFAULT_WEIGHTS = { role: 3, perf: 3, age: 1, value: 2, context: 1 }
export const CONF_TEXT = { clear: 'Clear', likely: 'Likely', mixed: 'Mixed', weak: 'No strong role' }

/** The recruitment file, joined to the player index. Pure. */
export function buildRecruit(index, d) {
    const { meta } = d
    const roles = meta.roles.map((r, i) => ({ ...r, i }))
    const players = {}
    for (const [pid, v] of Object.entries(d.players)) {
      const [dob, ageNow, value, contract, club, clubName, foot, tm, idConf] = v
      players[pid] = { pid, dob, ageNow, value, contract, club, clubName, foot, tm, idConf }
    }
    const rows = index.players.map((p, i) => {
      const [role, role2, conf, fits, perf, team, width, height] = d.rows[i]
      return { ...p, i, role, role2, conf: conf == null ? null : meta.conf[conf], fits: fits.map(f => f == null ? null : f / index.qz),
        zq: p.z.map(v => v == null ? null : Math.round(v * index.qz)), perf, team, width, height, info: players[p.pid] }
    })
    const byId = new Map(rows.map(r => [r.id, r]))
    const byPlayer = new Map()
    for (const r of rows) (byPlayer.get(r.pid) || byPlayer.set(r.pid, []).get(r.pid)).push(r)
    const market = d.market.map(([row, pred, resid, share, contractYears, ppm]) => ({ row: rows[row], pred, resid, share, contractYears, ppm }))
    return { ...meta, roles, index, rows, byId, byPlayer, players, market, metricKeys: index.metrics.map(m => m.key) }
}

export function loadRecruit() {
  recruitP ??= Promise.all([loadIndex(), import('./data/recruit/index.json').then(m => m.default)]).then(([index, d]) => buildRecruit(index, d))
  return recruitP
}

/** The season a current player is judged on: his latest with enough minutes, 2025/26 or later. */
export function statsRow(data, pid, minMinutes = data.reg) {
  const list = (data.byPlayer.get(pid) || []).filter(r => r.min >= minMinutes && +r.season.slice(0, 4) >= data.currentStart - 1)
  return list.sort((a, b) => +b.season.slice(0, 4) - +a.season.slice(0, 4) || b.min - a.min || (a.id < b.id ? 1 : -1))[0] || null
}

/** Share of a role's regulars this value beats in the good direction (ties half), 0-100. */
export function pctGood(hist, zq, invert, zb) {
  if (zq == null || !hist) return null
  const n = hist.reduce((a, b) => a + b, 0)
  if (!n) return null
  const i = Math.max(-zb, Math.min(zb, zq)) + zb
  let less = 0
  for (let k = 0; k < i; k++) less += hist[k]
  const eq = hist[i], more = n - less - eq
  return 100 * ((invert ? more : less) + eq / 2) / n
}

/** Performance in a role: mean percentile over its key metrics, among its regulars (3+ needed). */
export function perfIn(data, role, row) {
  const vals = []
  for (const m of role.keyMetrics) {
    const k = data.metricKeys.indexOf(m)
    const inv = m === 'shot_dist' ? true : data.index.metrics[k].invert
    const p = pctGood(data.hist[role.key][m], row.zq[k], inv, data.zb)
    if (p != null) vals.push(p)
  }
  return vals.length >= 3 ? vals.reduce((a, b) => a + b, 0) / vals.length : null
}

/** Percentile of one metric among a role's regulars, good direction. */
export function rolePct(data, role, row, metric) {
  const k = data.metricKeys.indexOf(metric)
  return pctGood(data.hist[role.key][metric], row.zq[k], metric === 'shot_dist' ? true : data.index.metrics[k].invert, data.zb)
}

const clip100 = x => Math.max(0, Math.min(100, x))
function sim100(a, b, w, metrics) {
  const d = cityBlock(a, b, w)
  if (!Number.isFinite(d)) return null
  const base = baseline(a, b, w, metrics)
  return base ? clip100(100 * (1 - d / base)) : null
}
export function roleSim(data, a, b) {
  let d = 0, base = 0, n = 0
  data.roles.forEach((r, k) => {
    if (a.fits[k] == null || b.fits[k] == null) return
    d += Math.abs(a.fits[k] - b.fits[k]); base += data.fitBase[r.key]; n++
  })
  return n ? clip100(100 * (1 - (d / n) / (base / n))) : null
}

export const teamRowOf = (teams, r) => r.team ? teams.byId.get(`${r.team}:${r.skey}`) || null : null
export const currentTeam = (teams, tid) => tid ? teams.rows.find(t => t.tid === tid && t.current) || null : null
export const teamSim = (teams, a, b) => a && b ? sim100(a.z, b.z, teams.weights, teams.metrics) : null

/**
 * Replacement candidates for `target` (a player-season). Every current top-five squad player
 * whose recent season fits the target's role is scored on five components; the overall score
 * is the weighted mean of those that have data. Mirrors build_recruit.py fixtures().replace.
 */
export function replacements(data, teams, target, opts = {}) {
  const { budget = null, ageMin = null, ageMax = null, stage = 'peak', leagues = null, minMinutes = data.reg, dest = null,
    weights = DEFAULT_WEIGHTS, role = null, contractBy = null } = opts
  const ri = role ? data.roles.findIndex(r => r.key === role) : target.role
  const R = data.roles[ri]
  const tval = target.info?.value
  const refTeam = currentTeam(teams, dest) || teamRowOf(teams, target)
  const band = STAGES.find(s => s.key === stage)?.band
  const W = data.index.metrics.map(m => m.weight)
  const out = []
  const pids = Object.keys(data.players).sort()
  let noValue = 0
  for (const pid of pids) {
    const v = data.players[pid]
    if (!v.club || pid === target.pid || (dest && v.club === dest)) continue
    const i = statsRow(data, pid, minMinutes)
    if (!i || i.fits[ri] == null || i.fits[ri] < 0) continue
    const a = v.ageNow
    if (a == null || (ageMin != null && a < ageMin) || (ageMax != null && a > ageMax)) continue
    if (budget != null && v.value == null) { noValue++; continue }
    if (budget != null && v.value > budget) continue
    const lg = currentTeam(teams, v.club)?.league
    if (leagues && leagues.length && !leagues.includes(lg)) continue
    if (contractBy && (!v.contract || v.contract > contractBy)) continue
    const rs = roleSim(data, target, i)
    const style = sim100(target.z, i.z, W, data.index.metrics)
    const compRole = rs == null && style == null ? null : rs != null && style != null ? (rs + style) / 2 : rs ?? style
    const compPerf = perfIn(data, R, i)
    const compAge = band ? Math.max(0, 100 - 20 * Math.max(0, band[0] - a, a - band[1])) : null
    let compValue = null
    if (v.value != null && budget != null) compValue = 100 - 60 * Math.max(0, Math.min(1, (v.value / budget - 0.25) / 0.75))
    else if (v.value != null && tval) compValue = 100 * Math.max(0, Math.min(1, (Math.log(2) - Math.log(v.value / tval)) / Math.log(4)))
    const cteam = teamRowOf(teams, i)
    const compContext = refTeam && cteam ? teamSim(teams, refTeam, cteam) : null
    const comps = { role: compRole, perf: compPerf, age: compAge, value: compValue, context: compContext }
    let num = 0, den = 0
    for (const [k, c] of Object.entries(comps)) if (c != null) { num += weights[k] * c; den += weights[k] }
    if (!den) continue
    out.push({ id: i.id, row: i, info: v, league: lg, overall: num / den, roleSim: rs, styleSim: style, ...comps, team: cteam })
  }
  out.sort((x, y) => y.overall - x.overall || (x.id < y.id ? -1 : 1))
  return { list: out, noValue, role: R, refTeam }
}

/** Notable style dimensions of a team (well above its league), and the player stats they lean on. */
const STYLE_METRICS = { control: ['passes', 'pass_pct'], direct: ['long_balls', 'crosses'], creation: ['key_passes', 'shots'],
  quality: ['big_chances'], defence: ['tackles', 'interceptions'], duels: ['duel_pct', 'aerials'] }
export function styleNeeds(teams, team, min = 0.5) {
  if (!team?.dims) return []
  return teams.dims.map((d, k) => ({ ...d, score: team.dims[k] })).filter(d => d.score != null && d.score >= min)
    .sort((a, b) => b.score - a.score).slice(0, 2).map(d => ({ ...d, metrics: STYLE_METRICS[d.key] }))
}

/** Younger versions: current players at about the star's age then, closest in profile. */
export function youngerVersions(data, star, { spread = 1, minMinutes = data.reg, leagues = null, budget = null, sameGroup = true } = {}) {
  const W = data.index.metrics.map(m => m.weight)
  const out = []
  for (const pid of Object.keys(data.players).sort()) {
    const v = data.players[pid]
    if (!v.club || pid === star.pid) continue
    const r = statsRow(data, pid, minMinutes)
    if (!r || r.age == null || star.age == null || Math.abs(r.age - star.age) > spread) continue
    if (sameGroup && r.pos !== star.pos && !(star.role != null && r.fits[star.role] != null && r.fits[star.role] >= 0)) continue
    if (budget != null && (v.value == null || v.value > budget)) continue
    if (leagues && leagues.length && !leagues.includes(r.league)) continue
    const s = sim100(star.z, r.z, W, data.index.metrics)
    if (s != null) out.push({ row: r, info: v, score: s })
  }
  return out.sort((a, b) => b.score - a.score || (a.row.id < b.row.id ? -1 : 1))
}

/** Earlier players who, at the same age, resembled the star then; and what happened next. */
export function historicalEchoes(data, star, { n = 8 } = {}) {
  const W = data.index.metrics.map(m => m.weight)
  const last = data.currentStart - 2 // at least one later season can be seen
  const seen = new Set()
  const cands = data.rows.filter(r => r.pid !== star.pid && r.age === star.age && r.min >= data.reg && +r.season.slice(0, 4) <= last && r.pos === star.pos)
    .map(r => ({ row: r, score: sim100(star.z, r.z, W, data.index.metrics) })).filter(x => x.score != null)
    .sort((a, b) => b.score - a.score || (a.row.id < b.row.id ? -1 : 1))
  const out = []
  for (const c of cands) {
    if (seen.has(c.row.pid)) continue
    seen.add(c.row.pid)
    const start = +c.row.season.slice(0, 4)
    const later = (data.byPlayer.get(c.row.pid) || []).filter(r => +r.season.slice(0, 4) > start).sort((a, b) => a.season.localeCompare(b.season))
    out.push({ ...c, later })
    if (out.length >= n) break
  }
  return out
}

export function marketView(data) {
  return data.market.map(m => ({ ...m, ratio: Math.exp(m.resid), typical: Math.exp(m.pred) }))
}

/** Prediction from the published market model (the test recomputes the pipeline's). */
export function marketPredict(model, x) {
  return model.coef.reduce((s, c, k) => s + c * x[k], 0)
}

export function loadTM(pid) {
  return load(tmFiles, `./data/recruit/tm/${String(crc32(pid) % 64).padStart(2, '0')}.json`).then(s => s?.[pid] || null)
}
export function loadSquad(tid) {
  return load(squadFiles, `./data/recruit/squads/${tid}.json`)
}
export const hasSquad = tid => !!squadFiles[`./data/recruit/squads/${tid}.json`]

// ── Formatting
export const euro = v => v == null ? 'n/a' : v >= 1e6 ? `€${(v / 1e6).toFixed(v >= 1e7 ? 0 : 1)}m` : `€${Math.round(v / 1e3)}k`
export const contractText = c => c ? new Date(`${c}T00:00:00`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : 'n/a'
export const LEAGUE_LIST = Object.entries(LEAGUES).map(([key, label]) => ({ key, label }))

// ── Paths
const enc = encodeURIComponent
export const recruitPath = (tool, q = {}) => {
  const s = new URLSearchParams(Object.entries(q).filter(([, v]) => v != null && v !== '')).toString()
  return `/scout-lab/recruitment${tool ? `/${tool}` : ''}${s ? `?${s}` : ''}`
}
export const replacePath = (rid, extra = {}) => recruitPath('replace', { player: rid, ...extra })
export const youngerPath = rid => recruitPath('younger', { player: rid })
export const squadPath = tid => recruitPath('squad', { club: tid })
export { enc }

// ── Shortlist (this browser only)
const KEY = 'scoutlab.shortlist.v1'
const listeners = new Set()
let cached = null
function read() {
  if (cached) return cached
  try { cached = JSON.parse(localStorage.getItem(KEY) || '[]') } catch { cached = [] }
  if (!Array.isArray(cached)) cached = []
  return cached
}
function save(list) {
  cached = list
  try { localStorage.setItem(KEY, JSON.stringify(list)) } catch { /* private mode: keep it for this visit */ }
  listeners.forEach(f => f())
}
export const shortlist = {
  get: read,
  has: id => read().some(x => x.id === id),
  add: (id, reason, from) => { if (!read().some(x => x.id === id)) save([...read(), { id, reason, from, note: '', added: new Date().toISOString().slice(0, 10) }]) },
  remove: id => save(read().filter(x => x.id !== id)),
  note: (id, note) => save(read().map(x => x.id === id ? { ...x, note } : x)),
  clear: () => save([]),
  subscribe: f => { listeners.add(f); return () => listeners.delete(f) },
}
const EMPTY = []
export const useShortlist = () => useSyncExternalStore(shortlist.subscribe, shortlist.get, () => EMPTY)

/** Recruitment data (and Team Lab's, which context scores need), loaded once. */
export function useRecruitData() {
  const [state, setState] = useState({ data: null, teams: null, error: false })
  useEffect(() => {
    let live = true
    Promise.all([loadRecruit(), loadTeams()]).then(([data, teams]) => live && setState({ data, teams, error: false }))
      .catch(() => live && setState(s => ({ ...s, error: true })))
    return () => { live = false }
  }, [])
  return state
}

export const idConfText = c => ({ h: 'Transfermarkt identity: high confidence', m: 'Transfermarkt identity: probable', a: 'Transfermarkt identity: ambiguous, not linked', u: 'No Transfermarkt match' })[c] || ''
