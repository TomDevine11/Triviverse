// The Scout Lab analytical engine: pure functions, no React, no I/O.
//
// The Python pipeline (scripts/scout-lab/build_lab.py) prepares standard scores, scaled within
// each league-season. Nearest-neighbour search and K-Means run here, because weights and
// filters change with every drag of a slider. Both are exact (brute force, ~13,000
// player-seasons at most), and test/scoutlab.test.js checks them against the pipeline.

/** Equal say for every dimension, then scaled by the user's emphasis. Sums to 1. */
export function metricWeights(metrics, emphasis = {}) {
  const n = {}
  for (const m of metrics) n[m.dim] = (n[m.dim] || 0) + 1
  const raw = metrics.map(m => (emphasis[m.dim] ?? 1) / n[m.dim])
  const total = raw.reduce((a, b) => a + b, 0)
  return total > 0 ? raw.map(w => w / total) : raw
}

/** Standard scores, clipped so one freak value can't dominate. Missing stays null. */
export function zVector(values, metrics, clip) {
  return values.map((v, i) => v == null ? null
    : Math.max(-clip, Math.min(clip, (v - metrics[i].mean) / metrics[i].sd)))
}

/** Weighted average gap over the metrics both players have. */
export function cityBlock(a, b, w) {
  let sum = 0, tw = 0
  for (let i = 0; i < a.length; i++) {
    if (a[i] == null || b[i] == null) continue
    sum += w[i] * Math.abs(a[i] - b[i]); tw += w[i]
  }
  return tw ? sum / tw : Infinity
}

/** Weighted cosine similarity: -1 opposite shapes, 0 unrelated, 1 the same shape. */
export function cosine(a, b, w) {
  let ab = 0, aa = 0, bb = 0
  for (let i = 0; i < a.length; i++) {
    if (a[i] == null || b[i] == null) continue
    ab += w[i] * a[i] * b[i]; aa += w[i] * a[i] * a[i]; bb += w[i] * b[i] * b[i]
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0
}

/** Average gap between two random reference players, over the metrics this pair shares. */
export function baseline(a, b, w, metrics) {
  let sum = 0, tw = 0
  for (let i = 0; i < a.length; i++) {
    if (a[i] == null || b[i] == null) continue
    sum += w[i] * metrics[i].gap; tw += w[i]
  }
  return tw ? sum / tw : 1
}

/**
 * Nearest neighbours of `query` in `pool`.
 * Score, gap method: 100 = identical, 0 = no closer than two random players.
 * Score, shape method: 100 = same shape, 0 = unrelated shape.
 */
export function neighbours(query, pool, { w, metrics, method = 'cityblock' }) {
  const out = []
  for (const p of pool) {
    if (p.id === query.id) continue
    if (method === 'cosine') {
      const c = cosine(query.z, p.z, w)
      out.push({ player: p, distance: 1 - c, score: 100 * c })
    } else {
      const d = cityBlock(query.z, p.z, w)
      out.push({ player: p, distance: d, score: 100 * (1 - d / baseline(query.z, p.z, w, metrics)) })
    }
  }
  return out.sort((a, b) => a.distance - b.distance || (a.player.id < b.player.id ? -1 : 1))
}

/** Metric by metric: how each gap feeds the total distance. Shares sum to 1. */
export function breakdown(a, b, w, metrics) {
  const rows = metrics.map((m, i) => {
    const missing = a.z[i] == null || b.z[i] == null
    const gap = missing ? null : a.z[i] - b.z[i]
    return { i, key: m.key, dim: m.dim, missing, gap, weight: w[i], cost: missing ? 0 : w[i] * Math.abs(gap) }
  })
  // Stats one player is missing drop out, and the remaining weights are scaled back up to 1.
  const tw = rows.reduce((s, r) => s + (r.missing ? 0 : r.weight), 0) || 1
  for (const r of rows) r.cost /= tw
  const total = rows.reduce((s, r) => s + r.cost, 0) || 1
  for (const r of rows) r.share = r.cost / total
  return rows
}

/**
 * What makes the pair alike, and what separates them.
 * A shared trait has to be distinctive (both well above or both well below average):
 * two average players being average is not worth reporting.
 */
export function explain(a, b, w, metrics, n = 3) {
  const rows = breakdown(a, b, w, metrics).filter(r => !r.missing && r.weight > 0)
  const scale = r => r.weight * metrics.filter(m => m.dim === r.dim).length
  const alike = rows
    .filter(r => a.z[r.i] * b.z[r.i] > 0 && Math.min(Math.abs(a.z[r.i]), Math.abs(b.z[r.i])) >= 0.5 && Math.abs(r.gap) <= 1)
    .map(r => ({ ...r, high: a.z[r.i] > 0, pull: scale(r) * (Math.min(Math.abs(a.z[r.i]), Math.abs(b.z[r.i])) * (a.z[r.i] > 0 ? 1 : 0.7) - 0.5 * Math.abs(r.gap)) }))
    .sort((x, y) => y.pull - x.pull).slice(0, n)
  const different = rows.filter(r => Math.abs(r.gap) >= 0.6)
    .sort((x, y) => scale(y) * Math.abs(y.gap) - scale(x) * Math.abs(x.gap)).slice(0, n)
  return { alike, different }
}

/** Average signed gap per dimension (b minus a): which way does the neighbour lean? */
export function lean(a, b, metrics, dims) {
  return dims.map(d => {
    let s = 0, n = 0
    metrics.forEach((m, i) => {
      if (m.dim !== d.key || a.z[i] == null || b.z[i] == null) return
      s += b.z[i] - a.z[i]; n++
    })
    return n ? s / n : 0
  })
}

/** Share of the pool this value beats (ties count half), 0-100. */
export function percentile(value, sorted) {
  if (value == null || !sorted.length) return null
  let lo = 0, eq = 0
  for (const v of sorted) { if (v < value) lo++; else if (v === value) eq++ }
  return 100 * (lo + eq / 2) / sorted.length
}

export const sortedColumns = (pool, n) =>
  Array.from({ length: n }, (_, i) => pool.map(p => p.v[i]).filter(v => v != null).sort((a, b) => a - b))

// ── K-Means ────────────────────────────────────────────────────────────────

const sq = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return s }

