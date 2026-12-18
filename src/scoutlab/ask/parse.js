// Question → structured reading. Deterministic: tokenise, then pull out seasons, money, ages,
// competitions, clubs, players, stats, positions and cue words, each consuming the words it
// used so nothing is read twice. No intent is decided here; intents.js scores this reading.
//
// This is the layer an optional language model could replace later: anything that produces
// the same reading (or the same plan) plugs into the same analytical engine.

import { fold, surname } from '../lab'
import { CLUB_ALIASES, CUES, LEAGUE_WORDS, NOT_NAMES, PLAYER_METRICS, POSITION_WORDS, TEAM_METRICS, UNSUPPORTED, WEAK_ALIASES } from './lexicon'

/** One canonical form for names and questions alike. */
export const norm = s => fold(String(s)).replace(/[’'`´]/g, '').replace(/[.]/g, ' ').replace(/[-–]/g, ' ').replace(/[^a-z0-9/€£$&+ ]+/g, ' ').replace(/\s+/g, ' ').trim()

const CLUB_PREFIX = /^(1 )?(fc|ac|as|rc|sv|vfl|vfb|tsg|sc|ssc|ogc|losc|cf|ud|cd|rcd|ca|us|spvgg|fsv|bv|afc|vv) /
const CLUB_SUFFIX = / (fc|cf|afc|calcio|1846|1848|05|04|07|98)$/

/**
 * Lookup tables built once from the loaded data. people: index.people (one per footballer);
 * clubs: clubs.json; seasons: index seasons (with start and complete).
 */
export function buildCatalog({ people, clubs, seasons }) {
  const full = new Map(), last = new Map(), names = new Set()
  const add = (map, k, p) => { if (!k) return; const l = map.get(k); if (l) { if (!l.includes(p)) l.push(p) } else map.set(k, [p]) }
  for (const p of people) {
    const n = norm(p.name)
    add(full, n, p)
    const words = n.split(' ')
    add(last, norm(surname(p.name)), p)
    if (words.length > 1) add(last, words.at(-1), p)
    if (words.length > 2) add(full, `${words[0]} ${words.at(-1)}`, p)
    names.add(n)
  }
  const byMinutes = (a, b) => (b.total ?? b.min) - (a.total ?? a.min)
  for (const l of full.values()) l.sort(byMinutes)
  for (const l of last.values()) l.sort(byMinutes)
  const clubPhrases = []
  const clubByName = new Map(clubs.map(c => [c.name, c]))
  for (const c of clubs) {
    const n = norm(c.name)
    const forms = new Set([n, n.replace(CLUB_PREFIX, ''), n.replace(CLUB_SUFFIX, ''), n.replace(CLUB_PREFIX, '').replace(CLUB_SUFFIX, ''), norm(c.crest)])
    for (const f of forms) if (f && f.length >= 3) clubPhrases.push({ phrase: f, club: c, weak: false })
  }
  for (const [alias, name] of Object.entries(CLUB_ALIASES)) {
    const c = clubByName.get(name)
    if (c) clubPhrases.push({ phrase: norm(alias), club: c, weak: WEAK_ALIASES.has(alias) })
  }
  clubPhrases.sort((a, b) => b.phrase.split(' ').length - a.phrase.split(' ').length || b.phrase.length - a.phrase.length)
  const sorted = [...seasons].sort((a, b) => b.start - a.start)
  const current = sorted[0]?.start, lastComplete = sorted.find(s => s.complete)?.start
  const surnames = [...last.keys()].filter(k => k.length >= 5)
  return { full, last, clubPhrases, current, lastComplete, surnames, starts: [...new Set(seasons.map(s => s.start))].sort() }
}

const phraseList = obj => Object.entries(obj).flatMap(([key, list]) => list.map(w => ({ phrase: norm(w), key })))
  .sort((a, b) => b.phrase.split(' ').length - a.phrase.split(' ').length || b.phrase.length - a.phrase.length)
const PM = phraseList(PLAYER_METRICS), TM = phraseList(TEAM_METRICS)
const LG = Object.entries(LEAGUE_WORDS).map(([w, key]) => ({ phrase: norm(w), key })).sort((a, b) => b.phrase.length - a.phrase.length)
const POSW = Object.entries(POSITION_WORDS).map(([w, v]) => ({ phrase: norm(w), v })).sort((a, b) => b.phrase.split(' ').length - a.phrase.split(' ').length)

/** Indices where the phrase's words appear consecutively in tokens, skipping used ones. */
function findAll(tokens, phrase, used) {
  const p = phrase.split(' '), out = []
  for (let i = 0; i + p.length <= tokens.length; i++) {
    let ok = true
    for (let k = 0; k < p.length; k++) if (tokens[i + k] !== p[k] || used[i + k]) { ok = false; break }
    if (ok) out.push(i)
  }
  return out
}
const take = (used, i, n) => { for (let k = 0; k < n; k++) used[i + k] = true }

/** Edit distance with an early exit above `max`. */
export function editDistance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    let best = i
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (cur[j] < best) best = cur[j]
    }
    if (best > max) return max + 1
    prev = cur
  }
  return prev[b.length]
}

