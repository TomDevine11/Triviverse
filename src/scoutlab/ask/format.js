import { euro } from '../recruit'

// Format keys used in report specs (specs carry data, not functions).
const FMT = {
  z: v => v == null ? 'n/a' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)} sd`,
  z1: v => v == null ? 'n/a' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}`,
  n0: v => v == null ? 'n/a' : Math.round(v).toLocaleString('en-GB'),
  n1: v => v == null ? 'n/a' : v.toFixed(1),
  n2: v => v == null ? 'n/a' : v.toFixed(2),
  pct0: v => v == null ? 'n/a' : `${Math.round(v)}%`,
  x1: v => v == null ? 'n/a' : `${v.toFixed(1)}×`,
  signed2: v => v == null ? 'n/a' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}`,
  euroLog: v => euro(10 ** v),
  score: v => v == null ? 'n/a' : Math.round(v),
}
export const fmtOf = k => FMT[k] || FMT.n1
