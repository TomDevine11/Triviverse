// Narration audio. v1 supports recorded audio the user uploads, either one track for the
// whole video or a clip per scene, mixed into the MP4. The browser's own speech voice can
// read the narration aloud in the preview, but it is never written into an export: voices
// differ by device and browsers don't let a page record them reliably.
//
// A future text-to-speech provider would only need to return an AudioBuffer per scene and
// hand it to the same per-scene slot as an upload.

export const SAMPLE_RATE = 48000
export const ACCEPT = 'audio/*,.mp3,.m4a,.wav,.ogg,.webm,.aac'
export const MAX_AUDIO_BYTES = 60 * 1024 * 1024

/** Decodes an uploaded file into a clip { name, buffer, duration }. */
export async function decodeAudioFile(file) {
  if (file.size > MAX_AUDIO_BYTES) throw new Error('That file is over 60 MB. Trim it or export it at a lower bitrate.')
  const Ctx = window.AudioContext || window.webkitAudioContext
  if (!Ctx) throw new Error('This browser can’t decode audio.')
  const ctx = new Ctx()
  try {
    const buffer = await ctx.decodeAudioData(await file.arrayBuffer())
    return { name: file.name, buffer, duration: buffer.duration }
  } catch {
    throw new Error(`Couldn’t read “${file.name}”. Try an MP3, M4A or WAV file.`)
  } finally { ctx.close?.() }
}

/**
 * Where each clip plays: [{ clip, at, offset, duration }] in seconds. The full track starts
 * at zero and stops at the end of the video; a scene clip starts with its scene and stops
 * when the scene ends, so editing the storyboard keeps narration in place.
 */
export function audioPlan(tl, { track = null, scenes = {} } = {}, total = tl.at(-1)?.end ?? 0) {
  const out = []
  if (track) out.push({ clip: track, at: 0, offset: 0, duration: Math.min(track.duration, total) })
  for (const e of tl) {
    const clip = scenes[e.scene.id]
    if (clip) out.push({ clip, at: e.start, offset: 0, duration: Math.min(clip.duration, e.end - e.start) })
  }
  return out.filter(x => x.duration > 0.01)
}

/** Mixes the plan into one stereo buffer the length of the video. Null when there is nothing. */
export async function mixAudio(plan, total) {
  if (!plan.length) return null
  const ctx = new OfflineAudioContext(2, Math.ceil(total * SAMPLE_RATE), SAMPLE_RATE)
  for (const x of plan) {
    const src = ctx.createBufferSource(), gain = ctx.createGain()
    src.buffer = x.clip.buffer
    // Short fades so clips never click at a cut.
    gain.gain.setValueAtTime(0, x.at)
    gain.gain.linearRampToValueAtTime(1, x.at + 0.02)
    gain.gain.setValueAtTime(1, Math.max(x.at + 0.02, x.at + x.duration - 0.05))
    gain.gain.linearRampToValueAtTime(0, x.at + x.duration)
    src.connect(gain).connect(ctx.destination)
    src.start(x.at, x.offset, x.duration)
  }
  return ctx.startRendering()
}

/** Plays the plan from time `from` in the preview. Returns a stop function. */
export function playPlan(plan, from) {
  if (!plan.length) return () => {}
  const Ctx = window.AudioContext || window.webkitAudioContext
  const ctx = new Ctx(), now = ctx.currentTime + 0.05
  for (const x of plan) {
    const end = x.at + x.duration
    if (end <= from) continue
    const skip = Math.max(0, from - x.at)
    const src = ctx.createBufferSource()
    src.buffer = x.clip.buffer
    src.connect(ctx.destination)
    src.start(now + Math.max(0, x.at - from), x.offset + skip, x.duration - skip)
  }
  return () => ctx.close()
}

/** Browser speech for preview only. */
export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window
export function speak(text) {
  if (!canSpeak() || !text) return
  window.speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.rate = 1.02
  u.lang = 'en-GB'
  window.speechSynthesis.speak(u)
}
export const stopSpeaking = () => canSpeak() && window.speechSynthesis.cancel()
