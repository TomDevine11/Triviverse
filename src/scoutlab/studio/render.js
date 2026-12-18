// The compositor: draws one frame of a storyboard at time t in a given format. Preview,
// PNG slides and every MP4 frame go through drawFrame, so what you preview is what you get.

import { C, DISPLAY, clamp, drawLines, easeInOut, easeOut, fitText, font, roundRect, seg } from './canvas'
import { paint } from './draw'
import { captionChunks, sceneAt, TRANSITION, timeline } from './edit'
import { layoutOf, unitOf } from './formats'
import { CLAIMS, visualOf } from './storyboard'

const CLAIM_TAG = { measured: 'MEASURED', derived: 'DERIVED', modelled: 'MODELLED ESTIMATE' }

function background(g, f, t) {
  g.fillStyle = C.bg
  g.fillRect(0, 0, f.w, f.h)
  // A slow-moving glow keeps long scenes alive without competing with the data.
  const gx = f.w * (0.78 + 0.06 * Math.sin(t * 0.25)), gy = f.h * (0.12 + 0.04 * Math.cos(t * 0.2))
  const r = Math.max(f.w, f.h) * 0.75
  const grad = g.createRadialGradient(gx, gy, 0, gx, gy, r)
  grad.addColorStop(0, 'rgba(124,58,237,0.24)'); grad.addColorStop(0.5, 'rgba(124,58,237,0.06)'); grad.addColorStop(1, 'rgba(124,58,237,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, f.w, f.h)
  const u = unitOf(f)
  g.save(); g.strokeStyle = 'rgba(255,255,255,0.025)'; g.lineWidth = u
  for (let x = 0; x < f.w; x += 90 * u) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, f.h); g.stroke() }
  for (let y = 0; y < f.h; y += 90 * u) { g.beginPath(); g.moveTo(0, y); g.lineTo(f.w, y); g.stroke() }
  g.restore()
}

/** Seconds into a scene at which its visual starts, and how long it animates. */
export const visualClock = d => ({ start: Math.min(0.55, d * 0.15), span: clamp(d - 1.6, 1.2, 3.2) })

