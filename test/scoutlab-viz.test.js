// Scout Lab visualisation system: the pure maths behind every chart, and chart export.
import { describe, it, expect } from 'vitest'
import { linear, niceStep, ticks, extent, quantile, summary, percentileOf, kde, beeswarm, pearson, fitLine, spearman, pca2, ordinalOf, placeLabels } from '../src/scoutlab/viz/scale.js'
import { LAYOUTS, exportLayout, composeSvg, wrap } from '../src/scoutlab/viz/exporter.js'
import { mapAgreement } from '../src/scoutlab/viz/embed.js'

describe('scales and ticks', () => {
  it('maps and inverts linearly', () => {
    const s = linear([0, 10], [100, 200])
    expect(s(5)).toBe(150)
    expect(s.invert(175)).toBe(7.5)
  })
  it('picks nice steps and ticks that cover the range', () => {
    expect([1, 2, 5, 10]).toContain(niceStep(3.7) / 10 ** Math.floor(Math.log10(niceStep(3.7))))
    const t = ticks(0.13, 9.7)
    expect(t[0]).toBeGreaterThanOrEqual(0.13 - 1e-9)
    expect(t.at(-1)).toBeLessThanOrEqual(9.7 + 1e-9)
    expect(t.length).toBeGreaterThanOrEqual(3)
  })
  it('ignores missing values in extents and pads them', () => {
    expect(extent([1, null, 3, NaN])).toEqual([1, 3])
    const [lo, hi] = extent([0, 10], 0.1)
    expect(lo).toBeLessThan(0); expect(hi).toBeGreaterThan(10)
  })
})

describe('statistics', () => {
  const xs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
  it('summarises a distribution', () => {
    const s = summary(xs)
    expect(s.median).toBe(5.5)
    expect(quantile(xs, 0)).toBe(1); expect(quantile(xs, 1)).toBe(10)
    expect(s.q1).toBeLessThan(s.median); expect(s.q3).toBeGreaterThan(s.median)
  })
  it('gives percentiles between 0 and 100', () => {
    expect(percentileOf(1, xs)).toBeLessThan(percentileOf(10, xs))
    expect(percentileOf(100, xs)).toBeLessThanOrEqual(100)
    expect(percentileOf(-5, xs)).toBeGreaterThanOrEqual(0)
  })
  it('builds a density that peaks near the data', () => {
    const d = kde([5, 5.1, 4.9, 5.2, 4.8], [0, 10], 41)
    const peak = d.reduce((a, b) => (b[1] > a[1] ? b : a))
    expect(Math.abs(peak[0] - 5)).toBeLessThan(0.6)
  })
  it('measures correlation and fits a line', () => {
    expect(pearson(xs, xs.map(x => 2 * x + 1))).toBeCloseTo(1)
    expect(pearson(xs, xs.map(x => -x))).toBeCloseTo(-1)
    expect(pearson([1, 2], [1, 2])).toBeNull()
    const f = fitLine(xs, xs.map(x => 2 * x + 1))
    expect(f.b).toBeCloseTo(2); expect(f.a).toBeCloseTo(1)
    expect(spearman(xs, xs.map(x => x ** 3))).toBeCloseTo(1)
  })
  it('writes ordinals correctly, including the teens', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 101, 111].map(ordinalOf)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '101st', '111th'])
  })
})

describe('beeswarm layout', () => {
  it('never lets two dots overlap and keeps every x', () => {
    const xs = Array.from({ length: 300 }, (_, i) => Math.round(Math.sin(i * 12.9898) * 43758.5453 % 1 * 400) / 4)
    const r = 3, pts = beeswarm(xs, r)
    expect(pts).toHaveLength(300)
    pts.forEach((p, i) => expect(p.x).toBe(xs[i]))
    for (let a = 0; a < pts.length; a++) for (let b = a + 1; b < pts.length; b++) {
      const d = Math.hypot(pts[a].x - pts[b].x, pts[a].y - pts[b].y)
      expect(d).toBeGreaterThanOrEqual(2 * r - 1e-6)
    }
  })
  it('is deterministic', () => { expect(beeswarm([3, 1, 2, 2, 2], 2)).toEqual(beeswarm([3, 1, 2, 2, 2], 2)) })
})

describe('similarity map projection', () => {
  const rows = Array.from({ length: 60 }, (_, i) => [Math.cos(i), Math.sin(i) * 3, i % 7 - 3, (i * 37 % 11) / 5])
  it('is deterministic and reports variance explained', () => {
    const a = pca2(rows), b = pca2(rows)
    expect(a.xy).toEqual(b.xy)
    expect(a.xy).toHaveLength(60)
    const [v1, v2] = a.variance; expect(v1).toBeGreaterThan(0); expect(v1 + v2).toBeLessThanOrEqual(1 + 1e-9); expect(v1).toBeGreaterThanOrEqual(v2)
  })
  it('checks how many true neighbours the map keeps', () => {
    const xy = [[0, 0], [1, 0], [0, 1], [5, 5], [6, 6]]
    expect(mapAgreement(xy, 0, [1, 2, 3, 4], 2)).toEqual({ hits: 2, k: 2 })
    expect(mapAgreement(xy, 0, [3, 4, 1, 2], 2)).toEqual({ hits: 0, k: 2 })
  })
  it('keeps labels from colliding', () => {
    const out = placeLabels([{ x: 50, y: 50, text: 'Alpha' }, { x: 52, y: 51, text: 'Bravo' }, { x: 300, y: 50, text: 'Charlie' }], { width: 400, height: 200 })
    const shown = out.filter(l => l.show !== false)
    expect(shown.length).toBeGreaterThanOrEqual(2)
  })
})

describe('chart export', () => {
  it('fits the chart inside every layout without distorting it', () => {
    for (const k of Object.keys(LAYOUTS)) {
      const g = exportLayout(k, 760 / 420, { title: 'A long chart title that will certainly need to wrap onto a second line somewhere', subtitle: 'Subtitle', source: 'Source' })
      expect(g.chart.w / g.chart.h).toBeCloseTo(760 / 420, 3)
      expect(g.chart.x).toBeGreaterThanOrEqual(0)
      expect(g.chart.x + g.chart.w).toBeLessThanOrEqual(g.w + 1e-6)
      expect(g.chart.y + g.chart.h).toBeLessThanOrEqual(g.h)
    }
  })
  it('wraps words without breaking them', () => {
    expect(wrap('one two three four', 9)).toEqual(['one two', 'three', 'four'])
  })
  it('writes a standalone SVG with title, source, escaped text and optional branding', () => {
    const svg = composeSvg({ inner: '<circle cx="5" cy="5" r="2"/>', viewBox: [0, 0, 100, 50], layout: 'square', title: 'Salah & Saka <compared>', subtitle: 'Per 90', source: 'TheStatsAPI', brand: true })
    expect(svg.startsWith('<svg') || svg.startsWith('<?xml')).toBe(true)
    expect(svg).toContain('width="1080"'); expect(svg).toContain('height="1080"')
    expect(svg).toContain('Salah &amp; Saka &lt;compared&gt;')
    expect(svg).toContain('TRIVIVERSE SCOUT LAB')
    expect(svg).toContain('<circle')
    expect(composeSvg({ inner: '', viewBox: [0, 0, 100, 50], title: 'x', brand: false })).not.toContain('TRIVIVERSE SCOUT LAB')
  })
})
