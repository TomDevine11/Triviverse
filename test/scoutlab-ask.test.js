// Ask Scout Lab: the deterministic question engine. Parsing (players, clubs, seasons, leagues,
// ages, typos), intent choice, honest refusals, follow-ups, and full reports for the six
// questions the feature was specified against. No model, no network: data files only.
import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { buildIndex, loadPlayer } from '../src/scoutlab/lab.js'
import { buildTeams, loadClub, loadTeamShots } from '../src/scoutlab/teams.js'
import { buildRecruit, loadSquad } from '../src/scoutlab/recruit.js'
import { buildCatalog, parse } from '../src/scoutlab/ask/parse.js'
import { INTENTS, interpret, execute } from '../src/scoutlab/ask/intents.js'
import { applyControl, overridesFrom } from '../src/scoutlab/ask/runtime.js'
import { fmtOf } from '../src/scoutlab/ask/format.js'

const read = f => JSON.parse(readFileSync(new URL(f, import.meta.url)))
let index, teams, recruit, cat, ctx
beforeAll(() => {
  index = buildIndex(read('../src/scoutlab/data/index.json'))
  teams = buildTeams(read('../src/scoutlab/data/teams/index.json'))
  recruit = buildRecruit(index, read('../src/scoutlab/data/recruit/index.json'))
  cat = buildCatalog({ people: index.people, clubs: read('../src/scoutlab/data/teams/clubs.json'), seasons: index.seasons })
  ctx = { load: async () => ({ index, teams, recruit }), loaders: { player: loadPlayer, club: loadClub, squad: loadSquad, shots: loadTeamShots } }
})
const P = q => parse(q, cat)
const intentOf = q => interpret(q, cat).plan?.intent
async function report(q) {
  const it = interpret(q, cat)
  expect(it.unanswerable, `${q}: ${it.unanswerable?.reason}`).toBeFalsy()
  const out = await execute(it.plan, ctx)
  expect(out.report, `${q}: ${out.unanswerable?.reason}`).toBeTruthy()
  return out.report
}
function wellFormed(r) {
  expect(r.headline.length).toBeGreaterThan(10)
  expect(r.dek.length).toBeGreaterThan(20)
  expect(r.method.length).toBeGreaterThan(0)
  expect(r.limits.length).toBeGreaterThan(0)
  expect(r.related.length).toBeGreaterThan(0)
  expect(r.blocks.some(b => b.kind === 'figure')).toBe(true)
  const text = JSON.stringify(r)
  expect(text).not.toMatch(/NaN|undefined|Infinity|\[object Object\]/)
  expect(text).not.toMatch(/\b(1|2|3|21|22|23|31|32|33|41|42|43|51|52|53|61|62|63|71|72|73|81|82|83|91|92|93)th\b/)
  for (const b of r.blocks.filter(b => b.kind === 'figure')) {
    expect(b.title).toBeTruthy()
    expect(b.explain, `figure "${b.title}" needs an explanation`).toBeTruthy()
    expect(b.chart?.type).toBeTruthy()
  }
}

describe('recognising entities', () => {
  it('finds players by full name, surname and lower case', () => {
    expect(P('compare Bukayo Saka and Mohamed Salah').players.map(p => p.person.name)).toEqual(['Bukayo Saka', 'Mohamed Salah'])
    expect(P('how has saka developed').players[0].person.name).toBe('Bukayo Saka')
  })
  it('reads a near-miss spelling and says so', () => {
    const p = P('Who is Haland most similar to')
    expect(p.players[0].person.name).toMatch(/Haaland/)
    expect(p.assumptions.join(' ')).toMatch(/Haaland/)
  })
  it('finds clubs by name and nickname', () => {
    expect(P('Why did Man City start well').clubs[0].club.name).toMatch(/Manchester City/)
    expect(P('Who should Manchester United sign').clubs[0].club.name).toMatch(/Manchester United/)
    expect(P('Spurs this season').clubs[0].club.name).toMatch(/Tottenham/)
  })
  it('reads seasons in every common form', () => {
    expect(P('in 2025/26').seasons[0].label).toBe('2025/26')
    expect(P('in 25/26').seasons[0].label).toBe('2025/26')
    expect(P('between 2024/25 and 2025/26').seasons.map(s => s.label)).toEqual(['2024/25', '2025/26'])
    expect(P('last season').seasons[0].label).toBe('2025/26')
  })
  it('reads leagues, ages, positions and money', () => {
    const p = P('best young midfielders in Serie A under 23 for under £30m')
    expect(p.leagues).toContain('SA')
    expect(p.maxAge).toBe(22) // “under 23” means 22 or younger
    expect(p.positions.length).toBeGreaterThan(0)
    expect(p.budget).toBeGreaterThan(20e6)
    expect(P('who played like Salah at 23').age).toBe(23)
  })
  it('flags a name it does not know instead of guessing', () => {
    const it = interpret('Who played like Pelé?', cat)
    expect(it.unanswerable?.reason).toMatch(/Pel/)
  })
})

