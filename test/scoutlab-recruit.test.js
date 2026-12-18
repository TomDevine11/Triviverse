// Recruitment Lab: the crosswalk, the unified dataset, roles, and the browser's scoring against
// the pipeline's reference answers (scripts/scout-lab/build_recruit.py, crosswalk.py).
import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { loadRecruit, perfIn, pctGood, replacements, statsRow, marketPredict, youngerVersions, historicalEchoes, shortlist } from '../src/scoutlab/recruit.js'
import { loadTeams } from '../src/scoutlab/teams.js'

const read = f => JSON.parse(readFileSync(new URL(f, import.meta.url)))
const R = read('../src/scoutlab/data/recruit/index.json')
const I = read('../src/scoutlab/data/index.json')
const CW = read('../data/scout-lab/crosswalk.json')
const F = read('./fixtures/scoutlab-recruit.json')
let data, teams
beforeAll(async () => { [data, teams] = await Promise.all([loadRecruit(), loadTeams()]) })

describe('identity crosswalk', () => {
  const a = CW.meta.audit
  it('matches most players, and every match it is sure of agrees on date of birth', () => {
    expect(a.byConfidence.high / a.players).toBeGreaterThan(0.9)
    expect(a.dobCheck.checked).toBeGreaterThan(1500)
    expect(a.dobCheck.agree).toBe(a.dobCheck.checked)
    expect(a.currentSquads.high / a.currentSquadPlayers).toBeGreaterThan(0.85)
  })
  it('never links an ambiguous or unmatched player, and never links two players to one Transfermarkt id', () => {
    const seen = new Map()
    for (const [pid, [tm, conf]] of Object.entries(CW.players)) {
      if (conf === 'a' || conf === 'u') expect(tm).toBeNull()
      else { expect(tm).toBeTruthy(); expect(seen.has(tm), `${tm} twice`).toBe(false); seen.set(tm, pid) }
    }
  })
  it('carries the identity and its confidence into the dataset', () => {
    for (const [pid, v] of Object.entries(R.players).slice(0, 2000)) {
      const c = CW.players[pid]
      expect(v[7]).toBe(c ? c[0] : null)
      expect(v[8]).toBe(c ? c[1] : 'u')
    }
  })
})

describe('unified dataset', () => {
  it('has one recruitment row per player-season, in the same order', () => {
    expect(R.rows).toHaveLength(I.rows.length)
    expect(data.rows[123].id).toBe(I.rows[123][0])
  })
  it('keeps estimated market value, actual fees and contract dates apart, and missing values missing', () => {
    const vals = Object.values(R.players)
    expect(vals.filter(v => v[4]).length).toBe(R.meta.coverage.current)
    expect(vals.every(v => v[2] == null || v[2] > 0)).toBe(true) // no zero standing in for a missing value
    expect(R.meta.coverage.currentWithValue).toBeLessThan(R.meta.coverage.current)
    expect(R.meta.coverage.currentWithContract).toBeLessThan(R.meta.coverage.current)
    for (const f of readdirSync(new URL('../src/scoutlab/data/recruit/tm/', import.meta.url)).slice(0, 8)) {
      for (const p of Object.values(read(`../src/scoutlab/data/recruit/tm/${f}`))) for (const t of p.transfers) {
        expect(['paid', 'loanfee', 'free', 'loan', 'loanend', 'unknown', 'none']).toContain(t[5])
        if (t[5] !== 'paid' && t[5] !== 'loanfee' && t[5] !== 'free') expect(t[6]).toBeNull() // no fee invented
      }
    }
    const text = readFileSync(new URL('../src/scoutlab/data/recruit/index.json', import.meta.url), 'utf8')
    expect(text).not.toMatch(/NaN|Infinity/)
  })
})

describe('roles', () => {
  it('gives a role only from the player’s own position group, with a confidence', () => {
    for (const [i, r] of R.rows.entries()) {
      if (r[0] == null) continue
      const pos = I.rows[i][5]
      expect(R.meta.roles[r[0]].groups).toContain(pos)
      if (r[1] != null) { expect(R.meta.roles[r[1]].groups).toContain(pos); expect(r[1]).not.toBe(r[0]) }
      r[3].forEach((f, k) => { if (!R.meta.roles[k].groups.includes(pos)) expect(f).toBeNull() })
      expect(R.meta.conf[r[2]]).toBeDefined()
    }
  })
  it('names well-known players’ roles the way the pipeline does, and sensibly', () => {
    for (const [id, [role, role2]] of Object.entries(F.roles)) {
      const r = data.byId.get(id)
      expect(data.roles[r.role]?.key ?? null).toBe(role)
      expect(r.role2 == null ? null : data.roles[r.role2].key).toBe(role2)
    }
    const latest = name => data.rows.filter(r => r.name === name && r.min >= 900 && r.season < '2026').at(-1)
    expect(data.roles[latest('Rodri').role].key).toBe('dm_play')
    expect(data.roles[latest('Erling Haaland').role].key).toBe('poacher')
    expect(data.roles[latest('Trent Alexander-Arnold').role].key).toBe('fb_att')
  })
  it('measures performance in a role exactly as the pipeline does', () => {
    for (const [id, want] of Object.entries(F.perf)) {
      const r = data.byId.get(id)
      for (const role of data.roles) {
        const got = perfIn(data, role, r)
        if (want[role.key] == null) expect(got).toBeNull()
        else expect(got).toBeCloseTo(want[role.key], 9)
      }
    }
  })
  it('counts ties as half and turns round the stats where less is better', () => {
    const h = Array(121).fill(0); h[60] = 2; h[70] = 2
    expect(pctGood(h, 0, false, 60)).toBe(25)
    expect(pctGood(h, 0, true, 60)).toBe(75)
    expect(pctGood(h, null, false, 60)).toBeNull()
  })
})

