import { useMemo, useRef, useState } from 'react'
import { FOCUS } from '../kit'
import { MATCH, SUBJECT } from '../palette'
import { fold } from '../lab'
import { extent, linear } from './scale'
import { mapAgreement, useEmbedding } from './embed'
import { TipRow, Tooltip } from './Figure'
import { useEntered, useReducedMotion, useWidth } from './hooks'

// A similarity map: every player-season in the comparison population, placed by the two
// main directions of variation in their statistical profiles (weighted PCA of the same
// standard scores the search uses). The reference player is purple and ringed; the closest
// matches are amber, numbered by their true rank, and joined to the reference.
//
// The ranking comes from the full set of stats. Squeezing them onto a flat page bends some
// distances, so a grey dot can sit right beside the reference and still be a poor match: it
// differs on stats the two axes cannot show. The map says so in words under the chart, and
// hovering any dot gives its true rank and, when it only looks close, the stats that keep it
// out of the matches. `neighbours` may be the whole ranked list (id, score); the first 16 are
// drawn as matches, the rest only feed the tooltip.

const POP = '#8c89a3'
const MAX_K = 16

export default function EmbeddingMap({ population, weights, refId, neighbours = [], metrics, onSelect, label, height, showSearch = true }) {
  const [box, W] = useWidth(720)
  const H = height ?? Math.round(Math.min(560, Math.max(340, W * 0.64)))
  const pad = 28
  const emb = useEmbedding(population, weights)
  const still = useReducedMotion()
  const entered = useEntered(refId)
  const [view, setView] = useState({ k: 1, x: 0, y: 0 })
  const [tip, setTip] = useState(null), [query, setQuery] = useState(''), [found, setFound] = useState(null)
  const drag = useRef(null), svg = useRef(null)

  const idx = useMemo(() => new Map((population || []).map((p, i) => [p.id, i])), [population])
  const refIndex = idx.get(refId) ?? -1
  const ranked = useMemo(() => neighbours.slice(0, MAX_K).map((n, r) => ({ ...n, i: idx.get(n.id), rank: r + 1 })).filter(n => n.i != null), [neighbours, idx])
  const nbIndex = useMemo(() => new Map(ranked.map(n => [n.i, n])), [ranked])
  // Every dot's true place in the ranking, for the tooltip.
  const trueRank = useMemo(() => new Map(neighbours.map((n, r) => [idx.get(n.id), { rank: r + 1, score: n.score }]).filter(([i]) => i != null)), [neighbours, idx])

  const base = useMemo(() => {
    if (!emb) return null
    const ex = extent(emb.xy.map(p => p[0]), 0.04), ey = extent(emb.xy.map(p => p[1]), 0.04)
    // Same units on both axes: a circle on the map stays a circle in the data.
    const sx = (W - 2 * pad) / (ex[1] - ex[0]), sy = (H - 2 * pad) / (ey[1] - ey[0]), s = Math.min(sx, sy)
    const cx = (ex[0] + ex[1]) / 2, cy = (ey[0] + ey[1]) / 2
    return { x: linear([cx - (W / 2 - pad) / s, cx + (W / 2 - pad) / s], [pad, W - pad]), y: linear([cy - (H / 2 - pad) / s, cy + (H / 2 - pad) / s], [H - pad, pad]) }
  }, [emb, W, H])

  const agreement = useMemo(() => emb && refIndex >= 0 ? mapAgreement(emb.xy, refIndex, ranked.map(n => n.i), Math.min(10, ranked.length)) : null, [emb, refIndex, ranked])

  if (!emb || !base) return null
  const P = emb.xy.map(([x, y]) => [base.x(x), base.y(y)])
  const tf = ([x, y]) => [(x - W / 2) * view.k + W / 2 + view.x, (y - H / 2) * view.k + H / 2 + view.y]
  const pts = P.map(tf)

  const zoomTo = (k, cx = W / 2, cy = H / 2) => setView(v => {
    const nk = Math.max(1, Math.min(12, k))
    // keep the point under (cx, cy) still while zooming
    const wx = (cx - W / 2 - v.x) / v.k, wy = (cy - H / 2 - v.y) / v.k
    return nk === 1 ? { k: 1, x: 0, y: 0 } : { k: nk, x: cx - W / 2 - wx * nk, y: cy - H / 2 - wy * nk }
  })
  const fit = ids => {
    const sel = ids.filter(i => i != null && i >= 0).map(i => P[i])
    if (!sel.length) return
    const xs = sel.map(p => p[0]), ys = sel.map(p => p[1])
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
    const k = Math.max(1, Math.min(8, 0.75 * Math.min(W / Math.max(40, x1 - x0), H / Math.max(40, y1 - y0))))
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2
    setView({ k, x: -(mx - W / 2) * k, y: -(my - H / 2) * k })
  }
  const local = e => { const r = svg.current.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H] }
  const nearest = ([x, y]) => {
    let best = null, bd = 22 ** 2
    pts.forEach((p, i) => { const d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < bd) { bd = d; best = i } })
    return best
  }
  const hits = query.trim().length >= 2 ? population.map((p, i) => ({ p, i })).filter(({ p }) => fold(p.name).includes(fold(query.trim()))).slice(0, 6) : []

  const hover = tip?.i ?? null, h = hover ?? found
  const order = population.map((_, i) => i).sort((a, b) => (nbIndex.has(a) ? 1 : 0) - (nbIndex.has(b) ? 1 : 0))
  const rp = refIndex >= 0 ? pts[refIndex] : null
  const zoomed = view.k > 1.01
  const n = population.length
  // "Looks close": nearer the reference on the map than the furthest of the eight drawn matches.
  const flat = i => rp ? Math.hypot(P[i][0] - P[refIndex][0], P[i][1] - P[refIndex][1]) : Infinity
  const ring = ranked.length ? Math.max(...ranked.slice(0, 8).map(r => flat(r.i))) : 0
  const hidden = i => {
    if (!metrics || refIndex < 0) return []
    const a = population[refIndex].z, b = population[i].z
    return metrics.map((m, k) => ({ m, cost: a[k] == null || b[k] == null ? 0 : (weights?.[k] ?? 1) * Math.abs(a[k] - b[k]) }))
      .filter(x => x.cost > 0).sort((x, y) => y.cost - x.cost).slice(0, 3).map(x => x.m.label.toLowerCase())
  }
  const refName = refIndex >= 0 ? (population[refIndex].short || population[refIndex].name) : ''

  return (
    <div ref={box} className="relative select-none">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
        {showSearch && <div className="relative w-full sm:w-64">
          <input type="search" value={query} onChange={e => { setQuery(e.target.value); setFound(null) }} placeholder="Find a player on the map" aria-label="Find a player on the map"
            className={`w-full h-btn-sm rounded-md border border-border-strong bg-board px-3 text-body text-primary placeholder:text-muted ${FOCUS}`} />
          {hits.length > 0 && found == null && <ul className="lab-pop absolute z-dropdown inset-x-0 mt-1 rounded-lg border border-border-strong bg-surface p-1 shadow-float">
            {hits.map(({ p, i }) => <li key={p.id}><button type="button" onClick={() => { setFound(i); fit([i, refIndex]) }} className={`w-full text-left rounded-md px-2 py-1.5 text-caption text-secondary hover:bg-brand-tint hover:text-primary ${FOCUS}`}>{p.name} <span className="text-muted">{p.sub}</span></button></li>)}
          </ul>}
        </div>}
        <div className="flex items-center gap-1 ml-auto" role="group" aria-label="Map zoom">
          <MapBtn label="Zoom to the closest matches" onClick={() => fit([refIndex, ...ranked.slice(0, 8).map(r => r.i)])}>Closest</MapBtn>
          <MapBtn label="Zoom in" onClick={() => zoomTo(view.k * 1.6)}>+</MapBtn>
          <MapBtn label="Zoom out" onClick={() => zoomTo(view.k / 1.6)} disabled={!zoomed}>−</MapBtn>
          <MapBtn label="Show the whole map" onClick={() => setView({ k: 1, x: 0, y: 0 })} disabled={!zoomed}>Reset</MapBtn>
        </div>
      </div>
      <svg ref={svg} data-chart viewBox={`0 0 ${W} ${H}`} width={W} height={H} className={`block w-full h-auto rounded-xl bg-board ${zoomed ? 'cursor-grab touch-none' : 'touch-pan-y'}`} role="img"
        aria-label={label || `Similarity map of ${n} player-seasons.`}
        onWheel={e => { if (!(e.ctrlKey || e.metaKey)) return; e.preventDefault(); const [x, y] = local(e); zoomTo(view.k * (e.deltaY < 0 ? 1.25 : 0.8), x, y) }}
        onPointerDown={e => { if (!zoomed) return; drag.current = { p: local(e), v: view, moved: false }; e.currentTarget.setPointerCapture?.(e.pointerId) }}
        onPointerMove={e => {
          const p = local(e)
          if (drag.current) { const d = drag.current; if (Math.hypot(p[0] - d.p[0], p[1] - d.p[1]) > 3) d.moved = true; setView({ ...d.v, x: d.v.x + p[0] - d.p[0], y: d.v.y + p[1] - d.p[1] }); return }
          const i = nearest(p), r = box.current.getBoundingClientRect()
          setTip(i == null ? null : { i, x: e.clientX - r.left, y: e.clientY - r.top })
        }}
        onPointerUp={e => { const d = drag.current; drag.current = null; if (d?.moved) return; const i = nearest(local(e)); if (i != null && onSelect) onSelect(population[i]) }}
        onPointerLeave={() => { drag.current = null; setTip(null) }}>
        <defs>
          <clipPath id="emb-clip"><rect x="0" y="0" width={W} height={H} rx="12" /></clipPath>
          <radialGradient id="emb-halo"><stop offset="0%" stopColor={SUBJECT} stopOpacity="0.35" /><stop offset="100%" stopColor={SUBJECT} stopOpacity="0" /></radialGradient>
        </defs>
        <g clipPath="url(#emb-clip)">
          {/* Faint guide rings around the reference: equal steps on the map, not match scores. */}
          {rp && [60, 120, 180].map(r => <circle key={r} cx={rp[0]} cy={rp[1]} r={r * Math.sqrt(view.k)} fill="none" className="stroke-border" strokeDasharray="2 5" />)}
          {rp && ranked.slice(0, 8).map(nb => {
            const q = pts[nb.i]
            return <line key={`l${nb.id}`} x1={rp[0]} y1={rp[1]} x2={q[0]} y2={q[1]} stroke={MATCH} strokeOpacity={hover === nb.i ? 0.9 : 0.4} strokeWidth={hover === nb.i ? 2 : 1.25}
              strokeDasharray="4 4" style={{ opacity: entered || still ? 1 : 0, transition: 'opacity 400ms 400ms' }} />
          })}
          {order.map(i => {
            const nb = nbIndex.get(i), isRef = i === refIndex, [x, y] = pts[i]
            if (isRef) return null
            const delay = still ? 0 : Math.min(600, (i / n) * 600)
            return <circle key={population[i].id} r={nb ? (nb.rank <= 8 ? 6.5 : 4.5) : 3} cx={0} cy={0}
              fill={nb ? MATCH : POP} fillOpacity={nb ? (nb.rank <= 8 ? 1 : 0.7) : found === i ? 1 : 0.42}
              className={`lab-mark ${nb ? 'stroke-board' : ''}`} strokeWidth={nb ? 1.5 : 0}
              style={{ transform: `translate(${x}px, ${y}px) scale(${entered || still ? (i === h ? 1.6 : 1) : 0})`, transitionDelay: entered ? '0ms' : `${delay}ms` }} />
          })}
          {ranked.slice(0, 8).map(nb => {
            const [x, y] = pts[nb.i]
            return <text key={`r${nb.id}`} x={x} y={y + 3.5} textAnchor="middle" className="fill-board text-[9px] font-black pointer-events-none" style={{ opacity: entered || still ? 1 : 0, transition: 'opacity 300ms 500ms' }}>{nb.rank}</text>
          })}
          {found != null && <circle cx={pts[found][0]} cy={pts[found][1]} r="11" fill="none" className="stroke-primary" strokeWidth="2" />}
          {rp && <g style={{ transform: `translate(${rp[0]}px, ${rp[1]}px)` }} className="lab-mark">
            <circle r="26" fill="url(#emb-halo)" />
            <circle r="9" fill={SUBJECT} className="stroke-board" strokeWidth="2.5" />
            <circle r="14" fill="none" stroke={SUBJECT} strokeWidth="1.5" strokeOpacity="0.8" />
          </g>}
          {rp && <text x={rp[0]} y={rp[1] - 20} textAnchor="middle" paintOrder="stroke" strokeWidth="4" className="stroke-board fill-primary text-[12px] font-bold pointer-events-none">{population[refIndex].short || population[refIndex].name}</text>}
          {ranked.slice(0, 3).map(nb => {
            const [x, y] = pts[nb.i], left = x > W * 0.75
            return <text key={`n${nb.id}`} x={x + (left ? -11 : 11)} y={y + 4} textAnchor={left ? 'end' : 'start'} paintOrder="stroke" strokeWidth="4" className="stroke-board fill-secondary text-[11px] font-semibold pointer-events-none">{population[nb.i].short || population[nb.i].name}</text>
          })}
        </g>
        <text x={pad} y={H - 9} className="fill-muted text-[10.5px]" data-axis>← {emb.variance[0] ? `axis 1 · ${Math.round(emb.variance[0] * 100)}% of variation` : ''} →</text>
        <text x={W - pad} y={H - 9} textAnchor="end" className="fill-muted text-[10.5px]">{n.toLocaleString('en-GB')} player-seasons</text>
      </svg>
      {tip && (
        <Tooltip x={tip.x} y={tip.y} width={W}>
          <b className="block text-title text-primary">{population[tip.i].name}</b>
          <span className="block text-muted pb-1">{population[tip.i].sub}</span>
          {tip.i === refIndex ? <span className="text-brand-bright font-semibold">Reference player</span>
            : nbIndex.has(tip.i) ? <TipRow label={`Match #${nbIndex.get(tip.i).rank}`} value={`${Math.round(nbIndex.get(tip.i).score)} / 100`} strong />
              : <MissTip t={trueRank.get(tip.i)} of={n - 1} looksClose={flat(tip.i) <= ring} diffs={hidden(tip.i)} refName={refName} stats={metrics?.length} />}
        </Tooltip>
      )}
      <MapKey agreement={agreement} variance={emb.variance} stats={metrics?.length ?? population[0]?.z?.length} />
    </div>
  )
}

