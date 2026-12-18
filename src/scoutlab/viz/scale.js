// Scout Lab's visualisation maths: scales, ticks, summaries and layouts. Pure functions, no
// React, so every chart (and the report engine, and the tests) shares one implementation.

/** A linear scale from a domain to a range, with its inverse. */
export function linear([d0, d1], [r0, r1]) {
  const k = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0)
  const f = v => r0 + (v - d0) * k
  f.invert = r => (k ? d0 + (r - r0) / k : d0)
  f.domain = [d0, d1]
  f.range = [r0, r1]
  return f
}

/** A round step close to `raw`: 1, 2 or 5 times a power of ten. */
export function niceStep(raw) {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1
  const p = 10 ** Math.floor(Math.log10(raw)), f = raw / p
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p
}

/** About `count` round ticks covering [lo, hi]. */
export function ticks(lo, hi, count = 5) {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return []
  if (hi < lo) [lo, hi] = [hi, lo]
  if (hi === lo) return [lo]
  const s = niceStep((hi - lo) / count), out = []
  for (let v = Math.ceil(lo / s - 1e-9) * s; v <= hi + s * 1e-9; v += s) out.push(+v.toFixed(10))
  return out
}

/** [min, max] of the finite values, padded by a share of the span. Null if none. */
export function extent(values, pad = 0) {
  let lo = Infinity, hi = -Infinity
  for (const v of values) if (v != null && Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v }
  if (lo === Infinity) return null
  if (hi === lo) { lo -= 1; hi += 1 }
  const p = (hi - lo) * pad
  return [lo - p, hi + p]
}

/** Quantile of sorted values (linear interpolation, as numpy's default). */
export function quantile(sorted, q) {
  if (!sorted.length) return null
  const i = (sorted.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo)
}

/** Five-number summary plus mean and n, for box plots and captions. Missing values dropped. */
export function summary(values) {
  const s = values.filter(v => v != null && Number.isFinite(v)).sort((a, b) => a - b)
  if (!s.length) return null
  const mean = s.reduce((a, b) => a + b, 0) / s.length
  return { n: s.length, min: s[0], q1: quantile(s, 0.25), median: quantile(s, 0.5), q3: quantile(s, 0.75), max: s.at(-1), mean, sorted: s }
}

/** Share of values below `v` (ties count half), 0-100. */
export function percentileOf(v, sorted) {
  if (v == null || !sorted?.length) return null
  let lo = 0, eq = 0
  for (const x of sorted) { if (x < v) lo++; else if (x === v) eq++ }
  return (100 * (lo + eq / 2)) / sorted.length
}

/** Gaussian kernel density on `steps` points across [lo, hi]. Silverman bandwidth unless given. */
export function kde(values, [lo, hi], steps = 64, bw) {
  const v = values.filter(x => x != null && Number.isFinite(x))
  if (v.length < 2) return []
  const n = v.length, mean = v.reduce((a, b) => a + b, 0) / n
  const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) || 1
  const h = bw ?? 1.06 * sd * n ** -0.2
  const out = []
  for (let k = 0; k < steps; k++) {
    const x = lo + ((hi - lo) * k) / (steps - 1)
    let s = 0
    for (const xi of v) { const u = (x - xi) / h; s += Math.exp(-0.5 * u * u) }
    out.push([x, s / (n * h * Math.sqrt(2 * Math.PI))])
  }
  return out
}

/**
 * Beeswarm: x is fixed by the value, y is pushed off the axis just far enough that no two
 * dots of radius r overlap. Returns [{ i, x, y }] with y measured from the centre line.
 * Deterministic: dots are placed in order of x, each at the nearest free offset.
 */
export function beeswarm(xs, r, maxOffset = Infinity) {
  const order = xs.map((x, i) => ({ i, x })).filter(d => d.x != null && Number.isFinite(d.x)).sort((a, b) => a.x - b.x || a.i - b.i)
  const placed = [], d2 = (2 * r) ** 2
  let start = 0
  for (const d of order) {
    while (start < placed.length && placed[start].x < d.x - 2 * r) start++
    const near = placed.slice(start)
    let y
    for (let step = 0; ; step++) {
      const cand = step === 0 ? 0 : (step % 2 ? 1 : -1) * Math.ceil(step / 2) * r * 0.7
      if (Math.abs(cand) > maxOffset) { y = cand > 0 ? maxOffset : -maxOffset; break }
      if (near.every(p => (p.x - d.x) ** 2 + (p.y - cand) ** 2 >= d2)) { y = cand; break }
    }
    placed.push({ i: d.i, x: d.x, y })
  }
  return placed.sort((a, b) => a.i - b.i)
}

/** Pearson correlation over pairs where both values exist. Null under 3 pairs. */
export function pearson(xs, ys) {
  let n = 0, sx = 0, sy = 0
  for (let i = 0; i < xs.length; i++) if (xs[i] != null && ys[i] != null) { n++; sx += xs[i]; sy += ys[i] }
  if (n < 3) return null
  const mx = sx / n, my = sy / n
  let sxy = 0, sxx = 0, syy = 0
  for (let i = 0; i < xs.length; i++) {
    if (xs[i] == null || ys[i] == null) continue
    const a = xs[i] - mx, b = ys[i] - my
    sxy += a * b; sxx += a * a; syy += b * b
  }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null
}

