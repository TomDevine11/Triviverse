import { useMemo, useState } from 'react'
import { GOAL, SHOT } from '../palette'
import { FOCUS } from '../kit'
import { HalfPitch } from './Pitch'

// Every shot from one season. Coordinates: x is distance from the goal line (0-100 of the
// pitch length), y runs across with 100 on the shooter's right. Marker area follows xG
// where the provider has it; seasons without xG get one size for every shot.
const RESULT = { g: 'Goal', s: 'Saved', m: 'Missed', b: 'Blocked', p: 'Hit the woodwork' }
const BODY = { R: 'right foot', L: 'left foot', H: 'header', O: 'other' }
const SITU = { A: 'from a pass', O: 'open play', F: 'counter-attack', C: 'corner', K: 'free kick', S: 'set piece', T: 'throw-in', P: 'penalty' }
const FILTERS = [['all', 'All'], ['foot', 'Feet'], ['H', 'Headers'], ['open', 'Open play'], ['set', 'Set pieces']]

// `dense` (a team's season, several hundred shots) shrinks the markers so they don't bury each other.
export default function ShotMap({ shots, name, compact = false, dense = false }) {
  const [filter, setFilter] = useState('all'), [hover, setHover] = useState(null)
  const list = useMemo(() => shots.filter(([, , , , body, sit]) => filter === 'all' || (filter === 'foot' ? body === 'R' || body === 'L' : filter === 'H' ? body === 'H'
    : filter === 'open' ? 'AOF'.includes(sit) : 'CKSTP'.includes(sit))), [shots, filter])
  const hasXg = shots.some(s => s[2] != null)
  const goals = list.filter(s => s[3] === 'g').length
  const xg = hasXg ? list.reduce((t, s) => t + (s[2] ?? 0), 0) : null
  const k = dense ? 0.5 : 1
  const r = s => hasXg ? (0.55 + Math.sqrt(s[2] ?? 0.03) * 3.2) * k : dense ? 0.7 : 1
  const sorted = [...list].sort((a, b) => (a[3] === 'g') - (b[3] === 'g') || (b[2] ?? 0) - (a[2] ?? 0))
  const h = hover != null ? list[hover] : null
  return (
    <figure className="min-w-0">
      {!compact && <div role="group" aria-label="Which shots" className="flex flex-wrap gap-1 pb-3">
        {FILTERS.map(([k, l]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}
          className={`h-btn-sm px-2.5 rounded-md text-caption font-semibold transition-colors duration-fast ${filter === k ? 'bg-brand-tint text-primary' : 'text-muted hover:text-primary'} ${FOCUS}`}>{l}</button>)}
      </div>}
      <div className="relative">
        <HalfPitch label={`${list.length} shots by ${name}, ${goals} goals${xg != null ? `, ${xg.toFixed(1)} expected goals` : ''}`}>
          {sorted.map(s => {
            const i = list.indexOf(s), goal = s[3] === 'g'
            return <circle key={i} cx={s[1] * 0.68} cy={s[0] * 1.05} r={r(s)} fill={goal ? GOAL : SHOT} fillOpacity={goal ? (dense ? 0.7 : 0.9) : dense ? 0.22 : 0.28}
              stroke={goal ? GOAL : SHOT} strokeOpacity={goal ? 1 : 0.7} strokeWidth="0.25" className="lab-mark"
              onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} />
          })}
          {h && <circle cx={h[1] * 0.68} cy={h[0] * 1.05} r={r(h) + 0.9} fill="none" className="stroke-primary" strokeWidth="0.35" pointerEvents="none" />}
        </HalfPitch>
        {h && <div className="lab-pop pointer-events-none absolute left-2 bottom-2 rounded-lg border border-border-strong bg-surface px-3 py-2 shadow-float text-caption text-secondary">
          <b className="text-title text-primary">{RESULT[h[3]]}</b> · {h[6]}′<br />{BODY[h[4]]}, {SITU[h[5]] ?? 'open play'}{h[2] != null && <> · <span className="tabular-nums">{h[2].toFixed(2)} xG</span></>}
          <br /><span className="tabular-nums">{Math.round(h[0] * 1.05)} m out</span>
        </div>}
      </div>
      <figcaption className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-muted">
        <span className="tabular-nums"><b className="text-primary">{list.length}</b> shots</span>
        <span className="flex items-center gap-1.5 tabular-nums"><i className="w-2.5 h-2.5 rounded-full" style={{ background: GOAL }} /><b className="text-primary">{goals}</b> goals</span>
        {xg != null ? <span className="tabular-nums"><b className="text-primary">{xg.toFixed(1)}</b> xG · bigger dot = better chance</span>
          : <span>No xG for this season, so every dot is the same size.</span>}
      </figcaption>
    </figure>
  )
}