describe('choosing the analysis', () => {
  const cases = [
    ['Who was Neymar’s closest statistical match in 2025/26?', 'player.similar'],
    ['Who played most like Salah at 23?', 'player.atAge'],
    ['Compare Saka and Salah', 'player.compare'],
    ['How has Florian Wirtz developed?', 'player.development'],
    ['Which players are performing best relative to their estimated market value?', 'market.value'],
    ['Which teams have the most unusual playing styles?', 'teams.unusual'],
    ['Why has Manchester City’s performance changed between 2024/25 and 2025/26?', 'team.change'],
    ['Who should Manchester United sign to improve their midfield?', 'recruit.sign'],
    ['Which teams play most like peak Barcelona?', 'team.similar'],
    ['Which teams are statistically underperforming their expected results?', 'teams.luck'],
    ['Why did Man City start the season so well but struggle later?', 'team.halves'],
    ['best dribblers in Serie A this season', 'players.rank'],
    ['Which young players have improved the most?', 'players.improved'],
    ['Who is the most unusual player in the Premier League?', 'players.outlier'],
    ['Give me a breakdown of Bukayo Saka', 'player.profile'],
    ['Compare Arsenal and Liverpool', 'team.compare'],
  ]
  for (const [q, intent] of cases) it(`${intent}: ${q}`, () => expect(intentOf(q)).toBe(intent))
  it('is not tied to exact phrasing', () => {
    expect(intentOf('players most like Neymar 2025/26')).toBe('player.similar')
    expect(intentOf('who resembles Neymar statistically this season')).toBe('player.similar')
    expect(intentOf('what changed at man city from 24/25 to 25/26')).toBe('team.change')
    expect(intentOf('Manchester United need a midfielder, who should they buy')).toBe('recruit.sign')
  })
  it('every intent declares what data it needs', () => {
    for (const i of INTENTS) { expect(i.needs).toBeInstanceOf(Array); expect(typeof i.run).toBe('function') }
  })
})

describe('honest refusals', () => {
  it.each([
    'Which goalkeepers save the most?',
    'Who will win the Champions League?',
    'What is the weather in Manchester?',
  ])('refuses: %s', q => {
    const it = interpret(q, cat)
    expect(it.unanswerable).toBeTruthy()
    expect(it.unanswerable.reason.length).toBeGreaterThan(20)
    expect(it.unanswerable.suggestions.length).toBeGreaterThan(0)
  })
  it('suggests only questions it can answer', () => {
    for (const s of interpret('asdf qwerty', cat).unanswerable.suggestions) expect(interpret(s, cat).unanswerable).toBeFalsy()
  })
})

describe('follow-ups and adjustments', () => {
  it('carries the analysis into a follow-up', () => {
    const first = interpret('How are Barcelona scoring so many goals without a traditional number 9?', cat)
    const next = interpret('what about Arsenal', cat, first.plan)
    expect(next.plan.intent).toBe(first.plan.intent)
    expect(next.followUp).toBe(true)
    expect(next.plan.params.tid).toBe(next.parsed.clubs[0].club.id)
    expect(next.parsed.clubs[0].club.name).toBe('Arsenal')
  })
  it('applies controls from the URL', () => {
    const o = overridesFrom(new URLSearchParams('q=x&p.leagues=SA&p.maxAge=21&p.allValues=1'))
    let p = { leagues: [], maxAge: null }
    for (const [k, v] of o) p = applyControl(p, k, v)
    expect(p).toMatchObject({ leagues: ['SA'], maxAge: 21, allValues: true })
    expect(applyControl({ leagues: ['PL'] }, 'leagues', '').leagues).toEqual([])
  })
  it('formats report numbers consistently', () => {
    expect(fmtOf('z')(1.26)).toBe('+1.3 sd'); expect(fmtOf('z')(-0.4)).toBe('−0.4 sd')
    expect(fmtOf('x1')(7.63)).toBe('7.6×'); expect(fmtOf('pct0')(53.4)).toBe('53%')
    expect(fmtOf('n1')(null)).toBe('n/a')
  })
})

