import { useState } from 'react'
import { cityBlock, cosine } from '../engine'
import { MATCH, SUBJECT } from '../palette'
import { Slider } from '../ui'

const SHAPE = [['Chances', 1.8], ['Passes', 0.9], ['Dribbles', 1.2], ['Shots', 0.4], ['Tackles', -1.1]]
const W = SHAPE.map(() => 1 / SHAPE.length)

/** A made-up pair, run through the real engine functions, to show what each method ignores. */
export default function CosineDemo() {
  const [k, setK] = useState(0.5), [flip, setFlip] = useState(false)
  const a = SHAPE.map(s => s[1]), b = a.map((v, i) => v * k * (flip && i % 2 === 0 ? -1 : 1))
  const gap = cityBlock(a, b, W), cos = cosine(a, b, W)
  return (
    <div className="max-w-none">
      <p className="pb-4">Player B is an invented copy of Player A with the volume turned up or down. Move the slider and watch which measure reacts.</p>
      <div className="grid gap-6 sm:grid-cols-2">
        <svg viewBox="0 0 300 190" className="w-full" role="img" aria-label="Five example stats for players A and B, above or below average">
          <line x1="0" x2="300" y1="100" y2="100" className="stroke-inert" strokeWidth="1" />
          {SHAPE.map(([n, v], i) => (
            <g key={n} transform={`translate(${i * 60 + 30} 0)`}>
              {[[v, SUBJECT, -13], [b[i], MATCH, 2]].map(([val, c, x]) => <rect key={c} x={x} width="11" rx="2" fill={c} y={val >= 0 ? 100 - val * 40 : 100} height={Math.max(1, Math.abs(val) * 40)} className="transition-all duration-fast" />)}
              <text y="182" textAnchor="middle" className="fill-muted text-[12px]">{n}</text>
            </g>
          ))}
        </svg>
        <div className="space-y-3">
          <p className="flex gap-4 text-title text-secondary"><span className="flex items-center gap-1.5"><i className="w-3 h-3 rounded-sm" style={{ background: SUBJECT }} />Player A</span><span className="flex items-center gap-1.5"><i className="w-3 h-3 rounded-sm" style={{ background: MATCH }} />Player B</span></p>
          <Slider label="Player B’s volume" value={k} min={0.1} max={1.5} step={0.1} display={`${Math.round(k * 100)}%`} onChange={setK} />
          <label className="flex items-center gap-2.5 min-h-touch text-title text-secondary cursor-pointer"><input type="checkbox" checked={flip} onChange={e => setFlip(e.target.checked)} className="w-4 h-4 accent-brand" />Give B the opposite strengths</label>
          <dl className="grid grid-cols-2 gap-4 tabular-nums">
            <div><dt className="text-caption text-muted">Average gap (0 = identical)</dt><dd className="text-display-md font-display text-primary">{gap.toFixed(2)}</dd></div>
            <div><dt className="text-caption text-muted">Cosine (1 = same shape)</dt><dd className="text-display-md font-display text-primary">{cos.toFixed(2)}</dd></div>
          </dl>
        </div>
      </div>
      <p className="pt-4">Change the volume and cosine doesn’t move, because the shape is the same. Change the strengths and both react.</p>
    </div>
  )
}
