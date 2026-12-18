import { HEAT } from '../palette'
import { FullPitch } from './Pitch'

// Where a player touched the ball over a season: a 16 x 10 grid, attacking left to right,
// right flank at the bottom. Values are shares of the busiest cell (0-99).
export default function Heatmap({ heat, name, season }) {
  const cw = 105 / 16, ch = 68 / 10
  return (
    <FullPitch label={`Where ${name} touched the ball in ${season}, from ${heat.n.toLocaleString('en-GB')} recorded touches. Attacking left to right.`}>
      {heat.g.map((v, i) => v > 3 && (
        <rect key={i} x={(i % 16) * cw} y={Math.floor(i / 16) * ch} width={cw + 0.05} height={ch + 0.05}
          fill={`rgb(${HEAT.join(' ')} / ${Math.pow(v / 99, 0.85) * 0.95})`} />
      ))}
      <path d="M 96 -1.2 l 5 0 m -1.6 -1 l 1.6 1 l -1.6 1" fill="none" className="stroke-muted" strokeWidth="0.35" />
    </FullPitch>
  )
}
