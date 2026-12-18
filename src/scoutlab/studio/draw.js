// Scene visuals, drawn on a canvas as a function of progress p (0 → 1). Each painter takes
// (g, visual, box, p, u): the 2D context, the visual's data, the box to fill, the animation
// clock and the design unit. p = 1 is the settled state used for still images.
//
// The animations explain rather than decorate: bars grow to their value, a marker slides to
// where a player sits in the distribution, lines draw in time order, the map zooms in on
// the reference player's neighbourhood, shots land one by one.

import { extent, percentileOf, ticks } from '../viz/scale'
import { fmtOf } from '../ask/format'
import { C, DISPLAY, SANS, SERIES, clamp, countUp, drawLines, easeBack, easeInOut, easeOut, fitText, font, label, lerp, roundRect, seg, stagger, wrapLines } from './canvas'

const ordinal = n => { const r = Math.round(n), t = r % 100; return `${r}${t > 10 && t < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][r % 10] || 'th'}` }
const fmt = k => (k ? fmtOf(k) : v => String(v))

function legend(g, items, x, y, u, align = 'left') {
  g.save()
  g.font = font(26 * u, 600)
  const widths = items.map(it => g.measureText(it.label).width + 44 * u)
  let xx = align === 'center' ? x - widths.reduce((a, b) => a + b, 0) / 2 : x
  items.forEach((it, i) => {
    g.fillStyle = it.color
    g.globalAlpha = 1
    if (it.dashed) { g.strokeStyle = it.color; g.lineWidth = 4 * u; g.setLineDash([8 * u, 6 * u]); g.beginPath(); g.moveTo(xx, y); g.lineTo(xx + 24 * u, y); g.stroke(); g.setLineDash([]) } else { g.beginPath(); g.arc(xx + 9 * u, y, 9 * u, 0, Math.PI * 2); g.fill() }
    g.fillStyle = C.sub
    g.textBaseline = 'middle'
    g.fillText(it.label, xx + 32 * u, y + u)
    xx += widths[i]
  })
  g.restore()
  return 40 * u
}

// ── Bars ──────────────────────────────────────────────────────────────────────────────
function bars(g, v, box, p, u) {
  const n = v.items.length
  const rowH = Math.min(150 * u, box.h / n)
  const top = box.y + (box.h - rowH * n) / 2
  const ls = Math.min(34 * u, rowH * 0.3), bh = Math.max(10 * u, Math.min(28 * u, rowH * 0.22))
  g.font = font(ls * 1.15, 800)
  const valW = Math.max(...v.items.map(it => g.measureText(String(it.display)).width)) + 24 * u
  const track = box.w - valW
  const max = v.max || 1
  v.items.forEach((it, i) => {
    const t = easeOut(stagger(p, i, n, 0.55))
    const y = top + i * rowH
    g.save()
    g.globalAlpha = clamp(t * 3)
    g.font = font(ls, 600); g.fillStyle = C.text; g.textBaseline = 'alphabetic'
    const lab = wrapLines(g, it.label, track)[0] ?? ''
    g.fillText(lab, box.x, y + ls)
    if (it.sub && rowH > 95 * u) {
      const w = g.measureText(lab).width + 16 * u
      g.font = font(ls * 0.72, 500); g.fillStyle = C.muted
      const sub = wrapLines(g, it.sub, track - w)[0]
      if (sub && sub.length > 3) g.fillText(sub, box.x + w, y + ls)
    }
    const by = y + ls * 1.45
    g.fillStyle = 'rgba(255,255,255,0.06)'; roundRect(g, box.x, by, track, bh, bh / 2); g.fill()
    const w = Math.max(bh, (Math.abs(it.value) / max) * track * t)
    g.fillStyle = it.color ?? (i === 0 ? C.brand : 'rgba(167,139,250,0.62)')
    roundRect(g, box.x, by, Math.min(track, w), bh, bh / 2); g.fill()
    g.font = font(ls * 1.15, 800); g.fillStyle = C.text; g.textBaseline = 'middle'
    g.fillText(countUp(it.display, t), box.x + Math.min(track, w) + 16 * u, by + bh / 2 + u)
    g.restore()
  })
  if (v.reference != null) {
    const x = box.x + (Math.abs(v.reference) / max) * track
    g.save(); g.globalAlpha = seg(p, 0.6, 0.9); g.strokeStyle = C.match; g.lineWidth = 3 * u; g.setLineDash([10 * u, 8 * u])
    g.beginPath(); g.moveTo(x, top - 10 * u); g.lineTo(x, top + rowH * n); g.stroke(); g.setLineDash([])
    if (v.referenceLabel) label(g, v.referenceLabel, x, top - 26 * u, { size: 24 * u, color: C.match, align: 'center' })
    g.restore()
  }
}

