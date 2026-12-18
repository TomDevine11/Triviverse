import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { FOCUS, buttonPrimary, buttonQuiet } from '../kit'
import { loadIndex } from '../lab'
import { loadClubs, loadTeams } from '../teams'
import { INTENT_BY_KEY, execute, interpret } from '../ask/intents'
import { browserContext, loadCatalog } from '../ask/runtime'
import { useWidth } from '../viz/hooks'
import { ensureFonts } from './canvas'
import { FORMATS, FORMAT_KEYS, formatOf } from './formats'
import { introCards, readContext, studioPath, subjectOf } from './context'
import { CLAIMS, SCENE_KINDS, TEMPLATES, buildStoryboard, postCaption, storyline } from './storyboard'
import { MAX_DURATION, MIN_DURATION, moveScene, removeScene, restoreScene, sceneAt, setConcept, setDuration, setVisual, timeline, toggleHidden, totalDuration, updateScene } from './edit'
import { drawFrame, drawSafeGuides, drawStill } from './render'
import { ACCEPT, audioPlan, canSpeak, decodeAudioFile, playPlan, speak, stopSpeaking } from './audio'
import { canExportVideo, download, renderVideo, sceneImage, slidesZip, slug } from './exporter'
import { track } from '../../utils/analytics'

// /scout-lab/studio: turn a Scout Lab finding into a video or a carousel.
// Context arrives in the address (a plan of ids, or a question); the Ask engine runs the
// analysis; buildStoryboard turns the report into scenes; one canvas renderer draws the
// preview, the slides and the video. Edits are kept in this browser as a draft.

const DRAFT = 'scoutlab.studio.v1:'
const STARTERS = [
  { t: 'Player breakdown', q: 'Give me a breakdown of Bukayo Saka' },
  { t: 'Player comparison', q: 'Compare Saka and Salah' },
  { t: 'Closest match', q: 'Who was Neymar’s closest statistical match in 2025/26?' },
  { t: 'Team identity', q: 'How do Arsenal play?' },
  { t: 'Recruitment', q: 'Who should Manchester United sign to improve their midfield?' },
  { t: 'Data story', q: 'Which teams have the most unusual playing styles?' },
]

async function generate(ctx) {
  const cat = await loadCatalog()
  let plan = ctx.plan
  if (!plan && ctx.q) {
    const it = interpret(ctx.q, cat)
    if (it.unanswerable) return { unanswerable: it.unanswerable }
    plan = it.plan
  }
  if (!plan || !INTENT_BY_KEY[plan.intent]) return { unanswerable: { reason: 'That link doesn’t describe anything Scout Lab can analyse.', suggestions: [] } }
  const out = await execute(plan, browserContext)
  if (!out.report) return { unanswerable: out.unanswerable ?? { reason: 'There isn’t enough data for that.', suggestions: [] } }
  const needsTeams = INTENT_BY_KEY[plan.intent].needs.includes('teams')
  const [index, clubs, teams] = await Promise.all([loadIndex(), loadClubs(), needsTeams ? loadTeams() : null, ensureFonts()])
  const meta = { subject: subjectOf(plan, { index, clubs }), cards: introCards(plan, { index, clubs, teams }), counts: { metrics: index.metrics.length, teamMetrics: teams?.metrics.length ?? 18 } }
  return { sb: { ...buildStoryboard({ report: out.report, plan, meta, focus: ctx.focus, q: ctx.q }), format: 'reels' }, plan }
}

const readDraft = key => { try { const d = JSON.parse(localStorage.getItem(DRAFT + key) || 'null'); return d?.version === 1 ? d : null } catch { return null } }
const writeDraft = (key, sb) => { try { localStorage.setItem(DRAFT + key, JSON.stringify(sb)) } catch { /* full or private */ } }
const dropDraft = key => { try { localStorage.removeItem(DRAFT + key) } catch { /* ignore */ } }

