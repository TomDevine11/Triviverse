// Output formats for Content Studio. Every format renders the same storyboard; only the
// canvas size, the safe area and the layout change.
//
// Safe areas keep text clear of the platforms' own interface. On TikTok and Reels the top
// carries the tabs, the right edge the like/comment/share buttons and the bottom the caption
// and audio ticker, so nothing that matters is drawn there.

export const FPS = 30

export const FORMATS = {
  reels: {
    key: 'reels', label: 'TikTok / Reels', sub: '9:16 video · 1080 × 1920', short: '9:16', kind: 'video', w: 1080, h: 1920,
    safe: { top: 240, right: 150, bottom: 420, left: 72 }, note: 'Also right for Instagram video and YouTube Shorts.',
  },
  youtube: {
    key: 'youtube', label: 'YouTube', sub: '16:9 video · 1920 × 1080', short: '16:9', kind: 'video', w: 1920, h: 1080,
    safe: { top: 96, right: 120, bottom: 120, left: 120 }, note: 'Landscape, for YouTube and anywhere a wide video plays.',
  },
  carousel: {
    key: 'carousel', label: 'Instagram carousel', sub: '4:5 slides · 1080 × 1350', short: '4:5', kind: 'images', w: 1080, h: 1350,
    safe: { top: 96, right: 84, bottom: 120, left: 84 }, note: 'One slide per scene, downloaded together or one at a time.',
  },
}
export const FORMAT_KEYS = Object.keys(FORMATS)
export const formatOf = key => FORMATS[key] || FORMATS.reels

/** The design unit: 1 at 1080 px on the short side, so type sizes read the same in every format. */
export const unitOf = f => Math.min(f.w, f.h) / 1080

/**
 * Where things go. Portrait formats stack text above the visual; landscape puts the text in
 * a left column and the visual on the right. Captions sit just above the bottom safe line.
 */
export function layoutOf(f) {
  const u = unitOf(f), s = f.safe
  const inner = { x: s.left, y: s.top, w: f.w - s.left - s.right, h: f.h - s.top - s.bottom }
  const captions = f.kind === 'video'
  const capH = captions ? Math.round(130 * u) : 0
  if (f.w > f.h) {
    const colW = Math.round(inner.w * 0.38)
    return {
      u, inner, landscape: true,
      text: { x: inner.x, y: inner.y + 40 * u, w: colW, h: inner.h - capH - 40 * u },
      visual: { x: inner.x + colW + 70 * u, y: inner.y + 10 * u, w: inner.w - colW - 70 * u, h: inner.h - capH - 20 * u },
      caption: captions ? { x: f.w / 2, y: f.h - s.bottom - capH * 0.15, maxW: inner.w * 0.7 } : null,
    }
  }
  return {
    u, inner, landscape: false,
    text: { x: inner.x, y: inner.y + 40 * u, w: inner.w, h: inner.h * 0.42 },
    visual: { x: inner.x, y: 0, w: inner.w, h: 0 }, // placed under the text once it is measured
    bottom: f.h - s.bottom - capH - 24 * u,
    caption: captions ? { x: inner.x + inner.w / 2, y: f.h - s.bottom - 24 * u, maxW: inner.w } : null,
  }
}
