#!/usr/bin/env node
// `npm run scout-lab-ideas` — findings in the data worth a post, each with the numbers, the
// page to link and a Content Studio link that turns it into a video or carousel.
// Writes docs/scout-lab-ideas.md. Nothing is posted anywhere: a person picks and publishes.
//
//   1. Elite player, unexpected double: a star's closest current match is a far less
//      expensive player (estimated market value, used only to choose, never printed).
//   2. Twins across leagues: the closest pairs of current players in different leagues.
//   3. Young and exceptional: 21 or under, a regular this season, the most stats at the
//      90th percentile or above.
//   4. Unexpected league leaders: a defender leading his league in an attacking stat, or
//      a forward leading a defensive one.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadModules } from './pages.mjs'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SITE = 'https://triviverse.com'
const { lab, engine, slug } = await loadModules(ROOT)
const read = f => JSON.parse(readFileSync(path.join(ROOT, 'src/scoutlab/data', f), 'utf8'))
const index = lab.buildIndex(read('index.json'))
const shards = {}
for (const f of readdirSync(path.join(ROOT, 'src/scoutlab/data/players'))) Object.assign(shards, read(`players/${f}`))
const { metrics } = index
const w = engine.metricWeights(metrics)
const LG = { PL: 'Premier League', LL: 'La Liga', SA: 'Serie A', BL: 'Bundesliga', L1: 'Ligue 1' }
const ord = n => { const r = Math.round(n), t = r % 100; return `${r}${t > 10 && t < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][r % 10] || 'th'}` }
const studio = q => `${SITE}/scout-lab/studio?q=${encodeURIComponent(q)}`
const page = (p, kind = 'players') => `${SITE}/scout-lab/${kind}/${slug.slugFor(p.name, p.pid)}`
const club = p => p.club.split(' / ').at(-1)

// "This season": the latest season start with most leagues complete enough to judge.
const SEASON = index.seasons.filter(s => s.complete).map(s => s.season).sort().at(-1)
const current = index.players.filter(p => p.season === SEASON && p.min >= index.refMinutes)
const value = p => shards[p.pid]?.value ?? 0
const seasonOf = p => shards[p.pid]?.seasons.find(s => s.key === p.skey)
const out = [`# Scout Lab: post ideas from the data (${SEASON})`, '',
  `Generated ${new Date().toISOString().slice(0, 10)} by \`npm run scout-lab-ideas\`. Every number is from Scout Lab's data and engine. Check the page before posting; nothing here is published automatically.`, '']

// 1 ── elite player, unexpected double
out.push('## 1. Stars and their unexpected statistical doubles', '')
const stars = current.slice().sort((a, b) => value(b) - value(a)).slice(0, 40)
let n1 = 0
for (const s of stars) {
  const twin = engine.neighbours(s, current.filter(p => p.pid !== s.pid), { w, metrics })[0]
  if (!twin || value(twin.player) > value(s) * 0.15 || twin.score < 50) continue
  const t = twin.player
  out.push(`- **${s.name}'s closest match this season is ${t.name}** (${club(t)}, ${LG[t.league]}). Match score ${Math.round(twin.score)}/100 across ${metrics.length} stats.`,
    `  Hook: "Who plays most like ${s.name} this season? Probably not who you'd guess." · Page: ${SITE}/scout-lab/similar/${slug.slugFor(s.name, s.pid)} · Video: ${studio(`Compare ${s.name} and ${t.name}`)}`)
  if (++n1 >= 8) break
}

// 2 ── twins across leagues
out.push('', '## 2. Twins in different leagues', '')
const top = current.slice().sort((a, b) => b.min - a.min).slice(0, 700)
const pairs = []
for (const a of top) {
  const x = engine.neighbours(a, top.filter(p => p.league !== a.league && p.pid > a.pid), { w, metrics })[0]
  if (x) pairs.push({ a, b: x.player, score: x.score })
}
for (const { a, b, score } of pairs.sort((x, y) => y.score - x.score).slice(0, 8)) {
  out.push(`- **${a.name}** (${club(a)}, ${LG[a.league]}) and **${b.name}** (${club(b)}, ${LG[b.league]}): ${Math.round(score)}/100, two leagues, one profile.`,
    `  Page: ${page(a)} · Video: ${studio(`Compare ${a.name} and ${b.name}`)}`)
}

// 3 ── young and exceptional
out.push('', '## 3. Young and exceptional (21 or under)', '')
const young = current.filter(p => p.age != null && p.age <= 21).map(p => {
  const S = seasonOf(p), elite = (S?.pct || []).map((v, i) => ({ v, m: metrics[i] })).filter(x => x.v != null && x.v >= 90 && !x.m.invert)
  return { p, elite }
}).sort((a, b) => b.elite.length - a.elite.length).slice(0, 8)
for (const { p, elite } of young) {
  out.push(`- **${p.name}** (${p.age}, ${club(p)}, ${LG[p.league]}): 90th percentile or better in ${elite.length} of ${metrics.length} stats, including ${elite.slice(0, 3).map(x => `${x.m.label.toLowerCase()} (${ord(x.v)})`).join(', ')}.`,
    `  Page: ${page(p)} · Video: ${studio(`Give me a breakdown of ${p.name}`)}`)
}

// 4 ── unexpected league leaders
out.push('', '## 4. Unexpected league leaders', '')
const ATTACK = new Set(['shooting', 'creating']), DEFENCE = new Set(['defending'])
const leaders = new Map() // one line per player: every attacking (or defensive) stat he leads
const THE = { PL: 'the Premier League', LL: 'La Liga', SA: 'Serie A', BL: 'the Bundesliga', L1: 'Ligue 1' }
for (const lg of Object.keys(LG)) {
  const pool = current.filter(p => p.league === lg)
  metrics.forEach((m, i) => {
    // Volume stats only: a rate (shot accuracy) can be "led" by someone with three shots,
    // and the longest average shot distance is not an achievement.
    if (m.invert || m.unit !== 'per 90') return
    const best = pool.filter(p => p.z[i] != null).sort((a, b) => b.z[i] - a.z[i])[0]
    if (!best) return
    const odd = (best.pos === 'DEF' && ATTACK.has(m.dim)) || (best.pos === 'FWD' && DEFENCE.has(m.dim))
    if (!odd) return
    const e = leaders.get(best.id) || leaders.set(best.id, { p: best, lg, stats: [] }).get(best.id)
    const v = seasonOf(best)?.v?.[i]
    e.stats.push(`${m.label.toLowerCase()}${v != null ? ` (${v.toFixed(m.dp)} per 90)` : ''}`)
  })
}
for (const { p, lg, stats } of [...leaders.values()].sort((a, b) => b.stats.length - a.stats.length).slice(0, 10)) {
  out.push(`- **${p.name}** (${p.pos === 'DEF' ? 'defender' : 'forward'}, ${club(p)}) leads ${THE[lg]} for ${stats.length > 1 ? `${stats.slice(0, -1).join(', ')} and ${stats.at(-1)}` : stats[0]}.`,
    `  Page: ${page(p)} · Video: ${studio(`Give me a breakdown of ${p.name}`)}`)
}

out.push('', '---', 'Where to post, and how: docs/scout-lab-growth.md (distribution). Attribute "Triviverse Scout Lab" and link the page.', '')
writeFileSync(path.join(ROOT, 'docs/scout-lab-ideas.md'), out.join('\n'))
console.log(`docs/scout-lab-ideas.md: ${n1} doubles, ${Math.min(8, pairs.length)} twins, ${young.length} young, ${Math.min(10, leaders.size)} leaders (${SEASON})`)