describe('Replacement Finder', () => {
  it('ranks the same candidates with the same scores as the pipeline', () => {
    for (const f of F.replace) {
      const p = f.params
      const target = data.byId.get(p.target)
      const { list } = replacements(data, teams, target, { budget: p.budget ?? null, ageMin: p.age?.[0] ?? null, ageMax: p.age?.[1] ?? null,
        stage: p.stage ?? 'peak', leagues: p.leagues ?? null, minMinutes: p.min_min ?? 900, dest: p.dest ?? null, weights: p.wts ?? undefined })
      expect(list.length).toBe(f.n)
      f.top.forEach((want, k) => {
        const got = list[k]
        expect(got.id).toBe(want.id)
        for (const c of ['overall', 'role', 'perf', 'age', 'value', 'context']) {
          if (want[c] == null) expect(got[c]).toBeNull()
          else expect(Math.abs(got[c] - want[c])).toBeLessThan(1e-5)
        }
      })
    }
  })
  it('respects the budget, age, league and contract filters, and never treats a missing value as cheap', () => {
    const target = data.rows.filter(r => r.name === 'Rodri' && r.min >= 900).at(-1)
    const { list, noValue } = replacements(data, teams, target, { budget: 30e6, ageMin: 21, ageMax: 25, leagues: ['LL', 'SA'], contractBy: '2028-06-30' })
    expect(list.length).toBeGreaterThan(0)
    for (const c of list) {
      expect(c.info.value).toBeLessThanOrEqual(30e6)
      expect(c.info.ageNow).toBeGreaterThanOrEqual(21); expect(c.info.ageNow).toBeLessThanOrEqual(25)
      expect(['LL', 'SA']).toContain(c.league)
      expect(c.info.contract <= '2028-06-30').toBe(true)
      expect(+c.row.season.slice(0, 4)).toBeGreaterThanOrEqual(2025) // judged on recent football only
    }
    expect(noValue).toBeGreaterThanOrEqual(0)
    const open = replacements(data, teams, target, {}).list
    for (const c of open) if (c.info.value == null) expect(c.value).toBeNull() // no value: the component is missing, not zero
  })
  it('lets the user’s weights change the order', () => {
    const target = data.rows.filter(r => r.name === 'Bukayo Saka' && r.min >= 900).at(-1)
    const a = replacements(data, teams, target, { weights: { role: 1, perf: 0, age: 0, value: 0, context: 0 } }).list.slice(0, 5).map(c => c.id)
    const b = replacements(data, teams, target, { weights: { role: 0, perf: 1, age: 0, value: 0, context: 0 } }).list.slice(0, 5).map(c => c.id)
    expect(a).not.toEqual(b)
  })
})

describe('Find the younger version', () => {
  it('compares players at the same age, and history only with earlier players at that age', () => {
    const star = data.rows.find(r => r.name === 'Kevin De Bruyne' && r.min >= 900)
    const young = youngerVersions(data, star)
    expect(young.length).toBeGreaterThan(0)
    for (const y of young) expect(Math.abs(y.row.age - star.age)).toBeLessThanOrEqual(1)
    const echoes = historicalEchoes(data, star)
    for (const e of echoes) {
      expect(e.row.age).toBe(star.age)
      expect(+e.row.season.slice(0, 4)).toBeLessThanOrEqual(data.currentStart - 2)
      for (const l of e.later) expect(l.season > e.row.season).toBe(true)
    }
  })
})

describe('Market model', () => {
  it('publishes a cross-validated fit and predictions the browser can reproduce', () => {
    const m = R.meta.model
    expect(m.r2cv).toBeGreaterThan(0.5)
    expect(m.n).toBe(R.market.length)
    for (const f of F.market) expect(Number.isFinite(marketPredict(m, f.x))).toBe(true)
    // the in-sample refit is the published coefficients; cross-validated predictions differ but stay close on average
    const resid = R.market.map(r => r[2])
    expect(Math.abs(resid.reduce((a, b) => a + b, 0) / resid.length)).toBeLessThan(0.1)
  })
})

describe('Squad audit', () => {
  it('tags every finding with its kind and the numbers behind it', () => {
    const files = readdirSync(new URL('../src/scoutlab/data/recruit/squads/', import.meta.url))
    expect(files.length).toBe(96)
    for (const f of files) {
      const s = read(`../src/scoutlab/data/recruit/squads/${f}`)
      for (const x of s.findings) {
        expect(['depth', 'individual', 'dropoff', 'reliance', 'departed', 'style']).toContain(x.type)
        if (x.type === 'individual') expect(x.perf).toBeLessThanOrEqual(30) // rounded to 1 dp
        if (x.type === 'dropoff') expect(x.gap).toBeGreaterThanOrEqual(25)
        if (x.type === 'reliance') expect(x.share).toBeGreaterThanOrEqual(0.3)
        if (x.type === 'style') { expect(x.dimScore).toBeGreaterThanOrEqual(0.75); expect(x.pct).toBeLessThanOrEqual(30) } // rounded to 1 dp
      }
    }
  })
})

describe('shortlist', () => {
  it('adds, notes and removes', () => {
    shortlist.clear()
    shortlist.add('a:1', 'Replacement for X', 'replace')
    shortlist.add('a:1', 'twice')
    expect(shortlist.get()).toHaveLength(1)
    shortlist.note('a:1', 'watch in January')
    expect(shortlist.get()[0].note).toBe('watch in January')
    shortlist.remove('a:1')
    expect(shortlist.get()).toHaveLength(0)
  })
})
