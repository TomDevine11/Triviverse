// Ask Scout Lab, AI test phase: the general query engine and the step that turns a model's
// structured reading into a plan. No model is called here: readings are written by hand, as
// the model would return them, so these tests pin down what the engine does with them.
import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { buildIndex, loadPlayer } from '../src/scoutlab/lab.js'
import { buildTeams, loadClub, loadTeamShots } from '../src/scoutlab/teams.js'
import { buildRecruit, loadSquad } from '../src/scoutlab/recruit.js'
import { buildCatalog } from '../src/scoutlab/ask/parse.js'
import { execute } from '../src/scoutlab/ask/intents.js'
import { describeQuery, validateQuery } from '../src/scoutlab/ask/query.js'
import { aiPrompt, aiSchema, planFromAi } from '../src/scoutlab/ask/ai.js'
import { percentileOf } from '../src/scoutlab/viz/scale.js'

const read = f => JSON.parse(readFileSync(new URL(f, import.meta.url)))
let raw, index, recruit, cat, ctx
beforeAll(() => {
  raw = read('../src/scoutlab/data/index.json')
  index = buildIndex(raw)
  const teams = buildTeams(read('../src/scoutlab/data/teams/index.json'))
  recruit = buildRecruit(index, read('../src/scoutlab/data/recruit/index.json'))
  cat = buildCatalog({ people: index.people, clubs: read('../src/scoutlab/data/teams/clubs.json'), seasons: index.seasons })
  ctx = { load: async () => ({ index, teams, recruit }), loaders: { player: loadPlayer, club: loadClub, squad: loadSquad, shots: loadTeamShots } }
})
const run = params => execute({ intent: 'players.query', params, assumptions: [] }, ctx)
const famOf = id => recruit.roles[recruit.byId.get(id)?.role]?.family
// Same definition as the engine: share below, ties counted half.
const pctAmong = (pool, k, r) => percentileOf(r.z[k], pool.map(x => x.z[k]).filter(v => v != null).sort((a, b) => a - b))

describe('the general query', () => {
  it('filters by role, league and season, then ranks by one stat’s exact value', async () => {
    const { report } = await run({ season: '2025/26', leagues: ['BL'], families: ['fb'], rank: { fields: ['dribbles'], dir: 'high' } })
    expect(report.headline).toMatch(/dribbles completed/i)
    const items = report.blocks.find(b => b.chart?.type === 'ranked').chart.items
    expect(items.length).toBe(15)
    for (const it of items) {
      const r = index.byId.get(it.id)
      expect(r.league).toBe('BL'); expect(r.season).toBe('2025/26'); expect(famOf(r.id)).toBe('fb')
    }
    for (let i = 1; i < items.length; i++) expect(items[i - 1].value).toBeGreaterThanOrEqual(items[i].value)
    expect(JSON.stringify(report)).not.toMatch(/NaN|undefined|Infinity|\[object Object\]/)
  })

  it('applies every stat condition, with percentiles among the player’s peers', async () => {
    const params = { season: '2025/26', leagues: ['SA'], group: 'MID', maxAge: 22, where: [{ field: 'key_passes', op: 'abovePct', value: 75 }, { field: 'dispossessed', op: 'belowPct', value: 30 }], rank: { fields: ['key_passes'] } }
    const { report } = await run(params)
    // Peers: the same season, league and position group, every age.
    const base = index.players.filter(r => r.season === '2025/26' && r.league === 'SA' && r.pos === 'MID' && r.min >= index.refMinutes)
    const kp = index.metrics.findIndex(m => m.key === 'key_passes'), dp = index.metrics.findIndex(m => m.key === 'dispossessed')
    const items = report.blocks.find(b => b.chart?.type === 'ranked').chart.items
    expect(items.length).toBeGreaterThan(0)
    for (const it of items) {
      const r = index.byId.get(it.id)
      expect(r.age).toBeLessThanOrEqual(22)
      if (it.sub.startsWith('Near fit')) continue
      expect(pctAmong(base, kp, r)).toBeGreaterThanOrEqual(75)
      // If nobody met both, the report says it relaxed the second condition.
      if (!/drops “dispossessed/.test(report.assumptions.join(' '))) expect(pctAmong(base, dp, r)).toBeLessThanOrEqual(30)
    }
    expect(report.blocks.find(b => b.kind === 'table').columns.map(c => c.key)).toEqual(['rank', 'name', 'key_passes', 'dispossessed'])
  })

  it('blends several stats by percentile, and handles exact thresholds on totals', async () => {
    const { report } = await run({ season: '2022/23', leagues: ['LL'], where: [{ field: 'goals_total', op: 'atLeast', value: 10 }], rank: { fields: ['key_passes', 'big_chances'] } })
    expect(report.headline).toMatch(/ranks first on key passes \+ big chances/i)
    for (const it of report.blocks.find(b => b.chart?.type === 'ranked').chart.items) {
      expect(index.byId.get(it.id).goals).toBeGreaterThanOrEqual(10)
      expect(it.value).toBeGreaterThan(0); expect(it.value).toBeLessThanOrEqual(100)
    }
  })

  it('“any season” searches every complete season', async () => {
    const { report } = await run({ season: 'any', rank: { fields: ['key_passes'] }, limit: 10 })
    const seasons = new Set(report.blocks.find(b => b.chart?.type === 'ranked').chart.items.map(it => index.byId.get(it.id).season))
    expect(seasons.size).toBeGreaterThan(1)
    expect(report.assumptions.join(' ')).toMatch(/more than once/)
  })

  it('when nobody meets every condition, shows the nearest fits and says what was relaxed', async () => {
    const { report } = await run({ season: '2025/26', leagues: ['PL'], group: 'DEF', where: [{ field: 'key_passes', op: 'abovePct', value: 80 }, { field: 'goals_total', op: 'atLeast', value: 25 }] })
    expect(report.blocks.find(b => b.kind === 'stats').items[1].label).toBe('Nearest fits')
    expect(report.assumptions[0]).toMatch(/drops “goals \(season total\) at least 25”/)
    expect(report.blocks.find(b => b.kind === 'table').columns.map(c => c.key)).toContain('goals_total')
    const out = await run({ season: '2025/26', leagues: ['PL'], group: 'DEF', where: [{ field: 'goals_total', op: 'atLeast', value: 40 }, { field: 'assists_total', op: 'atLeast', value: 40 }] })
    expect(out.unanswerable.reason).toMatch(/none of them had .* together/)
  })

  it('refuses unknown stats, roles and comparisons instead of guessing', () => {
    expect(validateQuery({ where: [{ field: 'pace', op: 'abovePct', value: 80 }] }, index)).toEqual(['unknown stat “pace”'])
    expect(validateQuery({ families: ['gk'] }, index)).toEqual(['unknown role “gk”'])
    expect(validateQuery({ where: [{ field: 'age', op: 'abovePct', value: 80 }] }, index)[0]).toMatch(/exact number/)
  })

  it('describes the plan in short labelled pieces', () => {
    const chips = Object.fromEntries(describeQuery({ season: '2024/25', leagues: ['SA'], families: ['wide'], maxAge: 21, where: [{ field: 'dribbles', op: 'abovePct', value: 90 }], rank: { fields: ['big_chances'] } }, index))
    expect(chips).toMatchObject({ Season: '2024/25', League: 'Serie A', Role: 'wingers', 'Age up to': '21', 'Dribbles completed': 'top 10%', 'Ranked by': 'big chances created' })
  })
})

