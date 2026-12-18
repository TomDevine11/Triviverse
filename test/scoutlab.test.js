import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import * as E from '../src/scoutlab/engine.js'
import { LEARN } from '../src/scoutlab/learn.js'
import { dimScores, shardOf } from '../src/scoutlab/lab.js'

const read = f => JSON.parse(readFileSync(new URL(f, import.meta.url)))
const index = read('../src/scoutlab/data/index.json')
const home = read('../src/scoutlab/data/home.json')
const fixtures = read('./fixtures/scoutlab-neighbours.json')
const { meta } = index
const metrics = meta.metrics.map((m, i) => ({ ...m, gap: meta.gap[i], invert: meta.invert.includes(m.key) }))
const players = index.rows.map(([id, name, club, league, season, pos, age, min, apps, goals, assists, z]) =>
  ({ id, pid: id.split(':')[0], skey: id.split(':')[1], name, club, league, season, pos, age, min, apps, goals, assists, z: z.map(v => v == null ? null : v / meta.qz) }))
const byId = new Map(players.map(p => [p.id, p]))
const shard = pid => read(`../src/scoutlab/data/players/${String(shardOf(pid)).padStart(3, '0')}.json`)[pid]
const latest = (name, min = meta.refMinutes) => players.filter(p => p.name === name && p.min >= min).at(-1)

describe('Scout Lab data', () => {
  it('has complete, plausible player-season records', () => {
    expect(players.length).toBeGreaterThan(12000)
    expect(byId.size).toBe(players.length)
    for (const p of players) {
      expect(p.z).toHaveLength(metrics.length)
      expect(['PL', 'LL', 'SA', 'BL', 'L1']).toContain(p.league)
      expect(['DEF', 'MID', 'FWD']).toContain(p.pos)
      expect(p.min).toBeGreaterThanOrEqual(meta.showMinutes)
      expect(p.min).toBeLessThanOrEqual(38 * 90)
      expect(p.skey.slice(0, 7)).toBe(p.season.replace('/', '-').replace(/^(\d{4})-(\d{2})$/, '$1-$2'))
      p.z.forEach(v => { if (v != null) expect(Math.abs(v)).toBeLessThanOrEqual(meta.clip + 1e-9) })
    }
  })

  it('covers the top five leagues honestly: Premier League from 2015/16, the rest from 2020/21', () => {
    const first = l => players.filter(p => p.league === l).map(p => p.season).sort()[0]
    expect(first('PL')).toBe('2015/16')
    for (const l of ['LL', 'SA', 'BL', 'L1']) expect(first(l)).toBe('2020/21')
    expect(home.coverage.seasons).toBe(40)
  })

  // Premier League 2014/15 has player stats for only 80 of its 380 matches: it takes no part in
  // player stats (normalisation, percentiles, rankings, types), and the coverage grid says so.
  it('leaves the partial 2014/15 Premier League out of every player calculation', () => {
    expect(players.some(p => p.skey === '2014-15-PL')).toBe(false)
    expect(meta.seasons.some(s => s.key === '2014-15-PL')).toBe(false)
    expect(readdirSync(new URL('../src/scoutlab/data/arch/', import.meta.url)).includes('2014-15-PL.json')).toBe(false)
    expect(home.coverage.partial).toEqual([{ comp: 'Premier League', season: '2014/15', fixtures: 380, usable: 80 }])
    expect(home.coverage.leagues.find(l => l.short === 'PL').partial).toEqual(['2014/15'])
    for (const p of [...home.echoes, ...home.unique, ...home.reinventions].flatMap(e => [e.a, e.b])) expect(p.season).not.toBe('2014/15')
  })

  // Counted by the pipeline from the archive: matches with player stats and appearances with
  // stats, not fixtures (13,750) or squad listings.
  it('counts usable matches and appearances on the homepage, not fixtures', () => {
    expect(home.coverage.matches).toBe(13445)
    expect(home.coverage.performances).toBe(404371)
    expect(home.coverage.fixtures).toBe(13750)
    expect(home.coverage.matches).toBeLessThan(home.coverage.fixtures)
  })

  it('keeps missing values missing, only for rates that need attempts', () => {
    const gaps = new Set(players.flatMap(p => p.z.map((v, i) => v == null ? metrics[i].key : null)).filter(Boolean))
    // Rates are blank below a minimum number of attempts (10 shots, 30 long balls, 40 duels…).
    expect([...gaps].sort()).toEqual(expect.arrayContaining([...gaps].filter(k => ['on_target', 'shot_dist', 'pass_pct', 'long_pct', 'duel_pct'].includes(k))))
    expect([...gaps].every(k => ['on_target', 'shot_dist', 'pass_pct', 'long_pct', 'duel_pct'].includes(k))).toBe(true)
  })

  it('agrees with known facts', () => {
    expect(players.find(p => p.name === 'Mohamed Salah' && p.season === '2017/18').goals).toBe(32)
    expect(players.find(p => p.name === 'Erling Haaland' && p.season === '2022/23').goals).toBe(36)
  })

  it('profile shards hold the same seasons as the index', () => {
    const p = latest('Bukayo Saka')
    const rec = shard(p.pid)
    expect(rec.name).toBe('Bukayo Saka')
    const s = rec.seasons.find(x => x.key === p.skey)
    expect(s.min).toBe(p.min)
    expect(s.v).toHaveLength(metrics.length)
    s.pct.forEach(v => { if (v != null) expect(v >= 0 && v <= 100).toBe(true) })
    for (const shot of s.shots ?? []) expect(shot[0] >= 0 && shot[0] <= 100 && shot[1] >= 0 && shot[1] <= 100).toBe(true)
  })

  it('home page findings point at real records', () => {
    for (const h of home.hero) {
      expect(byId.has(h.subject.id), h.subject.id).toBe(true)
      for (const m of h.matches) {
        expect(byId.has(m.id), m.id).toBe(true)
        expect(m.id.split(':')[0]).not.toBe(h.subject.id.split(':')[0])
      }
    }
  })
})

