import { useState } from 'react'
import { MATCH, SUBJECT } from '../palette'
import { linear, ticks } from './scale'
import { TipRow, Tooltip } from './Figure'
import { useEntered, useReducedMotion, useWidth } from './hooks'

// Ranked bars and before/after dumbbells. HTML labels beside an SVG plot would drift apart
// on resize, so each row's label, bar and value live in one SVG drawn at the real width.

const BAR = '#a78bfa'
const NEG = '#e76624'

/**
 * Horizontal ranked bars. items: [{ id, label, sub, value, display, color, href }].
 * Values may be negative (diverging from zero, e.g. goals minus expected goals).
 * `reference`: a value to mark with a dashed line (league average, the subject…).
 */
export function RankedBars({ items, format = v => v.toFixed(1), reference, referenceLabel, onSelect, max: forcedMax, unit, numbered = true }) {
  const [box, W] = useWidth(640, 300)
  const narrow = W < 520
  const LW = narrow ? Math.min(150, W * 0.42) : Math.min(230, W * 0.34), VW = 58
  const rowH = 30, H = items.length * rowH + 22
  const entered = useEntered(items.map(i => i.id).join())
  const still = useReducedMotion()
  const [tip, setTip] = useState(null)
  const vals = items.map(i => i.value).filter(v => v != null)
  const lo = Math.min(0, ...vals, reference ?? 0), hi = forcedMax ?? Math.max(0, ...vals, reference ?? 0)
  const sx = linear([lo, hi || 1], [LW + 6, W - VW - 4])
  const zero = sx(0)
  const truncate = (t, n) => t.length > n ? `${t.slice(0, n - 1)}…` : t
  return (
    <div ref={box} className="relative">
      <svg data-chart viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block w-full h-auto" role="img"
        aria-label={items.map((it, k) => `${k + 1}. ${it.label}: ${it.display ?? format(it.value)}`).join('; ')} onPointerLeave={() => setTip(null)}>
        {ticks(lo, hi, narrow ? 3 : 5).map(t => <g key={t}>
          <line x1={sx(t)} x2={sx(t)} y1="0" y2={H - 18} className={t === 0 ? 'stroke-inert' : 'stroke-border'} strokeDasharray={t === 0 ? undefined : '2 4'} />
          <text x={sx(t)} y={H - 4} textAnchor="middle" className="fill-muted text-[10.5px] tabular-nums">{format(t)}{unit && t === hi ? ` ${unit}` : ''}</text>
        </g>)}
        {items.map((it, k) => {
          const y = k * rowH + 4, v = it.value ?? 0, x = Math.min(zero, sx(v)), w = Math.abs(sx(v) - zero)
          const color = it.color || (v < 0 ? NEG : BAR)
          return (
            <g key={it.id} className={onSelect || it.href ? 'cursor-pointer' : ''}
              onPointerMove={e => { const r = box.current.getBoundingClientRect(); setTip({ k, x: e.clientX - r.left, y: e.clientY - r.top }) }}
              onClick={() => onSelect?.(it)}>
              <rect x="0" y={y - 2} width={W} height={rowH} fill={tip?.k === k ? 'rgba(124,58,237,0.08)' : 'transparent'} rx="6" />
              <text x={LW - 4} y={y + 15} textAnchor="end" className={`text-[12.5px] ${it.strong ? 'fill-primary font-bold' : 'fill-secondary font-medium'}`}>
                {numbered && <tspan className="fill-muted tabular-nums">{k + 1}  </tspan>}{truncate(it.label, narrow ? 17 : 28)}
              </text>
              {it.value == null ? <text x={zero + 4} y={y + 15} className="fill-muted text-[11px]">no data</text>
                : <rect x={x} y={y + 4} height={rowH - 12} rx="3" fill={color} fillOpacity={it.dim ? 0.45 : 0.9}
                  width={Math.max(1, w)} className="lab-bar" style={{ transformOrigin: `${zero}px 0`, transform: `scaleX(${entered || still ? 1 : 0})`, transitionDelay: still ? '0ms' : `${k * 35}ms` }} />}
              <text x={W - 2} y={y + 15} textAnchor="end" className="fill-primary text-[12.5px] font-semibold tabular-nums">{it.value == null ? '–' : it.display ?? format(it.value)}</text>
            </g>
          )
        })}
        {reference != null && <g>
          <line x1={sx(reference)} x2={sx(reference)} y1="0" y2={H - 18} stroke={MATCH} strokeWidth="1.5" strokeDasharray="4 3" />
          {referenceLabel && <text x={sx(reference) + 4} y="10" className="fill-secondary text-[10.5px]" paintOrder="stroke" strokeWidth="3" stroke="#100e1c">{referenceLabel}</text>}
        </g>}
      </svg>
      {tip && items[tip.k] && <Tooltip x={tip.x} y={tip.y} width={W}>
        <b className="block text-title text-primary">{items[tip.k].label}</b>
        {items[tip.k].sub && <span className="block text-muted pb-1">{items[tip.k].sub}</span>}
        <TipRow label={numbered ? `Rank ${tip.k + 1}` : 'Value'} value={items[tip.k].value == null ? 'no data' : items[tip.k].display ?? format(items[tip.k].value)} strong />
        {(items[tip.k].extra || []).map(([l, v]) => <TipRow key={l} label={l} value={v} />)}
      </Tooltip>}
    </div>
  )
}