describe('the AI reading → a plan', () => {
  it('resolves names against our own data and reuses the ready-made analyses', () => {
    const r = planFromAi({ mode: 'report', reading: 'Players most like Rodri.', intent: 'player.similar', players: ['Rodri'] }, 'who plays like rodri', cat, index)
    expect(r.plan.intent).toBe('player.similar')
    expect(index.byPlayer.get(r.plan.params.pid)[0].name).toBe('Rodri')
    const c = planFromAi({ mode: 'report', reading: 'Saka against Foden.', intent: 'player.compare', players: ['Bukayo Saka', 'Phil Foden'] }, 'saka or foden', cat, index)
    expect(c.plan.params.pids.map(pid => index.byPlayer.get(pid)[0].name)).toEqual(['Bukayo Saka', 'Phil Foden'])
    const t = planFromAi({ mode: 'report', reading: 'Who United should sign for midfield.', intent: 'recruit.sign', clubs: ['Manchester United'], position: 'midfielder' }, 'who should united sign', cat, index)
    expect(t.plan.params.families).toEqual(['cm', 'am'])
  })

  it('refuses honestly: unknown players, missing entities, unsupported questions', () => {
    expect(planFromAi({ mode: 'report', reading: '', intent: 'player.similar', players: ['Zinedine Zidane'] }, 'zidane', cat, index).unanswerable.reason).toMatch(/couldn’t find “Zinedine Zidane”/)
    expect(planFromAi({ mode: 'report', reading: '', intent: 'player.compare', players: ['Bukayo Saka'] }, 'saka', cat, index).unanswerable.reason).toMatch(/two players/)
    expect(planFromAi({ mode: 'unsupported', reading: '', reason: 'No injury data.' }, 'injuries', cat, index).unanswerable.reason).toBe('No injury data.')
    expect(planFromAi({ mode: 'report', reading: '', intent: 'players.query' }, 'x', cat, index).unanswerable).toBeTruthy()
  })

  it('a query reading becomes a runnable custom query, specific roles included', async () => {
    const r = planFromAi({ mode: 'query', reading: 'Bundesliga full-backs ranked by dribbles.', seasons: ['2025/26'], leagues: ['BL'], position: 'full-back', rank: { fields: ['dribbles'] } }, 'best dribbling full-backs bundesliga', cat, index)
    expect(r.plan).toMatchObject({ intent: 'players.query', params: { group: 'DEF', families: ['fb'], leagues: ['BL'] } })
    expect((await execute(r.plan, ctx)).report).toBeTruthy()
    const young = planFromAi({ mode: 'query', reading: '', flags: ['young'], rank: { fields: ['dribbles'] } }, 'young dribblers', cat, index)
    expect(young.plan.params.maxAge).toBe(23)
    expect(planFromAi({ mode: 'query', reading: '', rank: { fields: ['speed'] } }, 'fastest', cat, index).unanswerable).toBeTruthy()
  })

  it('the instructions and answer format list exactly the stats the engine knows', () => {
    const schema = aiSchema(raw.meta), prompt = aiPrompt(raw.meta)
    expect(schema.properties.metric.enum).toEqual(index.metrics.map(m => m.key))
    for (const m of index.metrics) expect(prompt).toContain(`- ${m.key}: ${m.label}`)
    expect(prompt).toMatch(/never state numbers/)
    expect(() => JSON.stringify(schema)).not.toThrow()
  })
})
