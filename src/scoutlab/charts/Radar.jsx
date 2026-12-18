import { useState } from 'react'
import { MATCH, SUBJECT } from '../palette'
import { fmt, ordinal } from '../lab'
import { useTween } from '../kit'

const W = 520, H = 440, CX = W / 2, CY = H / 2, R = 150

/** Percentile radar for two players. Axis order groups stats by dimension. */
export default function Radar({ axes, a, b, names }) {
  const [hover, setHover] = useState(null)
  const ta = useTween(axes.map(x => a.pct[x.i] ?? 0)), tb = useTween(axes.map(x => b.pct[x.i] ?? 0))
  const n = axes.length
  const at = (i, r) => { const t = -Math.PI / 2 + (i * 2 * Math.PI) / n; return [CX + r * Math.cos(t), CY + r * Math.sin(t)] }
  const poly = vals => vals.map((v, i) => at(i, (v / 100) * R).map(x => x.toFixed(1)).join()).join(' ')
  const h = hover == null ? null : axes[hover]
  return (
    <div>
      <svg data-chart viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Radar of percentiles for ${names[0]} and ${names[1]}. Every value is in the table below.`} onPointerLeave={() => setHover(null)}>
        {[25, 50, 75, 100].map(p => <circle key={p} cx={CX} cy={CY} r={(p / 100) * R} fill="none" strokeWidth="1" className={p === 50 ? 'stroke-inert' : 'stroke-border'} />)}
        {axes.map((x, i) => { const [ex, ey] = at(i, R); return <line key={x.key} x1={CX} y1={CY} x2={ex} y2={ey} strokeWidth="1" className={hover === i ? 'stroke-muted' : 'stroke-border'} /> })}
        <polygon points={poly(tb)} fill={MATCH} fillOpacity="0.16" stroke={MATCH} strokeWidth="2" strokeLinejoin="round" />
        <polygon points={poly(ta)} fill={SUBJECT} fillOpacity="0.16" stroke={SUBJECT} strokeWidth="2" strokeLinejoin="round" />
        {axes.map((x, i) => {
          const [bx, by] = at(i, (tb[i] / 100) * R), [ax, ay] = at(i, (ta[i] / 100) * R), [lx, ly] = at(i, R + 16)
          const c = Math.cos(-Math.PI / 2 + (i * 2 * Math.PI) / n)
          return (
            <g key={x.key}>
              {b.pct[x.i] != null && <circle cx={bx} cy={by} r={hover === i ? 5.5 : 4} fill={MATCH} className="stroke-board" strokeWidth="2" />}
              {a.pct[x.i] != null && <circle cx={ax} cy={ay} r={hover === i ? 5.5 : 4} fill={SUBJECT} className="stroke-board" strokeWidth="2" />}
              <text x={lx} y={ly} dy="4" textAnchor={Math.abs(c) < 0.2 ? 'middle' : c > 0 ? 'start' : 'end'} className={`text-[17px] sm:text-[13px] font-medium ${hover === i ? 'fill-primary' : 'fill-muted'}`}>{x.short}</text>
              {(() => { const [p1, p2] = [at(i - 0.5, R + 45), at(i + 0.5, R + 45)]; return <path d={`M${CX},${CY}L${p1}L${p2}Z`} fill="transparent" onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)} /> })()}
            </g>
          )
        })}
      </svg>
      <p className="min-h-[2.6rem] text-center text-caption text-muted" aria-hidden="true">
        {h ? <><b className="text-primary">{h.label}</b><br />
          <span className="tabular-nums">{names[0]} {fmt(a.p.v[h.i], h)} ({a.pct[h.i] == null ? 'n/a' : ordinal(a.pct[h.i])}) · {names[1]} {fmt(b.p.v[h.i], h)} ({b.pct[h.i] == null ? 'n/a' : ordinal(b.pct[h.i])})</span></>
          : 'Outer edge = 100th percentile. The brighter ring is the middle player.'}
      </p>
    </div>
  )
}
