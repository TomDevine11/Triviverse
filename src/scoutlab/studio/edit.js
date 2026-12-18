// Storyboard editing: small pure functions, so every edit is a new storyboard the preview
// can redraw and the tests can check.

export const MIN_DURATION = 1.5, MAX_DURATION = 15
export const TRANSITION = 0.45 // seconds of crossfade at the start of each scene after the first

const mapScenes = (sb, fn) => ({ ...sb, scenes: sb.scenes.map(fn) })

export function updateScene(sb, id, patch) {
  const next = mapScenes(sb, s => (s.id === id ? { ...s, ...patch } : s))
  // The hook scene's headline is the concept's hook: keep them in step.
  const hook = next.scenes.find(s => s.id === id && s.kind === 'hook')
  return hook && 'headline' in patch ? { ...next, hook: patch.headline } : next
}

/** Edits the concept (title, hook, description, call to action, switches). */
export function setConcept(sb, key, value) {
  const next = { ...sb, [key]: value }
  if (key === 'hook') next.scenes = sb.scenes.map(s => (s.kind === 'hook' ? { ...s, headline: value, narration: value } : s))
  if (key === 'cta') next.scenes = sb.scenes.map(s => (s.kind === 'conclusion' ? { ...s, visual: { ...s.visual, cta: value } } : s))
  return next
}

export function moveScene(sb, id, dir) {
  const list = sb.scenes.slice()
  const i = list.findIndex(s => s.id === id)
  let j = i + dir
  // Step over removed scenes so a move is always visible.
  while (j >= 0 && j < list.length && list[j].removed) j += dir
  if (i < 0 || j < 0 || j >= list.length) return sb
  const [s] = list.splice(i, 1)
  list.splice(j, 0, s)
  return { ...sb, scenes: list }
}

export const setDuration = (sb, id, seconds) => updateScene(sb, id, { duration: Math.round(Math.min(MAX_DURATION, Math.max(MIN_DURATION, Number(seconds) || MIN_DURATION)) * 2) / 2 })
export const toggleHidden = (sb, id) => updateScene(sb, id, { hidden: !sb.scenes.find(s => s.id === id)?.hidden })
export const removeScene = (sb, id) => updateScene(sb, id, { removed: true })
export const restoreScene = (sb, id) => updateScene(sb, id, { removed: false, hidden: false })
export const setVisual = (sb, id, visualId) => updateScene(sb, id, { visualId })

/** The scenes that play, in order. */
export const activeScenes = sb => sb.scenes.filter(s => !s.removed && !s.hidden)

/** Start and end time of every playing scene. */
export function timeline(sb) {
  let t = 0
  return activeScenes(sb).map((scene, i) => { const start = t; t += scene.duration; return { scene, index: i, start, end: t } })
}
export const totalDuration = sb => timeline(sb).reduce((t, x) => Math.max(t, x.end), 0)

/** Which scene is on screen at time t, and how far into it. */
export function sceneAt(tl, t) {
  if (!tl.length) return null
  const last = tl.at(-1)
  const x = tl.find(s => t >= s.start && t < s.end) ?? (t >= last.end ? last : tl[0])
  return { ...x, local: Math.max(0, Math.min(x.scene.duration, t - x.start)), prev: x.index > 0 ? tl[x.index - 1] : null }
}

/**
 * Captions: a scene's narration split into short phrases, each shown for a share of the
 * scene proportional to its length. Returns [{ text, start, end }] in scene time.
 */
export function captionChunks(text, duration, maxWords = 7) {
  const words = String(text ?? '').split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const chunks = []
  let cur = []
  for (const w of words) {
    cur.push(w)
    if (cur.length >= maxWords || (/[.,;:!?]$/.test(w) && cur.length >= 3)) { chunks.push(cur); cur = [] }
  }
  if (cur.length) { if (cur.length < 3 && chunks.length) chunks[chunks.length - 1].push(...cur); else chunks.push(cur) }
  const lead = Math.min(0.3, duration * 0.08), tail = Math.min(0.35, duration * 0.08)
  const span = Math.max(0.5, duration - lead - tail), total = words.length
  let t = lead
  return chunks.map(c => { const d = (c.length / total) * span; const out = { text: c.join(' '), start: t, end: t + d }; t += d; return out })
}