/** The matrix the Python model clusters: filled, standardised, clipped, weighted. */
export function featureMatrix(rows, pop, weights, clip) {
  return rows.map(v => v.map((x, i) => {
    const z = ((x ?? pop.median[i]) - pop.mean[i]) / pop.sd[i]
    return Math.max(-clip, Math.min(clip, z)) * Math.sqrt(weights[i])
  }))
}

/** Lloyd's algorithm from given starting players. Returns every step, for the replay. */
export function kmeansSteps(X, init, maxIter = 300) {
  let centers = init.map(i => [...X[i]])
  const steps = []
  let prev = null
  for (let it = 0; it < maxIter; it++) {
    const labels = X.map(x => {
      let best = 0, bd = Infinity
      for (let c = 0; c < centers.length; c++) { const d = sq(x, centers[c]); if (d < bd) { bd = d; best = c } }
      return best
    })
    const moved = prev ? labels.filter((l, i) => l !== prev[i]).length : labels.length
    steps.push({ labels, centers, moved })
    if (!moved) break
    centers = centers.map((old, c) => {
      const mem = X.filter((_, i) => labels[i] === c)
      return mem.length ? old.map((_, j) => mem.reduce((s, x) => s + x[j], 0) / mem.length) : old
    })
    prev = labels
  }
  return steps
}

/** Place a point of feature space on the 2-D map. */
export const project = (x, pca) =>
  pca.loadings.map(l => x.reduce((s, v, i) => s + (v - pca.center[i]) * l[i], 0))

/** Why this group and not the next-closest one? Positive = pulls towards `own`. */
export function whyGroup(x, own, other) {
  const rows = x.map((v, i) => ({ i, pull: (v - other[i]) ** 2 - (v - own[i]) ** 2 }))
  return rows.sort((a, b) => b.pull - a.pull)
}

export { sq as squaredDistance }
