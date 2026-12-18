import { useTween } from '../kit'
import { word } from '../lab'
import { MATCH, SUBJECT } from '../palette'

// A player's six-sided fingerprint: one spoke per dimension, scored against their own
// league-season. The dashed middle ring is that league's average regular; the edge is
// about the top 5%. A second player can be laid over the first.
const LO = -1.6, HI = 1.6
const unit = z => z == null ? 0.5 : (Math.max(LO, Math.min(HI, z)) - LO) / (HI - LO)

export default function Fingerprint({ dims, a, b, size = 320, labels = true, names, className = '' }) {
  const ta = useTween(a.map(v => v ?? 0)), tb = useTween((b || a).map(v => v ?? 0))
  const pad = labels ? 62 : 8, R = size / 2 - pad, C = size / 2
  const pt = (i, r) => [C + r * Math.cos(-Math.PI / 2 + (i * 2 * Math.PI) / dims.length), C + r * Math.sin(-Math.PI / 2 + (i * 2 * Math.PI) / dims.length)]
  const poly = vals => vals.map((v, i) => pt(i, R * (0.12 + 0.88 * unit(v))).join(',')).join(' ')
  const ring = f => dims.map((_, i) => pt(i, R * (0.12 + 0.88 * f)).join(',')).join(' ')
  const desc = (vals, n) => (n ? `${n}: ` : '') + dims.map((d, i) => `${d.label} ${word(vals[i])}`).join(', ')
  return (
    <svg data-chart viewBox={`0 0 ${size} ${size}`} className={`w-full h-auto ${className}`} role="img"
      aria-label={b ? `${desc(a, names?.[0])}. ${desc(b, names?.[1])}.` : desc(a)}>
      <polygon points={ring(1)} className="fill-board stroke-border-strong" strokeWidth="1" />
      <polygon points={ring(unit(0))} fill="none" className="stroke-inert" strokeWidth="1" strokeDasharray="3 4" />
      <polygon points={ring(unit(-0.8))} fill="none" className="stroke-border" strokeWidth="1" />
      {dims.map((d, i) => { const [x, y] = pt(i, R); return <line key={d.key} x1={C} y1={C} x2={x} y2={y} className="stroke-border" strokeWidth="1" /> })}
      {b && <polygon points={poly(tb)} fill={MATCH} fillOpacity="0.16" stroke={MATCH} strokeWidth="2" strokeLinejoin="round" />}
      <polygon points={poly(ta)} fill={SUBJECT} fillOpacity={b ? 0.2 : 0.28} stroke={SUBJECT} strokeWidth="2" strokeLinejoin="round" />
      {ta.map((v, i) => { const [x, y] = pt(i, R * (0.12 + 0.88 * unit(v))); return a[i] == null ? null : <circle key={i} cx={x} cy={y} r="3.5" fill={SUBJECT} className="stroke-board" strokeWidth="2" /> })}
      {labels && dims.map((d, i) => {
        const [x, y] = pt(i, R + 18), anchor = Math.abs(x - C) < 4 ? 'middle' : x > C ? 'start' : 'end'
        return <text key={d.key} x={x} y={y} textAnchor={anchor} dominantBaseline="middle" className="fill-secondary text-[12px] font-semibold">{d.label}</text>
      })}
    </svg>
  )
}
