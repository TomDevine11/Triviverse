import { useLayoutEffect, useRef, useState } from 'react'
import { GOAL } from '../palette'

// League position after every match (1 at the top), with the results underneath.
// `series` rows: { date, opp, home, gf, ga, pos }.
const H = 230, L = 52, R = 12, T = 14, B = 46
const RES = { W: GOAL, D: '#8c89a3', L: '#e24d8b' }

export default function PositionChart({ series, teams, oppName }) {
  const box = useRef(null), [W, setW] = useState(640), [hover, setHover] = useState(null)
  useLayoutEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const n = series.length
  const x = i => L + (n === 1 ? 0.5 : i / (n - 1)) * (W - L - R)
  const y = p => T + ((p - 1) / (teams - 1)) * (H - T - B)
  const res = m => m.gf > m.ga ? 'W' : m.gf === m.ga ? 'D' : 'L'
  const ticks = [1, 4, Math.round(teams / 2), teams - 2, teams].filter((v, i, a) => a.indexOf(v) === i)
  const cell = Math.min(14, (W - L - R) / n - 2)
  const h = hover != null ? series[hover] : null
  const half = (W - L - R) / (2 * Math.max(1, n - 1))
  return (
    <div ref={box} className="relative">
      <svg data-chart viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block w-full h-auto" role="img"
        aria-label={`League position after each match: from ${series[0]?.pos ?? '?'} to ${series.at(-1)?.pos ?? '?'}. ${series.filter(m => res(m) === 'W').length} wins, ${series.filter(m => res(m) === 'D').length} draws, ${series.filter(m => res(m) === 'L').length} defeats.`}>
        {ticks.map(t => <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="stroke-border" />
          <text x={L - 8} y={y(t)} textAnchor="end" dominantBaseline="middle" className="fill-muted text-[12px] tabular-nums">{t}</text>
        </g>)}
        <polyline points={series.map((m, i) => `${x(i)},${y(m.pos)}`).join(' ')} fill="none" className="stroke-brand-bright" strokeWidth="2" strokeLinejoin="round" />
        {h && <circle cx={x(hover)} cy={y(h.pos)} r="5" className="fill-brand-bright stroke-board" strokeWidth="2" />}
        {series.map((m, i) => <rect key={i} x={x(i) - cell / 2} y={H - B + 14} width={cell} height={cell} rx="2.5" fill={RES[res(m)]} fillOpacity={hover === i ? 1 : 0.8} />)}
        <text x={L - 8} y={H - B + 14 + cell / 2} textAnchor="end" dominantBaseline="middle" className="fill-muted text-[11px]">Result</text>
        <text x={W - R} y={H - 4} textAnchor="end" className="fill-muted text-[11px]">match {n} →</text>
      </svg>
      <div className="absolute inset-0" onPointerLeave={() => setHover(null)}>
        {series.map((m, i) => <span key={i} className="absolute inset-y-0" style={{ left: `${((x(i) - half) / W) * 100}%`, width: `${((2 * half) / W) * 100}%` }} onPointerEnter={() => setHover(i)} />)}
      </div>
      {h && <div className="lab-pop pointer-events-none absolute top-0 rounded-lg border border-border-strong bg-surface px-3 py-2 shadow-float text-caption text-secondary whitespace-nowrap"
        style={{ left: `${(x(hover) / W) * 100}%`, transform: `translateX(-${(x(hover) / W) * 100}%)` }}>
        <b className="text-title text-primary">{res(h)} {h.gf}–{h.ga}</b> {h.home ? 'v' : 'at'} {oppName(h.opp)}<br />
        <span className="tabular-nums">{new Date(h.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} · {ordinalPos(h.pos)} after match {hover + 1}</span>
      </div>}
    </div>
  )
}

const ordinalPos = n => { const t = n % 100; return `${n}${t > 10 && t < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}` }