// ── Dumbbell: before → after ────────────────────────────────────────────────────────────
function dumbbell(g, v, box, p, u) {
  const f = fmt(v.fmt)
  const dom = v.domain ?? extent(v.rows.flatMap(r => [r.before, r.after]), 0.1) ?? [0, 1]
  const lh = legend(g, [{ label: v.names?.[0] ?? 'Before', color: C.pop }, { label: v.names?.[1] ?? 'After', color: C.brand }], box.x, box.y + 14 * u, u)
  const n = v.rows.length, ls = 30 * u
  g.font = font(32 * u, 800)
  const dW = 110 * u, x0 = box.x, x1 = box.x + box.w - dW
  const X = val => x0 + ((val - dom[0]) / (dom[1] - dom[0])) * (x1 - x0)
  const axisH = 40 * u, rowH = Math.min(130 * u, (box.h - lh - axisH) / n), top = box.y + lh + 10 * u
  v.rows.forEach((r, i) => {
    const t = stagger(p, i, n, 0.5), y = top + i * rowH
    g.save(); g.globalAlpha = clamp(t * 4)
    g.font = font(ls, 600); g.fillStyle = C.text; g.textBaseline = 'alphabetic'
    g.fillText(wrapLines(g, r.label, x1 - x0)[0] ?? '', x0, y + ls)
    const cy = y + ls * 1.75
    g.strokeStyle = C.grid; g.lineWidth = 2 * u; g.beginPath(); g.moveTo(x0, cy); g.lineTo(x1, cy); g.stroke()
    const a = X(r.before), b = X(r.after), k = easeInOut(seg(t, 0.25, 1))
    g.strokeStyle = 'rgba(167,139,250,0.7)'; g.lineWidth = 8 * u; g.lineCap = 'round'
    g.beginPath(); g.moveTo(a, cy); g.lineTo(lerp(a, b, k), cy); g.stroke()
    g.fillStyle = C.pop; g.beginPath(); g.arc(a, cy, 12 * u, 0, Math.PI * 2); g.fill()
    g.fillStyle = C.brand; g.globalAlpha *= seg(t, 0.6, 1); g.beginPath(); g.arc(b, cy, 14 * u, 0, Math.PI * 2); g.fill()
    const d = r.after - r.before
    g.font = font(32 * u, 800); g.fillStyle = C.text; g.textBaseline = 'middle'; g.textAlign = 'right'
    g.fillText(`${d > 0 ? '+' : d < 0 ? '−' : ''}${f(Math.abs(d))}`, box.x + box.w, cy)
    g.restore()
  })
  const ay = top + n * rowH + 12 * u
  g.save(); g.font = font(22 * u, 500); g.fillStyle = C.muted; g.textAlign = 'center'
  for (const tk of ticks(dom[0], dom[1], 4)) g.fillText(f(tk), X(tk), ay + 10 * u)
  if (v.axisLabel) { g.textAlign = 'right'; g.fillText(v.axisLabel, x1, ay + 40 * u) }
  g.restore()
}

// ── Radar: fingerprints ─────────────────────────────────────────────────────────────────
function radar(g, v, box, p, u) {
  const n = v.labels.length
  const lh = v.series.length > 1 ? legend(g, v.series.map((s, i) => ({ label: s.name, color: SERIES[i] })), box.x + box.w / 2, box.y + 14 * u, u, 'center') + 10 * u : 0
  const cx = box.x + box.w / 2, cy = box.y + lh + (box.h - lh) / 2
  const R = Math.max(40 * u, Math.min(box.w / 2 - 130 * u, (box.h - lh) / 2 - 48 * u))
  const [lo, hi] = v.domain
  const unit = z => (z == null ? 0.5 : (clamp(z, lo, hi) - lo) / (hi - lo))
  const pt = (i, r) => [cx + r * Math.cos(-Math.PI / 2 + (i * 2 * Math.PI) / n), cy + r * Math.sin(-Math.PI / 2 + (i * 2 * Math.PI) / n)]
  const ring = f => { g.beginPath(); for (let i = 0; i < n; i++) { const [x, y] = pt(i, R * (0.12 + 0.88 * f)); i ? g.lineTo(x, y) : g.moveTo(x, y) } g.closePath() }
  const base = seg(p, 0, 0.2)
  g.save(); g.globalAlpha = base
  ring(1); g.fillStyle = 'rgba(255,255,255,0.035)'; g.fill(); g.strokeStyle = C.line; g.lineWidth = 2 * u; g.stroke()
  ring(unit(v.ring)); g.setLineDash([8 * u, 8 * u]); g.strokeStyle = 'rgba(255,255,255,0.28)'; g.stroke(); g.setLineDash([])
  for (let i = 0; i < n; i++) { const [x, y] = pt(i, R); g.strokeStyle = C.grid; g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke() }
  g.font = font(28 * u, 600); g.fillStyle = C.sub; g.textBaseline = 'middle'
  v.labels.forEach((lab, i) => {
    const [x, y] = pt(i, R + 26 * u)
    g.textAlign = Math.abs(x - cx) < 6 * u ? 'center' : x > cx ? 'left' : 'right'
    g.fillText(lab, x, y)
  })
  g.restore()
  v.series.forEach((s, si) => {
    const span = v.series.length > 1 ? 0.45 : 0.7, a = 0.15 + si * 0.4
    const t = easeBack(seg(p, a, a + span))
    if (t <= 0) return
    const col = SERIES[si]
    g.save()
    g.beginPath()
    s.values.forEach((z, i) => { const [x, y] = pt(i, R * (0.12 + 0.88 * unit(z)) * t); i ? g.lineTo(x, y) : g.moveTo(x, y) })
    g.closePath()
    g.fillStyle = col; g.globalAlpha = 0.2; g.fill()
    g.globalAlpha = 1; g.strokeStyle = col; g.lineWidth = 5 * u; g.lineJoin = 'round'; g.stroke()
    s.values.forEach((z, i) => { if (z == null) return; const [x, y] = pt(i, R * (0.12 + 0.88 * unit(z)) * t); g.fillStyle = col; g.beginPath(); g.arc(x, y, 8 * u, 0, Math.PI * 2); g.fill() })
    g.restore()
  })
  g.save(); g.globalAlpha = seg(p, 0.8, 1) * 0.8; g.font = font(22 * u, 500); g.fillStyle = C.muted; g.textAlign = 'center'
  g.fillText(`dashed ring: ${v.ringLabel}`, cx, cy + R + 64 * u)
  g.restore()
}