describe('explanations', () => {
  it('quote the numbers the pipeline actually produced', () => {
    expect(LEARN.self.short).toContain(`only ${meta.twin.self}.`)
    expect(LEARN.neighbours.maths).toContain(`${metrics.length} standardised`)
    expect(LEARN.pca.title).toContain(`${metrics.length} stats`)
  })
})

describe('nearest neighbours', () => {
  it('match a plain numpy search exactly', () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(3)
    const w = E.metricWeights(metrics)
    for (const f of fixtures) {
      const q = byId.get(f.query)
      const got = E.neighbours(q, players.filter(p => p.id !== q.id), { w, metrics }).slice(0, 10)
      expect(got.map(g => g.player.id), q.name).toEqual(f.ids)
      got.forEach((g, i) => expect(g.distance).toBeCloseTo(f.dist[i], 4))
    }
  })

  it('weights sum to 1 and give each dimension an equal say by default', () => {
    const w = E.metricWeights(metrics)
    expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(1)
    for (const d of meta.dimensions) {
      expect(metrics.reduce((s, m, i) => s + (m.dim === d.key ? w[i] : 0), 0)).toBeCloseTo(1 / meta.dimensions.length)
    }
  })

  it('changing the weights changes the answer', () => {
    const q = latest('Kevin De Bruyne')
    const top = e => E.neighbours(q, players, { w: E.metricWeights(metrics, e), metrics }).slice(0, 5).map(n => n.player.id)
    expect(top({})).not.toEqual(top({ defending: 3, creating: 0 }))
  })

  it('a weight of zero removes that dimension from the distance', () => {
    const w = E.metricWeights(metrics, { shooting: 0 })
    const a = latest('Erling Haaland')
    const b = { ...a, id: 'x', z: a.z.map((z, i) => metrics[i].dim === 'shooting' && z != null ? -z : z) }
    expect(E.cityBlock(a.z, b.z, w)).toBe(0)
  })

  it('scores 100 for an identical profile and about 0 for a random pair', () => {
    const w = E.metricWeights(metrics), ref = players.filter(p => p.min >= meta.refMinutes && p.season === '2024/25')
    const a = ref[0]
    expect(E.neighbours(a, [{ ...a, id: 'x' }], { w, metrics })[0].score).toBe(100)
    let s = 0, n = 0
    for (const q of ref.slice(0, 300)) for (const r of E.neighbours(q, ref, { w, metrics })) { s += r.score; n++ }
    expect(Math.abs(s / n)).toBeLessThan(5)
  })

  it('cosine ignores volume, city-block does not', () => {
    const a = [1, -1, 0.5], b = [2, -2, 1], w = [1 / 3, 1 / 3, 1 / 3]
    expect(E.cosine(a, b, w)).toBeCloseTo(1)
    expect(E.cityBlock(a, b, w)).toBeGreaterThan(0.8)
  })

  it('skips missing metrics instead of counting them as zero', () => {
    expect(E.cityBlock([1, null], [1, 5], [0.5, 0.5])).toBe(0)
  })

  it('makes football sense', () => {
    const w = E.metricWeights(metrics)
    const top = (n, k = 10) => { const q = latest(n); return E.neighbours(q, players.filter(p => p.pid !== q.pid && p.min >= meta.refMinutes), { w, metrics }).slice(0, k) }
    expect(top('Virgil van Dijk').every(r => r.player.pos === 'DEF')).toBe(true)
    expect(top('Erling Haaland').every(r => r.player.pos === 'FWD')).toBe(true)
  })

  it('the breakdown adds up to the distance', () => {
    const w = E.metricWeights(metrics)
    const a = latest('Kevin De Bruyne'), b = latest('Martin Ødegaard')
    const rows = E.breakdown(a, b, w, metrics)
    expect(rows.reduce((s, r) => s + r.cost, 0)).toBeCloseTo(E.cityBlock(a.z, b.z, w), 6)
    expect(rows.reduce((s, r) => s + r.share, 0)).toBeCloseTo(1)
  })

  it('dimension scores turn "bad" stats round', () => {
    const z = metrics.map(m => (m.dim === 'defending' ? (m.invert ? -1 : 1) : 0))
    const d = dimScores(z, metrics, meta.dimensions)
    expect(d[meta.dimensions.findIndex(x => x.key === 'defending')]).toBeCloseTo(1)
  })
})

