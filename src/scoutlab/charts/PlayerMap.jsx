import { useMemo, useRef, useState } from 'react'
import { GROUPS, shapePath } from '../palette'
import { POS, surname } from '../lab'

const W = 800, PAD = 34

/** Every player on the two PCA axes. The nearest mark to the pointer answers, so small dots are easy to hit. */
export default function PlayerMap({ players, xy, labels, centers, groups, focusGroup, selectedId, onSelect, tip, axes, compact }) {
  const svg = useRef(null)
  // On a phone the drawing shrinks to under half size: draw bigger marks on a taller map.
  const [small] = useState(() => window.innerWidth < 640)
  const H = small ? 760 : 600, z = small ? 1.6 : 1
  const [hover, setHover] = useState(null)
  const scale = useMemo(() => {
    const xs = xy.map(p => p[0]), ys = xy.map(p => p[1])
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    return ([x, y]) => [PAD + ((x - x0) / (x1 - x0)) * (W - 2 * PAD), H - PAD - ((y - y0) / (y1 - y0)) * (H - 2 * PAD)]
  }, [xy, H])
  const pts = useMemo(() => xy.map(scale), [xy, scale])
  const sel = players.findIndex(p => p.id === selectedId)

  const nearest = e => {
    const r = svg.current.getBoundingClientRect()
    const x = ((e.clientX - r.left) / r.width) * W, y = ((e.clientY - r.top) / r.height) * H
    let best = null, bd = (44 * W / r.width) ** 2
    pts.forEach((p, i) => {
      if (focusGroup != null && labels[i] !== focusGroup) return
      const d = (p[0] - x) ** 2 + (p[1] - y) ** 2
      if (d < bd) { bd = d; best = i }
    })
    return best
  }
  const h = compact ? null : hover
  const [svgH, setSvgH] = useState(0)
  const hoverTop = h == null ? 0 : (pts[h][1] / H) * svgH + 17 // 17px: the caption line above the map
  return (
    <div className="relative">
      {axes && <p className="text-caption text-muted text-center">↑ {axes.y[1]}</p>}
      <svg data-chart ref={svg} viewBox={`0 0 ${W} ${H}`} className={`w-full touch-pan-y ${compact ? '' : 'cursor-pointer'}`} role="img"
        aria-label={`Map of ${players.length} players in ${centers.length} groups. Use the group list or the search to reach any player without the map.`}
        onPointerMove={compact ? undefined : e => { setHover(nearest(e)); setSvgH(svg.current.clientHeight) }} onPointerLeave={() => setHover(null)}
        onClick={compact ? undefined : e => { const i = nearest(e); if (i != null) onSelect(players[i].id) }}>
        {pts.map(([x, y], i) => {
          const g = GROUPS[labels[i]], off = focusGroup != null && labels[i] !== focusGroup
          const big = i === h || i === sel
          return <path key={players[i].id} className="lab-mark stroke-board" strokeWidth="1.5" d={shapePath(g.shape, 6.5 * z)} fill={g.color} opacity={off ? 0.13 : 0.92}
            style={{ transform: `translate(${x}px, ${y}px) scale(${big ? 1.7 : 1})` }} />
        })}
        {sel >= 0 && <circle cx={pts[sel][0]} cy={pts[sel][1]} r={17 * z} fill="none" className="stroke-primary" strokeWidth="2" />}
        {!compact && centers.map((c, i) => {
          const [x, y] = scale(c)
          return (
            <g key={i} className="lab-mark" opacity={focusGroup != null && focusGroup !== i ? 0.2 : 1} style={{ transform: `translate(${x}px, ${y}px)` }}>
              <circle r={15 * z} className="fill-canvas" stroke={GROUPS[i].color} strokeWidth="2.5" />
              <text textAnchor="middle" dy={5.5 * z} fontSize={16 * z} className="fill-primary font-bold">{i + 1}</text>
            </g>
          )
        })}
        {sel >= 0 && <text x={pts[sel][0]} y={pts[sel][1] + (pts[sel][1] < 70 ? 38 : -24) * z} textAnchor="middle" fontSize={17 * z} className="fill-primary stroke-board font-bold" strokeWidth="5" paintOrder="stroke">{surname(players[sel].name)}</text>}
      </svg>
      {axes && <>
        <p className="text-caption text-muted text-center">↓ {axes.y[0]}</p>
        <p className="flex justify-between gap-6 text-caption text-muted pt-2"><span>← {axes.x[0]}</span><span className="text-right">{axes.x[1]} →</span></p>
      </>}
      {h != null && (
        <div className="absolute z-dropdown pointer-events-none w-56 rounded-xl border border-border-strong bg-surface p-3 shadow-float"
          style={{ left: `${Math.min(Math.max((pts[h][0] / W) * 100, 15), 85)}%`, top: hoverTop, transform: `translate(-50%, ${pts[h][1] < H * 0.45 ? '18px' : 'calc(-100% - 18px)'})` }}>
          <b className="block text-title text-primary">{players[h].name}</b>
          <span className="block text-caption text-muted">{players[h].club}, {POS[players[h].pos].toLowerCase()}</span>
          <span className="mt-1.5 flex items-center gap-1.5 text-caption text-secondary"><GroupMark i={labels[h]} size={12} />{groups ? groups[labels[h]].name : `Group ${labels[h] + 1}`}</span>
          <ul className="mt-2 pt-2 border-t border-border space-y-0.5">
            {tip(players[h]).map(t => <li key={t.label} className="flex justify-between gap-2 text-caption"><span className="text-muted">{t.label}</span><b className="text-primary tabular-nums">{t.value}</b></li>)}
          </ul>
        </div>
      )}
    </div>
  )
}

export function GroupMark({ i, size = 14 }) {
  return <svg width={size} height={size} viewBox="-10 -10 20 20" aria-hidden="true" className="shrink-0"><path d={shapePath(GROUPS[i].shape, 8)} fill={GROUPS[i].color} /></svg>
}