// ── Strips: where a player sits in the distribution ─────────────────────────────────────
function strips(g, v, box, p, u) {
  const names = v.names?.filter(Boolean) ?? []
  const lh = names.length ? legend(g, names.map((nm, i) => ({ label: nm, color: SERIES[i] })), box.x, box.y + 14 * u, u) + 12 * u : 0
  const n = v.rows.length
  const rowH = Math.min(v.swarm ? box.h - lh : 200 * u, (box.h - lh) / n)
  const top = box.y + lh + (box.h - lh - rowH * n) / 2
  const ls = Math.max(24 * u, Math.min(32 * u, rowH * 0.22))
  v.rows.forEach((r, i) => {
    const t = stagger(p, i, n, 0.6)
    const y = top + i * rowH
    const sorted = r.values.slice().sort((a, b) => a - b)
    const dom = extent([...sorted, ...r.marks.map(m => m.v)], 0.05) ?? [-1, 1]
    const pcW = 120 * u
    const x0 = box.x, x1 = box.x + box.w - pcW
    const X = val => x0 + ((val - dom[0]) / (dom[1] - dom[0])) * (x1 - x0)
    g.save(); g.globalAlpha = clamp(t * 4)
    g.font = font(ls, 600); g.fillStyle = C.text; g.textBaseline = 'alphabetic'
    g.fillText(wrapLines(g, r.label, x1 - x0)[0] ?? '', x0, y + ls)
    // Population density: a 40-bin histogram, smoothed.
    const baseY = y + rowH - 22 * u, hMax = rowH - ls * 2.2 - 22 * u
    const bins = new Array(40).fill(0)
    for (const val of sorted) bins[Math.min(39, Math.max(0, Math.floor(((val - dom[0]) / (dom[1] - dom[0])) * 40)))]++
    const sm = bins.map((_, k) => (bins[k - 1] ?? bins[k]) * 0.25 + bins[k] * 0.5 + (bins[k + 1] ?? bins[k]) * 0.25)
    const mx = Math.max(...sm) || 1, grow = easeOut(seg(t, 0, 0.45))
    g.beginPath(); g.moveTo(x0, baseY)
    sm.forEach((c, k) => g.lineTo(x0 + ((k + 0.5) / 40) * (x1 - x0), baseY - (c / mx) * hMax * grow))
    g.lineTo(x1, baseY); g.closePath()
    g.fillStyle = 'rgba(140,137,163,0.26)'; g.fill(); g.strokeStyle = 'rgba(140,137,163,0.6)'; g.lineWidth = 2 * u; g.stroke()
    g.strokeStyle = C.line; g.beginPath(); g.moveTo(x0, baseY); g.lineTo(x1, baseY); g.stroke()
    const med = sorted[Math.floor(sorted.length / 2)]
    if (med != null) { g.strokeStyle = 'rgba(255,255,255,0.45)'; g.setLineDash([5 * u, 5 * u]); g.beginPath(); g.moveTo(X(med), baseY - hMax); g.lineTo(X(med), baseY); g.stroke(); g.setLineDash([]) }
    r.marks.forEach((m, k) => {
      const mt = easeInOut(seg(t, 0.35 + k * 0.12, 0.8 + k * 0.1))
      if (mt <= 0) return
      const col = SERIES[m.series] ?? C.match, x = lerp(x0, X(m.v), mt)
      g.strokeStyle = col; g.lineWidth = 4 * u; g.beginPath(); g.moveTo(x, baseY - hMax - 6 * u); g.lineTo(x, baseY); g.stroke()
      g.fillStyle = col; g.beginPath(); g.arc(x, baseY, 11 * u, 0, Math.PI * 2); g.fill()
      if (v.swarm && m.label && mt > 0.95) label(g, m.label, x, baseY - hMax - 30 * u - (k % 2) * 40 * u, { size: 24 * u, color: C.text, align: 'center' })
    })
    if (r.marks[0]) {
      const pc = percentileOf(r.marks[0].v, sorted)
      const shown = pc == null ? null : r.invert ? 100 - pc : pc
      if (shown != null) {
        g.font = font(64 * u, 400, DISPLAY); g.fillStyle = SERIES[r.marks[0].series] ?? C.brand; g.textAlign = 'right'; g.textBaseline = 'alphabetic'
        g.fillText(t >= 1 ? ordinal(shown) : ordinal(Math.round(shown * easeOut(seg(t, 0.35, 0.9)))), box.x + box.w, baseY - 4 * u)
        g.font = font(18 * u, 600); g.fillStyle = C.muted; g.fillText('PERCENTILE', box.x + box.w, baseY + 22 * u)
      }
    }
    g.restore()
  })
}

