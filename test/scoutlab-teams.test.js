// Team Lab: the generated data (scripts/scout-lab/build_teams.py) and the browser engine that
// compares team-seasons. Runs on the committed files, so it needs no archive.
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import * as E from '../src/scoutlab/engine.js'
import { teamDims } from '../src/scoutlab/teams.js'

const read = f => JSON.parse(readFileSync(new URL(f, import.meta.url)))
const index = read('../src/scoutlab/data/teams/index.json')
const fixtures = read('./fixtures/scoutlab-teams.json')
const { meta, rows, questions } = index
const metrics = meta.metrics
const level = meta.quality.map(q => ({ ...q, dim: 'level' }))
const W = metrics.map(m => m.weight), WS = meta.weightsStrength
const z = r => r.z.map(v => v == null ? null : v / meta.qz)
const zs = r => [...z(r), ...r.q.map(v => v == null ? null : v / meta.qz)]
const byId = new Map(rows.map(r => [r.id, r]))
const club = tid => read(`../src/scoutlab/data/teams/${tid}.json`)
const V = meta.validation

describe('Team Lab data', () => {
  it('has every top-five team-season from the league tables', () => {
    const count = l => rows.filter(r => r.league === l).length
    // 13 Premier League seasons x 20; six full seasons plus the current one elsewhere.
    expect(count('PL')).toBe(260)
    expect(count('LL')).toBe(140)
    expect(count('SA')).toBe(140)
    expect(count('BL')).toBe(126)
    expect(count('L1')).toBe(3 * 20 + 4 * 18)
    expect(rows).toHaveLength(798)
    expect(meta.counts.teamSeasons).toBe(798)
    expect(byId.size).toBe(rows.length)
    for (const s of meta.seasons) expect(s.teams).toBe(rows.filter(r => r.id.endsWith(`:${s.key}`)).length)
  })

  it('keeps Premier League 2014/15 for its valid team data but off the map and out of player-derived figures', () => {
    const pl15 = rows.filter(r => r.id.endsWith('2014-15-PL'))
    expect(pl15).toHaveLength(20)
    expect(V.partialPlayers).toEqual(['2014-15-PL'])
    for (const r of pl15) {
      expect(r.xy).toBeNull()
      expect(r.nn).toEqual([])
      expect(r.z[metrics.findIndex(m => m.key === 'possession')]).not.toBeNull() // possession is complete
      for (const k of ['long_share', 'cross_share']) expect(r.z[metrics.findIndex(m => m.key === k)]).toBeNull() // from player sums
      expect(r.p).toBe(38)
    }
    const s = club(pl15[0].tid).seasons.find(x => x.key === '2014-15-PL')
    expect(s.squad).toBeNull()
    expect(s.series).toHaveLength(38)
    expect(readdirSync(new URL('../src/scoutlab/data/teams/shots/', import.meta.url))).not.toContain('2014-15-PL.json')
  })

  it('keeps missing values missing: never zero, never NaN', () => {
    const text = readFileSync(new URL('../src/scoutlab/data/teams/index.json', import.meta.url), 'utf8')
    expect(text).not.toMatch(/NaN|Infinity/)
    const gaps = metrics.map((m, i) => rows.filter(r => r.z[i] == null).length)
    // Big chances are missing where the provider skipped them (e.g. 2015/16 and most of 2017/18).
    expect(gaps[metrics.findIndex(m => m.key === 'big_chances')]).toBeGreaterThanOrEqual(60)
    for (const r of rows) {
      r.z.forEach(v => { if (v != null) expect(Math.abs(v / meta.qz)).toBeLessThanOrEqual(meta.clip) })
      if (r.start < meta.xgFrom) { expect(r.luck.xg).toBeUndefined(); expect(r.xgd).toBeNull() }
    }
    // A dimension with no measured stat is missing, not average.
    const r = rows.find(x => x.id.endsWith('2014-15-PL'))
    expect(r.dims.filter(d => d == null).length).toBeGreaterThan(0)
  })

  it('reproduces the official league tables from the match results', () => {
    expect(V.tablesChecked).toBeGreaterThan(690)
    expect(V.tablesAgree).toBe(V.tablesChecked)
    // Known exceptions, each explained: fixtures absent from the source, and a result awarded later.
    expect(V.missingMatches.map(x => x[0]).sort()).toEqual(['3039:2020-21-PL', '37804:2021-22-BL', '8091:2020-21-PL', '98181:2021-22-BL'])
    expect(V.awarded).toEqual(['37885:2024-25-BL', '98181:2024-25-BL'])
    expect(Object.fromEntries(V.deductions)['37201:2022-23-SA']).toBe(10) // Juventus
    // In the files: every completed, complete season's results add up to the table.
    for (const r of rows.filter(x => !x.current && x.pData === x.p && !x.awarded)) {
      const s = club(r.tid).seasons.find(x => x.key === r.id.split(':')[1])
      const res = s.series.map(m => Math.sign(m[3] - m[4]))
      expect([res.filter(x => x > 0).length, res.filter(x => x === 0).length, res.filter(x => x < 0).length]).toEqual([r.w, r.d, r.l])
      expect(s.series.reduce((a, m) => a + m[3], 0)).toBe(r.gf)
      expect(3 * r.w + r.d - r.ded).toBe(r.pts)
    }
  })

  it('ranks teams by results the way the official table does, wherever there is no points tie', () => {
    // A team's position after its own last match isn't final when others play later, so rebuild
    // each final table from every team's results. Points ties are skipped: La Liga and Serie A
    // break them on head-to-head, which a table from results alone doesn't model.
    let checked = 0
    for (const s of meta.seasons.filter(x => !x.current)) {
      const teams = rows.filter(r => r.id.endsWith(`:${s.key}`))
      if (teams.some(r => r.ded || r.awarded || r.pData !== r.p)) continue
      const table = teams.map(r => {
        const m = club(r.tid).seasons.find(x => x.key === s.key).series
        const gf = m.reduce((a, x) => a + x[3], 0), ga = m.reduce((a, x) => a + x[4], 0)
        return { r, pts: m.reduce((a, x) => a + (x[3] > x[4] ? 3 : x[3] === x[4] ? 1 : 0), 0), gd: gf - ga, gf }
      }).sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf)
      table.forEach((t, i) => {
        if (table.some(o => o !== t && o.pts === t.pts)) return
        expect(i + 1, t.r.id).toBe(t.r.pos); checked++
      })
    }
    expect(checked).toBeGreaterThan(400)
  })

  it('splits goals by half exactly as the half-time scores do', () => {
    expect(V.halvesChecked).toBeGreaterThan(8000)
    expect(V.halvesAgree).toBe(V.halvesChecked)
    for (const r of rows.filter(x => x.halves.goals)) {
      const [f1, f2, a1, a2] = r.halves.goals
      if (r.halves.goalsN === r.pData && !r.awarded) { expect(f1 + f2).toBe(r.gf); expect(a1 + a2).toBe(r.ga) }
    }
    expect(rows.filter(r => r.league === 'PL' && r.halves.src).every(r => r.halves.src === 'ht')).toBe(true)
  })

  it('leaves shootout kicks and own goals out of the shot maps', () => {
    expect(V.shootoutsInSource).toBeGreaterThan(0) // they exist in the archive…
    for (const f of readdirSync(new URL('../src/scoutlab/data/teams/shots/', import.meta.url))) {
      const d = read(`../src/scoutlab/data/teams/shots/${f}`)
      for (const list of Object.values(d.shots)) for (const s of list) {
        expect(s[3]).toMatch(/^[gsmbp][RLHO][AOFCKSTP]$/) // …but no shot here has the shootout code or none
        expect(s[5]).toBeGreaterThanOrEqual(0)
        if (!f.startsWith('2022') && !f.startsWith('2023') && !f.startsWith('2024') && !f.startsWith('2025') && !f.startsWith('2026')) expect(s[2]).toBeNull()
      }
    }
  })
})

