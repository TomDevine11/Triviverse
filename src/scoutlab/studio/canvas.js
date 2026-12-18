// Drawing primitives shared by every scene: colours, type, text fitting and easing.
// Scenes are drawn as a pure function of time, so preview, still images and video
// frames are the same pixels.

export const C = {
  bg: '#0b0a14', bg2: '#151229', panel: 'rgba(255,255,255,0.035)', line: 'rgba(255,255,255,0.10)', grid: 'rgba(255,255,255,0.06)',
  text: '#f2f1f7', sub: '#c4c2d2', muted: '#8c89a3', faint: '#5d5a73',
  brand: '#a78bfa', brandDeep: '#7c3aed', brandGlow: 'rgba(124,58,237,0.35)',
  match: '#e0a020', goal: '#4ade80', pop: '#8c89a3', warn: '#f59e0b',
}
export const SERIES = [C.brand, C.match, '#338ced', '#00a888', '#e8618c', '#9ca3af']

export const DISPLAY = '"Bebas Neue", "Arial Narrow", Impact, sans-serif'
export const SANS = 'Inter, "Helvetica Neue", Arial, sans-serif'
export const font = (size, weight = 400, family = SANS) => `${weight} ${Math.round(size)}px ${family}`

export const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v))
/** Local progress of a sub-animation running from a to b on a 0–1 clock. */
export const seg = (p, a, b) => clamp((p - a) / (b - a))
export const easeOut = t => 1 - (1 - t) ** 3
export const easeInOut = t => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)
export const easeBack = t => { const c = 1.4; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2 }
export const lerp = (a, b, t) => a + (b - a) * t
/** Staggered progress for item i of n, each taking `span` of the clock. */
export const stagger = (p, i, n, span = 0.45) => seg(p, n > 1 ? (i / (n - 1)) * (1 - span) : 0, (n > 1 ? (i / (n - 1)) * (1 - span) : 0) + span)

/** Wraps text into lines no wider than maxW at the current font. */
export function wrapLines(g, text, maxW) {
  const words = String(text ?? '').split(/\s+/).filter(Boolean)
  const lines = []
  let line = ''
  for (const w of words) {
    const t = line ? `${line} ${w}` : w
    if (g.measureText(t).width > maxW && line) { lines.push(line); line = w } else line = t
  }
  if (line) lines.push(line)
  return lines
}

/**
 * The largest size (down to min) at which the text fits in maxLines lines of maxW.
 * If even the minimum overflows, the last line ends with an ellipsis.
 */
export function fitText(g, text, { maxW, maxLines, size, min = size * 0.55, weight = 400, family = SANS, upper = false, step = 0.94 }) {
  const t = upper ? String(text ?? '').toUpperCase() : String(text ?? '')
  let s = size, lines
  for (;;) {
    g.font = font(s, weight, family)
    lines = wrapLines(g, t, maxW)
    if (lines.length <= maxLines || s <= min) break
    s = Math.max(min, s * step)
  }
  if (lines.length > maxLines) {
    lines = lines.slice(0, maxLines)
    let last = lines[maxLines - 1]
    while (last.length > 1 && g.measureText(`${last}…`).width > maxW) last = last.slice(0, -1)
    lines[maxLines - 1] = `${last.replace(/[\s,.;:]+$/, '')}…`
  }
  return { lines, size: s, font: font(s, weight, family) }
}

/** Draws pre-fitted lines; returns the y below the block. */
export function drawLines(g, fitted, x, y, { lineH = 1.12, color = C.text, align = 'left', alpha = 1, rise = 0 } = {}) {
  g.save()
  g.font = fitted.font
  g.fillStyle = color
  g.textAlign = align
  g.textBaseline = 'alphabetic'
  g.globalAlpha *= alpha
  let yy = y + fitted.size * 0.86
  for (const l of fitted.lines) { g.fillText(l, x, yy + rise); yy += fitted.size * lineH }
  g.restore()
  return y + fitted.lines.length * fitted.size * lineH
}

export function roundRect(g, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2))
  g.beginPath()
  g.moveTo(x + rr, y)
  g.arcTo(x + w, y, x + w, y + h, rr)
  g.arcTo(x + w, y + h, x, y + h, rr)
  g.arcTo(x, y + h, x, y, rr)
  g.arcTo(x, y, x + w, y, rr)
  g.closePath()
}

/** Text with a background pill, used for labels on busy charts. */
export function label(g, text, x, y, { size, color = C.text, bg = 'rgba(11,10,20,0.82)', weight = 700, align = 'left', pad = 0.35 } = {}) {
  g.save()
  g.font = font(size, weight)
  const w = g.measureText(text).width, h = size * 1.25, px = size * pad
  const x0 = align === 'center' ? x - w / 2 - px : align === 'right' ? x - w - 2 * px : x
  g.fillStyle = bg
  roundRect(g, x0, y - h / 2, w + 2 * px, h, size * 0.3)
  g.fill()
  g.fillStyle = color
  g.textBaseline = 'middle'
  g.textAlign = 'left'
  g.fillText(text, x0 + px, y + size * 0.04)
  g.restore()
}

/** Counts a displayed value up from zero, keeping its decimals, sign, separators and suffix. */
export function countUp(display, t) {
  const s = String(display ?? '')
  const m = s.match(/^([^\d−-]*)([−-]?)(\d[\d,]*)(\.\d+)?(.*)$/)
  if (!m || t >= 1) return s
  const [, pre, sign, int, dec = '', post] = m
  const n = Number(`${int.replace(/,/g, '')}${dec}`)
  if (!Number.isFinite(n)) return s
  const v = n * easeOut(clamp(t))
  const dp = dec ? dec.length - 1 : 0
  const body = int.includes(',') ? v.toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp }) : v.toFixed(dp)
  return `${pre}${sign}${body}${post}`
}

/** Waits for the two typefaces the scenes use, so the first frame isn't drawn in a fallback. */
export async function ensureFonts() {
  if (typeof document === 'undefined' || !document.fonts) return
  await Promise.all([`96px ${DISPLAY}`, `700 40px ${SANS}`, `400 40px ${SANS}`, `900 40px ${SANS}`, `600 40px ${SANS}`].map(f => document.fonts.load(f).catch(() => null)))
}
