// Scout Lab's data colours. Chrome uses the site's tokens; only marks use these.
// Eight hues in a fixed order, checked for colour-blind separation between neighbours
// on the board surface (#100e1c). On a scatter no four hues are safe in every pairing,
// so each group also has its own marker shape and number: colour is never the only cue.
export const GROUPS = [
  { color: '#338ced', shape: 'circle' },
  { color: '#e76624', shape: 'diamond' },
  { color: '#00a888', shape: 'triangle' },
  { color: '#d28e05', shape: 'square' },
  { color: '#e24d8b', shape: 'circle' },
  { color: '#0aac23', shape: 'diamond' },
  { color: '#9887ef', shape: 'triangle' },
  { color: '#eb6263', shape: 'square' },
]

// Head to head: the subject is always brand purple, the match always amber.
export const SUBJECT = '#a78bfa'
export const MATCH = '#d28e05'

const SHAPES = {
  circle: r => `M${-r},0a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`,
  square: r => { const a = r * 0.88; return `M${-a},${-a}H${a}V${a}H${-a}Z` },
  diamond: r => { const a = r * 1.2; return `M0,${-a}L${a},0L0,${a}L${-a},0Z` },
  triangle: r => { const a = r * 1.15; return `M0,${-a}L${a},${a * 0.85}L${-a},${a * 0.85}Z` },
}
export const shapePath = (shape, r) => SHAPES[shape](r)

// Shot maps: goals in the success green, everything else quiet; marker size is the chance's xG.
export const GOAL = '#4ade80'
export const SHOT = '#8c89a3'
// Heatmap ramp: one hue, transparent to bright, on the pitch's dark green-free board.
export const HEAT = [124, 58, 237] // brand purple, as rgb for opacity steps
export const PITCH_LINE = 'rgba(236, 235, 242, 0.14)'
export const LEAGUE_COLOR = { PL: '#9887ef', LL: '#e76624', SA: '#338ced', BL: '#e24d8b', L1: '#00a888' }