const seasonLabel = start => `${start}/${String((start + 1) % 100).padStart(2, '0')}`

export function parse(text, catalog) {
  const raw = String(text || '').trim()
  const original = raw.match(/[\p{L}\p{N}€£$][\p{L}\p{N}'’.\-/€£$&]*/gu) || []
  // Possessives off ("Salah's" → "salah"), then the canonical form, one token per word.
  const pieces = original.map(w => ({ cap: /^\p{Lu}/u.test(w), t: norm(w.replace(/['’]s$/i, '').replace(/['’]$/, '')) })).filter(x => x.t)
  const toks = [], caps = []
  for (const p of pieces) for (const t of p.t.split(' ')) { toks.push(t); caps.push(p.cap) }
  const text2 = ` ${toks.join(' ')} `
  const used = toks.map(() => false)
  const out = { raw, tokens: toks, players: [], clubs: [], seasons: [], leagues: [], metrics: [], teamMetrics: [], positions: [], cues: new Set(), age: null, maxAge: null, minAge: null, budget: null, unknown: [], assumptions: [], unsupported: null }

  for (const u of UNSUPPORTED) if (u.words.some(w => text2.includes(` ${norm(w)} `))) { out.unsupported = u; break }

  // Seasons: 2025/26, 2025-26, 25/26, 2025/2026; "this season", "last season".
  toks.forEach((t, i) => {
    let m = t.match(/^(20\d\d)\/(\d\d|20\d\d)$/) || t.match(/^(\d\d)\/(\d\d)$/)
    if (!m && /^20\d\d$/.test(t) && /^(\d\d|20\d\d)$/.test(toks[i + 1] || '') && +((toks[i + 1].length === 2 ? '20' : '') + toks[i + 1]) === +t + 1) {
      out.seasons.push({ start: +t, label: seasonLabel(+t), i }); take(used, i, 2); return
    }
    if (m) {
      const start = m[1].length === 2 ? 2000 + +m[1] : +m[1]
      out.seasons.push({ start, label: seasonLabel(start), i }); used[i] = true
    }
  })
  const rel = [[/ (this|current) season /, catalog.current, 'this season'], [/ (last|previous) season /, catalog.lastComplete, 'last season'], [/ (two|2) seasons ago /, catalog.lastComplete - 1, 'two seasons ago']]
  for (const [re, start, words] of rel) if (re.test(text2) && start != null) {
    out.seasons.push({ start, label: seasonLabel(start), i: toks.indexOf(words.split(' ')[0]), relative: words })
    findAll(toks, words, used).forEach(i => take(used, i, words.split(' ').length))
  }
  // A bare year ("in 2024") is the season that ended that year: say so.
  toks.forEach((t, i) => {
    if (used[i] || !/^20[12]\d$/.test(t) || !['in', 'of', 'during', 'from', 'since'].includes(toks[i - 1])) return
    const start = +t - 1
    out.seasons.push({ start, label: seasonLabel(start), i, bareYear: +t }); used[i] = true
    out.assumptions.push(`Read “${t}” as the ${seasonLabel(start)} season, the one that ended in ${t}.`)
  })
  out.seasons.sort((a, b) => a.i - b.i)

  // Money: €30m, 30 million, £50m (treated as euros, as the data is in euros).
  const money = text2.match(/ (?:under|below|less than|max|maximum|budget of|for|up to)? ?([€£$])? ?(\d+(?:\.\d+)?) ?(m|mn|million|k) /)
  if (money && (money[1] || money[3])) {
    out.budget = +money[2] * (money[3] === 'k' ? 1e3 : 1e6)
    if (money[1] && money[1] !== '€') out.assumptions.push('Budgets are compared with euro market values; the currency was read as euros.')
    toks.forEach((t, i) => { if (t === money[2] || t === `${money[2]}m` || t === money[3] || '€£$'.includes(t)) used[i] = true })
  }

  // Ages: "at 23", "when he was 23", "aged 21", "21-year-old"; "under 21", "u23".
  const ageAt = text2.match(/ (?:at|aged|age|when (?:he|she|they) (?:was|were)) (1[6-9]|[23]\d) /) || text2.match(/ (1[6-9]|[23]\d) (?:year old|years old|yo) /)
  if (ageAt) { out.age = +ageAt[1]; toks.forEach((t, i) => { if (t === ageAt[1]) used[i] = true }) }
  const under = text2.match(/ (?:under|u|younger than|below) ?(1[7-9]|2\d) /) || text2.match(/ u(1[7-9]|2\d) /)
  if (under && !money?.[2]?.startsWith(under[1])) { out.maxAge = +under[1] - (/ under | u/.test(under[0]) ? 1 : 0); toks.forEach((t, i) => { if (t === under[1] || t === `u${under[1]}`) used[i] = true }) }
  const over = text2.match(/ (?:over|older than|aged over) (2\d|3\d) /)
  if (over) out.minAge = +over[1] + 1

  for (const { phrase, key } of LG) for (const i of findAll(toks, phrase, used)) {
    if (phrase === 'pl' && !caps[i] && toks.length > 3) continue
    if (!out.leagues.includes(key)) out.leagues.push(key)
    take(used, i, phrase.split(' ').length)
  }

  // Clubs, longest names first. Aliases that are ordinary words need a capital letter.
  for (const { phrase, club, weak } of catalog.clubPhrases) for (const i of findAll(toks, phrase, used)) {
    if (weak && !caps[i]) continue
    if (!out.clubs.some(c => c.club.id === club.id)) out.clubs.push({ club, i, phrase })
    take(used, i, phrase.split(' ').length)
  }
  out.clubs.sort((a, b) => a.i - b.i)

  for (const { phrase, v } of POSW) for (const i of findAll(toks, phrase, used)) {
    if (!out.positions.some(p => p.label === v.label)) out.positions.push({ ...v, i })
    take(used, i, phrase.split(' ').length)
  }

  // Players: full names (up to four words), then surnames and single names.
  for (let n = 4; n >= 1; n--) {
    for (let i = 0; i + n <= toks.length; i++) {
      if (used.slice(i, i + n).some(Boolean)) continue
      const key = toks.slice(i, i + n).join(' ')
      if (n === 1 && (key.length < 3 || NOT_NAMES.has(key) || /^\d/.test(key))) continue
      let hits = catalog.full.get(key), how = 'name'
      if (!hits && n === 1) { hits = catalog.last.get(key); how = 'surname' }
      if (!hits?.length) continue
      // A lower-case single word that is also a surname is only trusted if it is distinctive.
      if (n === 1 && !caps[i] && hits.length > 1 && (hits[1].total ?? 0) > (hits[0].total ?? 0) * 0.4) continue
      const best = hits[0], alts = hits.slice(1).filter(h => (h.total ?? 0) >= (best.total ?? 0) * 0.35).slice(0, 3)
      out.players.push({ person: best, i, n, how, alternatives: alts, text: original[i] ?? key })
      take(used, i, n)
    }
  }
  // Typos in names: a capitalised or long unmatched word one or two edits from a surname.
  toks.forEach((t, i) => {
    if (!used[i] && caps[i] && i > 0 && t.length >= 3 && t.length < 5 && !NOT_NAMES.has(t) && !isVocab(t) && !/\d/.test(t)) out.unknown.push(original[i] ?? t)
    if (used[i] || t.length < 5 || NOT_NAMES.has(t) || /\d/.test(t) || !(caps[i] || t.length >= 6)) return
    if (isVocab(t)) return
    const max = t.length >= 8 ? 2 : 1
    let best = null
    for (const s of catalog.surnames) {
      if (Math.abs(s.length - t.length) > max || s[0] !== t[0]) continue
      const d = editDistance(t, s, max)
      if (d <= max) { const p = catalog.last.get(s)[0]; if (!best || d < best.d || (d === best.d && (p.total ?? 0) > (best.p.total ?? 0))) best = { d, p, s } }
    }
    if (best) {
      out.players.push({ person: best.p, i, n: 1, how: 'typo', alternatives: [], text: original[i] ?? t })
      out.assumptions.push(`Read “${original[i] ?? t}” as ${best.p.name}.`)
      used[i] = true
    } else if (caps[i] && i > 0) out.unknown.push(original[i] ?? t)
  })
  out.players.sort((a, b) => a.i - b.i)

  for (const { phrase, key } of PM) for (const i of findAll(toks, phrase, used)) { if (!out.metrics.includes(key)) out.metrics.push(key); take(used, i, phrase.split(' ').length) }
  // Team metrics read the whole question (they overlap with player words by design).
  for (const { phrase, key } of TM) if (text2.includes(` ${phrase} `) && !out.teamMetrics.includes(key)) out.teamMetrics.push(key)
  for (const [cue, words] of Object.entries(CUES)) if (words.some(w => text2.includes(` ${norm(w)} `))) out.cues.add(cue)
  if (/ (vs|v) /.test(text2) || / and /.test(text2) && out.players.length >= 2) out.cues.add('compare')
  return out
}

const VOCAB = new Set(Object.values(CUES).flat().concat(Object.values(PLAYER_METRICS).flat(), Object.values(TEAM_METRICS).flat(), Object.keys(POSITION_WORDS), Object.keys(LEAGUE_WORDS)).map(norm))
const isVocab = t => VOCAB.has(t) || [...VOCAB].some(v => v.split(' ').includes(t))
