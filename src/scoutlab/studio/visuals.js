// Report chart specs → presentation visuals. A report figure carries the analysed data for an
// interactive page chart; a scene needs fewer items, bigger type and a story order. This
// trims and reshapes that same data. It never computes a new statistic, except the 2D map
// projection, which uses the same function as the page's similarity map.

import { pca2 } from '../viz/scale'
import { fmtOf } from '../ask/format'

const MAX_POP = 600
/** Evenly thins a list to at most n items, keeping order. */
export function thin(list, n) {
  if (!list || list.length <= n) return list || []
  const step = list.length / n
  return Array.from({ length: n }, (_, i) => list[Math.floor(i * step)])
}

const CLAIM_BY_TYPE = {
  ranked: 'derived', dumbbell: 'derived', fingerprint: 'derived', distRows: 'derived', beeswarm: 'derived', embedding: 'derived', parallel: 'derived',
  trajectory: 'measured', multiples: 'derived', shotmap: 'measured', scatter: 'derived', stylemap: 'derived',
}

/** Is this chart about modelled numbers (estimated values, expected goals)? */
const modelled = c => c.fx === 'euroLog' || c.fy === 'euroLog' || /expected|xg/i.test(`${c.xLabel ?? ''} ${c.yLabel ?? ''}`)