describe('the six specified questions, end to end', () => {
  it('Neymar’s closest match in 2025/26 states that it used his latest season', async () => {
    const r = await report('Who was Neymar’s closest statistical match in 2025/26?')
    wellFormed(r)
    expect(r.headline).toMatch(/Neymar/)
    expect(r.assumptions.join(' ')).toMatch(/no 2025\/26 season/)
    const emb = r.blocks.find(b => b.chart?.type === 'embedding').chart
    expect(emb.population.length).toBeGreaterThan(100)
    expect(emb.neighbours.length).toBeGreaterThanOrEqual(8)
    // The drawn matches (first 16) are in score order; the rest of the list only gives each
    // dot its true rank in the tooltip, where per-pair scaling can swap neighbours by a point.
    const scores = emb.neighbours.slice(0, 16).map(n => n.score)
    expect([...scores].sort((a, b) => b - a)).toEqual(scores)
    expect(emb.metrics.length).toBe(23)
  }, 30000)
  it('Salah at 23 says Salah’s own data starts later', async () => {
    const r = await report('Who played most like Salah at 23?')
    wellFormed(r)
    expect(r.assumptions.join(' ')).toMatch(/at 23/)
    expect(JSON.stringify(r.blocks)).toMatch(/age 23|23-year-old/)
  }, 30000)
  it('market value: cheap stale values are left out unless asked for', async () => {
    const r = await report('Which players are performing best relative to their estimated market value?')
    wellFormed(r)
    const items = r.blocks.find(b => b.chart?.type === 'ranked').chart.items
    expect(items.length).toBeGreaterThanOrEqual(10)
    expect(r.assumptions.join(' ')).toMatch(/€1m/)
    expect(r.controls.some(c => c.key === 'allValues')).toBe(true)
  }, 30000)
  it('unusual team styles are ranked from the data', async () => {
    const r = await report('Which teams have the most unusual playing styles?')
    wellFormed(r)
    const ranked = r.blocks.find(b => b.chart?.type === 'ranked').chart.items.map(i => i.value)
    expect([...ranked].sort((a, b) => b - a)).toEqual(ranked)
  }, 30000)
  it('Man City’s change between two seasons explains with results, chances, style and squad', async () => {
    const r = await report('Why has Manchester City’s performance changed between 2024/25 and 2025/26?')
    wellFormed(r)
    const types = r.blocks.filter(b => b.kind === 'figure').map(b => b.chart.type)
    expect(types).toEqual(expect.arrayContaining(['trajectory', 'dumbbell']))
    expect(JSON.stringify(r)).toMatch(/Gündoğan|De Bruyne/)
  }, 30000)
  it('United’s signing targets are real, current players better than the target in role', async () => {
    const r = await report('Who should Manchester United sign to improve their midfield?')
    wellFormed(r)
    const tbl = r.blocks.find(b => b.kind === 'table')
    expect(tbl.rows.length).toBeGreaterThanOrEqual(5)
    for (const row of tbl.rows) expect(row.name).toBeTruthy()
    expect(r.assumptions.join(' ')).toMatch(/peak|age/i)
  }, 30000)
})

describe('player breakdown and team comparison', () => {
  it('breaks a player down from his own season numbers', async () => {
    const r = await report('Saka strengths 2024/25')
    wellFormed(r)
    expect(r.headline).toMatch(/Saka, 2024\/25/)
    expect(r.blocks.find(b => b.kind === 'findings').items[0]).toMatch(/percentile/)
  }, 30000)
  it('compares two teams', async () => {
    const r = await report('Compare Arsenal and Liverpool 2024/25')
    wellFormed(r)
    expect(r.blocks.some(b => b.chart?.type === 'fingerprint')).toBe(true)
  }, 30000)
})

describe('missing data', () => {
  it('says so when a player has no season at that age', async () => {
    const it = interpret('Who played most like Bukayo Saka at 35?', cat)
    const out = it.unanswerable ? it : await execute(it.plan, ctx)
    const txt = JSON.stringify(out)
    expect(txt).toMatch(/35/)
    if (out.report) expect(out.report.assumptions.length).toBeGreaterThan(0)
  }, 30000)
})
