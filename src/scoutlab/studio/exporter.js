// Exports: PNG slides, a ZIP of every slide, and MP4 video. All rendering happens in the
// visitor's browser with the same drawFrame used by the preview: no server, no paid service.
//
// Video: each frame is drawn to a canvas, encoded to H.264 with the browser's WebCodecs
// encoder (usually hardware accelerated) and packed into an MP4 by mp4-muxer (MIT licence,
// loaded only when someone exports). Uploaded narration is mixed with an OfflineAudioContext
// and encoded to AAC (Opus where AAC encoding isn't available).

import { FPS } from './formats'
import { drawFrame, drawStill } from './render'
import { timeline, totalDuration } from './edit'
import { audioPlan, mixAudio, SAMPLE_RATE } from './audio'
import { zipStore } from './zip'

export const slug = s => String(s || 'scout-lab').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'scout-lab'

/** Video export needs WebCodecs (Chrome, Edge, Safari 17+, Firefox 130+). */
export const canExportVideo = () => typeof window !== 'undefined' && 'VideoEncoder' in window && 'VideoFrame' in window

function canvasFor(f) {
  const c = document.createElement('canvas')
  c.width = f.w; c.height = f.h
  return c
}
const toBlob = c => new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('The browser could not create the image.'))), 'image/png'))

export function download(blob, name) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

/** One scene as a PNG at the format's full resolution. */
export async function sceneImage(sb, f, index, { slides = f.kind === 'images' } = {}) {
  const c = canvasFor(f)
  drawStill(c.getContext('2d'), sb, f, index, { slides })
  return toBlob(c)
}

/** Every scene as a numbered PNG in one ZIP. */
export async function slidesZip(sb, f, onProgress = () => {}) {
  const tl = timeline(sb), files = []
  for (let i = 0; i < tl.length; i++) {
    const blob = await sceneImage(sb, f, i)
    files.push({ name: `${String(i + 1).padStart(2, '0')}-${tl[i].scene.kind}.png`, bytes: new Uint8Array(await blob.arrayBuffer()) })
    onProgress((i + 1) / tl.length)
    await new Promise(r => setTimeout(r))
  }
  return new Blob([zipStore(files)], { type: 'application/zip' })
}

async function pickVideoCodec(f) {
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.640033', 'avc1.42e033']) {
    const config = { codec, width: f.w, height: f.h, bitrate: 9_000_000, framerate: FPS, avc: { format: 'avc' } }
    try { if ((await VideoEncoder.isConfigSupported(config)).supported) return config } catch { /* try the next */ }
  }
  return null
}
async function pickAudioCodec() {
  if (!('AudioEncoder' in window)) return null
  for (const [codec, mux] of [['mp4a.40.2', 'aac'], ['opus', 'opus']]) {
    const config = { codec, sampleRate: SAMPLE_RATE, numberOfChannels: 2, bitrate: 160_000 }
    try { if ((await AudioEncoder.isConfigSupported(config)).supported) return { config, mux } } catch { /* next */ }
  }
  return null
}

/**
 * Renders the storyboard to MP4. audio: { track, scenes } of decoded clips, or null.
 * Yields to the page between frames so the interface stays responsive; abort with signal.
 */
export async function renderVideo(sb, f, { audio = null, onProgress = () => {}, signal } = {}) {
  if (!canExportVideo()) throw new Error('Video export needs a browser with WebCodecs: current Chrome, Edge, Safari 17+ or Firefox 130+.')
  const vcfg = await pickVideoCodec(f)
  if (!vcfg) throw new Error('This browser can’t encode H.264 video at this size. Try Chrome or Edge.')
  const total = totalDuration(sb)
  if (!total) throw new Error('There are no scenes to render.')
  const mixed = audio ? await mixAudio(audioPlan(timeline(sb), audio, total), total) : null
  const acfg = mixed ? await pickAudioCodec() : null
  if (mixed && !acfg) throw new Error('This browser can’t encode audio. Export without narration, or try Chrome or Edge.')

  const { Muxer, ArrayBufferTarget } = await import('mp4-muxer')
  const target = new ArrayBufferTarget()
  const muxer = new Muxer({
    target, fastStart: 'in-memory', firstTimestampBehavior: 'offset',
    video: { codec: 'avc', width: f.w, height: f.h, frameRate: FPS },
    ...(acfg ? { audio: { codec: acfg.mux, numberOfChannels: 2, sampleRate: SAMPLE_RATE } } : {}),
  })
  let failure = null
  const venc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: e => { failure = e } })
  venc.configure(vcfg)

  const canvas = canvasFor(f), g = canvas.getContext('2d', { alpha: false })
  const frames = Math.round(total * FPS), us = 1e6 / FPS
  for (let i = 0; i < frames; i++) {
    if (signal?.aborted) { venc.close(); throw new DOMException('Export cancelled', 'AbortError') }
    if (failure) throw failure
    drawFrame(g, sb, f, i / FPS)
    const frame = new VideoFrame(canvas, { timestamp: Math.round(i * us), duration: Math.round(us) })
    venc.encode(frame, { keyFrame: i % (FPS * 2) === 0 })
    frame.close()
    while (venc.encodeQueueSize > 6) await new Promise(r => setTimeout(r, 4))
    if (i % 3 === 0) { onProgress((i + 1) / frames * (acfg ? 0.95 : 1)); await new Promise(r => setTimeout(r)) }
  }
  await venc.flush()
  venc.close()

  if (acfg) {
    const aenc = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: e => { failure = e } })
    aenc.configure(acfg.config)
    const n = mixed.length, step = 4800
    const L = mixed.getChannelData(0), R = mixed.numberOfChannels > 1 ? mixed.getChannelData(1) : L
    for (let s = 0; s < n; s += step) {
      const len = Math.min(step, n - s), data = new Float32Array(len * 2)
      data.set(L.subarray(s, s + len), 0); data.set(R.subarray(s, s + len), len)
      const ad = new AudioData({ format: 'f32-planar', sampleRate: SAMPLE_RATE, numberOfFrames: len, numberOfChannels: 2, timestamp: Math.round((s / SAMPLE_RATE) * 1e6), data })
      aenc.encode(ad); ad.close()
    }
    await aenc.flush(); aenc.close()
    if (failure) throw failure
  }
  muxer.finalize()
  onProgress(1)
  return new Blob([target.buffer], { type: 'video/mp4' })
}
