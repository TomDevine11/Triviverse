import { useMemo, useState } from 'react'
import { SUBJECT } from '../palette'
import { extent, fitLine, linear, pearson, ticks } from '../viz/scale'
import { TipRow, Tooltip } from '../viz/Figure'
import { useEntered, useReducedMotion, useWidth } from '../viz/hooks'

// Any stat against any other, drawn at the container's real width. Points carry
// { id, x, y, name, sub, short }; `colorOf` picks each point's colour and `marked` lights up a
// set of ids. Optional: `trend` draws the least-squares line and reports r; `diagonal` draws
// y = x (for actual-against-expected charts); `refY` a dashed reference level.
// Hover answers from the nearest point within reach, so small dots are easy to inspect.

export default function Scatter({ points, xLabel, yLabel, fx = v => v.toFixed(1), fy = v => v.toFixed(1), marked, named, onSelect, colorOf = () => '#8c89a3', label, trend = false, diagonal = false, refY = null, means = true }) {
  const [box, W] = useWidth(640, 300)
  const H = Math.round(Math.min(520, Math.max(300, W * 0.68)))
  const L = 52, R = 16, T = 16, B = 44
  const entered = useEntered(points.length)
  const still = useReducedMotion()
  const [tip, setTip] = useState(null)
  const sc = useMemo(() => {
    let ex = extent(points.map(p => p.x), 0.05) || [0, 1], ey = extent(points.map(p => p.y), 0.05) || [0, 1]
    if (diagonal) { const lo = Math.min(ex[0], ey[0]), hi = Math.max(ex[1], ey[1]); ex = [lo, hi]; ey = [lo, hi] }
    if (refY != null) ey = [Math.min(ey[0], refY), Math.max(ey[1], refY)]
    const sx = linear(ex, [L, W - R]), sy = linear(ey, [H - B, T])
    const xs = points.map(p => p.x), ys = points.map(p => p.y)
    const mean = a => a.reduce((s, v) => s + v, 0) / (a.length || 1)
    return { sx, sy, ex, ey, xt: ticks(ex[0], ex[1], W < 520 ? 4 : 6), yt: ticks(ey[0], ey[1], 5), mx: mean(xs), my: mean(ys), r: trend ? pearson(xs, ys) : null, fit: trend ? fitLine(xs, ys) : null }
  }, [points, W, H, diagonal, refY, trend])
  const order = [...points].sort((a, b) => (marked?.has?.(a.id) || marked?.includes?.(a.id) ? 1 : 0) - (marked?.has?.(b.id) || marked?.includes?.(b.id) ? 1 : 0))
  const isMarked = id => !!(marked?.has?.(id) || marked?.includes?.(id))
  const anyMarked = marked && (marked.size ?? marked.length) > 0
  const h = tip && points.find(p => p.id === tip.id)
  const labelled = [...new Set([...(named || []), ...(marked ? [...marked] : [])])].map(id => points.find(p => p.id === id)).filter(Boolean).slice(0, 14)
  const near = (x, y) => {
    let best = null, bd = 20 ** 2
    for (const p of points) { const d = (sc.sx(p.x) - x) ** 2 + (sc.sy(p.y) - y) ** 2; if (d < bd) { bd = d; best = p } }
    return best
  }
  return (
    <div ref={box} className="relative">
      <svg data-chart viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block w-full h-auto select-none" role="img" aria-label={label || `${points.length} points: ${yLabel} against ${xLabel}${sc.r != null ? `, correlation ${sc.r.toFixed(2)}` : ''}.`}
        onPointerLeave={() => setTip(null)}
        onPointerMove={e => {
          const rc = e.currentTarget.getBoundingClientRect(), p = near(((e.clientX - rc.left) / rc.width) * W, ((e.clientY - rc.top) / rc.height) * H)
          const b = box.current.getBoundingClientRect()
          setTip(p ? { id: p.id, x: e.clientX - b.left, y: e.clientY - b.top } : null)
        }}
        onClick={() => { if (h && onSelect) onSelect(h) }}>
        {sc.xt.map(t => <g key={`x${t}`}><line x1={sc.sx(t)} x2={sc.sx(t)} y1={T} y2={H - B} className="stroke-border" /><text x={sc.sx(t)} y={H - B + 16} textAnchor="middle" className="fill-muted text-[11px] tabular-nums">{fx(t)}</text></g>)}
        {sc.yt.map(t => <g key={`y${t}`}><line x1={L} x2={W - R} y1={sc.sy(t)} y2={sc.sy(t)} className="stroke-border" /><text x={L - 8} y={sc.sy(t)} textAnchor="end" dominantBaseline="middle" className="fill-muted text-[11px] tabular-nums">{fy(t)}</text></g>)}
        {means && !diagonal && <>
          <line x1={sc.sx(sc.mx)} x2={sc.sx(sc.mx)} y1={T} y2={H - B} className="stroke-inert" strokeDasharray="4 4" />
          <line x1={L} x2={W - R} y1={sc.sy(sc.my)} y2={sc.sy(sc.my)} className="stroke-inert" strokeDasharray="4 4" />
        </>}
        {diagonal && <line x1={sc.sx(sc.ex[0])} y1={sc.sy(sc.ex[0])} x2={sc.sx(sc.ex[1])} y2={sc.sy(sc.ex[1])} className="stroke-muted" strokeDasharray="5 4" />}
        {refY != null && <line x1={L} x2={W - R} y1={sc.sy(refY)} y2={sc.sy(refY)} stroke={SUBJECT} strokeDasharray="5 4" strokeWidth="1.5" />}
        {sc.fit && <line x1={sc.sx(sc.ex[0])} y1={sc.sy(sc.fit.a + sc.fit.b * sc.ex[0])} x2={sc.sx(sc.ex[1])} y2={sc.sy(sc.fit.a + sc.fit.b * sc.ex[1])} stroke={SUBJECT} strokeWidth="2" strokeOpacity="0.8"
          pathLength="1" style={{ strokeDasharray: 1, strokeDashoffset: entered || still ? 0 : 1 }} className="lab-draw" />}
        <text x={W - R} y={H - 8} textAnchor="end" className="fill-secondary text-[12px] font-semibold">{xLabel} →</text>
        <text x={14} y={T} transform={`rotate(-90 14 ${T})`} textAnchor="end" className="fill-secondary text-[12px] font-semibold">{yLabel} →</text>
        {order.map((p, k) => {
          const on = isMarked(p.id), c = p.subject ? SUBJECT : colorOf(p)
          return <circle key={p.id} r={p.subject ? 7 : on ? 5.5 : 3.6} fill={c} fillOpacity={anyMarked && !on && !p.subject ? 0.22 : 0.85}
            stroke={on || p.subject ? '#100e1c' : 'none'} strokeWidth={on || p.subject ? 1.5 : 0} className="lab-mark"
            style={{ transform: `translate(${sc.sx(p.x)}px, ${sc.sy(p.y)}px) scale(${entered || still ? (h?.id === p.id ? 1.5 : 1) : 0})`, transitionDelay: entered || still ? '0ms' : `${Math.min(500, k)}ms` }} />
        })}
        {labelled.map(p => {
          const left = sc.sx(p.x) > W * 0.78
          return <text key={`l${p.id}`} x={sc.sx(p.x) + (left ? -9 : 9)} y={sc.sy(p.y) + 4} textAnchor={left ? 'end' : 'start'} paintOrder="stroke" strokeWidth="3.5"
            className="stroke-board fill-primary text-[11.5px] font-semibold pointer-events-none">{p.short}</text>
        })}
        {sc.r != null && <text x={L + 8} y={T + 14} className="fill-secondary text-[11.5px] font-semibold tabular-nums">r = {sc.r.toFixed(2)} · n = {points.length.toLocaleString('en-GB')}</text>}
      </svg>
      {h && <Tooltip x={tip.x} y={tip.y} width={W}>
        <b className="block text-title text-primary">{h.name}</b>
        {h.sub && <span className="block text-muted pb-1">{h.sub}</span>}
        <TipRow label={xLabel} value={fx(h.x)} strong />
        <TipRow label={yLabel} value={fy(h.y)} strong />
      </Tooltip>}
    </div>
  )
}