/** Least-squares line y = a + b x. Null under 3 pairs. */
export function fitLine(xs, ys) {
  let n = 0, sx = 0, sy = 0
  for (let i = 0; i < xs.length; i++) if (xs[i] != null && ys[i] != null) { n++; sx += xs[i]; sy += ys[i] }
  if (n < 3) return null
  const mx = sx / n, my = sy / n
  let sxy = 0, sxx = 0
  for (let i = 0; i < xs.length; i++) if (xs[i] != null && ys[i] != null) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2 }
  if (!sxx) return null
  const b = sxy / sxx
  return { a: my - b * mx, b, n }
}

/** Spearman rank correlation (average ranks for ties). */
export function spearman(xs, ys) {
  const rank = v => {
    const o = v.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]), r = new Array(v.length)
    for (let i = 0; i < o.length;) {
      let j = i
      while (j + 1 < o.length && o[j + 1][0] === o[i][0]) j++
      for (let k = i; k <= j; k++) r[o[k][1]] = (i + j) / 2
      i = j + 1
    }
    return r
  }
  const keep = xs.map((x, i) => x != null && ys[i] != null)
  const a = xs.filter((_, i) => keep[i]), b = ys.filter((_, i) => keep[i])
  return a.length < 3 ? null : pearson(rank(a), rank(b))
}

/**
 * Two principal components of the rows (missing values filled with the column mean), by power
 * iteration with deflation. Weighted columns: each is multiplied by sqrt(weight) first, so the
 * map's distances follow the same weighting as the similarity search.
 * Returns { xy, variance: [share1, share2], loadings } or null under 3 rows.
 */
export function pca2(rows, weights) {
  const n = rows.length, d = rows[0]?.length ?? 0
  if (n < 3 || !d) return null
  const mean = new Array(d).fill(0), cnt = new Array(d).fill(0)
  for (const r of rows) r.forEach((v, j) => { if (v != null) { mean[j] += v; cnt[j]++ } })
  for (let j = 0; j < d; j++) mean[j] = cnt[j] ? mean[j] / cnt[j] : 0
  const sw = weights ? weights.map(w => Math.sqrt(Math.max(0, w))) : new Array(d).fill(1)
  const X = rows.map(r => r.map((v, j) => ((v ?? mean[j]) - mean[j]) * sw[j]))
  const C = Array.from({ length: d }, () => new Array(d).fill(0))
  for (const x of X) for (let a = 0; a < d; a++) { const xa = x[a]; if (!xa) continue; for (let b = a; b < d; b++) C[a][b] += xa * x[b] }
  for (let a = 0; a < d; a++) for (let b = 0; b < a; b++) C[a][b] = C[b][a]
  const total = C.reduce((s, row, a) => s + row[a], 0) || 1
  const comps = [], vars = []
  for (let c = 0; c < 2; c++) {
    let v = Array.from({ length: d }, (_, j) => 1 + ((j * 7919) % 13) / 13) // fixed start: same map every time
    let lambda = 0
    for (let it = 0; it < 200; it++) {
      const w = C.map(row => row.reduce((s, x, j) => s + x * v[j], 0))
      const norm = Math.hypot(...w) || 1
      const next = w.map(x => x / norm)
      const diff = next.reduce((s, x, j) => s + Math.abs(x - v[j]), 0)
      v = next; lambda = norm
      if (diff < 1e-10) break
    }
    // Sign convention: the largest loading is positive, so axes don't flip between renders.
    const big = v.reduce((m, x, j) => Math.abs(x) > Math.abs(v[m]) ? j : m, 0)
    if (v[big] < 0) v = v.map(x => -x)
    comps.push(v); vars.push(lambda / total)
    for (let a = 0; a < d; a++) for (let b = 0; b < d; b++) C[a][b] -= lambda * v[a] * v[b]
  }
  const xy = X.map(x => comps.map(v => x.reduce((s, xi, j) => s + xi * v[j], 0)))
  return { xy, variance: vars, loadings: comps, mean, sw }
}

// ── Formatting ─────────────────────────────────────────────────────────────

export const fmtNum = (v, dp = 1) => v == null || !Number.isFinite(v) ? 'n/a' : v.toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp })
export const fmtSigned = (v, dp = 1) => v == null ? 'n/a' : `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v).toFixed(dp)}`
export const fmtPct = (v, dp = 0) => v == null ? 'n/a' : `${v.toFixed(dp)}%`
export const ordinalOf = n => { if (n == null) return 'n/a'; const r = Math.round(n), t = r % 100; return `${r}${t > 10 && t < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][r % 10] || 'th'}` }

/** Tick labels for a standard-score axis, in plain words at the ends. */
export const zTick = v => v === 0 ? 'avg' : `${v > 0 ? '+' : '−'}${Math.abs(v)}`

/** Greedy label placement: each label tries several offsets and keeps the first free one. */
export function placeLabels(items, { width, height, charW = 6.6, lineH = 14, pad = 4 }) {
  const boxes = [], out = []
  for (const it of items) {
    const w = it.text.length * charW + 2
    const tries = [[10, 4, 'start', 10], [-10, 4, 'end', -10 - w], [0, -12, 'middle', -w / 2], [0, 20, 'middle', -w / 2]]
    for (const [dx, dy, anchor, left] of tries) {
      const box = [it.x + left, it.y + dy - 11, it.x + left + w, it.y + dy - 11 + lineH]
      if (box[0] < pad || box[2] > width - pad || box[1] < pad || box[3] > height - pad) continue
      if (boxes.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue
      boxes.push(box); out.push({ ...it, lx: it.x + dx, ly: it.y + dy, anchor }); break
    }
  }
  return out
}