// ── Lines ───────────────────────────────────────────────────────────────────────────────
function line(g, v, box, p, u) {
  const f = fmt(v.yFmt)
  const lh = v.series.length > 1 ? legend(g, v.series.map((s, i) => ({ label: s.label, color: SERIES[i], dashed: s.dashed })), box.x, box.y + 14 * u, u) + 16 * u : 0
  const xs = v.series.flatMap(s => s.points.map(pt => pt.x)), ys = v.series.flatMap(s => s.points.map(pt => pt.y)).filter(y => y != null)
  if (!ys.length) return
  const ex = [Math.min(...xs), Math.max(...xs)], ey = extent([...ys, v.zeroLine].filter(x => x != null), 0.12)
  const L = box.x + 90 * u, R = box.x + box.w - 40 * u, T = box.y + lh + (v.yLabel ? 40 * u : 10 * u), B = box.y + box.h - 54 * u
  const X = x => L + ((x - ex[0]) / (ex[1] - ex[0] || 1)) * (R - L), Y = y => B - ((y - ey[0]) / (ey[1] - ey[0] || 1)) * (B - T)
  g.save(); g.globalAlpha = seg(p, 0, 0.2)
  g.font = font(24 * u, 500); g.fillStyle = C.muted; g.textBaseline = 'middle'; g.textAlign = 'right'
  for (const tk of ticks(ey[0], ey[1], 4)) { g.strokeStyle = C.grid; g.lineWidth = 2 * u; g.beginPath(); g.moveTo(L, Y(tk)); g.lineTo(R, Y(tk)); g.stroke(); g.fillText(f(tk), L - 16 * u, Y(tk)) }
  if (v.yLabel) { g.textAlign = 'left'; g.fillText(v.yLabel, L, T - 26 * u) }
  if (v.zeroLine != null) { g.strokeStyle = 'rgba(255,255,255,0.35)'; g.setLineDash([8 * u, 8 * u]); g.beginPath(); g.moveTo(L, Y(v.zeroLine)); g.lineTo(R, Y(v.zeroLine)); g.stroke(); g.setLineDash([]) }
  g.textAlign = 'center'
  const nx = ex[1] - ex[0] + 1, every = Math.ceil(nx / ((R - L) / (90 * u)))
  if (v.xLabels) v.xLabels.forEach((xl, i) => { if (i % every === 0 || i === v.xLabels.length - 1) g.fillText(xl, X(i), B + 30 * u) })
  g.restore()
  const cut = lerp(ex[0], ex[1], easeInOut(seg(p, 0.12, 0.9)))
  ;(v.annotations || []).forEach(a => {
    if (a.x > cut) return
    g.save(); g.globalAlpha = 0.8; g.strokeStyle = 'rgba(255,255,255,0.25)'; g.setLineDash([6 * u, 6 * u]); g.lineWidth = 2 * u
    g.beginPath(); g.moveTo(X(a.x), T); g.lineTo(X(a.x), B); g.stroke(); g.setLineDash([])
    g.font = font(22 * u, 600); g.fillStyle = C.sub; g.textAlign = 'left'; g.fillText(a.label, X(a.x) + 8 * u, T + 14 * u)
    g.restore()
  })
  v.series.forEach((s, si) => {
    const col = SERIES[si], pts = s.points.filter(pt => pt.y != null)
    g.save(); g.strokeStyle = col; g.lineWidth = 6 * u; g.lineJoin = 'round'; g.lineCap = 'round'
    if (s.dashed) g.setLineDash([12 * u, 10 * u])
    g.beginPath()
    let last = null
    for (let k = 0; k < pts.length; k++) {
      const pt = pts[k]
      if (pt.x <= cut) { const xy = [X(pt.x), Y(pt.y)]; last ? g.lineTo(...xy) : g.moveTo(...xy); last = xy }
      else if (k > 0 && pts[k - 1].x < cut) { const q = (cut - pts[k - 1].x) / (pt.x - pts[k - 1].x); g.lineTo(X(cut), Y(lerp(pts[k - 1].y, pt.y, q))); break }
    }
    g.stroke(); g.setLineDash([])
    pts.filter(pt => pt.x <= cut).forEach(pt => { g.beginPath(); g.arc(X(pt.x), Y(pt.y), 9 * u, 0, Math.PI * 2); if (pt.hollow) { g.fillStyle = C.bg; g.fill(); g.lineWidth = 4 * u; g.stroke() } else { g.fillStyle = col; g.fill() } })
    if (p >= 0.92 && pts.length && v.series.length > 1) label(g, s.label, Math.min(R - 40 * u, X(pts.at(-1).x)), Y(pts.at(-1).y) - 34 * u, { size: 24 * u, color: col, align: 'right' })
    g.restore()
  })
}

