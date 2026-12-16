import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import * as E from '../src/scoutlab/engine.js'
import { LEARN } from '../src/scoutlab/learn.js'

const read = f => JSON.parse(readFileSync(new URL(f, import.meta.url)))
const data = read('../src/scoutlab/data/dataset.json')
const arch = read('../src/scoutlab/data/archetypes.json')
const fixtures = read('./fixtures/scoutlab-neighbours.json')
const { metrics, clip } = data
const players = data.players.map(p => ({ ...p, z: E.zVector(p.v, metrics, clip) }))
const byName = n => players.find(p => p.name === n)
const idx = k => metrics.findIndex(m => m.key === k)

describe('Scout Lab data', () => {
  it('has complete, plausible records', () => {
    expect(players.length).toBeGreaterThan(340)
    expect(new Set(players.map(p => p.id)).size).toBe(players.length)
    for (const p of players) {
      expect(p.v).toHaveLength(metrics.length)
      expect(p.tm, p.name).toBeTruthy()
      expect(p.min).toBeGreaterThanOrEqual(data.showMinutes)
      expect(p.min).toBeLessThanOrEqual(38 * 90)
      expect(p.age).toBeGreaterThan(15)
      p.v.forEach((v, i) => {
        if (v == null) return
        expect(Number.isFinite(v)).toBe(true)
        if (metrics[i].unit === '%') expect(v >= 0 && v <= 100, `${p.name} ${metrics[i].key}`).toBe(true)
      })
    }
  })

  it('keeps missing values missing, only where the sample is too small', () => {
    const gaps = new Set(players.flatMap(p => p.v.map((v, i) => v == null ? metrics[i].key : null)).filter(Boolean))
    expect([...gaps].every(k => ['xg_shot', 'aerial_pct', 'duel_pct', 'pass_pct', 'pass_len', 'fwd_pct'].includes(k))).toBe(true)
    expect(players.some(p => p.v[idx('xg_shot')] == null)).toBe(true)
  })

  it('agrees with known 2017/18 facts', () => {
    // Officially 30: one (v Stoke, April 2018) was awarded to Kane on appeal, and the event data predates that.
    expect(byName('Harry Kane').goals).toBe(29)
    expect(byName('Mohamed Salah').goals).toBe(32)
    expect(data.quality.matches).toBe(380)
    expect(data.quality.goalsWithin1).toBe(1)
  })
})

describe('explanations', () => {
  it('quote the numbers the pipeline actually produced', () => {
    expect(LEARN.self.short).toContain(`only ${data.twin.selfScore.cityblock}.`)
    expect(LEARN.standard.maths).toContain(`${data.refCount} outfield players`)
    expect(LEARN.neighbours.maths).toContain(`${metrics.length} standardised`)
    expect(LEARN.xg.short).toContain(data.quality.xg.shots.toLocaleString('en-GB'))
    expect(LEARN.xg.maths).toContain(data.quality.xg.auc.toFixed(2))
    expect(Math.round(data.quality.xg.calibration.at(-1)[0] * 100)).toBe(37)
    expect(Math.round(data.quality.xg.calibration.at(-1)[1] * 100)).toBe(37)
    expect(players.length).toBe(358)
  })
})

describe('nearest neighbours', () => {
  it('match scikit-learn NearestNeighbors exactly', () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(16)
    for (const f of fixtures) {
      const w = E.metricWeights(metrics, f.weights === 'creative' ? { creativity: 3, defending: 0.5 } : {})
      const q = players.find(p => p.id === f.query)
      const got = E.neighbours(q, players, { w, metrics, method: f.method }).slice(0, 10)
      expect(got.map(g => g.player.id), `${f.method} ${q.name}`).toEqual(f.ids)
      got.forEach((g, i) => expect(g.distance).toBeCloseTo(f.dist[i], 4))
    }
  })

  it('weights sum to 1 and give each dimension an equal say by default', () => {
    const w = E.metricWeights(metrics)
    expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(1)
    for (const d of data.dimensions) {
      expect(metrics.reduce((s, m, i) => s + (m.dim === d.key ? w[i] : 0), 0)).toBeCloseTo(1 / 6)
    }
  })

  it('changing the weights changes the answer', () => {
    const q = byName('Kevin De Bruyne')
    const top = e => E.neighbours(q, players, { w: E.metricWeights(metrics, e), metrics }).slice(0, 5).map(n => n.player.name)
    expect(top({})).not.toEqual(top({ defending: 3, creativity: 0 }))
  })

  it('a weight of zero removes that dimension from the distance', () => {
    const w = E.metricWeights(metrics, { shooting: 0 })
    const a = byName('Harry Kane')
    const b = { ...a, id: -1, z: a.z.map((z, i) => metrics[i].dim === 'shooting' ? -z : z) }
    expect(E.cityBlock(a.z, b.z, w)).toBe(0)
  })

  it('scores 100 for an identical profile and about 0 for a random pair', () => {
    const w = E.metricWeights(metrics), ref = players.filter(p => p.min >= data.refMinutes)
    const a = ref[0]
    expect(E.neighbours(a, [{ ...a, id: -1 }], { w, metrics })[0].score).toBe(100)
    let s = 0, n = 0
    for (const q of ref) for (const r of E.neighbours(q, ref, { w, metrics })) { s += r.score; n++ }
    expect(Math.abs(s / n)).toBeLessThan(1)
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
    const top = n => E.neighbours(byName(n), players, { w, metrics }).slice(0, 8).map(r => r.player.name)
    expect(top('Kevin De Bruyne')).toEqual(expect.arrayContaining(['Mesut Özil', 'Christian Eriksen', 'David Silva']))
    expect(top('Harry Kane')).toContain('Romelu Lukaku')
  })

  it('the breakdown adds up to the distance', () => {
    const w = E.metricWeights(metrics)
    const a = byName('Kevin De Bruyne'), b = byName('Mesut Özil')
    const rows = E.breakdown(a, b, w, metrics)
    expect(rows.reduce((s, r) => s + r.cost, 0)).toBeCloseTo(E.cityBlock(a.z, b.z, w), 6)
    expect(rows.reduce((s, r) => s + r.share, 0)).toBeCloseTo(1)
  })
})

describe('archetypes', () => {
  const rowOf = Object.fromEntries(players.map(p => [p.id, p.v]))
  for (const [key, pop] of Object.entries(arch.populations)) {
    const X = E.featureMatrix(pop.ids.map(id => rowOf[id]), pop, arch.weights, clip)
    it(`${key}: the browser's K-Means lands on scikit-learn's groups for every k`, () => {
      for (const s of Object.values(pop.solutions)) {
        const steps = E.kmeansSteps(X, s.init)
        expect(steps.at(-1).labels).toEqual(s.labels)
        expect(s.groups.reduce((n, g) => n + g.size, 0)).toBe(pop.ids.length)
        expect(new Set(s.groups.map(g => g.name)).size).toBe(s.groups.length)
      }
    })
    it(`${key}: the map coordinates match scikit-learn's PCA`, () => {
      X.slice(0, 20).forEach((x, i) => E.project(x, pop.pca).forEach((v, a) => expect(v).toBeCloseTo(pop.xy[i][a], 2)))
    })
  }
})
