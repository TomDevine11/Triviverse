import { useState } from 'react'
import { seriesColor } from './colors'
import { extent, linear, ticks } from './scale'
import { TipRow, Tooltip } from './Figure'
import { useEntered, useReducedMotion, useWidth } from './hooks'

// Lines: multi-series trajectories with annotations, and parallel coordinates.
// Series colours follow the entity in a fixed order (the reference is always purple), never
// its rank, so a filter that drops one series doesn't repaint the others.


/**
 * Trajectory: series = [{ key, label, points: [{ x, y, label?, hollow? }], dashed? }], with x a
 * shared index (match number, season number…). `xLabels` names ticks; `annotations`:
 * [{ x, label }] draws a labelled marker line; `band`: { lo, hi, label } shades a range.
 */
export function Trajectory({ series, xLabels, yFormat = v => v.toFixed(1), yLabel, annotations = [], band, invert = false, height, zeroLine, yDomain }) {
  const [box, W] = useWidth(680, 300)
  const H = height ?? (W < 520 ? 240 : 290)
  const L = 46, R = 22, T = 18, B = 34
  const entered = useEntered(series.map(s => s.key + s.points.length).join())
  const still = useReducedMotion()
  const [tip, setTip] = useState(null)
  const xs = series.flatMap(s => s.points.map(p => p.x))
  const ex = extent(xs) || [0, 1]
  const ey = yDomain || extent([...series.flatMap(s => s.points.map(p => p.y)), band?.lo, band?.hi, zeroLine], 0.08) || [0, 1]
  const sx = linear([Math.min(...xs), Math.max(...xs, Math.min(...xs) + 1)], [L, W - R])
  const sy = linear(invert ? [ey[1], ey[0]] : ey, [H - B, T])
  const yt = ticks(ey[0], ey[1], 4)
  const xt = xLabels ? xLabels.map((l, i) => ({ x: ex[0] + i, l })).filter((_, i, a) => a.length <= 12 || i % Math.ceil(a.length / (W < 520 ? 6 : 10)) === 0) : ticks(ex[0], ex[1], W < 520 ? 5 : 8).map(x => ({ x, l: String(x) }))
  const path = pts => pts.filter(p => p.y != null).map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ')
  return (
    <div ref={box} className="relative">
      <svg data-chart viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block w-full h-auto" role="img"
        aria-label={series.map(s => `${s.label}: ${s.points.filter(p => p.y != null).map(p => `${p.label ?? p.x} ${yFormat(p.y)}`).join(', ')}`).join('. ')}
        onPointerLeave={() => setTip(null)}
        onPointerMove={e => {
          const r = e.currentTarget.getBoundingClientRect(), x = sx.invert(((e.clientX - r.left) / r.width) * W)
          const k = Math.round(x)
          const bx = box.current.getBoundingClientRect()
          setTip(k < ex[0] || k > ex[1] ? null : { x: k, px: e.clientX - bx.left, py: e.clientY - bx.top })
        }}>
        {band && <g><rect x={L} width={W - L - R} y={Math.min(sy(band.lo), sy(band.hi))} height={Math.abs(sy(band.hi) - sy(band.lo))} fill="rgba(140,137,163,0.10)" />
          <text x={W - R - 4} y={Math.min(sy(band.lo), sy(band.hi)) + 12} textAnchor="end" className="fill-muted text-[10.5px]">{band.label}</text></g>}
        {yt.map(t => <g key={t}>
          <line x1={L} x2={W - R} y1={sy(t)} y2={sy(t)} className={t === zeroLine ? 'stroke-inert' : 'stroke-border'} strokeDasharray={t === zeroLine ? '4 4' : undefined} />
          <text x={L - 8} y={sy(t)} textAnchor="end" dominantBaseline="middle" className="fill-muted text-[11px] tabular-nums">{yFormat(t)}</text>
        </g>)}
        {yLabel && <text x={L} y={10} className="fill-muted text-[10.5px]">{yLabel}</text>}
        {xt.map(({ x, l }) => <text key={x} x={sx(x)} y={H - 12} textAnchor="middle" className="fill-muted text-[11px] tabular-nums">{l}</text>)}
        {annotations.map(a => <g key={`${a.x}${a.label}`}>
          <line x1={sx(a.x)} x2={sx(a.x)} y1={T} y2={H - B} className="stroke-muted" strokeDasharray="3 3" />
          <text x={sx(a.x) + (sx(a.x) > W * 0.7 ? -5 : 5)} y={T + 10} textAnchor={sx(a.x) > W * 0.7 ? 'end' : 'start'} paintOrder="stroke" strokeWidth="3.5" className="stroke-board fill-secondary text-[11px] font-semibold">{a.label}</text>
        </g>)}
        {tip && <line x1={sx(tip.x)} x2={sx(tip.x)} y1={T} y2={H - B} className="stroke-border-strong" data-export="skip" />}
        {series.map((s, k) => {
          const c = s.color || seriesColor(k)
          return <g key={s.key}>
            <path d={path(s.points)} fill="none" stroke={c} strokeWidth={k === 0 ? 2.5 : 2} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dashed ? '5 4' : undefined}
              pathLength={s.dashed ? undefined : 1} style={s.dashed ? { opacity: entered || still ? 1 : 0, transition: 'opacity 600ms' } : { strokeDasharray: 1, strokeDashoffset: entered || still ? 0 : 1 }} className="lab-draw" />
            {s.points.length <= 40 && s.points.map(p => p.y != null && <circle key={p.x} cx={sx(p.x)} cy={sy(p.y)} r={tip?.x === p.x ? 5.5 : 3.6} fill={p.hollow ? '#100e1c' : c} stroke={c} strokeWidth={p.hollow ? 2 : 1.5}
              className="stroke-board" style={{ stroke: p.hollow ? c : undefined, opacity: entered || still ? 1 : 0, transition: 'opacity 300ms 500ms' }} />)}
          </g>
        })}
        {series.length > 1 && series.map(s => {
          const last = [...s.points].reverse().find(p => p.y != null)
          return last && W > 520 && <text key={`e${s.key}`} x={Math.min(W - R, sx(last.x) + 6)} y={sy(last.y) - 8} textAnchor="end" paintOrder="stroke" strokeWidth="3.5" className="stroke-board fill-secondary text-[11px] font-semibold">{s.short || ''}</text>
        })}
      </svg>
      {tip && <Tooltip x={tip.px} y={tip.py} width={W}>
        <b className="block text-title text-primary pb-1">{xLabels?.[tip.x - ex[0]] ?? tip.x}</b>
        {series.map((s, k) => { const p = s.points.find(q => q.x === tip.x); return p && p.y != null ? <TipRow key={s.key} label={<span className="inline-flex items-center gap-1.5"><i className="w-2 h-2 rounded-full" style={{ background: s.color || seriesColor(k) }} />{s.label}</span>} value={`${yFormat(p.y)}${p.note ? ` · ${p.note}` : ''}`} strong={k === 0} /> : null })}
      </Tooltip>}
    </div>
  )
}