// ── Scatter (and the team style map) ────────────────────────────────────────────────────
function scatter(g, v, box, p, u) {
  const fx = fmt(v.fx), fy = fmt(v.fy)
  let ex = extent(v.points.map(pt => pt.x), 0.06), ey = extent([...v.points.map(pt => pt.y), v.refY].filter(x => x != null), 0.08)
  if (!ex || !ey) return
  if (v.diagonal) { const lo = Math.min(ex[0], ey[0]), hi = Math.max(ex[1], ey[1]); ex = [lo, hi]; ey = [lo, hi] }
  const L = box.x + (v.fy ? 100 * u : 20 * u), R = box.x + box.w - 20 * u, T = box.y + 50 * u, B = box.y + box.h - (v.fx ? 70 * u : 40 * u)
  const X = x => L + ((x - ex[0]) / (ex[1] - ex[0])) * (R - L), Y = y => B - ((y - ey[0]) / (ey[1] - ey[0])) * (B - T)
  g.save(); g.globalAlpha = seg(p, 0, 0.2)
  g.strokeStyle = C.grid; g.lineWidth = 2 * u; g.font = font(22 * u, 500); g.fillStyle = C.muted
  if (v.fx) { g.textAlign = 'center'; for (const tk of ticks(ex[0], ex[1], 4)) { g.beginPath(); g.moveTo(X(tk), T); g.lineTo(X(tk), B); g.stroke(); g.fillText(fx(tk), X(tk), B + 32 * u) } }
  if (v.fy) { g.textAlign = 'right'; g.textBaseline = 'middle'; for (const tk of ticks(ey[0], ey[1], 4)) { g.beginPath(); g.moveTo(L, Y(tk)); g.lineTo(R, Y(tk)); g.stroke(); g.fillText(fy(tk), L - 14 * u, Y(tk)) } }
  g.font = font(24 * u, 600); g.fillStyle = C.sub; g.textBaseline = 'alphabetic'
  g.textAlign = 'left'; g.fillText(`↑ ${v.yLabel ?? ''}`, L, T - 18 * u)
  g.textAlign = 'right'; g.fillText(`${v.xLabel ?? ''} →`, R, box.y + box.h - 4 * u)
  if (v.diagonal) { g.strokeStyle = 'rgba(255,255,255,0.35)'; g.setLineDash([10 * u, 8 * u]); g.beginPath(); g.moveTo(X(ex[0]), Y(ex[0])); g.lineTo(X(ex[1]), Y(ex[1])); g.stroke(); g.setLineDash([]) }
  g.restore()
  if (v.refY != null) {
    g.save(); g.globalAlpha = seg(p, 0.5, 0.75); g.strokeStyle = C.brand; g.lineWidth = 3 * u; g.setLineDash([10 * u, 8 * u])
    g.beginPath(); g.moveTo(L, Y(v.refY)); g.lineTo(R, Y(v.refY)); g.stroke(); g.restore()
  }
  const rest = v.points.filter(pt => !pt.hi && !pt.subject).sort((a, b) => a.x - b.x)
  rest.forEach((pt, i) => {
    const a = seg(p, 0.08 + (i / rest.length) * 0.4, 0.14 + (i / rest.length) * 0.4)
    if (a <= 0) return
    g.globalAlpha = a * 0.45; g.fillStyle = C.pop; g.beginPath(); g.arc(X(pt.x), Y(pt.y), 7 * u, 0, Math.PI * 2); g.fill()
  })
  g.globalAlpha = 1
  const hi = v.points.filter(pt => pt.hi || pt.subject)
  hi.forEach((pt, i) => {
    const a = easeBack(seg(p, 0.5 + (i / Math.max(1, hi.length)) * 0.15, 0.62 + (i / Math.max(1, hi.length)) * 0.15))
    if (a <= 0) return
    const col = pt.subject ? C.brand : C.match, r = (pt.subject ? 16 : 12) * u * a
    g.fillStyle = col; g.beginPath(); g.arc(X(pt.x), Y(pt.y), r, 0, Math.PI * 2); g.fill()
    g.strokeStyle = C.bg; g.lineWidth = 3 * u; g.stroke()
  })
  // Labels: right of the point, nudged vertically to avoid the ones already placed.
  const placed = []
  g.save(); g.globalAlpha = seg(p, 0.75, 0.95)
  hi.filter(pt => pt.label).forEach(pt => {
    g.font = font(26 * u, 700)
    const w = g.measureText(pt.label).width + 18 * u, h = 36 * u
    let x = X(pt.x) + 20 * u, y = Y(pt.y)
    if (x + w > R) x = X(pt.x) - 20 * u - w
    for (let k = 0; k < 8 && placed.some(b => Math.abs(b.y - y) < h && x < b.x + b.w && b.x < x + w); k++) y += (k % 2 ? -1 : 1) * h * Math.ceil((k + 1) / 2)
    placed.push({ x, y, w })
    label(g, pt.label, x, y, { size: 26 * u, color: pt.subject ? C.brand : C.text })
  })
  g.restore()
}

