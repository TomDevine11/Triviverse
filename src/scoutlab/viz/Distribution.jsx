import { useMemo, useState } from 'react'
import { MATCH, SUBJECT } from '../palette'
import { beeswarm, extent, kde, linear, ordinalOf, percentileOf, summary, ticks } from './scale'
import { TipRow, Tooltip } from './Figure'
import { useEntered, useReducedMotion, useWidth } from './hooks'

// Where a player sits in the actual distribution, not just a percentile number.
//
// DistributionRows: one row per stat. The grey shape is the density of the comparison
// population; the darker band is its middle half (25th to 75th percentile) with the median
// marked; the purple marker is the reference player (and amber a second player). The
// percentile on the right counts the population, so a long tail shows as a long tail.

const POP_FILL = 'rgba(140, 137, 163, 0.20)'
const POP_LINE = 'rgba(140, 137, 163, 0.55)'

/**
 * rows: [{ key, label, values (population, any units), a, b, format, invert, note }]
 * `invert` means lower is better: the percentile is turned round so 90th always reads good.
 */
export function DistributionRows({ rows, names = [], labelWidth = 150 }) {
  const [box, W] = useWidth(640, 300)
  const narrow = W < 520
  const LW = narrow ? 0 : labelWidth, PW = narrow ? 64 : 92
  const rowH = narrow ? 64 : 46
  const H = rows.length * rowH + 26
  const entered = useEntered(rows.map(r => `${r.key}${r.a}`).join())
  const still = useReducedMotion()
  const [hover, setHover] = useState(null)
  const prepared = useMemo(() => rows.map(r => {
    const s = summary(r.values)
    if (!s) return { ...r, s: null }
    const dom = extent([s.sorted[Math.floor(s.n * 0.005)], s.sorted[Math.ceil(s.n * 0.995) - 1], r.a, r.b], 0.06)
    const dens = kde(s.sorted, dom, 56)
    const peak = Math.max(...dens.map(d => d[1]), 1e-9)
    const pct = v => { const p = percentileOf(v, s.sorted); return p == null ? null : r.invert ? 100 - p : p }
    return { ...r, s, dom, dens, peak, pa: pct(r.a), pb: r.b != null ? pct(r.b) : null }
  }), [rows])
  const x0 = LW + 8, x1 = W - PW - 8
  return (
    <div ref={box} className="relative">
      <svg data-chart viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block w-full h-auto" role="img"
        aria-label={prepared.map(r => `${r.label}: ${names[0] || 'player'} ${r.pa == null ? 'not measured' : `${ordinalOf(r.pa)} percentile`}${r.b != null ? `, ${names[1] || 'second player'} ${r.pb == null ? 'not measured' : `${ordinalOf(r.pb)} percentile`}` : ''}`).join('; ')}
        onPointerLeave={() => setHover(null)}>
        {prepared.map((r, k) => {
          const top = k * rowH + (narrow ? 22 : 8), mid = top + (narrow ? 22 : 18), amp = narrow ? 18 : 16
          if (!r.s) return <g key={r.key}><text x={narrow ? 0 : LW} y={top + 12} textAnchor={narrow ? 'start' : 'end'} className="fill-secondary text-[12px]">{r.label}</text><text x={x0} y={mid + 4} className="fill-muted text-[11px]">No population data</text></g>
          const sx = linear(r.dom, [x0, x1])
          const area = `M${sx(r.dens[0][0])},${mid} ` + r.dens.map(([x, d]) => `L${sx(x).toFixed(1)},${(mid - (d / r.peak) * amp).toFixed(1)}`).join(' ') + ` L${sx(r.dens.at(-1)[0])},${mid} Z`
          const clampX = v => Math.max(x0, Math.min(x1, sx(v)))
          return (
            <g key={r.key} onPointerEnter={() => setHover(k)}>
              <rect x="0" y={top - 6} width={W} height={rowH} fill="transparent" />
              {k > 0 && <line x1={narrow ? 0 : 0} x2={W} y1={top - 6} y2={top - 6} className="stroke-border" />}
              <text x={narrow ? 0 : LW} y={narrow ? top - 8 + 12 : mid + 4} textAnchor={narrow ? 'start' : 'end'} className={`text-[12px] ${hover === k ? 'fill-primary font-semibold' : 'fill-secondary'}`}>{r.label}</text>
              <path d={area} fill={POP_FILL} stroke={POP_LINE} strokeWidth="1" />
              <rect x={sx(r.s.q1)} y={mid - 2} width={Math.max(1, sx(r.s.q3) - sx(r.s.q1))} height="4" rx="2" fill="rgba(185,184,198,0.55)" />
              <line x1={sx(r.s.median)} x2={sx(r.s.median)} y1={mid - 6} y2={mid + 6} className="stroke-secondary" strokeWidth="1.5" />
              {r.b != null && <Marker x={clampX(r.b)} y={mid} color={MATCH} entered={entered || still} from={x0} />}
              {r.a != null && <Marker x={clampX(r.a)} y={mid} color={SUBJECT} entered={entered || still} from={x0} big />}
              <text x={W - 2} y={mid + 5} textAnchor="end" className="tabular-nums">
                <tspan className="fill-primary text-[15px] font-bold">{r.pa == null ? '–' : Math.round(r.pa)}</tspan>
                {r.b != null && <tspan className="fill-muted text-[13px] font-semibold" dx="6">{r.pb == null ? '–' : Math.round(r.pb)}</tspan>}
              </text>
            </g>
          )
        })}
        <text x={W - 2} y={H - 4} textAnchor="end" className="fill-muted text-[10px]">percentile</text>
      </svg>
      {hover != null && prepared[hover]?.s && (
        <Tooltip x={Math.min(W - 40, W * 0.55)} y={hover * rowH + 30} width={W}>
          <b className="block text-title text-primary pb-1">{prepared[hover].label}</b>
          {prepared[hover].a != null && <TipRow label={names[0] || 'Player'} value={`${prepared[hover].format(prepared[hover].a)} · ${ordinalOf(prepared[hover].pa)}`} strong />}
          {prepared[hover].b != null && <TipRow label={names[1] || 'Second'} value={`${prepared[hover].format(prepared[hover].b)} · ${ordinalOf(prepared[hover].pb)}`} />}
          <TipRow label="Median" value={prepared[hover].format(prepared[hover].s.median)} />
          <TipRow label="Middle half" value={`${prepared[hover].format(prepared[hover].s.q1)} to ${prepared[hover].format(prepared[hover].s.q3)}`} />
          <TipRow label="Compared" value={prepared[hover].s.n.toLocaleString('en-GB')} />
          {prepared[hover].invert && <span className="block pt-1 text-muted">Lower is better here; the percentile is turned round.</span>}
        </Tooltip>
      )}
    </div>
  )
}