// A grey dot: where it really ranks, and (if it sits among the matches on the map) why it is not one.
function MissTip({ t, of, looksClose, diffs, refName, stats }) {
  return <>
    {t && <TipRow label={`Ranked #${t.rank.toLocaleString('en-GB')} of ${of.toLocaleString('en-GB')}`} value={`${Math.round(t.score)} / 100`} />}
    {looksClose
      ? <span className="block pt-1 text-secondary max-w-[15rem]">Close on the map, but the ranking uses all {stats || 'the'} stats.{diffs.length ? <> Biggest differences from {refName}: <b className="text-primary font-semibold">{diffs.join(', ')}</b>.</> : ''}</span>
      : !t && <span className="text-muted">Comparison population</span>}
  </>
}

function MapBtn({ children, label, onClick, disabled }) {
  return <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled}
    className={`h-btn-sm min-w-[2.25rem] px-2 rounded-md border border-border text-caption font-semibold text-muted hover:text-primary hover:border-brand-bright disabled:opacity-40 disabled:hover:border-border disabled:hover:text-muted transition-colors ${FOCUS}`}>{children}</button>
}

const agreementText = ({ hits, k }) => hits * 2 <= k
  ? ` For this player the map is only a rough guide: ${hits ? `just ${hits}` : 'none'} of the true ${k} nearest ${hits === 1 ? 'is' : 'are'} also nearest on the map, so trust the numbers.`
  : ` Here, ${hits} of the true ${k} nearest are also nearest on the map.`