export default function Studio() {
  const [sp] = useSearchParams()
  const ctx = useMemo(() => readContext(sp), [sp])
  const key = useMemo(() => [sp.get('plan'), sp.get('q'), sp.get('focus')].join('|'), [sp])
  const [state, setState] = useState({ key: null })
  const empty = !ctx.plan && !ctx.q

  useEffect(() => { document.title = 'Content Studio | Triviverse Scout Lab' }, [])
  useEffect(() => {
    if (empty) return
    let live = true
    generate(ctx).then(r => live && setState({ key, ...r, draft: r.sb ? readDraft(key) : null })).catch(e => live && setState({ key, error: String(e?.message || e) }))
    return () => { live = false }
  }, [key, ctx, empty])

  if (empty) return <StudioHome />
  if (state.key !== key) return <Generating />
  if (state.unanswerable || state.error) return <CantMake reason={state.unanswerable?.reason ?? 'Something went wrong while building that. Try another subject.'} />
  return <Editor key={key} draftKey={key} generated={state.sb} initial={state.draft ?? state.sb} restored={!!state.draft} from={ctx.from} />
}

// ── Landing ─────────────────────────────────────────────────────────────────────────────

function StudioHome() {
  const [q, setQ] = useState('')
  const navigate = useNavigate()
  return (
    <div className="pt-10 pb-16 max-w-[60rem]">
      <div className="text-[0.7rem] font-black tracking-[0.14em] uppercase text-brand-bright">Content Studio</div>
      <h1 className="mt-3 text-display-lg font-display text-primary text-balance">Turn a finding into a video or a carousel</h1>
      <p className="mt-4 text-body-lg text-secondary max-w-[62ch]">Start from any player, team, comparison, shortlist or report in Scout Lab with <b className="text-primary">Create content</b>, or describe a subject here. The Studio writes a storyboard from the analysis, animates the real charts and exports MP4 video or PNG slides, all in your browser.</p>
      <form className="mt-7 flex gap-2" onSubmit={e => { e.preventDefault(); if (q.trim()) navigate(studioPath({ q: q.trim() })) }}>
        <label htmlFor="studio-q" className="sr-only">What should the content be about?</label>
        <input id="studio-q" value={q} onChange={e => setQ(e.target.value)} placeholder="e.g. Compare Saka and Salah" autoComplete="off"
          className={`flex-1 min-w-0 h-btn-lg rounded-xl border border-border-strong bg-board px-4 text-body-lg text-primary placeholder:text-muted ${FOCUS}`} />
        <button type="submit" className={buttonPrimary}>Build</button>
      </form>
      <h2 className="pt-10 pb-3 text-caption font-semibold uppercase tracking-[0.1em] text-muted">Or start from a recipe</h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {STARTERS.map(s => (
          <li key={s.q}><Link to={studioPath({ q: s.q })} className={`block h-full rounded-2xl border border-border bg-surface/60 hover:border-brand-bright hover:bg-brand-tint p-4 transition-colors ${FOCUS}`}>
            <span className="block text-caption font-black uppercase tracking-[0.1em] text-brand-bright">{s.t}</span>
            <span className="block pt-1 text-body text-secondary">{s.q}</span>
          </Link></li>
        ))}
      </ul>
    </div>
  )
}

function Generating() {
  return (
    <div className="py-24 text-center" role="status" aria-live="polite">
      <div className="lab-dots inline-flex gap-1.5 pb-4" aria-hidden="true">{[0, 1, 2].map(i => <i key={i} className="w-2.5 h-2.5 rounded-full bg-brand-bright" />)}</div>
      <p className="text-body-lg text-secondary">Running the analysis and writing the storyboard…</p>
    </div>
  )
}

function CantMake({ reason }) {
  return (
    <section className="py-12 max-w-[50rem]">
      <div className="text-[0.7rem] font-black tracking-[0.14em] uppercase text-warn">Can’t build that</div>
      <p className="mt-3 text-body-lg text-secondary">{reason}</p>
      <Link to="/scout-lab/studio" className={`${buttonQuiet} mt-6`}>Start again</Link>
    </section>
  )
}

// ── Editor ──────────────────────────────────────────────────────────────────────────────