/** Converts one report figure to a scene visual, or null if it has no presentation form. */
export function toVisual(fig) {
  if (!fig?.chart) return null
  const c = fig.chart
  const claim = modelled(c) ? 'modelled' : CLAIM_BY_TYPE[c.type] ?? 'derived'
  const base = { claim, title: fig.title, note: fig.explain?.limits ?? null }
  switch (c.type) {
    case 'ranked': {
      const items = c.items.slice(0, 8).map(it => ({ label: it.label, sub: it.sub ?? null, value: it.value, display: it.display ?? fmtOf(c.fmt)(it.value), color: it.color ?? null }))
      if (!items.length) return null
      return { ...base, type: 'bars', items, max: c.max ?? Math.max(...items.map(i => Math.abs(i.value))), reference: c.reference ?? null, referenceLabel: c.referenceLabel ?? null }
    }
    case 'dumbbell': {
      const rows = c.rows.slice(0, 6)
      return rows.length ? { ...base, type: 'dumbbell', rows: rows.map(r => ({ label: r.label, before: r.before, after: r.after })), names: c.names, domain: c.domain ?? null, fmt: c.fmt ?? 'n1', axisLabel: c.axisLabel ?? null } : null
    }
    case 'fingerprint':
      return { ...base, type: 'radar', labels: c.dims.map(d => d.label), domain: [-1.6, 1.6], ring: 0, ringLabel: 'average',
        series: [{ name: c.names?.[0] ?? '', values: c.a }, c.b ? { name: c.names?.[1] ?? '', values: c.b } : null].filter(Boolean) }
    case 'parallel':
      return { ...base, type: 'radar', labels: c.axes.map(a => a.label), domain: [0, 100], ring: 50, ringLabel: 'median',
        series: c.players.slice(0, 3).map(pl => ({ name: pl.label, values: pl.values })) }
    case 'distRows': {
      const rows = c.rows.slice(0, 4).map(r => ({ label: r.label, values: thin(r.values, MAX_POP), invert: !!r.invert, fmt: r.fmt ?? 'z',
        marks: [r.a != null ? { v: r.a, series: 0, label: c.names?.[0] } : null, r.b != null ? { v: r.b, series: 1, label: c.names?.[1] } : null].filter(Boolean) }))
      return rows.length ? { ...base, type: 'strips', rows, names: c.names ?? [] } : null
    }
    case 'beeswarm': {
      const hl = new Map(c.highlight || [])
      const marks = c.points.filter(pt => hl.has(pt.id)).slice(0, 5).map(pt => ({ v: pt.value, series: 1, label: hl.get(pt.id).label }))
      return { ...base, type: 'strips', rows: [{ label: c.axisLabel ?? '', values: thin(c.points.map(pt => pt.value), MAX_POP * 2), marks, fmt: c.fmt ?? 'z', invert: false }], names: [], swarm: true }
    }
    case 'trajectory':
      return { ...base, type: 'line', series: c.series.slice(0, 3).map(s => ({ label: s.short ?? s.label, dashed: !!s.dashed, points: s.points.map(pt => ({ x: pt.x, y: pt.y, hollow: !!pt.hollow })) })),
        xLabels: c.xLabels ?? null, yFmt: c.yFmt ?? 'n1', yLabel: c.yLabel ?? null, zeroLine: c.zeroLine ?? null, annotations: (c.annotations || []).slice(0, 4) }
    case 'multiples': {
      // The three panels that moved most, drawn as one chart on a shared scale.
      const range = it => { const ys = it.series[0].points.map(pt => pt.y).filter(v => v != null); return ys.length ? Math.max(...ys) - Math.min(...ys) : 0 }
      const top = c.items.slice().sort((a, b) => range(b) - range(a)).slice(0, 3)
      return { ...base, type: 'line', series: top.map(it => ({ label: it.title, points: it.series[0].points.map(pt => ({ x: pt.x, y: pt.y, hollow: !!pt.hollow })) })),
        xLabels: c.xLabels ?? null, yFmt: c.yFmt ?? 'z1', yLabel: 'against league average', zeroLine: c.zeroLine ?? 0, annotations: (c.annotations || []).slice(0, 3) }
    }
    case 'scatter': {
      const named = new Set(c.named || []), marked = new Set(c.marked || [])
      const pts = c.points.map(pt => ({ x: pt.x, y: pt.y, label: named.has(pt.id) ? (pt.short ?? pt.name) : null, hi: marked.has(pt.id) || named.has(pt.id), subject: !!pt.subject }))
      const keep = pts.filter(pt => pt.hi || pt.subject), rest = thin(pts.filter(pt => !pt.hi && !pt.subject), 400)
      return { ...base, type: 'scatter', points: [...rest, ...keep], xLabel: c.xLabel, yLabel: c.yLabel, fx: c.fx ?? 'n2', fy: c.fy ?? 'n2', diagonal: !!c.diagonal, refY: c.refY ?? null }
    }
    case 'stylemap': {
      const labels = new Set(c.labels || []), links = new Set(c.links || [])
      const pts = c.points.filter(pt => pt.xy).map(pt => ({ x: pt.xy[0], y: pt.xy[1], label: labels.has(pt.id) ? pt.short : null, hi: links.has(pt.id) || labels.has(pt.id), subject: pt.id === c.selected }))
      const keep = pts.filter(pt => pt.hi || pt.subject), rest = thin(pts.filter(pt => !pt.hi && !pt.subject), 400)
      return { ...base, type: 'scatter', points: [...rest, ...keep], xLabel: c.axes?.[0]?.label ?? 'style axis 1', yLabel: c.axes?.[1]?.label ?? 'style axis 2', fx: null, fy: null, diagonal: false, refY: null, map: true }
    }
    case 'embedding': {
      const pop = c.population
      if (!pop?.length || pop.length < 3) return null
      const { xy, variance } = pca2(pop.map(pt => pt.z), c.weights)
      const idx = new Map(pop.map((pt, i) => [pt.id, i]))
      const ref = idx.get(c.refId) ?? 0
      const near = c.neighbours.slice(0, 8).map((n, k) => ({ i: idx.get(n.id), rank: k + 1, label: pop[idx.get(n.id)]?.short ?? '', score: Math.round(n.score) })).filter(n => n.i != null)
      const keepIdx = new Set([ref, ...near.map(n => n.i)])
      const sample = thin(pop.map((_, i) => i).filter(i => !keepIdx.has(i)), 700)
      const order = [...sample, ...keepIdx]
      const pos = new Map(order.map((i, k) => [i, k]))
      return { ...base, type: 'map', pts: order.map(i => [round(xy[i][0]), round(xy[i][1])]), ref: pos.get(ref), refLabel: pop[ref].short ?? pop[ref].name,
        near: near.map(n => ({ ...n, i: pos.get(n.i) })), variance: round((variance?.[0] ?? 0) + (variance?.[1] ?? 0)) }
    }
    case 'shotmap':
      return c.shots?.length ? { ...base, type: 'pitch', shots: c.shots.map(s => [s[0], s[1], s[2], s[3]]), name: c.name ?? '' } : null
    default:
      return null
  }
}
const round = v => Math.round(v * 1000) / 1000
