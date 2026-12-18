import { useMemo, useState } from 'react'
import { SUBJECT } from '../palette'

// Any stat against any other. Points carry { id, x, y, name, sub, tone }; `tone` picks a
// highlight (subject or a position colour) and `mark` lights up a set of ids.
const W = 640, H = 460, L = 52, R = 16, T = 16, B = 44

export default function Scatter({ points, xLabel, yLabel, fx, fy, marked, named, onSelect, colorOf, label }) {
  const [hover, setHover] = useState(null)
  const sc = useMemo(() => {
    const ext = (k, f) => {
      const v = points.map(p => p[k]).filter(x => x != null)
      let lo = Math.min(...v), hi = Math.max(...v)
      if (hi - lo < 1e-9) { lo -= 1; hi += 1 }
      const pad = (hi - lo) * 0.05
      return [lo - pad, hi + pad, f]
    }
    const [x0, x1] = ext('x'), [y0, y1] = ext('y')
    const sx = v => L + ((v - x0) / (x1 - x0)) * (W - L - R), sy = v => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B)
    const ticks = (a, b) => { const s = step((b - a) / 5), t = []; for (let v = Math.ceil(a / s) * s; v <= b; v += s) t.push(+v.toFixed(6)); return t }
    const mean = k => points.reduce((s, p) => s + p[k], 0) / points.length
    return { sx, sy, xt: ticks(x0, x1), yt: ticks(y0, y1), mx: mean('x'), my: mean('y') }
  }, [points])
  const h = hover && points.find(p => p.id === hover)
  const order = [...points].sort((a, b) => (marked?.has(a.id) ? 1 : 0) - (marked?.has(b.id) ? 1 : 0))
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto select-none" role="img" aria-label={label}>
        {sc.xt.map(t => <g key={`x${t}`}><line x1={sc.sx(t)} x2={sc.sx(t)} y1={T} y2={H - B} className="stroke-border" /><text x={sc.sx(t)} y={H - B + 16} textAnchor="middle" className="fill-muted text-[11px] tabular-nums">{fx(t)}</text></g>)}
        {sc.yt.map(t => <g key={`y${t}`}><line x1={L} x2={W - R} y1={sc.sy(t)} y2={sc.sy(t)} className="stroke-border" /><text x={L - 8} y={sc.sy(t)} textAnchor="end" dominantBaseline="middle" className="fill-muted text-[11px] tabular-nums">{fy(t)}</text></g>)}
        <line x1={sc.sx(sc.mx)} x2={sc.sx(sc.mx)} y1={T} y2={H - B} className="stroke-inert" strokeDasharray="4 4" />
        <line x1={L} x2={W - R} y1={sc.sy(sc.my)} y2={sc.sy(sc.my)} className="stroke-inert" strokeDasharray="4 4" />
        <text x={W - R} y={H - 8} textAnchor="end" className="fill-secondary text-[12px] font-semibold">{xLabel} →</text>
        <text x={14} y={T} transform={`rotate(-90 14 ${T})`} textAnchor="end" className="fill-secondary text-[12px] font-semibold">{yLabel} →</text>
        {order.map(p => {
          const on = marked?.has(p.id), c = colorOf(p)
          return <circle key={p.id} cx={sc.sx(p.x)} cy={sc.sy(p.y)} r={on ? 6 : 3.6} fill={c} fillOpacity={marked?.size && !on ? 0.22 : 0.8}
            stroke={on ? SUBJECT : 'none'} strokeWidth={on ? 2.5 : 0} className="lab-mark cursor-pointer"
            style={{ transform: 'translateZ(0)' }}
            onPointerEnter={() => setHover(p.id)} onPointerLeave={() => setHover(null)} onClick={() => onSelect?.(p)} />
        })}
        {[...new Set([...(named || []), ...(marked || [])])].map(id => points.find(p => p.id === id)).filter(Boolean).map(p => {
          const left = sc.sx(p.x) > W * 0.8
          return <text key={`l${p.id}`} x={sc.sx(p.x) + (left ? -9 : 9)} y={sc.sy(p.y) + 4} textAnchor={left ? 'end' : 'start'}
            className={`stroke-board text-[12px] font-semibold pointer-events-none ${marked?.has(p.id) || !marked?.size ? 'fill-primary' : 'fill-muted'}`} paintOrder="stroke" strokeWidth="3">{p.short}</text>
        })}
      </svg>
      {h && <div className="lab-pop pointer-events-none absolute rounded-lg border border-border-strong bg-surface px-3 py-2 shadow-float text-caption text-secondary whitespace-nowrap"
        style={{ left: `${(sc.sx(h.x) / W) * 100}%`, transform: `translateX(-${(sc.sx(h.x) / W) * 100}%)`, top: `calc(${(sc.sy(h.y) / H) * 100}% - 4.5rem)` }}>
        <b className="text-title text-primary">{h.name}</b><br />{h.sub}<br /><span className="tabular-nums">{xLabel}: {fx(h.x)} · {yLabel}: {fy(h.y)}</span>
      </div>}
    </div>
  )
}

function step(raw) {
  const p = 10 ** Math.floor(Math.log10(raw)), f = raw / p
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p
}