function Editor({ draftKey, generated, initial, restored, from }) {
  const [sb, setSb] = useState(initial)
  const [selected, setSelected] = useState(null)
  const [seek, setSeek] = useState({ t: 0, n: 0 })
  const [audio, setAudio] = useState({ track: null, scenes: {} })
  const [voice, setVoice] = useState(false)
  const [guides, setGuides] = useState(false)
  const f = formatOf(sb.format)
  useEffect(() => { writeDraft(draftKey, sb) }, [draftKey, sb])
  useEffect(() => { track('studio_open', { template: initial.template, intent: initial.intent }) }, [initial.template, initial.intent])

  const tl = useMemo(() => timeline(sb), [sb])
  const plan = useMemo(() => (sb.narration ? audioPlan(tl, audio) : []), [sb.narration, tl, audio])
  const edit = fn => setSb(cur => fn(cur))
  const select = id => {
    setSelected(id)
    const e = timeline(sb).find(x => x.scene.id === id)
    if (e) setSeek(s => ({ t: e.end - 0.05, n: s.n + 1 }))
  }
  const reset = () => { dropDraft(draftKey); setSb({ ...generated, format: sb.format }) }

  return (
    <div className="pt-5 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5">
        <div className="min-w-0">
          <div className="text-[0.7rem] font-black tracking-[0.14em] uppercase text-brand-bright">Content Studio · {TEMPLATES[sb.template].label}</div>
          <h1 className="mt-1 text-display-sm font-display text-primary truncate">{sb.title}</h1>
        </div>
        <div className="flex items-center gap-2">
          {restored && <span className="text-caption text-muted">Your saved edits</span>}
          <button type="button" onClick={reset} className={`${buttonQuiet} h-btn-sm text-caption`}>Reset to generated</button>
          {from && <Link to={from} className={`${buttonQuiet} h-btn-sm text-caption`}>Back</Link>}
        </div>
      </div>

      <FormatPicker value={sb.format} onChange={k => setSb(cur => ({ ...cur, format: k }))} />

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,30rem)] lg:items-start">
        <div className="lg:sticky lg:top-4 min-w-0">
          <Preview sb={sb} f={f} plan={plan} voice={voice} guides={guides} seek={seek} />
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-caption text-secondary">
            {f.key === 'reels' && <Toggle checked={guides} onChange={setGuides} label="Show platform safe areas" />}
            <span className="text-muted">{f.note}</span>
          </div>
          <ExportPanel sb={sb} f={f} audio={sb.narration ? audio : null} />
        </div>
        <div className="min-w-0 space-y-6">
          <Concept sb={sb} edit={edit} />
          <Scenes sb={sb} edit={edit} selected={selected} onSelect={select} audio={audio} setAudio={setAudio} />
          <Narration sb={sb} edit={edit} audio={audio} setAudio={setAudio} voice={voice} setVoice={setVoice} />
          <Facts sb={sb} />
        </div>
      </div>
    </div>
  )
}

