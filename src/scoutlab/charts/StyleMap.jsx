import { useMemo, useState } from 'react'
import { SUBJECT } from '../palette'

// Every team-season on one plane: the two main directions of difference between team styles
// (principal components of the six dimension scores). The frame is fixed by every point, so
// filtering never moves a team. Points carry { id, xy, name, season, league }.
const W = 720, H = 500, PAD = 26

export default function StyleMap({ points, axes, colorOf, hollow, faded, marked, selected, links, trail, labels, onSelect, label }) {
  const [hover, setHover] = useState(null)
  const sc = useMemo(() => {
    const xs = points.map(p => p.xy[0]), ys = points.map(p => p.xy[1])
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
    return { sx: v => PAD + ((v - x0) / (x1 - x0)) * (W - 2 * PAD), sy: v => PAD + (1 - (v - y0) / (y1 - y0)) * (H - 2 * PAD), cx: -x0 / (x1 - x0), cy: 1 + y0 / (y1 - y0) }
  }, [points])
  const byId = useMemo(() => new Map(points.map(p => [p.id, p])), [points])
  const at = p => [sc.sx(p.xy[0]), sc.sy(p.xy[1])]
  // Draw order: faded first, then normal, then marked, selected last, so highlights sit on top.
  const rank = p => (p.id === selected ? 4 : marked?.has(p.id) ? 3 : faded?.(p) ? 0 : 1)
  const order = [...points].sort((a, b) => rank(a) - rank(b))
  const h = hover && byId.get(hover)
  const sel = selected && byId.get(selected)
  const any = Boolean(marked?.size || sel || trail?.length)
  return (
    <div className="relative">
      <svg data-chart viewBox={`0 0 ${W} ${H}`} className="block w-full h-auto select-none touch-manipulation" role="img" aria-label={label}>
        <rect x="0" y="0" width={W} height={H} rx="14" className="fill-board" />
        <line x1={PAD} x2={W - PAD} y1={PAD + sc.cy * (H - 2 * PAD)} y2={PAD + sc.cy * (H - 2 * PAD)} className="stroke-border" strokeDasharray="3 5" />
        <line y1={PAD} y2={H - PAD} x1={PAD + sc.cx * (W - 2 * PAD)} x2={PAD + sc.cx * (W - 2 * PAD)} className="stroke-border" strokeDasharray="3 5" />
        {trail?.length > 1 && <polyline points={trail.map(p => at(p).join(',')).join(' ')} fill="none" stroke={SUBJECT} strokeOpacity="0.75" strokeWidth="2" strokeLinejoin="round" />}
        {sel && links?.map(id => byId.get(id)).filter(Boolean).map(p => <line key={`l${p.id}`} x1={at(sel)[0]} y1={at(sel)[1]} x2={at(p)[0]} y2={at(p)[1]} stroke={SUBJECT} strokeOpacity="0.6" strokeWidth="1.5" strokeDasharray="4 3" />)}
        {order.map(p => {
          const [x, y] = at(p), on = marked?.has(p.id) || p.id === selected, f = faded?.(p), c = colorOf(p), hol = hollow?.(p)
          return <circle key={p.id} cx={x} cy={y} r={p.id === selected ? 7.5 : on ? 5.5 : 3.8}
            fill={hol ? 'transparent' : c} fillOpacity={f ? 0.12 : any && !on ? 0.35 : 0.85}
            stroke={on ? '#ffffff' : hol ? c : 'none'} strokeOpacity={f ? 0.25 : 1} strokeWidth={on ? 2 : hol ? 1.5 : 0}
            className="lab-mark" pointerEvents="none" />
        })}
        {order.map(p => !faded?.(p) && <circle key={`h${p.id}`} cx={at(p)[0]} cy={at(p)[1]} r="8" fill="transparent" className="cursor-pointer"
          onPointerEnter={() => setHover(p.id)} onPointerLeave={() => setHover(null)} onClick={() => onSelect?.(p)} />)}
        {placeLabels([...(labels || [])].map(id => byId.get(id)).filter(Boolean), at, selected).map(({ p, x, y, anchor }) => (
          <text key={`t${p.id}`} x={x} y={y} textAnchor={anchor} paintOrder="stroke" strokeWidth="3.5"
            className="stroke-board fill-primary text-[12px] font-semibold pointer-events-none">{p.short}</text>
        ))}
        <text x={W - PAD} y={H - 8} textAnchor="end" className="fill-secondary text-[12px] font-semibold">{axes[0].hi} →</text>
        <text x={PAD} y={H - 8} className="fill-muted text-[12px]">← {axes[0].lo}</text>
        <text x={12} y={PAD} transform={`rotate(-90 12 ${PAD})`} textAnchor="end" dominantBaseline="hanging" className="fill-secondary text-[12px] font-semibold">{axes[1].hi} →</text>
        <text x={12} y={H - PAD} transform={`rotate(-90 12 ${H - PAD})`} dominantBaseline="hanging" className="fill-muted text-[12px]">← {axes[1].lo}</text>
      </svg>
      {h && <div className="lab-pop pointer-events-none absolute rounded-lg border border-border-strong bg-surface px-3 py-2 shadow-float text-caption text-secondary whitespace-nowrap"
        style={{ left: `${(at(h)[0] / W) * 100}%`, transform: `translateX(-${(at(h)[0] / W) * 100}%)`, top: `calc(${(at(h)[1] / H) * 100}% - 4.6rem)` }}>
        <b className="text-title text-primary">{h.name}</b> <span className="tabular-nums">{h.season}</span><br />{h.sub}
      </div>}
    </div>
  )
}

/**
 * Labels without collisions: the selected team first, then the rest in order. Each tries
 * right, left, above and below its dot; a label that fits nowhere is dropped (its dot stays
 * highlighted, and the side panel lists it).
 */
function placeLabels(list, at, selected) {
  const boxes = [], out = []
  const sorted = [...list].sort((a, b) => (b.id === selected) - (a.id === selected))
  for (const p of sorted) {
    const [x, y] = at(p), w = p.short.length * 6.6, h = 14
    const tries = [[x + 10, y + 4, 'start', x + 10], [x - 10, y + 4, 'end', x - 10 - w], [x, y - 11, 'middle', x - w / 2], [x, y + 19, 'middle', x - w / 2]]
    for (const [tx, ty, anchor, left] of tries) {
      const box = [left, ty - 11, left + w, ty + h - 11]
      if (box[0] < 4 || box[2] > W - 4 || box[1] < 2 || box[3] > H - 22) continue
      if (boxes.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue
      boxes.push(box); out.push({ p, x: tx, y: ty, anchor }); break
    }
  }
  return out
}