describe('Team Lab engine', () => {
  const mapped = rows.filter(r => r.xy)
  it('finds the same closest team-seasons as numpy, in both modes', () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(4)
    for (const f of fixtures) {
      const q = byId.get(f.query)
      for (const [mode, w, M, vec, want] of [['style', W, metrics, z, f.style], ['strength', WS, [...metrics, ...level], zs, f.strength]]) {
        const pool = mapped.filter(r => r.tid !== q.tid).map(r => ({ id: r.id, z: vec(r) }))
        const got = E.neighbours({ id: q.id, z: vec(q) }, pool, { w, metrics: M }).slice(0, want.length)
        expect(got.map(g => g.player.id), `${f.query} ${mode}`).toEqual(want.map(x => x[0]))
        got.forEach((g, i) => expect(Math.abs(g.distance - want[i][1])).toBeLessThan(1e-5)) // fixture and weights rounded to 6 dp
      }
      // The index stores the same list, with scores the browser reproduces to within rounding.
      const pool = mapped.filter(r => r.tid !== q.tid).map(r => ({ id: r.id, z: z(r) }))
      const got = E.neighbours({ id: q.id, z: z(q) }, pool, { w: W, metrics })
      q.nn.forEach(([j, s], i) => { expect(rows[j].id).toBe(got[i].player.id); expect(Math.abs(got[i].score - s)).toBeLessThanOrEqual(1) })
    }
  })

  it('handles incomplete metrics: a gap drops out of the distance instead of counting as zero', () => {
    const a = rows.find(r => r.id === '3039:2017-18-PL'), b = rows.find(r => r.id.startsWith('3039:2023-24'))
    const za = z(a), zb = z(b)
    expect(za.some(v => v == null)).toBe(true)
    const d = E.cityBlock(za, zb, W)
    const ok = za.map((v, i) => v != null && zb[i] != null)
    const manual = za.reduce((s, v, i) => s + (ok[i] ? W[i] * Math.abs(v - zb[i]) : 0), 0) / W.reduce((s, w, i) => s + (ok[i] ? w : 0), 0)
    expect(d).toBeCloseTo(manual, 12)
    const rowsB = E.breakdown({ z: za }, { z: zb }, W, metrics)
    expect(rowsB.filter(r => r.missing).every(r => r.cost === 0)).toBe(true)
    expect(rowsB.reduce((s, r) => s + r.share, 0)).toBeCloseTo(1, 9)
  })

  it('gives dimension scores the browser can recompute, and a map position from the published PCA', () => {
    const { center, loadings } = meta.pca
    for (const r of mapped.slice(0, 200)) {
      const d = teamDims(z(r), metrics.map(m => ({ ...m })), meta.dims)
      d.forEach((v, i) => expect(v).toBeCloseTo(r.dims[i], 2))
      const xy = E.project(r.dims, { center, loadings })
      expect(xy[0]).toBeCloseTo(r.xy[0], 2); expect(xy[1]).toBeCloseTo(r.xy[1], 2)
    }
    expect(meta.pca.variance[0]).toBeGreaterThan(meta.pca.variance[1])
    expect(meta.pca.axes[0].hi).not.toBe('')
  })

  it('answers the discovery questions from the data, with completed seasons only', () => {
    expect(questions.map(q => q.key)).toEqual(['unusual', 'wasteful', 'direct', 'setpieces', 'change', 'second', 'relegated'])
    for (const q of questions) {
      for (const list of q.variants ? q.variants.map(v => v.items) : [q.items]) {
        expect(list.length).toBeGreaterThanOrEqual(10)
        for (const it of list) expect(rows[it.i].current).toBe(false)
        for (let i = 1; i < list.length; i++) expect(list[i - 1].v).toBeGreaterThanOrEqual(list[i].v)
      }
    }
    const unusual = questions.find(q => q.key === 'unusual').items
    expect(unusual).toHaveLength(20)
    unusual.forEach(it => expect(Math.abs(rows[it.i].unusual - it.v)).toBeLessThan(0.006))
    const rel = questions.find(q => q.key === 'relegated').items
    for (const it of rel) { const r = rows[it.i]; expect(r.pos).toBeGreaterThan(r.teams - 3); expect(rows[it.match].pos).toBeLessThanOrEqual(4) }
    const xg = questions.find(q => q.key === 'wasteful').variants.find(v => v.key === 'xg').items
    for (const it of xg) expect(rows[it.i].start).toBeGreaterThanOrEqual(meta.xgFrom)
  })

  it('ranks the season in progress only from ten matches', () => {
    for (const r of rows) expect(r.rank).toBe(!r.current || r.pData >= meta.rankMin)
  })
})