/**
 * Parallel coordinates: one vertical axis per dimension (0-100, percentile in the comparison
 * population), one line per player. Hover a line or its legend entry to bring it forward.
 * players: [{ id, label, values: [0-100 | null] }] with the reference first.
 */
export function ParallelCoords({ axes, players, onSelect }) {
  const [box, W] = useWidth(680, 300)
  const narrow = W < 520
  const H = narrow ? 260 : 300, T = 30, B = 30, L = 18, R = 18
  const [focus, setFocus] = useState(null)
  const entered = useEntered(players.map(p => p.id).join())
  const still = useReducedMotion()
  const ax = i => L + (i * (W - L - R)) / Math.max(1, axes.length - 1)
  const sy = linear([0, 100], [H - B, T])
  const line = vals => vals.map((v, i) => v == null ? null : [ax(i), sy(v)]).filter(Boolean).map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
  const order = players.map((p, k) => k).sort((a, b) => (a === focus) - (b === focus) || (b === 0) - (a === 0) || b - a)
  return (
    <div ref={box} className="relative">
      <svg data-chart viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block w-full h-auto" role="img"
        aria-label={players.map(p => `${p.label}: ${axes.map((a, i) => `${a.label} ${p.values[i] == null ? 'n/a' : Math.round(p.values[i])}`).join(', ')}`).join('. ')}
        onPointerLeave={() => setFocus(null)}>
        <rect x={L} width={W - L - R} y={sy(75)} height={sy(25) - sy(75)} fill="rgba(140,137,163,0.07)" />
        <line x1={L} x2={W - R} y1={sy(50)} y2={sy(50)} className="stroke-inert" strokeDasharray="4 4" />
        <text x={W - R} y={sy(50) - 4} textAnchor="end" className="fill-muted text-[10px]">median</text>
        {axes.map((a, i) => <g key={a.key}>
          <line x1={ax(i)} x2={ax(i)} y1={T} y2={H - B} className="stroke-border-strong" />
          <text x={ax(i)} y={T - 12} textAnchor={i === 0 ? 'start' : i === axes.length - 1 ? 'end' : 'middle'} className="fill-secondary text-[11px] font-semibold">{narrow ? a.short || a.label : a.label}</text>
          {[0, 100].map(t => <text key={t} x={ax(i) + (i === axes.length - 1 ? -4 : 4)} y={sy(t) + (t ? 10 : -3)} textAnchor={i === axes.length - 1 ? 'end' : 'start'} className="fill-faint text-[9px]">{t}</text>)}
        </g>)}
        {order.map(k => {
          const p = players[k], c = seriesColor(k), dim = focus != null && focus !== k
          return <g key={p.id} onPointerEnter={() => setFocus(k)} onClick={() => onSelect?.(p)} className={onSelect ? 'cursor-pointer' : ''}>
            <path d={line(p.values)} fill="none" stroke="transparent" strokeWidth="12" />
            <path d={line(p.values)} fill="none" stroke={c} strokeWidth={k === 0 || focus === k ? 3 : 1.75} strokeOpacity={dim ? 0.18 : 0.95} strokeLinejoin="round"
              pathLength="1" style={{ strokeDasharray: 1, strokeDashoffset: entered || still ? 0 : 1, transitionDelay: still ? '0ms' : `${k * 90}ms` }} className="lab-draw" />
            {p.values.map((v, i) => v != null && <circle key={i} cx={ax(i)} cy={sy(v)} r={k === 0 ? 4.5 : 3.2} fill={c} fillOpacity={dim ? 0.2 : 1} className="stroke-board" strokeWidth="1.5" />)}
          </g>
        })}
      </svg>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 pt-2 text-caption" aria-label="Players">
        {players.map((p, k) => <li key={p.id}><button type="button" onPointerEnter={() => setFocus(k)} onPointerLeave={() => setFocus(null)} onFocus={() => setFocus(k)} onBlur={() => setFocus(null)}
          className={`inline-flex items-center gap-1.5 rounded px-1 ${focus === k ? 'text-primary' : 'text-secondary'}`}><i className="w-3 h-[3px] rounded-full" style={{ background: seriesColor(k) }} />{p.label}</button></li>)}
      </ul>
    </div>
  )
}