// ── Similarity map, with a camera move onto the neighbourhood ───────────────────────────
function map(g, v, box, p, u) {
  const xs = v.pts.map(q => q[0]), ys = v.pts.map(q => q[1])
  const full = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }
  const focus = [v.ref, ...v.near.map(n => n.i)].map(i => v.pts[i])
  const fx = focus.map(q => q[0]), fy = focus.map(q => q[1])
  const pad = (a, b, k) => { const c = (a + b) / 2, h = Math.max((b - a) / 2, 1e-6) * k; return [c - h, c + h] }
  const [zx0, zx1] = pad(Math.min(...fx), Math.max(...fx), 1.45), [zy0, zy1] = pad(Math.min(...fy), Math.max(...fy), 1.45)
  const z = easeInOut(seg(p, 0.3, 0.68))
  const vx0 = lerp(full.x0, zx0, z), vx1 = lerp(full.x1, zx1, z), vy0 = lerp(full.y0, zy0, z), vy1 = lerp(full.y1, zy1, z)
  // Equal units on both axes, centred in the box.
  const sc = Math.min(box.w / (vx1 - vx0 || 1), (box.h - 60 * u) / (vy1 - vy0 || 1))
  const cx = box.x + box.w / 2, cy = box.y + (box.h - 60 * u) / 2
  const P = q => [cx + (q[0] - (vx0 + vx1) / 2) * sc, cy - (q[1] - (vy0 + vy1) / 2) * sc]
  g.save()
  g.beginPath(); g.rect(box.x, box.y, box.w, box.h - 50 * u); g.clip()
  const appear = seg(p, 0, 0.3), nearSet = new Set(v.near.map(n => n.i))
  v.pts.forEach((q, i) => {
    if (i === v.ref || nearSet.has(i)) return
    const a = seg(appear, (i % 50) / 70, (i % 50) / 70 + 0.3)
    if (a <= 0) return
    const [x, y] = P(q)
    g.globalAlpha = a * 0.42; g.fillStyle = C.pop; g.beginPath(); g.arc(x, y, 6 * u, 0, Math.PI * 2); g.fill()
  })
  g.globalAlpha = 1
  const [rx, ry] = P(v.pts[v.ref])
  const nt = seg(p, 0.55, 0.9)
  v.near.forEach((n, k) => {
    const a = easeBack(seg(nt, k / 12, k / 12 + 0.4))
    const [x, y] = P(v.pts[n.i])
    g.globalAlpha = seg(nt, k / 12, k / 12 + 0.4) * 0.5; g.strokeStyle = C.match; g.lineWidth = 2 * u; g.setLineDash([6 * u, 6 * u])
    g.beginPath(); g.moveTo(rx, ry); g.lineTo(x, y); g.stroke(); g.setLineDash([])
    g.globalAlpha = 1
    if (a <= 0) { g.fillStyle = C.pop; g.globalAlpha = 0.6 * appear; g.beginPath(); g.arc(x, y, 6 * u, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1; return }
    g.fillStyle = C.match; g.beginPath(); g.arc(x, y, 20 * u * a, 0, Math.PI * 2); g.fill()
    g.font = font(22 * u, 800); g.fillStyle = C.bg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n.rank), x, y + u)
    if (n.rank <= 5 && a > 0.9) label(g, n.label, x + 28 * u, y, { size: 24 * u })
  })
  const pulse = 1 + 0.25 * Math.sin(p * Math.PI * 6) * seg(p, 0.1, 0.4) * (1 - seg(p, 0.5, 0.6))
  g.globalAlpha = appear
  g.fillStyle = C.brandGlow; g.beginPath(); g.arc(rx, ry, 44 * u * pulse, 0, Math.PI * 2); g.fill()
  g.fillStyle = C.brand; g.beginPath(); g.arc(rx, ry, 18 * u, 0, Math.PI * 2); g.fill()
  g.strokeStyle = C.text; g.lineWidth = 4 * u; g.stroke()
  label(g, v.refLabel, rx, ry - 50 * u, { size: 30 * u, color: C.text, align: 'center' })
  g.restore()
  g.save(); g.globalAlpha = seg(p, 0.7, 1); g.font = font(22 * u, 500); g.fillStyle = C.muted; g.textAlign = 'left'
  g.fillText(`A flat map of many stats: distances are approximate. Numbers are true ranks.`, box.x, box.y + box.h - 12 * u)
  g.restore()
}