function drawScene(g, sb, f, entry, local, alpha, enter) {
  const sc = entry.scene, d = sc.duration, L = layoutOf(f), u = L.u
  g.save()
  g.globalAlpha = alpha
  if (enter && sc.transition === 'slide') g.translate((1 - enter) * 90 * u, 0)
  if (enter && sc.transition === 'zoom') { const s = 1.04 - 0.04 * enter; g.translate(f.w / 2, f.h / 2); g.scale(s, s); g.translate(-f.w / 2, -f.h / 2) }
  const vis = visualOf(sb, sc)
  const vc = visualClock(d), vp = seg(local, vc.start, vc.start + vc.span)
  const centred = sc.kind === 'hook' || sc.kind === 'conclusion'

  if (centred) {
    // A ghost of the main chart behind the hook, slowly animating: the promise of the evidence.
    const ghost = sc.kind === 'hook' && vis?.ghost && sb.visuals[vis.ghost]
    if (ghost) {
      // Below the hook, faint: a glimpse of the evidence to come.
      g.save(); g.globalAlpha *= 0.16
      const gy = L.inner.y + L.inner.h * 0.52
      const box = { x: L.inner.x, y: gy, w: L.inner.w, h: L.inner.y + L.inner.h - gy }
      paint(g, sb.visuals[vis.ghost].visual, box, 0.55 + 0.45 * clamp(local / Math.max(1, d)), u, sb)
      g.restore()
    }
    const outro = sc.kind === 'conclusion' && sb.branding
    const maxW = L.inner.w * (L.landscape ? 0.8 : 1)
    const head = fitText(g, sc.headline, { maxW, maxLines: 4, size: (L.landscape ? 128 : 150) * u, min: 70 * u, family: DISPLAY, upper: true })
    const body = sc.body ? fitText(g, sc.body, { maxW, maxLines: 3, size: 38 * u, weight: 500 }) : null
    const hH = head.lines.length * head.size * 1.0, bH = body ? body.lines.length * body.size * 1.3 + 30 * u : 0
    const oH = outro ? 380 * u : 0
    const top = ghost ? L.inner.y + Math.max(0, (L.inner.h * 0.5 - (hH + bH)) / 2) : L.inner.y + (L.inner.h - (hH + bH + oH)) / 2
    const cx = f.w / 2
    // The hook is legible from the very first frame (it is the thumbnail); it settles in place.
    const k = sc.kind === 'hook' ? 0.55 + 0.45 * easeOut(seg(local, 0, 0.6)) : easeOut(seg(local, 0.05, 0.6))
    drawLines(g, head, cx, top + (1 - k) * 40 * u, { lineH: 1.0, align: 'center', alpha: sc.kind === 'hook' ? 1 : k })
    if (body) drawLines(g, body, cx, top + hH + 30 * u, { lineH: 1.3, color: C.sub, align: 'center', alpha: seg(local, 0.4, 0.9) })
    if (outro) paint(g, vis, { x: L.inner.x, y: top + hH + bH + 10 * u, w: L.inner.w, h: oH }, seg(local, 0.6, 2.2), u, sb)
    g.restore()
    return
  }

  // Eyebrow, headline, body.
  const T = L.text
  let y = T.y
  const ek = seg(local, 0, 0.35)
  g.save(); g.globalAlpha *= ek; g.font = font(26 * u, 900); g.fillStyle = C.brand; g.letterSpacing = `${4 * u}px`; g.textBaseline = 'alphabetic'
  g.fillText(String(sc.eyebrow || '').toUpperCase(), T.x, y + 26 * u); g.restore()
  y += 56 * u
  const hk = easeOut(seg(local, 0.1, 0.65))
  const head = fitText(g, sc.headline, { maxW: T.w, maxLines: L.landscape ? 4 : 3, size: (L.landscape ? 92 : vis ? 88 : 104) * u, min: 56 * u, family: DISPLAY, upper: true })
  y = drawLines(g, head, T.x, y + (1 - hk) * 30 * u, { lineH: 1.0, alpha: hk }) - (1 - hk) * 30 * u
  if (sc.body) {
    const body = fitText(g, sc.body, { maxW: T.w, maxLines: L.landscape ? 6 : vis ? 3 : 4, size: (L.landscape ? 34 : 34) * u, min: 26 * u, weight: 500 })
    y = drawLines(g, body, T.x, y + 22 * u, { lineH: 1.32, color: C.sub, alpha: seg(local, 0.35, 0.9) })
  }
  // Claim tag and note.
  const tag = CLAIM_TAG[sc.claim]
  const noteText = [tag, sc.note].filter(Boolean).join(' · ')
  let box
  if (L.landscape) box = { ...L.visual }
  else { const vy = y + 44 * u; box = { x: L.visual.x, y: vy, w: L.visual.w, h: Math.max(0, L.bottom - vy - (noteText ? 60 * u : 0)) } }
  if (noteText) {
    const note = fitText(g, noteText, { maxW: L.landscape ? T.w : box.w, maxLines: 2, size: 22 * u, weight: 600 })
    const ny = L.landscape ? T.y + T.h - note.lines.length * note.size * 1.3 : box.y + box.h + 18 * u
    drawLines(g, note, T.x, ny, { lineH: 1.3, color: C.muted, alpha: seg(local, 0.8, 1.4) })
  }
  if (vis) paint(g, vis, box, vp, u, sb)
  g.restore()
}