/** Correlation matrix: cells coloured on a diverging scale, -1 orange to +1 purple, grey at 0. */
export function CorrMatrix({ labels, matrix, onPick }) {
  const [box, W] = useWidth(560, 300)
  const n = labels.length, LW = W < 520 ? 84 : 118
  const cell = Math.max(14, Math.min(34, (W - LW - 4) / n)), H = LW + n * cell
  const [tip, setTip] = useState(null)
  const color = r => {
    if (r == null) return '#16151f'
    const a = Math.min(1, Math.abs(r))
    return r >= 0 ? `rgba(167,139,250,${0.08 + a * 0.85})` : `rgba(231,102,36,${0.08 + a * 0.85})`
  }
  return (
    <div ref={box} className="relative overflow-x-auto">
      <svg data-chart viewBox={`0 0 ${LW + n * cell + 4} ${H}`} width={LW + n * cell + 4} height={H} className="block max-w-full h-auto" role="img"
        aria-label={`Correlation matrix of ${n} stats.`} onPointerLeave={() => setTip(null)}>
        {labels.map((l, i) => <g key={l}>
          <text x={LW - 6} y={LW + i * cell + cell / 2 + 4} textAnchor="end" className="fill-secondary text-[10.5px]">{l}</text>
          <text transform={`translate(${LW + i * cell + cell / 2 + 4} ${LW - 6}) rotate(-55)`} className="fill-secondary text-[10.5px]">{l}</text>
        </g>)}
        {matrix.map((row, i) => row.map((r, j) => (
          <rect key={`${i}-${j}`} x={LW + j * cell + 1} y={LW + i * cell + 1} width={cell - 2} height={cell - 2} rx="3" fill={color(i === j ? null : r)}
            className={tip?.i === i && tip?.j === j ? 'stroke-primary' : ''} strokeWidth="1.5"
            onPointerEnter={e => { const b = box.current.getBoundingClientRect(); setTip({ i, j, x: e.clientX - b.left, y: e.clientY - b.top }) }}
            onClick={() => i !== j && onPick?.(i, j)} style={{ cursor: onPick && i !== j ? 'pointer' : undefined }} />
        )))}
      </svg>
      {tip && tip.i !== tip.j && <Tooltip x={tip.x} y={tip.y} width={W}>
        <b className="block text-title text-primary">{labels[tip.i]} × {labels[tip.j]}</b>
        <TipRow label="Correlation (r)" value={matrix[tip.i][tip.j] == null ? 'n/a' : matrix[tip.i][tip.j].toFixed(2)} strong />
        {onPick && <span className="block pt-1 text-muted">Click to plot the pair.</span>}
      </Tooltip>}
    </div>
  )
}
