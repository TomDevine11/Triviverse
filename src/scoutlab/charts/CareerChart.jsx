import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { LEAGUE_COLOR } from '../palette'
import { FOCUS } from '../kit'

// One footballer, season by season. `points` = [{ label, value, sub, league, solid }].
// Hollow dots are seasons under 900 minutes: shown, but not to be trusted much.
const H = 260, L = 44, R = 16, T = 20, B = 34

export default function CareerChart({ points, unit, zero, selected, onSelect, format = v => v.toFixed(2) }) {
  const [hover, setHover] = useState(null)
  // Drawn at the container's real width, so text stays its true size on any screen.
  const box = useRef(null), [W, setW] = useState(640)
  useLayoutEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const { xs, y, ticks } = useMemo(() => {
    const vals = points.map(p => p.value).filter(v => v != null)
    let lo = Math.min(...vals, zero ?? Infinity), hi = Math.max(...vals, zero ?? -Infinity)
    if (hi - lo < 1e-6) { lo -= 1; hi += 1 }
    const pad = (hi - lo) * 0.12; lo -= pad; hi += pad
    const step = niceStep((hi - lo) / 4)
    const t = []
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) t.push(+v.toFixed(6))
    const n = points.length
    return { xs: points.map((_, i) => n === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (n - 1)), y: v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B), ticks: t }
  }, [points, zero, W])
  const line = points.map((p, i) => p.value == null ? null : `${xs[i]},${y(p.value)}`).filter(Boolean)
  const h = hover ?? selected // highlighted point; the tooltip itself only on hover or focus
  return (
    <div ref={box} className="relative">
      <svg data-chart viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block w-full h-auto" role="img" aria-label={points.map(p => `${p.label}: ${p.value == null ? 'not measured' : format(p.value)}`).join('; ')}>
        {ticks.map(t => <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className={t === zero ? 'stroke-inert' : 'stroke-border'} strokeWidth="1" strokeDasharray={t === zero ? '4 4' : undefined} />
          <text x={L - 8} y={y(t)} textAnchor="end" dominantBaseline="middle" className="fill-muted text-[12px] tabular-nums">{format(t)}</text>
        </g>)}
        {zero != null && <text x={L + 6} y={y(zero) - 6} className="fill-muted text-[12px]">league average</text>}
        <polyline points={line.join(' ')} fill="none" className="stroke-brand-bright" strokeWidth="2" strokeLinejoin="round" />
        {points.map((p, i) => p.value != null && (
          <g key={p.label} className="lab-mark">
            <circle cx={xs[i]} cy={y(p.value)} r={i === h ? 7 : 5.5} fill={p.solid ? LEAGUE_COLOR[p.league] : undefined} className={p.solid ? '' : 'fill-board'}
              stroke={LEAGUE_COLOR[p.league]} strokeWidth="2.5" />
          </g>
        ))}
        {points.map((p, i) => <text key={p.label} x={xs[i]} y={H - 12} textAnchor="middle" className={`text-[12px] tabular-nums ${i === h ? 'fill-primary font-semibold' : 'fill-muted'}`}>{p.label.slice(2)}</text>)}
      </svg>
      <div className="absolute inset-0 flex" style={{ paddingLeft: `${(L / W) * 100}%`, paddingRight: `${(R / W) * 100}%` }}>
        {points.map((p, i) => (
          <button key={p.label} type="button" aria-label={`${p.label}, ${p.sub}: ${p.value == null ? 'not measured' : format(p.value)}`} aria-pressed={i === selected}
            onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} onClick={() => onSelect?.(i)}
            className={`flex-1 h-full rounded-md ${FOCUS}`} />
        ))}
      </div>
      {hover != null && points[h] && <div className="lab-pop pointer-events-none absolute top-0 rounded-lg border border-border-strong bg-surface px-3 py-2 shadow-float text-caption text-secondary whitespace-nowrap"
        style={{ left: `${(xs[h] / W) * 100}%`, transform: `translateX(-${(xs[h] / W) * 100}%)` }}>
        <b className="text-title text-primary">{points[h].label}</b> <span className="tabular-nums">{points[h].value == null ? 'n/a' : format(points[h].value)}{unit ? ` ${unit}` : ''}</span><br />{points[h].sub}
      </div>}
    </div>
  )
}

function niceStep(raw) {
  const p = 10 ** Math.floor(Math.log10(raw)), f = raw / p
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p
}