/**
 * Before/after per row: a grey dot (before) joined to a coloured dot (after), so the eye reads
 * direction and size of every change at once. rows: [{ key, label, before, after, format, better: 'up'|'down'|null }].
 * Values on a shared 0-100 scale (percentiles) unless `domain` is given.
 */
export function Dumbbell({ rows, names = ['Before', 'After'], domain = [0, 100], format = v => Math.round(v), axisLabel = 'percentile in league' }) {
  const [box, W] = useWidth(640, 300)
  const narrow = W < 520
  const LW = narrow ? 110 : 170, rowH = 30, H = rows.length * rowH + 30
  const entered = useEntered(rows.map(r => `${r.key}${r.after}`).join())
  const still = useReducedMotion()
  const sx = linear(domain, [LW + 10, W - 44])
  return (
    <div ref={box} className="relative">
      <svg data-chart viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block w-full h-auto" role="img"
        aria-label={rows.map(r => `${r.label}: ${names[0]} ${r.before == null ? 'n/a' : format(r.before)}, ${names[1]} ${r.after == null ? 'n/a' : format(r.after)}`).join('; ')}>
        {ticks(domain[0], domain[1], 4).map(t => <g key={t}>
          <line x1={sx(t)} x2={sx(t)} y1="4" y2={H - 22} className={t === 50 && domain[1] === 100 ? 'stroke-inert' : 'stroke-border'} strokeDasharray="2 4" />
          <text x={sx(t)} y={H - 8} textAnchor="middle" className="fill-muted text-[10.5px] tabular-nums">{t}</text>
        </g>)}
        <text x={LW} y={H - 8} textAnchor="end" className="fill-muted text-[10px]">{axisLabel}</text>
        {rows.map((r, k) => {
          const y = k * rowH + 16, has = r.before != null && r.after != null
          const up = has && r.after > r.before
          const good = !has || r.better == null ? null : (r.better === 'up') === up
          const c = good == null ? SUBJECT : good ? '#4ade80' : NEG
          return (
            <g key={r.key}>
              <text x={LW} y={y + 4} textAnchor="end" className="fill-secondary text-[12px]">{r.label}</text>
              {has && <line x1={sx(r.before)} x2={sx(r.after)} y1={y} y2={y} stroke={c} strokeOpacity="0.55" strokeWidth="3" strokeLinecap="round" pathLength="1" strokeDasharray="1" strokeDashoffset={entered || still ? 0 : 1} className="lab-draw" />}
              {r.before != null && <circle cx={sx(r.before)} cy={y} r="5" fill="#8c89a3" className="stroke-board" strokeWidth="1.5" />}
              {r.after != null && <circle r="6" fill={c} className="stroke-board lab-mark" strokeWidth="1.5" style={{ transform: `translate(${entered || still ? sx(r.after) : sx(r.before ?? r.after)}px, ${y}px)` }} />}
              <text x={W - 2} y={y + 4} textAnchor="end" className="fill-primary text-[11.5px] font-semibold tabular-nums">{has ? `${r.after - r.before > 0 ? '+' : r.after - r.before < 0 ? '−' : '±'}${format(Math.abs(r.after - r.before))}` : '–'}</text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}