function chrome(g, sb, f, tl, at, t, { still = false, slide = null } = {}) {
  const u = unitOf(f), s = f.safe
  if (f.kind === 'video' && !still) {
    // Story-style progress: one segment per scene.
    const y = f.key === 'reels' ? s.top - 92 * u : 36 * u, x0 = s.left, x1 = f.w - s.right, total = tl.at(-1).end, gap = 8 * u
    let x = x0
    for (const e of tl) {
      const w = ((e.end - e.start) / total) * (x1 - x0 - gap * (tl.length - 1))
      g.fillStyle = 'rgba(255,255,255,0.16)'; roundRect(g, x, y, w, 6 * u, 3 * u); g.fill()
      const k = clamp((t - e.start) / (e.end - e.start))
      if (k > 0) { g.fillStyle = C.brand; roundRect(g, x, y, Math.max(6 * u, w * k), 6 * u, 3 * u); g.fill() }
      x += w + gap
    }
  }
  if (sb.branding && at.scene.kind !== 'conclusion') {
    g.save(); g.font = font(22 * u, 900); g.letterSpacing = `${3 * u}px`; g.textBaseline = 'alphabetic'
    const y = f.kind === 'video' ? (f.key === 'reels' ? s.top - 40 * u : 82 * u) : f.h - s.bottom + 70 * u
    const x = f.kind === 'video' ? s.left : f.w - s.right
    g.textAlign = f.kind === 'video' ? 'left' : 'right'
    g.fillStyle = 'rgba(242,241,247,0.7)'
    const a = 'TRIVIVERSE ', b = 'SCOUT LAB'
    if (g.textAlign === 'left') { g.fillText(a, x, y); g.fillStyle = C.brand; g.fillText(b, x + g.measureText(a).width, y) }
    else { g.fillStyle = C.brand; g.fillText(b, x, y); g.fillStyle = 'rgba(242,241,247,0.7)'; g.fillText(a, x - g.measureText(b).width, y) }
    g.restore()
  }
  if (slide) {
    g.save(); g.font = font(24 * u, 700); g.fillStyle = C.muted; g.textAlign = 'left'; g.textBaseline = 'alphabetic'
    g.fillText(`${slide.i} / ${slide.n}`, s.left, f.h - s.bottom + 70 * u)
    if (slide.i < slide.n) { g.fillStyle = C.brand; g.textAlign = 'center'; g.fillText('Swipe →', f.w / 2, f.h - s.bottom + 70 * u) }
    g.restore()
  }
  // Captions: the narration, phrase by phrase.
  const L = layoutOf(f)
  if (sb.captions && L.caption && !still && at.scene.narration) {
    const chunk = captionChunks(at.scene.narration, at.scene.duration).find(c => at.local >= c.start && at.local < c.end)
    if (chunk) {
      const fit = fitText(g, chunk.text, { maxW: L.caption.maxW - 60 * u, maxLines: 2, size: 44 * u, min: 32 * u, weight: 700 })
      g.font = fit.font
      const w = Math.max(...fit.lines.map(l => g.measureText(l).width)) + 56 * u, h = fit.lines.length * fit.size * 1.25 + 30 * u
      const k = easeInOut(clamp((at.local - chunk.start) / 0.15))
      g.save(); g.globalAlpha = k
      g.fillStyle = 'rgba(11,10,20,0.82)'; roundRect(g, L.caption.x - w / 2, L.caption.y - h, w, h, 18 * u); g.fill()
      drawLines(g, fit, L.caption.x, L.caption.y - h + 15 * u, { lineH: 1.25, align: 'center' })
      g.restore()
    }
  }
}

/** Draws the frame at time t (seconds). */
export function drawFrame(g, sb, f, t, opts = {}) {
  const tl = timeline(sb)
  background(g, f, t)
  if (!tl.length) return
  const at = sceneAt(tl, t)
  const trans = at.prev && at.scene.transition !== 'cut' && at.local < TRANSITION ? easeInOut(at.local / TRANSITION) : 1
  if (trans < 1) drawScene(g, sb, f, at.prev, at.prev.scene.duration, 1 - trans, null)
  drawScene(g, sb, f, at, at.local, trans, trans < 1 ? trans : null)
  chrome(g, sb, f, tl, at, t, opts)
}

/** A settled still of one scene: every animation complete, no captions. */
export function drawStill(g, sb, f, index, { slides = false } = {}) {
  const tl = timeline(sb)
  const e = tl[index]
  if (!e) return
  background(g, f, e.start)
  drawScene(g, sb, f, e, e.scene.duration, 1, null)
  chrome(g, sb, f, tl, { ...e, local: e.scene.duration }, e.end - 0.001, { still: true, slide: slides ? { i: index + 1, n: tl.length } : null })
}

/** Platform overlays for the preview only: where TikTok/Reels put their own buttons and text. */
export function drawSafeGuides(g, f) {
  const s = f.safe, u = unitOf(f)
  g.save()
  g.fillStyle = 'rgba(255, 80, 80, 0.12)'
  g.fillRect(0, 0, f.w, s.top); g.fillRect(0, f.h - s.bottom, f.w, s.bottom); g.fillRect(f.w - s.right, s.top, s.right, f.h - s.top - s.bottom); g.fillRect(0, s.top, s.left, f.h - s.top - s.bottom)
  g.strokeStyle = 'rgba(255,120,120,0.7)'; g.setLineDash([12 * u, 10 * u]); g.lineWidth = 3 * u
  g.strokeRect(s.left, s.top, f.w - s.left - s.right, f.h - s.top - s.bottom)
  g.font = font(24 * u, 700); g.fillStyle = 'rgba(255,160,160,0.9)'; g.fillText('platform interface', s.left + 10 * u, f.h - s.bottom + 40 * u)
  g.restore()
}

export { CLAIMS }
