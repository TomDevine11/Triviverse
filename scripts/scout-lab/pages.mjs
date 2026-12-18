// Scout Lab's permanent, crawlable pages, generated from the data at build time:
//
//   /scout-lab/players/<name>-<id>   one per player with a regular season (900+ league minutes)
//   /scout-lab/similar/<name>-<id>   "players similar to …", for players with a regular season
//                                    since 2022/23, or four or more regular seasons
//   /scout-lab/teams/<name>-<id>     one per club
//
// Every number comes from the same data and the same engine as the app (loaded through
// Vite's SSR loader, so lab.js / engine.js / teams.js are the real modules). The text is
// written from the numbers, so each page says something only that player's page can.
// Returns page descriptions; scripts/scout-lab/prerender.mjs turns them into HTML.
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { createServer } from 'vite'

const SITE = 'https://triviverse.com'
const SINCE = '2022/23' // "similar to" pages: recent players, where the searches are
const LEGEND_SEASONS = 4 // …plus anyone with this many regular seasons
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url')
const POS_WORD = { DEF: 'defender', MID: 'midfielder', FWD: 'forward' }
const LEAGUE_ADJ = { PL: 'Premier League', LL: 'La Liga', SA: 'Serie A', BL: 'Bundesliga', L1: 'Ligue 1' }

export async function loadModules(root) {
  const server = await createServer({ root, configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } })
  try {
    const [lab, engine, teams, slug] = await Promise.all(['lab', 'engine', 'teams', 'slug'].map(m => server.ssrLoadModule(`/src/scoutlab/${m}.js`)))
    return { lab, engine, teams, slug }
  } finally { await server.close() }
}