function MapKey({ agreement, variance, stats }) {
  const shown = Math.round((variance[0] + variance[1]) * 100)
  return (
    <div className="pt-2.5">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-caption text-secondary">
        <span className="flex items-center gap-1.5"><svg width="16" height="16" aria-hidden="true"><circle cx="8" cy="8" r="5" fill={SUBJECT} /><circle cx="8" cy="8" r="7.2" fill="none" stroke={SUBJECT} strokeWidth="1.2" /></svg>Reference</span>
        <span className="flex items-center gap-1.5"><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="5.5" fill={MATCH} /></svg>Closest matches, numbered by true rank</span>
        <span className="flex items-center gap-1.5"><svg width="10" height="10" aria-hidden="true"><circle cx="5" cy="5" r="3" fill={POP} fillOpacity="0.6" /></svg>Everyone else compared</span>
      </div>
      <p className="pt-2 text-caption text-muted max-w-prose">
        <b className="text-secondary font-semibold">Why isn’t every nearby dot a match?</b> The map squeezes {stats ? `${stats} stats` : 'every stat'} onto two axes, which hold {shown}% of the differences between players.
        Two dots can sit side by side and still differ on stats the flat map can’t show, like two planes whose shadows overlap at different heights. The matches are ranked on all {stats ? stats : 'the'} stats.
        {agreement ? agreementText(agreement) : ''} Hover a dot to see its real rank.
      </p>
    </div>
  )
}