function Marker({ x, y, color, entered, from, big }) {
  return (
    <g className="lab-mark" style={{ transform: `translate(${entered ? x : from}px, ${y}px)`, opacity: entered ? 1 : 0 }}>
      <line x1="0" x2="0" y1={big ? -13 : -10} y2={big ? 13 : 10} stroke={color} strokeWidth="2" strokeLinecap="round" />
      <circle r={big ? 5.5 : 4.5} fill={color} className="stroke-board" strokeWidth="2" />
    </g>
  )
}

/**
 * Beeswarm: every member of the population as a dot along one stat, a box summary underneath
 * and named players picked out. points: [{ id, value, name, sub }]; highlight: Map id → { color, label }.
 */
export function Beeswarm({ points, highlight = new Map(), format = v => v.toFixed(2), axisLabel, onSelect, height }) {
  const [box, W] = useWidth(680, 300)
  const r = W < 520 ? 2.6 : 3.2
  const H = height ?? (W < 520 ? 200 : 230)
  const pad = 18, boxY = H - 46
  const entered = useEntered(points.length)
  const still = useReducedMotion()
  const [tip, setTip] = useState(null)
  const s = useMemo(() => summary(points.map(p => p.value)), [points])
  const dom = useMemo(() => extent(points.map(p => p.value), 0.04), [points])
  const sx = dom ? linear(dom, [pad, W - pad]) : null
  const swarm = useMemo(() => sx ? beeswarm(points.map(p => p.value == null ? null : sx(p.value)), r, (boxY - 24) / 2) : [], [points, sx, r, boxY])
  if (!s || !sx) return null
  const mid = (boxY - 8) / 2 + 6
  const byI = new Map(swarm.map(d => [d.i, d]))
  const named = [...highlight.keys()].map(id => points.findIndex(p => p.id === id)).filter(i => i >= 0 && byI.has(i))
  return (
    <div ref={box} className="relative">
      <svg data-chart viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block w-full h-auto" role="img"
        aria-label={`${points.length} players along ${axisLabel || 'this stat'}. Median ${format(s.median)}, middle half ${format(s.q1)} to ${format(s.q3)}.`}
        onPointerLeave={() => setTip(null)}
        onPointerMove={e => {
          const rc = e.currentTarget.getBoundingClientRect(), x = ((e.clientX - rc.left) / rc.width) * W, y = ((e.clientY - rc.top) / rc.height) * H
          let best = null, bd = 14 ** 2
          for (const d of swarm) { const dd = (d.x - x) ** 2 + (mid + d.y - y) ** 2; if (dd < bd) { bd = dd; best = d.i } }
          setTip(best == null ? null : { i: best, x: e.clientX - rc.left, y: e.clientY - rc.top })
        }}
        onClick={() => { if (tip && onSelect) onSelect(points[tip.i]) }}>
        {ticks(dom[0], dom[1], W < 520 ? 4 : 6).map(t => <g key={t}>
          <line x1={sx(t)} x2={sx(t)} y1={8} y2={boxY + 10} className="stroke-border" strokeDasharray="2 4" />
          <text x={sx(t)} y={H - 6} textAnchor="middle" className="fill-muted text-[11px] tabular-nums">{format(t)}</text>
        </g>)}
        {swarm.map(d => {
          const hl = highlight.get(points[d.i].id)
          if (hl) return null
          return <circle key={points[d.i].id} r={r} fill="#8c89a3" fillOpacity={tip?.i === d.i ? 1 : 0.5}
            className="lab-mark" style={{ transform: `translate(${d.x}px, ${entered || still ? mid + d.y : mid}px)`, opacity: entered || still ? 1 : 0, transitionDelay: still ? '0ms' : `${Math.round((d.x / W) * 400)}ms` }} />
        })}
        {named.map(i => {
          const d = byI.get(i), hl = highlight.get(points[i].id)
          return <circle key={`h${points[i].id}`} cx={d.x} cy={mid + d.y} r={r + 2.6} fill={hl.color} className="stroke-board" strokeWidth="1.5" />
        })}
        {named.slice(0, 6).map((i, k) => {
          const d = byI.get(i), hl = highlight.get(points[i].id), left = d.x > W * 0.7
          return <text key={`t${points[i].id}`} x={d.x + (left ? -9 : 9)} y={Math.max(12, mid + d.y - 8 - (k % 2) * 12)} textAnchor={left ? 'end' : 'start'} paintOrder="stroke" strokeWidth="3.5" className="stroke-board fill-primary text-[11px] font-semibold pointer-events-none">{hl.label}</text>
        })}
        {/* Box summary: whiskers to the 5th and 95th percentiles, box the middle half. */}
        <g transform={`translate(0 ${boxY})`}>
          {(() => { const p5 = s.sorted[Math.floor(s.n * 0.05)], p95 = s.sorted[Math.min(s.n - 1, Math.ceil(s.n * 0.95) - 1)]; return <line x1={sx(p5)} x2={sx(p95)} y1="6" y2="6" className="stroke-muted" /> })()}
          <rect x={sx(s.q1)} y="0" width={Math.max(2, sx(s.q3) - sx(s.q1))} height="12" rx="3" fill="rgba(140,137,163,0.25)" className="stroke-muted" />
          <line x1={sx(s.median)} x2={sx(s.median)} y1="-2" y2="14" className="stroke-primary" strokeWidth="2" />
          <text x={sx(s.median)} y="27" textAnchor="middle" className="fill-muted text-[10px]">median</text>
        </g>
      </svg>
      {tip && <Tooltip x={tip.x} y={tip.y} width={W}>
        <b className="block text-title text-primary">{points[tip.i].name}</b>
        {points[tip.i].sub && <span className="block text-muted pb-1">{points[tip.i].sub}</span>}
        <TipRow label={axisLabel || 'Value'} value={format(points[tip.i].value)} strong />
        <TipRow label="Percentile" value={ordinalOf(percentileOf(points[tip.i].value, s.sorted))} />
      </Tooltip>}
    </div>
  )
}
