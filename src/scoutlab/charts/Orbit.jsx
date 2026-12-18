import { useMemo } from 'react'
import { lean } from '../engine'
import { surname } from '../lab'
import { FOCUS } from '../kit'
import { Crest } from '../ui'

const S = 600, C = S / 2, R0 = 100, R1 = 240

// Six directions, one per dimension, clockwise from the top.
const dirOf = i => -Math.PI / 2 + (i * Math.PI) / 3

/** Angles from the maths, then pushed apart just enough that badges don't overlap. */
function place(items, radius) {
  const pts = items.map(it => ({ ...it, r: radius(it.score), a: it.angle }))
  for (let pass = 0; pass < 90; pass++) {
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
      const p = pts[i], q = pts[j]
      const dx = p.r * Math.cos(p.a) - q.r * Math.cos(q.a), dy = p.r * Math.sin(p.a) - q.r * Math.sin(q.a)
      const gap = 88 - Math.hypot(dx, dy * 0.95)
      if (gap <= 0) continue
      let da = p.a - q.a; da = Math.atan2(Math.sin(da), Math.cos(da))
      const push = (gap / 2 / Math.max(p.r, 60)) * 0.35 * (da >= 0 ? 1 : -1)
      p.a += push; q.a -= push
    }
  }
  return pts
}

/** Nearest neighbours around the chosen player. Radius is the exact match score. */
export default function Orbit({ subject, results, metrics, dims, selfScore, selectedId, onSelect }) {
  const { pts, rings, radius, quiet } = useMemo(() => {
    const top = results.slice(0, 8)
    const hi = Math.ceil(Math.max(...top.map(t => t.score), 0) / 5) * 5
    const lo = Math.min(hi - 5, Math.floor(Math.min(...top.map(t => t.score)) / 5) * 5)
    const rad = s => R0 + ((hi - s) / (hi - lo)) * (R1 - R0 - 14)
    // Direction is relative to the other matches: an elite player's neighbours nearly all do
    // a bit less of everything, and plotting that would pile them up on one side.
    const leans = top.map(t => lean(subject, t.player, metrics, dims))
    const mean = dims.map((_, i) => leans.reduce((s, l) => s + l[i], 0) / leans.length)
    const items = top.map((t, n) => {
      const l = leans[n].map((v, i) => v - mean[i])
      const x = l.reduce((s, v, i) => s + v * Math.cos(dirOf(i)), 0), y = l.reduce((s, v, i) => s + v * Math.sin(dirOf(i)), 0)
      return { id: t.player.id, player: t.player, score: t.score, angle: Math.atan2(y, x) }
    })
    const step = hi - lo > 25 ? 10 : 5
    const rs = []
    for (let s = hi; s >= lo; s -= step) rs.push(s)
    // Write the ring labels along whichever gap between axes has the fewest badges near it.
    const placed = place(items, rad)
    const gaps = dims.map((_, i) => dirOf(i) + Math.PI / 6)
    const room = a => Math.min(...placed.map(p => Math.abs(Math.atan2(Math.sin(p.a - a), Math.cos(p.a - a)))))
    return { pts: placed, rings: rs, radius: rad, quiet: gaps.reduce((b, a) => room(a) > room(b) ? a : b) }
  }, [subject, results, metrics, dims])

  const pct = v => `${(v / S) * 100}%`
  return (
    <div className="relative overflow-x-clip w-full aspect-square max-w-[37.5rem] mx-auto select-none" role="group" aria-label={`Closest matches to ${subject.name}, nearest to the centre`}>
      <svg viewBox={`0 0 ${S} ${S}`} className="absolute inset-0 w-full h-full" aria-hidden="true">
        {rings.map(s => <circle key={s} cx={C} cy={C} r={radius(s)} fill="none" className="stroke-border-strong" strokeWidth="1" />)}
        {dims.map((d, i) => {
          const a = dirOf(i)
          return <line key={d.key} x1={C + R0 * Math.cos(a)} y1={C + R0 * Math.sin(a)} x2={C + R1 * Math.cos(a)} y2={C + R1 * Math.sin(a)} className="stroke-border" strokeWidth="1" />
        })}
        {rings.map(s => (
          <g key={s} transform={`translate(${C + radius(s) * Math.cos(quiet)} ${C + radius(s) * Math.sin(quiet)})`}>
            <rect x="-15" y="-10" width="30" height="20" rx="6" className="fill-board" />
            <text textAnchor="middle" dy="5" className="fill-muted text-[18px] sm:text-[14px] font-semibold tabular-nums">{s}</text>
          </g>
        ))}
        {dims.map((d, i) => {
          const a = dirOf(i), side = Math.abs(Math.cos(a)) > 0.1
          return <text key={d.key} x={C + (side ? 298 : 0) * Math.sign(Math.cos(a))} y={C + (side ? 190 : 284) * Math.sign(Math.sin(a))} dy="5"
            textAnchor={!side ? 'middle' : Math.cos(a) > 0 ? 'end' : 'start'} className="fill-muted text-[21px] sm:text-[15px] font-semibold">{d.label === 'Ball progression' ? 'Progression' : d.label}</text>
        })}
      </svg>

      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[19%] aspect-square rounded-full bg-brand grid place-items-center text-center shadow-float">
        <span><Crest name={subject.crest} size={30} className="mx-auto" /><b className="block mt-0.5 text-[0.65rem] sm:text-caption leading-tight text-primary px-1">{surname(subject.name)}</b></span>
      </div>

      {pts.map(p => {
        const on = p.id === selectedId
        return (
          <div key={p.id} className="lab-glide absolute inset-0 pointer-events-none" style={{ transform: `translate(${pct(p.r * Math.cos(p.a))}, ${pct(p.r * Math.sin(p.a))})` }}>
            <button type="button" onClick={() => onSelect(p.id)} aria-pressed={on} aria-label={`${p.player.name}${p.player.season ? `, ${p.player.season}` : ''}, match score ${Math.round(p.score)}. Compare`}
              className={`group absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-auto w-16 flex flex-col items-center rounded-lg ${FOCUS}`}>
              <span className={`grid place-items-center w-9 h-9 sm:w-11 sm:h-11 rounded-full border-[3px] bg-primary transition-colors duration-fast ${on ? 'border-warn' : 'border-inert group-hover:border-brand-bright'}`}>
                <Crest name={p.player.crest} size={30} />
              </span>
              <span className={`mt-0.5 rounded px-1 bg-board/80 text-[0.65rem] sm:text-[0.7rem] leading-tight font-semibold whitespace-nowrap ${on ? 'text-warn' : 'text-secondary group-hover:text-primary'}`}>{surname(p.player.name)}</span>
              {p.player.season && <span className="rounded px-1 bg-board/80 text-[0.6rem] sm:text-[0.65rem] leading-tight text-muted tabular-nums whitespace-nowrap">{p.player.season.slice(2)} {p.player.league}</span>}
            </button>
          </div>
        )
      })}
      {selfScore != null && <p className="sr-only">For reference, a player compared with their own other half-season typically scores {selfScore}.</p>}
    </div>
  )
}