describe('player types', () => {
  const files = readdirSync(new URL('../src/scoutlab/data/arch/', import.meta.url))
  it('has one model per league-season', () => expect(files).toHaveLength(40))
  for (const f of ['2025-26-PL.json', '2024-25-LL.json']) {
    const arch = read(`../src/scoutlab/data/arch/${f}`)
    for (const [key, pop] of Object.entries(arch.populations)) {
      const X = E.featureMatrix(pop.v, pop, meta.weights, meta.clip)
      it(`${f} ${key}: the browser's K-Means lands on scikit-learn's groups for every k`, () => {
        expect(pop.ids.every(id => byId.has(id))).toBe(true)
        for (const s of Object.values(pop.solutions)) {
          const steps = E.kmeansSteps(X, s.init)
          expect(steps.at(-1).labels).toEqual(s.labels)
          expect(s.groups.reduce((n, g) => n + g.size, 0)).toBe(pop.ids.length)
          expect(new Set(s.groups.map(g => g.name)).size).toBe(s.groups.length)
        }
      })
      it(`${f} ${key}: the map coordinates match scikit-learn's PCA`, () => {
        X.slice(0, 20).forEach((x, i) => E.project(x, pop.pca).forEach((v, a) => expect(v).toBeCloseTo(pop.xy[i][a], 2)))
      })
    }
  }
})