const ordinal = n => { const r = Math.round(n), t = r % 100; return `${r}${t > 10 && t < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][r % 10] || 'th'}` }
const num = n => Number(n).toLocaleString('en-GB')
const list = xs => xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`
const sd = v => `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)} sd`
const level = v => v >= 1 ? 'far above' : v >= 0.4 ? 'above' : v > -0.4 ? 'close to' : v > -1 ? 'below' : 'far below'

export async function buildPages(root, { modules } = {}) {
  const { lab, engine, teams: T, slug } = modules ?? await loadModules(root)
  const read = f => JSON.parse(readFileSync(path.join(root, 'src/scoutlab/data', f), 'utf8'))
  const index = lab.buildIndex(read('index.json'))
  const { metrics, dims } = index
  const w = engine.metricWeights(metrics)
  const pool = index.players.filter(p => p.min >= index.refMinutes)
  const shards = {}
  for (const f of readdirSync(path.join(root, 'src/scoutlab/data/players'))) Object.assign(shards, read(`players/${f}`))
  const teams = T.buildTeams(read('teams/index.json'))
  const clubs = read('teams/clubs.json')
  const clubByName = new Map(clubs.map(c => [c.name, c]))

  const playerUrl = p => `/scout-lab/players/${slug.slugFor(p.name, p.pid)}`
  const similarUrl = p => `/scout-lab/similar/${slug.slugFor(p.name, p.pid)}`
  const teamUrl = c => `/scout-lab/teams/${slug.slugFor(c.name, c.id ?? c.tid)}`
  const clubLink = name => { const c = clubByName.get(name); return c ? `<a href="${teamUrl(c)}">${esc(name)}</a>` : esc(name) }
  const clubsLinks = club => club.split(' / ').map(clubLink).join(' / ')

  // Who gets which page.
  const people = []
  for (const [pid, rows] of index.byPlayer) {
    const regular = rows.filter(r => r.min >= index.refMinutes)
    if (!regular.length) continue
    const latest = regular.at(-1)
    people.push({ pid, name: latest.name, rows, regular, latest, similar: latest.season >= SINCE || regular.length >= LEGEND_SEASONS })
  }
  const hasSimilar = new Set(people.filter(p => p.similar).map(p => p.pid))

  // Closest players to a season, one entry per player (his closest season), from the full pool.
  const ranked = new Map() // one full ranking per season, shared by the lists that filter it
  const closest = (row, n = 10, filter = () => true) => {
    if (!ranked.has(row.id)) ranked.set(row.id, engine.neighbours(row, pool.filter(p => p.pid !== row.pid), { w, metrics }))
    const seen = new Set([row.pid]), out = []
    for (const x of ranked.get(row.id)) {
      if (seen.has(x.player.pid) || !filter(x.player)) continue
      seen.add(x.player.pid); out.push(x)
      if (out.length >= n) break
    }
    return out
  }
  const who = p => `${p.name} (${p.club}, ${p.season} ${LEAGUE_ADJ[p.league]})`

  const pages = []

  // ── player pages ───────────────────────────────────────────────────────────────────
  function playerPage(person) {
    const shard = shards[person.pid]
    const L = person.latest
    const S = shard?.seasons.find(s => s.key === L.skey)
    const pctOf = i => S?.pct?.[i] ?? null
    const ranked = metrics.map((m, i) => ({ m, i, pct: pctOf(i), v: S?.v?.[i] })).filter(x => x.pct != null && !x.m.invert && x.v != null)
    const strengths = ranked.slice().sort((a, b) => b.pct - a.pct).slice(0, 5)
    const quiet = ranked.slice().sort((a, b) => a.pct - b.pct).slice(0, 3)
    const ds = lab.dimScores(L.z, metrics, dims).map((v, i) => ({ d: dims[i], v })).filter(x => x.v != null).sort((a, b) => b.v - a.v)
    const near = closest(L, 6)
    const mins = person.rows.reduce((s, r) => s + r.min, 0), goals = person.rows.reduce((s, r) => s + r.goals, 0), assists = person.rows.reduce((s, r) => s + r.assists, 0)
    const first = person.rows[0], pos = POS_WORD[L.pos] ?? 'player'
    const pop = `${LEAGUE_ADJ[L.league]} ${L.season} regulars`
    const stat = x => `${x.m.label}: ${x.v.toFixed(x.m.dp)}${x.m.unit === '%' ? '%' : x.m.unit === 'per 90' ? ' per 90' : ''} (${ordinal(x.pct)} percentile)`

    const intro = `${L.name} is a ${pos} who played ${num(L.min)} league minutes for ${L.club} in ${L.season} ${LEAGUE_ADJ[L.league]}, scoring ${L.goals} and assisting ${L.assists}.`
      + (strengths.length ? ` Measured against ${pop}, his standout numbers were ${list(strengths.slice(0, 3).map(x => `${x.m.label.toLowerCase()} (${ordinal(x.pct)} percentile)`))}.` : '')
      + (person.rows.length > 1 ? ` Scout Lab has ${person.rows.length} league seasons for him since ${first.season}: ${num(mins)} minutes, ${goals} goals and ${assists} assists.` : '')

    let h = `<p>${esc(intro)}</p>`
    if (strengths.length) {
      h += `<h2>${esc(L.season)} ${esc(LEAGUE_ADJ[L.league])}: where he stood out</h2><ul>${strengths.map(x => `<li>${esc(stat(x))}</li>`).join('')}</ul>`
      h += `<p>Lowest percentiles: ${esc(list(quiet.map(x => `${x.m.label.toLowerCase()} (${ordinal(x.pct)})`)))}. Percentiles compare him with every ${esc(pop.replace(' regulars', ''))} player with 900+ minutes.</p>`
    }
    if (ds.length) {
      h += `<h2>Playing style</h2><p>Six style dimensions, each the average of its stats in standard deviations from the league average that season.</p><ul>`
        + ds.map(x => `<li>${esc(x.d.label)}: ${level(x.v)} average (${sd(x.v)}). ${esc(x.d.blurb)}.</li>`).join('') + '</ul>'
    }
    h += '<h2>Season by season</h2><table><thead><tr><th>Season</th><th>Club</th><th>League</th><th>Minutes</th><th>Apps</th><th>Goals</th><th>Assists</th></tr></thead><tbody>'
      + person.rows.map(r => `<tr><td>${esc(r.season)}</td><td>${clubsLinks(r.club)}</td><td>${esc(LEAGUE_ADJ[r.league])}</td><td>${num(r.min)}</td><td>${r.apps}</td><td>${r.goals}</td><td>${r.assists}</td></tr>`).join('') + '</tbody></table>'
    if (near.length) {
      h += `<h2>Most similar players to ${esc(L.name)} (${esc(L.season)})</h2><ol>`
        + near.map(x => `<li><a href="${playerUrl(x.player)}">${esc(x.player.name)}</a>, ${esc(x.player.club)}, ${esc(x.player.season)} ${esc(LEAGUE_ADJ[x.player.league])}: match score ${Math.round(x.score)}/100</li>`).join('') + '</ol>'
      if (hasSimilar.has(person.pid)) h += `<p><a href="${similarUrl(person)}">All players similar to ${esc(L.name)} →</a></p>`
    }
    h += methodNote(index)
    h += `<p><a href="/scout-lab/ask?q=${encodeURIComponent(`Give me a breakdown of ${L.name}`)}">Full statistical breakdown with charts</a> · <a href="/scout-lab/similar?player=${encodeURIComponent(L.id)}">Find similar players with your own weighting</a></p>`

    const top = strengths[0]
    const url = playerUrl(person)
    pages.push({
      kind: 'player', path: url, priority: L.season >= SINCE ? '0.7' : '0.5',
      title: `${L.name} stats ${L.season}: playing style, percentiles and similar players | Scout Lab`,
      description: `${L.name} (${L.club}, ${pos}) in ${L.season} ${LEAGUE_ADJ[L.league]}: ${num(L.min)} minutes, ${L.goals} goals, ${L.assists} assists${top ? `, ${ordinal(top.pct)} percentile for ${top.m.label.toLowerCase()}` : ''}. Every season since ${first.season}, style and closest statistical matches.`,
      h1: `${L.name}: stats and playing style`,
      body: h,
      og: `/og/sl.png?c=${b64({ k: 'p', n: L.name, c: L.club.split(' / ').at(-1), s: `${L.season} ${LEAGUE_ADJ[L.league]}`, p: pos, m: L.min, s3: strengths.slice(0, 3).map(x => [x.m.label, x.pct]) })}`,
      jsonLd: [
        { '@context': 'https://schema.org', '@type': 'ProfilePage', url: SITE + url, name: `${L.name}: stats and playing style`, dateModified: new Date().toISOString().slice(0, 10),
          isPartOf: { '@type': 'WebSite', name: 'Triviverse Scout Lab', url: `${SITE}/scout-lab` },
          mainEntity: { '@type': 'Person', name: L.name, ...(shard?.nat ? { nationality: shard.nat } : {}), affiliation: { '@type': 'SportsTeam', name: L.club.split(' / ').at(-1), sport: 'Association football' } } },
        crumbs([['Scout Lab', '/scout-lab'], ['Players', '/scout-lab/similar'], [L.name, url]]),
      ],
    })
  }

  // ── "players similar to" pages ─────────────────────────────────────────────────────
  function similarPage(person) {
    const L = person.latest
    const top = closest(L, 10)
    if (!top.length) return
    const shown = new Set(top.slice(0, 3).map(x => x.player.pid)) // the lists below dig past the top three
    const other = closest(L, 3, p => p.league !== L.league && !shown.has(p.pid))
    const young = closest(L, 3, p => p.age != null && p.age <= 23 && p.season >= '2024/25' && !shown.has(p.pid))
    const best = top[0]
    const rows = engine.breakdown(L, best.player, w, metrics).filter(r => !r.missing)
    const alike = rows.slice().sort((a, b) => Math.abs(a.gap) - Math.abs(b.gap)).slice(0, 3)
    const apart = rows.slice().sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap)).slice(0, 3)
    const label = r => metrics[r.i].label.toLowerCase()
    const sname = lab.surname(L.name), bname = lab.surname(best.player.name)
    const self = index.twin?.self
    const url = similarUrl(person)

    let h = `<p>${esc(`The players whose statistical profile is closest to ${L.name}'s ${L.season} ${LEAGUE_ADJ[L.league]} season (${L.club}), from ${num(pool.length)} player-seasons with 900+ minutes across Europe's top five leagues${index.seasons?.length ? '' : ''}. Each player appears once, with his closest season.`)}</p>`
    h += `<h2>The 10 closest matches</h2><ol>` + top.map(x => `<li><a href="${playerUrl(x.player)}">${esc(x.player.name)}</a>: ${esc(x.player.club)}, ${esc(x.player.season)} ${esc(LEAGUE_ADJ[x.player.league])}, age ${x.player.age ?? 'n/a'}. Match score <strong>${Math.round(x.score)}</strong>/100</li>`).join('') + '</ol>'
    h += `<h2>${esc(sname)} and ${esc(bname)}: what makes them alike</h2>`
      + `<p>${esc(`${best.player.name}'s ${best.player.season} season is the closest match, with a score of ${Math.round(best.score)}${self ? ` (for scale: the two halves of the same player's season score ${self} on average)` : ''}. They are most alike in ${list(alike.map(label))}.`)}</p>`
      + `<p>${esc(`The biggest differences: ${list(apart.map(r => `${label(r)} (${r.gap > 0 ? sname : bname} higher)`))}.`)}</p>`
    if (other.length) h += `<h2>Similar players in other leagues</h2><ul>` + other.map(x => `<li><a href="${playerUrl(x.player)}">${esc(x.player.name)}</a> (${esc(x.player.club)}, ${esc(x.player.season)} ${esc(LEAGUE_ADJ[x.player.league])}): ${Math.round(x.score)}/100</li>`).join('') + '</ul>'
    if (young.length) h += `<h2>Younger players with a similar profile</h2><ul>` + young.map(x => `<li><a href="${playerUrl(x.player)}">${esc(x.player.name)}</a>, ${x.player.age}, ${esc(x.player.club)} (${esc(x.player.season)}): ${Math.round(x.score)}/100</li>`).join('') + '</ul>'
    h += `<h2>How the match score works</h2><p>${esc(`Each player-season is described by ${metrics.length} per-90 and percentage stats, each converted to standard deviations from the average of that league and season, so a La Liga season is judged against La Liga. The score compares the two profiles stat by stat, weighted equally across six style dimensions: 100 means identical, around 0 means no more alike than two random players. It measures how players played, not how good they are.`)}</p>`
    h += methodNote(index)
    h += `<p><a href="${playerUrl(person)}">${esc(L.name)}'s profile and stats</a> · <a href="/scout-lab/similar?player=${encodeURIComponent(L.id)}">Change the weighting, league or age filter in the interactive tool</a> · <a href="/scout-lab/recruitment/replace?player=${encodeURIComponent(L.id)}">Find a replacement in a current squad</a></p>`

    pages.push({
      kind: 'similar', path: url, priority: L.season >= SINCE ? '0.8' : '0.6', weight: shards[person.pid]?.value ?? 0,
      title: `Players similar to ${L.name} (${L.season}): closest statistical matches | Scout Lab`,
      description: `The 10 players statistically closest to ${who(L)}. Closest: ${best.player.name} (${best.player.club}, ${best.player.season}), match score ${Math.round(best.score)}/100. Also similar players in other leagues and younger options.`,
      h1: `Players similar to ${L.name}`,
      body: h,
      og: `/og/sl.png?c=${b64({ k: 's', n: L.name, c: L.club.split(' / ').at(-1), s: L.season, m: top.slice(0, 3).map(x => [x.player.name, `${x.player.club.split(' / ').at(-1)} · ${x.player.season}`, Math.round(x.score)]) })}`,
      jsonLd: [
        { '@context': 'https://schema.org', '@type': 'WebPage', url: SITE + url, name: `Players similar to ${L.name}`, isPartOf: { '@type': 'WebSite', name: 'Triviverse Scout Lab', url: `${SITE}/scout-lab` },
          about: { '@type': 'Person', name: L.name },
          mainEntity: { '@type': 'ItemList', name: `Players most similar to ${L.name} (${L.season})`, numberOfItems: top.length,
            itemListElement: top.map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x.player.name, url: SITE + playerUrl(x.player) })) } },
        crumbs([['Scout Lab', '/scout-lab'], ['Similar players', '/scout-lab/similar'], [L.name, url]]),
      ],
    })
  }
  for (const person of people) {
    playerPage(person)
    if (person.similar) similarPage(person)
    ranked.delete(person.latest.id)
  }

  // ── club pages ─────────────────────────────────────────────────────────────────────
  for (const c of clubs) {
    const list_ = teams.byClub.get(c.id)
    if (!list_?.length) continue
    const R = list_.filter(r => !r.current).at(-1) || list_.at(-1)
    const ds = (R.dims || []).map((v, i) => ({ d: (teams.dimensions ?? teams.dims)[i], v })).filter(x => x.v != null && x.d).sort((a, b) => b.v - a.v)
    const twins = (R.nn || []).slice(0, 5).map(([i, s]) => ({ t: teams.rows[i], s })).filter(x => x.t)
    const squad = index.players.filter(p => p.skey === R.skey && p.club.split(' / ').includes(R.name) && p.min >= index.refMinutes).sort((a, b) => b.min - a.min).slice(0, 12)
    const url = teamUrl(c)
    let h = `<p>${esc(`${R.name} finished ${ordinal(R.pos)} of ${R.teams} in ${R.season} ${LEAGUE_ADJ[R.league]} with ${R.pts} points from ${R.p} matches (W${R.w} D${R.d} L${R.l}, goals ${R.gf}–${R.ga}).${ds.length ? ` Their style stood out most for ${ds[0].d.label.toLowerCase()} (${sd(ds[0].v)} against the league) and least for ${ds.at(-1).d.label.toLowerCase()} (${sd(ds.at(-1).v)}).` : ''}`)}</p>`
    if (ds.length) h += `<h2>Playing style, ${esc(R.season)}</h2><ul>` + ds.map(x => `<li>${esc(x.d.label)}: ${level(x.v)} the league average (${sd(x.v)}). ${esc(x.d.blurb)}.</li>`).join('') + '</ul>'
    h += '<h2>Every season in Scout Lab</h2><table><thead><tr><th>Season</th><th>League</th><th>Finish</th><th>Points</th><th>Goals</th></tr></thead><tbody>'
      + list_.map(r => `<tr><td>${esc(r.season)}</td><td>${esc(LEAGUE_ADJ[r.league])}</td><td>${r.current ? `${ordinal(r.pos)} so far` : ordinal(r.pos)}</td><td>${r.pts}</td><td>${r.gf}–${r.ga}</td></tr>`).join('') + '</tbody></table>'
    if (squad.length) h += `<h2>${esc(R.season)} regulars</h2><ul>` + squad.map(p => `<li><a href="${playerUrl(p)}">${esc(p.name)}</a> (${esc(POS_WORD[p.pos] ?? '')}, ${num(p.min)} minutes, ${p.goals} goals, ${p.assists} assists)</li>`).join('') + '</ul>'
    if (twins.length) h += `<h2>Teams with the most similar style</h2><ul>` + twins.map(x => { const cc = clubs.find(k => k.id === x.t.tid); return `<li>${cc ? `<a href="${teamUrl(cc)}">${esc(x.t.name)}</a>` : esc(x.t.name)} ${esc(x.t.season)} (${esc(LEAGUE_ADJ[x.t.league])}): ${x.s}/100</li>` }).join('') + '</ul>'
    h += methodNote(index, true)
    h += `<p><a href="/scout-lab/ask?q=${encodeURIComponent(`How do ${R.name} play?`)}">${esc(R.name)}'s style, explained with charts</a> · <a href="/scout-lab/teams">Every team's style on one map</a></p>`
    pages.push({
      kind: 'team', path: url, priority: '0.6',
      title: `${R.name} stats and playing style, ${R.season} | Scout Lab`,
      description: `${R.name} in ${R.season} ${LEAGUE_ADJ[R.league]}: ${ordinal(R.pos)}, ${R.pts} points, goals ${R.gf}–${R.ga}. Six style dimensions, every season since ${list_[0].season}, regular players and the teams that played most like them.`,
      h1: `${R.name}: stats and playing style`,
      body: h,
      og: null,
      jsonLd: [
        { '@context': 'https://schema.org', '@type': 'ProfilePage', url: SITE + url, name: `${R.name}: stats and playing style`, mainEntity: { '@type': 'SportsTeam', name: R.name, sport: 'Association football' }, isPartOf: { '@type': 'WebSite', name: 'Triviverse Scout Lab', url: `${SITE}/scout-lab` } },
        crumbs([['Scout Lab', '/scout-lab'], ['Teams', '/scout-lab/teams'], [R.name, url]]),
      ],
    })
  }
  return pages
}

function crumbs(items) {
  return { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + p })) }
}

function methodNote(index, team = false) {
  const seasons = index.seasons ?? []
  return `<h2>About the data</h2><p>${esc(`League match data for the Premier League (from 2014/15) and La Liga, Serie A, Bundesliga and Ligue 1 (from 2020/21), provided by TheStatsAPI. Analysis by Triviverse Scout Lab: ${team ? 'team style measures are scored against the other teams in the same league and season' : 'per-90 stats and percentiles for outfield players with 900+ league minutes, each against the same league and season'}. ${seasons.some(s => !s.complete) ? 'The current season is still in progress.' : ''}`.trim())}</p>`
}