// ── Pitch: shots landing one by one ─────────────────────────────────────────────────────
function pitch(g, v, box, p, u) {
  const W = 68, H = 56
  const head = 64 * u
  const sc = Math.min(box.w / W, (box.h - head) / H)
  const ox = box.x + (box.w - W * sc) / 2, oy = box.y + head
  const P = (x, y) => [ox + x * sc, oy + y * sc]
  g.save()
  g.globalAlpha = seg(p, 0, 0.2)
  g.strokeStyle = 'rgba(255,255,255,0.3)'; g.lineWidth = 3 * u
  const rect = (x, y, w, h) => { const [a, b] = P(x, y); g.strokeRect(a, b, w * sc, h * sc) }
  rect(0, 0, W, 52.5); rect(13.84, 0, 40.32, 16.5); rect(24.84, 0, 18.32, 5.5)
  const [gx, gy] = P(30.34, 0); g.lineWidth = 8 * u; g.beginPath(); g.moveTo(gx, gy); g.lineTo(gx + 7.32 * sc, gy); g.stroke(); g.lineWidth = 3 * u
  const [sx, sy] = P(34, 11); g.fillStyle = 'rgba(255,255,255,0.3)'; g.beginPath(); g.arc(sx, sy, 4 * u, 0, Math.PI * 2); g.fill()
  g.beginPath(); g.arc(sx, sy, 9.15 * sc, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke()
  const [mx, my] = P(34, 52.5); g.beginPath(); g.arc(mx, my, 9.15 * sc, Math.PI, 2 * Math.PI); g.stroke()
  g.restore()
  const shots = v.shots.filter(s => s[0] <= 50)
  const order = shots.map((s, i) => ({ s, i })).sort((a, b) => (a.s[3] === 'g') - (b.s[3] === 'g') || a.i - b.i)
  let shown = 0, goals = 0, xg = 0
  order.forEach(({ s }, k) => {
    const a = seg(p, 0.2 + (k / order.length) * 0.6, 0.24 + (k / order.length) * 0.6)
    if (a <= 0) return
    shown++
    if (s[3] === 'g') goals++
    if (s[2] != null) xg += s[2]
    const [x, y] = P(s[1] * 0.68, s[0] * 1.05)
    const r = (5 + Math.sqrt(s[2] ?? 0.08) * 26) * u * easeBack(a)
    g.save()
    g.globalAlpha = s[3] === 'g' ? 0.95 : 0.4
    g.fillStyle = s[3] === 'g' ? C.goal : C.pop
    g.beginPath(); g.arc(x, y, Math.max(0, r), 0, Math.PI * 2); g.fill()
    if (s[3] === 'g') { g.strokeStyle = C.bg; g.lineWidth = 2 * u; g.stroke() }
    g.restore()
  })
  g.save()
  g.font = font(30 * u, 700); g.fillStyle = C.text; g.textBaseline = 'alphabetic'; g.textAlign = 'left'
  const hasXg = v.shots.some(s => s[2] != null)
  g.fillText(`${shown} shots`, box.x, box.y + 36 * u)
  const w1 = g.measureText(`${shown} shots`).width + 30 * u
  g.fillStyle = C.goal; g.fillText(`${goals} goals`, box.x + w1, box.y + 36 * u)
  if (hasXg) { const w2 = g.measureText(`${goals} goals`).width + 30 * u; g.fillStyle = C.sub; g.fillText(`${xg.toFixed(1)} xG`, box.x + w1 + w2, box.y + 36 * u) }
  g.restore()
}

// ── Lists, cards, steps, big numbers ────────────────────────────────────────────────────
function list(g, v, box, p, u) {
  let size = 38 * u, blocks
  for (; size >= 24 * u; size *= 0.92) {
    g.font = font(size, 500)
    blocks = v.items.map(t => wrapLines(g, t, box.w - 90 * u))
    const h = blocks.reduce((s, b) => s + b.length * size * 1.3 + size * 1.1, 0)
    if (h <= box.h) break
  }
  let y = box.y + 10 * u
  blocks.forEach((lines, i) => {
    const t = easeOut(stagger(p, i, blocks.length, 0.5))
    g.save(); g.globalAlpha = t
    g.font = font(size * 1.9, 400, DISPLAY); g.fillStyle = C.brand; g.textBaseline = 'alphabetic'
    g.fillText(String(i + 1), box.x, y + size * 1.35 + (1 - t) * 20 * u)
    g.font = font(size, 500); g.fillStyle = C.text
    lines.forEach((l, k) => g.fillText(l, box.x + 90 * u, y + size * (1 + k * 1.3) + (1 - t) * 20 * u))
    g.restore()
    y += lines.length * size * 1.3 + size * 1.1
  })
}

function card(g, v, box, p, u) {
  const facts = v.facts.slice(0, 3)
  if (!facts.length) return
  const row = box.w > box.h * 1.7
  const n = facts.length, gap = 24 * u
  const cw = row ? (box.w - gap * (n - 1)) / n : box.w, ch = row ? Math.min(box.h, 300 * u) : Math.min(230 * u, (box.h - gap * (n - 1)) / n)
  const y0 = box.y + (box.h - (row ? ch : ch * n + gap * (n - 1))) / 2
  facts.forEach((f, i) => {
    const t = easeOut(stagger(p, i, n, 0.5))
    const x = row ? box.x + i * (cw + gap) : box.x, y = row ? y0 : y0 + i * (ch + gap)
    g.save(); g.globalAlpha = t
    g.fillStyle = C.panel; roundRect(g, x, y + (1 - t) * 30 * u, cw, ch, 28 * u); g.fill()
    g.strokeStyle = C.line; g.lineWidth = 2 * u; g.stroke()
    g.fillStyle = C.brand; roundRect(g, x, y + (1 - t) * 30 * u, 8 * u, ch, 4 * u); g.fill()
    const px = x + 40 * u, py = y + (1 - t) * 30 * u, inner = cw - 70 * u
    const lab = fitText(g, f.label.toUpperCase(), { maxW: inner, maxLines: 1, size: 24 * u, weight: 800 })
    drawLines(g, lab, px, py + 26 * u, { color: C.muted })
    // Value, then its note: underneath when the card is tall enough, beside it when not.
    const vs = Math.min((ch - 70 * u) * (f.note && ch > 200 * u ? 0.6 : 0.9), 120 * u)
    const val = fitText(g, countUp(f.value, seg(t, 0.2, 1)), { maxW: inner * (f.note && ch <= 200 * u ? 0.55 : 1), maxLines: 1, size: vs, min: 30 * u, family: DISPLAY })
    const vy = py + 62 * u
    drawLines(g, val, px, vy, { color: C.text, lineH: 1 })
    if (f.note) {
      g.font = val.font
      const beside = ch <= 200 * u, vw = g.measureText(val.lines[0]).width
      const note = fitText(g, f.note, { maxW: beside ? inner - vw - 24 * u : inner, maxLines: beside ? 2 : 1, size: 24 * u, min: 18 * u, weight: 500 })
      drawLines(g, note, beside ? px + vw + 24 * u : px, beside ? vy + val.size * 0.45 - (note.lines.length * note.size * 1.2) / 2 : vy + val.size * 0.95 + 8 * u, { color: C.sub, lineH: 1.2 })
    }
    g.restore()
  })
}

function steps(g, v, box, p, u) {
  const n = v.steps.length, row = box.w > box.h * 1.9
  const gap = 56 * u
  const cw = row ? (box.w - gap * (n - 1)) / n : box.w, ch = row ? Math.min(box.h, 260 * u) : Math.min(170 * u, (box.h - gap * (n - 1)) / n)
  const y0 = box.y + (box.h - (row ? ch : ch * n + gap * (n - 1))) / 2
  v.steps.forEach((s, i) => {
    const t = easeOut(stagger(p, i, n, 0.45))
    const x = row ? box.x + i * (cw + gap) : box.x, y = row ? y0 : y0 + i * (ch + gap)
    g.save(); g.globalAlpha = t
    g.fillStyle = i === n - 1 ? 'rgba(124,58,237,0.22)' : C.panel; roundRect(g, x, y, cw, ch, 26 * u); g.fill()
    g.strokeStyle = i === n - 1 ? C.brand : C.line; g.lineWidth = 2 * u; g.stroke()
    g.font = font(72 * u, 400, DISPLAY); g.fillStyle = C.brand; g.textBaseline = 'middle'; g.textAlign = 'left'
    g.fillText(String(i + 1), x + 36 * u, y + ch / 2 + 4 * u)
    const tx = fitText(g, s, { maxW: cw - 140 * u, maxLines: 2, size: 40 * u, weight: 700 })
    drawLines(g, tx, x + 110 * u, y + ch / 2 - (tx.lines.length * tx.size * 1.12) / 2, { color: C.text })
    if (i < n - 1) {
      g.globalAlpha = seg(p, (i + 1) / n - 0.1, (i + 1) / n + 0.1)
      g.strokeStyle = C.brand; g.lineWidth = 4 * u; g.beginPath()
      if (row) { const ax = x + cw + 10 * u, ay = y + ch / 2; g.moveTo(ax, ay); g.lineTo(ax + gap - 20 * u, ay); g.lineTo(ax + gap - 34 * u, ay - 12 * u); g.moveTo(ax + gap - 20 * u, ay); g.lineTo(ax + gap - 34 * u, ay + 12 * u) }
      else { const ax = x + 70 * u, ay = y + ch + 8 * u; g.moveTo(ax, ay); g.lineTo(ax, ay + gap - 16 * u); g.lineTo(ax - 12 * u, ay + gap - 30 * u); g.moveTo(ax, ay + gap - 16 * u); g.lineTo(ax + 12 * u, ay + gap - 30 * u) }
      g.stroke()
    }
    g.restore()
  })
}

function bigstat(g, v, box, p, u) {
  const items = v.items.slice(0, 2), n = items.length
  const row = box.w > box.h * 1.7 && n > 1
  const cw = row ? box.w / n : box.w, ch = row ? box.h : box.h / n
  items.forEach((it, i) => {
    const t = seg(p, 0.05 + i * 0.2, 0.75 + i * 0.2)
    const x = row ? box.x + i * cw : box.x, y = row ? box.y : box.y + i * ch
    g.save(); g.globalAlpha = clamp(t * 3)
    const lab = fitText(g, it.label.toUpperCase(), { maxW: cw - 20 * u, maxLines: 1, size: 30 * u, weight: 800 })
    const valFit = fitText(g, it.value, { maxW: cw - 20 * u, maxLines: 1, size: Math.min(ch * 0.6, 300 * u), min: 60 * u, family: DISPLAY })
    const total = 40 * u + valFit.size * 0.95 + (it.note ? 50 * u : 0)
    const top = y + (ch - total) / 2
    g.letterSpacing = `${3 * u}px`
    drawLines(g, lab, x, top, { color: C.brand })
    g.letterSpacing = '0px'
    const shown = { ...valFit, lines: [countUp(it.value, easeOut(t))] }
    drawLines(g, shown, x - 4 * u, top + 40 * u, { color: C.text, lineH: 1 })
    if (it.note) drawLines(g, fitText(g, it.note, { maxW: cw - 20 * u, maxLines: 1, size: 30 * u, weight: 500 }), x, top + 46 * u + valFit.size * 0.95, { color: C.sub })
    g.restore()
  })
}

function outro(g, v, box, p, u, sb) {
  if (!sb.branding) return
  const t = easeOut(seg(p, 0, 0.6))
  const cx = box.x + box.w / 2
  g.save(); g.globalAlpha = t; g.textAlign = 'center'; g.textBaseline = 'alphabetic'
  g.font = font(30 * u, 900); g.fillStyle = C.sub; g.letterSpacing = `${8 * u}px`
  g.fillText('TRIVIVERSE', cx + 4 * u, box.y + box.h * 0.32)
  g.letterSpacing = '0px'
  g.font = font(150 * u, 400, DISPLAY); g.fillStyle = C.brand
  g.fillText('SCOUT LAB', cx, box.y + box.h * 0.32 + 150 * u)
  if (v.cta) {
    const cta = fitText(g, v.cta, { maxW: box.w * 0.92, maxLines: 2, size: 36 * u, weight: 600 })
    drawLines(g, cta, cx, box.y + box.h * 0.32 + 210 * u, { color: C.text, align: 'center', alpha: seg(p, 0.3, 0.8) })
  }
  g.restore()
}

export const PAINTERS = { bars, dumbbell, radar, strips, line, scatter, map, pitch, list, card, steps, bigstat, outro }

/** Draws a visual if there is a painter for it. */
export function paint(g, v, box, p, u, sb) {
  const fn = v && PAINTERS[v.type]
  if (!fn || box.w <= 0 || box.h <= 0) return false
  g.save()
  fn(g, v, box, clamp(p), u, sb)
  g.restore()
  return true
}

export { SANS }