function FormatPicker({ value, onChange }) {
  return (
    <div role="radiogroup" aria-label="Output format" className="grid grid-cols-3 gap-2 sm:gap-3">
      {FORMAT_KEYS.map(k => {
        const fm = FORMATS[k], on = value === k, ratio = fm.w / fm.h
        return (
          <button key={k} type="button" role="radio" aria-checked={on} onClick={() => onChange(k)}
            className={`flex items-center gap-3 rounded-2xl border px-2.5 sm:px-3 py-2.5 sm:py-3 text-left transition-colors ${on ? 'border-brand-bright bg-brand-tint' : 'border-border bg-surface/60 hover:border-border-strong'} ${FOCUS}`}>
            <span aria-hidden="true" className="hidden sm:grid place-items-center w-10 h-10 shrink-0">
              <span className={`block rounded-[4px] border-2 ${on ? 'border-brand-bright bg-brand/30' : 'border-muted'}`} style={{ width: ratio >= 1 ? 38 : 38 * ratio, height: ratio >= 1 ? 38 / ratio : 38 }} />
            </span>
            <span className="min-w-0">
              <span className={`block text-caption sm:text-body font-bold leading-tight ${on ? 'text-primary' : 'text-secondary'}`}>{fm.label}</span>
              <span className="hidden sm:block text-caption text-muted">{fm.sub}</span>
              <span className="sm:hidden block text-caption text-muted">{fm.short}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

function Preview({ sb, f, plan, voice, guides, seek }) {
  const [wrap, width] = useWidth(360, 200)
  const canvas = useRef(null)
  const tl = useMemo(() => timeline(sb), [sb])
  const total = tl.at(-1)?.end ?? 0
  const [t, setT] = useState(() => Math.max(0, (tl[0]?.end ?? 0.05) - 0.05))
  const [playing, setPlaying] = useState(false)
  const [seen, setSeen] = useState(seek.n)
  const clock = useRef(null), stopAudio = useRef(null), lastScene = useRef(-1)
  if (seen !== seek.n) { setSeen(seek.n); setT(seek.t); setPlaying(false) }
  const tt = Math.min(t, total)
  const maxH = typeof window !== 'undefined' ? Math.min(window.innerHeight * 0.72, 820) : 640
  const dispW = Math.max(160, Math.min(width, (maxH * f.w) / f.h)), dispH = (dispW * f.h) / f.w
  const still = f.kind === 'images'
  const at = tl.length ? sceneAt(tl, tt) : null
  const slideIndex = at?.index ?? 0

  useEffect(() => {
    const c = canvas.current
    if (!c) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const bw = Math.round(dispW * dpr), bh = Math.round(dispH * dpr)
    if (c.width !== bw || c.height !== bh) { c.width = bw; c.height = bh }
    const g = c.getContext('2d')
    g.setTransform(bw / f.w, 0, 0, bh / f.h, 0, 0)
    if (still) drawStill(g, sb, f, slideIndex, { slides: true })
    else drawFrame(g, sb, f, tt)
    if (guides && f.key === 'reels') drawSafeGuides(g, f)
  }, [sb, f, tt, dispW, dispH, guides, still, slideIndex])

  useEffect(() => {
    if (!playing) return
    let raf
    const tick = () => {
      const now = (performance.now() - clock.current.start) / 1000 + clock.current.from
      if (now >= total) { setT(total); setPlaying(false); stopSpeaking(); return }
      setT(now)
      if (voice) { const i = sceneAt(tl, now).index; if (i !== lastScene.current) { lastScene.current = i; speak(tl[i].scene.narration) } }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, total, tl, voice])
  useEffect(() => () => { stopAudio.current?.(); stopSpeaking() }, [])

  const play = () => {
    const from = tt >= total - 0.05 ? 0 : tt
    clock.current = { start: performance.now(), from }
    lastScene.current = voice ? sceneAt(tl, from).index : -1
    if (voice) speak(sceneAt(tl, from).scene.narration)
    stopAudio.current?.(); stopAudio.current = playPlan(plan, from)
    setT(from); setPlaying(true)
  }
  const pause = () => { stopAudio.current?.(); stopAudio.current = null; stopSpeaking(); setPlaying(false) }
  const scrub = v => { pause(); setT(Number(v)) }
  const step = d => { const i = Math.max(0, Math.min(tl.length - 1, slideIndex + d)); setT(tl[i].start + 0.001) }
  const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

  return (
    <div ref={wrap} className="w-full">
      <div className="mx-auto rounded-2xl overflow-hidden border border-border-strong bg-board shadow-[0_30px_80px_-40px_rgba(124,58,237,0.6)]" style={{ width: dispW, height: dispH }}>
        <canvas ref={canvas} style={{ width: dispW, height: dispH, display: 'block' }} role="img"
          aria-label={at ? `Preview, ${f.label}. Scene ${slideIndex + 1} of ${tl.length}: ${at.scene.headline}` : 'Preview'} />
      </div>
      <div className="mx-auto mt-3 flex items-center gap-3" style={{ maxWidth: Math.max(dispW, 320) }}>
        {still ? (
          <>
            <button type="button" onClick={() => step(-1)} disabled={slideIndex === 0} className={`${buttonQuiet} h-btn-sm disabled:opacity-40`} aria-label="Previous slide">←</button>
            <span className="flex-1 text-center text-caption text-secondary tabular-nums">Slide {slideIndex + 1} of {tl.length}</span>
            <button type="button" onClick={() => step(1)} disabled={slideIndex >= tl.length - 1} className={`${buttonQuiet} h-btn-sm disabled:opacity-40`} aria-label="Next slide">→</button>
          </>
        ) : (
          <>
            <button type="button" onClick={playing ? pause : play} aria-label={playing ? 'Pause preview' : 'Play preview'}
              className={`grid place-items-center w-11 h-11 shrink-0 rounded-full bg-brand hover:bg-brand-hover text-primary ${FOCUS}`}>
              {playing ? <svg viewBox="0 0 20 20" className="w-4 h-4" fill="currentColor" aria-hidden="true"><rect x="4" y="3" width="4" height="14" rx="1" /><rect x="12" y="3" width="4" height="14" rx="1" /></svg>
                : <svg viewBox="0 0 20 20" className="w-4 h-4 ml-0.5" fill="currentColor" aria-hidden="true"><path d="M5 3.5v13l11-6.5z" /></svg>}
            </button>
            <input type="range" min="0" max={total} step="0.01" value={tt} onChange={e => scrub(e.target.value)} aria-label="Position in the video"
              className="flex-1 accent-[#a78bfa]" />
            <span className="text-caption text-secondary tabular-nums w-[5.5rem] text-right">{mmss(tt)} / {mmss(total)}</span>
          </>
        )}
      </div>
    </div>
  )
}

function Toggle({ checked, onChange, label, disabled = false }) {
  return (
    <label className={`inline-flex items-center gap-2 ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} className="w-4 h-4 accent-[#a78bfa]" />
      <span>{label}</span>
    </label>
  )
}

function Section({ title, children, hint }) {
  return (
    <section className="rounded-2xl border border-border bg-surface/40 p-4 sm:p-5">
      <h2 className="text-title font-semibold text-primary">{title}</h2>
      {hint && <p className="pt-1 text-caption text-muted">{hint}</p>}
      <div className="pt-3">{children}</div>
    </section>
  )
}

const input = `w-full rounded-lg border border-border-strong bg-board px-3 py-2 text-body text-primary placeholder:text-muted ${FOCUS}`

function Field({ label, value, onChange, rows = 1, max }) {
  return (
    <label className="block">
      <span className="block pb-1 text-caption font-semibold text-secondary">{label}</span>
      {rows > 1 ? <textarea rows={rows} value={value ?? ''} maxLength={max} onChange={e => onChange(e.target.value)} className={`${input} resize-y`} />
        : <input value={value ?? ''} maxLength={max} onChange={e => onChange(e.target.value)} className={input} />}
    </label>
  )
}

function Concept({ sb, edit }) {
  return (
    <Section title="Concept" hint="Written from the analysis. Edit freely: the numbers on screen stay the data’s.">
      <div className="space-y-3">
        <Field label="Title" value={sb.title} onChange={v => edit(s => setConcept(s, 'title', v))} max={120} />
        <Field label="Hook (opening line)" value={sb.hook} onChange={v => edit(s => setConcept(s, 'hook', v))} max={140} />
        <Field label="Description" value={sb.description} onChange={v => edit(s => setConcept(s, 'description', v))} rows={3} max={600} />
        <Field label="Closing call to action" value={sb.cta} onChange={v => edit(s => setConcept(s, 'cta', v))} max={140} />
        <p className="text-caption text-muted"><span className="font-semibold text-secondary">Storyline:</span> {storyline(sb).join(' → ')}</p>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-caption text-secondary">
          <Toggle checked={sb.branding} onChange={v => edit(s => setConcept(s, 'branding', v))} label="Scout Lab branding" />
          <Toggle checked={sb.captions} onChange={v => edit(s => setConcept(s, 'captions', v))} label="Captions (video)" />
        </div>
      </div>
    </Section>
  )
}

function Scenes({ sb, edit, selected, onSelect, audio, setAudio }) {
  const live = sb.scenes.filter(s => !s.removed), gone = sb.scenes.filter(s => s.removed)
  const pool = Object.values(sb.visuals)
  return (
    <Section title={`Scenes · ${totalDuration(sb).toFixed(1)} s`} hint="Select a scene to see it in the preview. Hidden scenes stay in the list but don’t play.">
      <ol className="space-y-2">
        {live.map((s, i) => (
          <SceneCard key={s.id} s={s} n={i + 1} first={i === 0} last={i === live.length - 1} open={selected === s.id} onOpen={() => onSelect(s.id)} edit={edit} pool={pool}
            clip={audio.scenes[s.id]} narration={sb.narration} setClip={c => setAudio(a => ({ ...a, scenes: { ...a.scenes, [s.id]: c } }))} />
        ))}
      </ol>
      {gone.length > 0 && (
        <div className="pt-4">
          <h3 className="text-caption font-semibold uppercase tracking-[0.08em] text-muted pb-2">Removed</h3>
          <ul className="flex flex-wrap gap-2">{gone.map(s => <li key={s.id}><button type="button" onClick={() => edit(x => restoreScene(x, s.id))} className={`h-btn-sm px-3 rounded-lg border border-border text-caption text-secondary hover:text-primary hover:border-brand-bright ${FOCUS}`}>Restore {SCENE_KINDS[s.kind].label.toLowerCase()}: {s.headline.slice(0, 40)}</button></li>)}</ul>
        </div>
      )}
    </Section>
  )
}

function SceneCard({ s, n, first, last, open, onOpen, edit, pool, clip, setClip, narration }) {
  const canPick = (s.kind === 'evidence' || s.kind === 'discovery') && pool.length > 1
  const [err, setErr] = useState(null)
  const icon = 'grid place-items-center w-8 h-8 rounded-md text-secondary hover:text-primary hover:bg-surface disabled:opacity-30'
  return (
    <li className={`rounded-xl border ${open ? 'border-brand-bright bg-brand-tint/40' : 'border-border bg-board/60'} ${s.hidden ? 'opacity-60' : ''}`}>
      <div className="flex items-center gap-2 p-2 pl-3">
        <button type="button" onClick={onOpen} aria-expanded={open} className={`flex-1 min-w-0 text-left rounded ${FOCUS}`}>
          <span className="flex items-center gap-2 text-caption">
            <b className="text-brand-bright tabular-nums">{n}</b>
            <span className="font-semibold uppercase tracking-[0.08em] text-muted">{SCENE_KINDS[s.kind].label}</span>
            <span className="text-faint tabular-nums">{s.duration}s</span>
            {s.hidden && <span className="text-warn">hidden</span>}
          </span>
          <span className="block truncate text-body font-semibold text-primary">{s.headline || '(no headline)'}</span>
        </button>
        <button type="button" className={`${icon} ${FOCUS}`} disabled={first} onClick={() => edit(x => moveScene(x, s.id, -1))} aria-label={`Move scene ${n} up`}>↑</button>
        <button type="button" className={`${icon} ${FOCUS}`} disabled={last} onClick={() => edit(x => moveScene(x, s.id, 1))} aria-label={`Move scene ${n} down`}>↓</button>
        <button type="button" className={`${icon} ${FOCUS}`} onClick={() => edit(x => toggleHidden(x, s.id))} aria-label={s.hidden ? `Show scene ${n}` : `Hide scene ${n}`} aria-pressed={s.hidden}>
          {s.hidden ? <svg viewBox="0 0 20 20" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 3l14 14M8.5 8.6a2 2 0 0 0 2.9 2.8M6 5.6C3.9 6.8 2.5 9 2.5 10s3 5.5 7.5 5.5c1.4 0 2.7-.4 3.8-1M11 4.6c4.1.6 6.5 4.4 6.5 5.4 0 .5-.6 1.7-1.6 2.9" /></svg>
            : <svg viewBox="0 0 20 20" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M2.5 10S5.5 4.5 10 4.5 17.5 10 17.5 10 14.5 15.5 10 15.5 2.5 10 2.5 10Z" /><circle cx="10" cy="10" r="2.2" /></svg>}
        </button>
        <button type="button" className={`${icon} ${FOCUS}`} onClick={() => edit(x => removeScene(x, s.id))} aria-label={`Remove scene ${n}`}>×</button>
      </div>
      {open && (
        <div className="px-3 pb-3 space-y-3 border-t border-border pt-3">
          <Field label="Headline" value={s.headline} onChange={v => edit(x => updateScene(x, s.id, { headline: v }))} max={140} />
          {s.kind !== 'hook' && <Field label="On-screen text" value={s.body} onChange={v => edit(x => updateScene(x, s.id, { body: v }))} rows={2} max={400} />}
          <Field label="Narration (spoken script and captions)" value={s.narration} onChange={v => edit(x => updateScene(x, s.id, { narration: v }))} rows={3} max={600} />
          <div className="flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="block pb-1 text-caption font-semibold text-secondary">Duration (s)</span>
              <input type="number" min={MIN_DURATION} max={MAX_DURATION} step="0.5" value={s.duration} onChange={e => edit(x => setDuration(x, s.id, e.target.value))} className={`${input} w-24`} />
            </label>
            {canPick && (
              <label className="block flex-1 min-w-[12rem]">
                <span className="block pb-1 text-caption font-semibold text-secondary">Visual</span>
                <select value={s.visualId ?? ''} onChange={e => edit(x => setVisual(x, s.id, e.target.value || null))} className={input}>
                  {s.kind === 'discovery' && s.visual && <option value="">Headline numbers</option>}
                  {pool.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
              </label>
            )}
          </div>
          {s.claim && CLAIMS[s.claim] && <p className="text-caption text-muted">On screen: <span className="text-secondary">{CLAIMS[s.claim]}</span>{s.note ? `. Note: ${s.note}` : ''}</p>}
          {narration && (
            <div className="text-caption text-secondary">
              <span className="font-semibold">Scene audio: </span>
              {clip ? <>{clip.name} ({clip.duration.toFixed(1)} s{clip.duration > s.duration ? `, trimmed to ${s.duration} s` : ''}) <button type="button" className="underline hover:text-primary" onClick={() => setClip(undefined)}>remove</button></>
                : <label className="inline-flex items-center gap-2 cursor-pointer underline hover:text-primary">Upload a recording<input type="file" accept={ACCEPT} className="sr-only" onChange={async e => { const file = e.target.files?.[0]; e.target.value = ''; if (!file) return; try { setErr(null); setClip(await decodeAudioFile(file)) } catch (x) { setErr(x.message) } }} /></label>}
              {err && <p role="alert" className="text-warn pt-1">{err}</p>}
            </div>
          )}
        </div>
      )}
    </li>
  )
}

function Narration({ sb, edit, audio, setAudio, voice, setVoice }) {
  const [err, setErr] = useState(null)
  return (
    <Section title="Narration and audio" hint="Captions carry the narration without any audio. Add your own recording to have it in the video.">
      <div className="space-y-3 text-caption text-secondary">
        <Toggle checked={sb.narration} onChange={v => edit(s => setConcept(s, 'narration', v))} label="Include narration audio" />
        {sb.narration && (
          <>
            <div>
              <span className="font-semibold">Whole-video track: </span>
              {audio.track ? <>{audio.track.name} ({audio.track.duration.toFixed(1)} s) <button type="button" className="underline hover:text-primary" onClick={() => setAudio(a => ({ ...a, track: null }))}>remove</button></>
                : <label className="inline-flex items-center gap-2 cursor-pointer underline hover:text-primary">Upload a recording<input type="file" accept={ACCEPT} className="sr-only" onChange={async e => { const file = e.target.files?.[0]; e.target.value = ''; if (!file) return; try { setErr(null); const clip = await decodeAudioFile(file); setAudio(a => ({ ...a, track: clip })) } catch (x) { setErr(x.message) } }} /></label>}
              {err && <p role="alert" className="text-warn pt-1">{err}</p>}
            </div>
            <p className="text-muted">Or open a scene and upload a clip for it: scene clips start with their scene and stay in place when you reorder.</p>
          </>
        )}
        {canSpeak() && <Toggle checked={voice} onChange={setVoice} label="Read narration aloud in the preview (browser voice, not exported)" />}
        <p className="text-muted">Recording tip: read each scene’s narration in your phone’s voice memo app, then upload it here. Audio stays in your browser.</p>
      </div>
    </Section>
  )
}

function Facts({ sb }) {
  return (
    <Section title="What this is built on">
      <ul className="space-y-1.5 text-caption text-secondary list-disc pl-4 marker:text-faint">
        {sb.assumptions.map(a => <li key={a}>{a}</li>)}
        <li>Every number on screen comes from Scout Lab’s analysis of league match data. Scenes are tagged as measured, derived or modelled.</li>
        {sb.source && <li>{sb.source}</li>}
      </ul>
    </Section>
  )
}

function ExportPanel({ sb, f, audio }) {
  const [busy, setBusy] = useState(null)
  const [progress, setProgress] = useState(0)
  const [msg, setMsg] = useState(null)
  const abort = useRef(null)
  const name = slug(sb.title)
  const tl = timeline(sb)
  const run = async (what, fn) => {
    setBusy(what); setProgress(0); setMsg(null)
    try { await fn(); track('studio_export', { format: f.key, kind: what === 'video' ? 'mp4' : what === 'zip' ? 'zip' : 'png', template: sb.template }); setMsg({ ok: true, text: what === 'video' ? 'MP4 saved.' : 'Saved.' }) }
    catch (e) { setMsg({ ok: false, text: e?.name === 'AbortError' ? 'Export cancelled.' : e?.message || 'The export failed.' }) }
    finally { setBusy(null); abort.current = null }
  }
  const video = () => run('video', async () => {
    abort.current = new AbortController()
    const hasAudio = audio && (audio.track || Object.keys(audio.scenes).some(k => audio.scenes[k]))
    const blob = await renderVideo(sb, f, { audio: hasAudio ? audio : null, onProgress: setProgress, signal: abort.current.signal })
    download(blob, `${name}-${f.key}.mp4`)
  })
  const zip = () => run('zip', async () => download(await slidesZip(sb, f, setProgress), `${name}-${f.key}-slides.zip`))
  const one = i => run(`png${i}`, async () => download(await sceneImage(sb, f, i), `${name}-${String(i + 1).padStart(2, '0')}.png`))
  const [copied, setCopied] = useState(false)
  const copy = async () => { try { await navigator.clipboard.writeText(postCaption(sb)); setCopied(true); setTimeout(() => setCopied(false), 1600) } catch { setCopied(false) } }

  return (
    <section aria-label="Export" className="mt-6 rounded-2xl border border-border-strong bg-board/70 p-4 sm:p-5">
      <h2 className="text-title font-semibold text-primary">Export {f.label}</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        {f.kind === 'video' && <button type="button" disabled={!!busy || !tl.length} onClick={video} className={`${buttonPrimary} disabled:opacity-50`}>{busy === 'video' ? 'Rendering…' : `Download MP4 (${f.w} × ${f.h})`}</button>}
        <button type="button" disabled={!!busy || !tl.length} onClick={zip} className={`${f.kind === 'images' ? buttonPrimary : buttonQuiet} disabled:opacity-50`}>{busy === 'zip' ? 'Packing…' : `Download all ${tl.length} slides (ZIP)`}</button>
        <button type="button" onClick={copy} className={buttonQuiet}>{copied ? 'Copied' : 'Copy post caption'}</button>
      </div>
      {f.kind === 'video' && !canExportVideo() && <p className="mt-2 text-caption text-warn">This browser can’t encode video. Use current Chrome, Edge, Safari or Firefox; slides still work.</p>}
      {busy && (
        <div className="mt-3 flex items-center gap-3" role="status" aria-live="polite">
          <div className="flex-1 h-2 rounded-full bg-inert overflow-hidden"><div className="h-full bg-brand-bright transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} /></div>
          <span className="text-caption text-secondary tabular-nums">{Math.round(progress * 100)}%</span>
          {busy === 'video' && <button type="button" onClick={() => abort.current?.abort()} className={`${buttonQuiet} h-btn-sm text-caption`}>Cancel</button>}
        </div>
      )}
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`mt-2 text-caption ${msg.ok ? 'text-success-bright' : 'text-warn'}`}>{msg.text}</p>}
      <details className="mt-4">
        <summary className={`cursor-pointer text-caption font-semibold text-secondary hover:text-primary rounded ${FOCUS}`}>Download one slide as PNG</summary>
        <ul className="mt-2 grid gap-1 sm:grid-cols-2">
          {tl.map((e, i) => <li key={e.scene.id}><button type="button" disabled={!!busy} onClick={() => one(i)} className={`w-full text-left truncate rounded-md px-2 py-1.5 text-caption text-secondary hover:text-primary hover:bg-surface ${FOCUS}`}>{i + 1}. {e.scene.headline}</button></li>)}
        </ul>
      </details>
      <p className="mt-3 text-caption text-muted">Rendered in your browser at full resolution, {f.kind === 'video' ? '30 frames a second, H.264' : 'PNG'}. Nothing is uploaded.</p>
    </section>
  )
}
