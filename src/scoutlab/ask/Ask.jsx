import { useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { FOCUS } from '../kit'
import { LEAGUES, loadIndex } from '../lab'
import { INTENT_BY_KEY, execute, interpret } from './intents'
import { applyControl, browserContext, history, loadCatalog, overridesFrom } from './runtime'
import Report from './Report'
import { SUGGESTIONS, askPath } from './suggestions'
import { track } from '../../utils/analytics'

// /scout-lab/ask: type a football question, get an analytical report built from the data.
// The pipeline is deterministic and runs in the browser: parse → plan → analysis → report.
//
// Test phase (dev server only): `npm run dev:ask-ai` adds an AI reading of the question. When
// the rule-based reader can't place a question (or "Always" is on), Claude Haiku reads it on
// this machine through the Claude Code CLI and returns a plan; the same engine runs it. None of
// it exists in a production build: AI_DEV is false there and ./ai is never imported.
const AI_DEV = import.meta.env.DEV
const ALWAYS_KEY = 'scoutlab.ai.always'

function useAiStatus() {
  const [s, setS] = useState(null)
  useEffect(() => {
    if (!AI_DEV) return
    fetch('/__scoutlab-ai/status').then(r => r.ok ? r.json() : null).then(setS).catch(() => setS(null))
  }, [])
  return s
}

/**
 * A rule-based reading that visibly drops part of the question: a one-stat ranking for a
 * question naming several stats, a club, a specific role, or "young" with no age. The AI
 * re-reads these in the test phase.
 */
function halfRead(it) {
  const p = it.parsed
  if (!p || !it.plan || it.plan.intent !== 'players.rank') return false
  return p.metrics.length > 1 || p.clubs.length > 0 || (p.cues.has('young') && p.maxAge == null) || p.positions.some(x => !['midfield', 'defence', 'attack'].includes(x.label))
}

/** One AI reading: the model's structured reading of the question, turned into a plan. */
async function aiPlan(q, cat) {
  const t0 = performance.now()
  const res = await fetch('/__scoutlab-ai/plan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: q }) })
  const j = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(j.error || `AI reading failed (${res.status})`)
  const [{ planFromAi }, { describeQuery }, index] = await Promise.all([import('./ai'), import('./query'), loadIndex()])
  const r = planFromAi(j.ai, q, cat, index)
  const chips = r.plan?.intent === 'players.query' ? describeQuery(r.plan.params, index) : r.plan ? [['Analysis', INTENT_BY_KEY[r.plan.intent]?.label]] : []
  return { ...r, ai: { reading: r.reading ?? j.ai?.reading, chips, ms: j.ms ?? Math.round(performance.now() - t0), today: j.today, cap: j.cap, raw: j.ai } }
}


/** The question box: used large on the Ask page and on Discover. */
export function AskBox({ initial = '', after = null, size = 'lg', autoFocus = false, placeholder = 'Ask a football question…' }) {
  const [q, setQ] = useState(initial)
  const navigate = useNavigate()
  const id = useId()
  const submit = e => { e.preventDefault(); const t = q.trim(); if (t) navigate(askPath(t, after)) }
  const big = size === 'lg'
  return (
    <form onSubmit={submit} role="search" className="relative">
      <label htmlFor={id} className="sr-only">Ask Scout Lab a football question</label>
      <svg aria-hidden="true" className={`absolute left-4 top-1/2 -translate-y-1/2 text-brand-bright ${big ? 'w-5 h-5' : 'w-4 h-4'}`} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="9" cy="9" r="6" /><path d="m14 14 4 4" /></svg>
      <input id={id} type="text" value={q} onChange={e => setQ(e.target.value)} autoFocus={autoFocus} autoComplete="off" spellCheck="false" placeholder={placeholder} enterKeyHint="search"
        className={`w-full rounded-2xl border border-border-strong bg-board text-primary placeholder:text-muted shadow-[0_0_0_1px_rgba(124,58,237,0.12),0_18px_50px_-24px_rgba(124,58,237,0.55)] ${big ? 'h-16 pl-12 pr-28 text-[1.1rem]' : 'h-btn-lg pl-10 pr-24 text-body-lg'} ${FOCUS}`} />
      <button type="submit" className={`absolute right-2 top-1/2 -translate-y-1/2 rounded-xl bg-brand hover:bg-brand-hover text-primary font-bold transition-colors ${big ? 'h-12 px-5 text-title' : 'h-9 px-4 text-caption'} ${FOCUS}`}>Ask</button>
    </form>
  )
}

export default function Ask() {
  const [sp, setSp] = useSearchParams()
  const navigate = useNavigate()
  const q = sp.get('q') || '', after = sp.get('after') || null
  const key = sp.toString()
  const [result, setResult] = useState({ key: null })
  const top = useRef(null)
  const aiStatus = useAiStatus()
  const aiOn = AI_DEV && !!aiStatus?.enabled
  const [always, setAlways] = useState(() => AI_DEV && typeof localStorage !== 'undefined' && localStorage.getItem(ALWAYS_KEY) === '1')

  useEffect(() => {
    if (!q) return
    let live = true
    ;(async () => {
      try {
        const cat = await loadCatalog()
        const prev = after ? interpret(after, cat) : null
        let it = interpret(q, cat, prev?.plan ?? null)
        let ai = null
        // Test phase: the AI reads questions the rules couldn't place (but not ones the rules
        // already know the data can't answer) or only half-read, or every question when
        // "Always" is on.
        if (aiOn && (always || (it.unanswerable && !it.parsed?.unsupported) || halfRead(it))) {
          try {
            const r = await aiPlan(q, cat)
            ai = r.ai
            it = r.plan ? { plan: r.plan, ai: true } : { unanswerable: r.unanswerable, ai: true }
          } catch (e) {
            ai = { error: String(e.message || e) }
          }
          if (!live) return
        }
        if (it.unanswerable) { track('scoutlab_ask', { intent: 'unanswerable' }); return live && setResult({ key, it, ai, unanswerable: it.unanswerable }) }
        let params = it.plan.params
        for (const [k, v] of overridesFrom(sp)) params = applyControl(params, k, v)
        const out = await execute({ ...it.plan, params }, browserContext)
        if (!live) return
        if (out.report) history.push(q)
        track('scoutlab_ask', { intent: out.report ? it.plan.intent : 'no_data' })
        setResult({ key, it: { ...it, plan: { ...it.plan, params } }, ai, ...out })
      } catch (e) {
        if (live) setResult({ key, error: String(e?.message || e) })
      }
    })()
    return () => { live = false }
  }, [key, q, after, sp, aiOn, always])

  useEffect(() => { if (q) document.title = `${q} | Ask Scout Lab | Triviverse` }, [q])

  const ask = text => { navigate(askPath(text, q || null)); requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'start' })) }
  const onControl = (k, v) => { const next = new URLSearchParams(sp); if (v === '') next.set(`p.${k}`, ''); else next.set(`p.${k}`, v); setSp(next, { preventScrollReset: true }) }
  const loading = q && result.key !== key
  const toggleAlways = () => { const v = !always; setAlways(v); try { localStorage.setItem(ALWAYS_KEY, v ? '1' : '0') } catch { /* private mode */ } setResult({ key: null }) }

  return (
    <div ref={top} className="scroll-mt-4">
      <section className={`${q ? 'pt-6 pb-6' : 'pt-12 pb-10 lg:pt-16'} max-w-[56rem]`}>
        {!q && <>
          <div className="text-[0.7rem] font-black tracking-[0.14em] uppercase text-brand-bright">Ask Scout Lab</div>
          <h1 className="mt-3 text-display-lg font-display text-primary text-balance">Ask a football question. Get the analysis.</h1>
          <p className="mt-4 text-body-lg text-secondary max-w-[60ch]">Type a question about players, teams or the transfer market. Scout Lab works out what you mean, runs the analysis on league data (Premier League since 2015/16, the other four big leagues since 2020/21) and writes a report with the charts to back it up.</p>
        </>}
        <div className={q ? '' : 'mt-7'}><AskBox key={q} initial={q} after={q || null} autoFocus={!q} size={q ? 'md' : 'lg'} /></div>
        {!q && !aiOn && <p className="mt-3 text-caption text-muted">No AI model: your question is matched to analyses Scout Lab can run, the work happens in your browser, and every number comes straight from the data.</p>}
        {aiOn && <AiTestBar status={result.ai?.today ? { ...aiStatus, today: result.ai.today } : aiStatus} always={always} onToggle={toggleAlways} />}
      </section>

      {!q && <Suggestions onAsk={ask} />}
      {loading && <Thinking q={q} ai={aiOn && always} />}
      {!loading && result.ai && <AiReading ai={result.ai} />}
      {!loading && result.it && !result.it.ai && <Understood it={result.it} />}
      {!loading && result.report && <Report report={result.report} plan={result.it?.plan} question={q} onAsk={ask} onControl={onControl} />}
      {!loading && result.unanswerable && <Unanswerable u={result.unanswerable} q={q} onAsk={ask} />}
      {!loading && result.error && <Unanswerable u={{ reason: 'Something went wrong while running that analysis. Try rephrasing, or one of these.', suggestions: SUGGESTIONS[0].items.slice(0, 3) }} q={q} onAsk={ask} />}
      {q && <RecentQuestions current={q} onAsk={text => navigate(askPath(text))} />}
    </div>
  )
}

function Suggestions({ onAsk }) {
  return (
    <section aria-label="Suggested questions" className="grid gap-8 md:grid-cols-3 pb-12">
      {SUGGESTIONS.map(g => (
        <div key={g.group}>
          <h2 className="text-caption font-semibold uppercase tracking-[0.1em] text-muted pb-3">{g.group}</h2>
          <ul className="space-y-2">{g.items.map(s => <li key={s}><button type="button" onClick={() => onAsk(s)} className={`group w-full text-left rounded-xl border border-border bg-surface/60 hover:bg-brand-tint hover:border-brand-bright px-4 py-3 text-body text-secondary hover:text-primary transition-colors ${FOCUS}`}>{s}<span aria-hidden="true" className="ml-1 text-brand-bright opacity-0 group-hover:opacity-100 transition-opacity">→</span></button></li>)}</ul>
        </div>
      ))}
    </section>
  )
}

/** Dev-only: the test-phase switch and today's count. */
function AiTestBar({ status, always, onToggle }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-dashed border-brand-bright/50 bg-brand-tint/40 px-4 py-2.5 text-caption">
      <span className="font-black tracking-[0.12em] uppercase text-brand-bright">AI reading · test</span>
      <span className="text-secondary">Local only. Claude Haiku reads the questions the rules can’t place or only half-read; every number still comes from the engine.</span>
      <label className="ml-auto inline-flex items-center gap-2 text-secondary cursor-pointer">
        <input type="checkbox" checked={always} onChange={onToggle} className="accent-[var(--color-brand,#7c3aed)]" />
        Use AI for every question
      </label>
      {status && <span className="text-muted tabular-nums">{status.today} of {status.cap} today</span>}
    </div>
  )
}

/** Dev-only: how the AI read the question, as a sentence and as the plan's pieces. */
function AiReading({ ai }) {
  if (ai.error) return <p className="pb-6 text-caption text-warn">AI reading failed, so the rule-based reader answered: {ai.error}</p>
  return (
    <div className="pb-6" aria-label="How the AI read the question">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-[0.7rem] font-black tracking-[0.14em] uppercase text-brand-bright">AI read this as</span>
        <span className="text-body text-primary">{ai.reading}</span>
        <span className="text-caption text-muted tabular-nums">{(ai.ms / 1000).toFixed(1)} s{ai.today ? ` · ${ai.today} of ${ai.cap} today` : ''}</span>
      </div>
      {ai.chips?.length > 0 && <div className="flex flex-wrap items-center gap-1.5 pt-2">
        {ai.chips.map(([k, v]) => <span key={`${k}${v}`} className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-border bg-surface text-caption"><span className="text-muted">{k}</span><b className="text-primary font-semibold">{v}</b></span>)}
      </div>}
      <details className="pt-2 text-caption text-muted"><summary className="cursor-pointer hover:text-secondary">The AI’s raw reading</summary><pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-board p-3 text-[11px] leading-snug text-secondary">{JSON.stringify(ai.raw, null, 2)}</pre></details>
    </div>
  )
}

function Thinking({ q, ai = false }) {
  return (
    <div className="py-16 text-center" role="status" aria-live="polite">
      <div className="lab-dots inline-flex gap-1.5 pb-4" aria-hidden="true">{[0, 1, 2].map(i => <i key={i} className="w-2.5 h-2.5 rounded-full bg-brand-bright" />)}</div>
      <p className="text-body-lg text-secondary">{ai ? 'The AI is reading the question, then the engine runs the numbers…' : 'Reading the question and running the numbers…'}</p>
      <p className="text-caption text-muted pt-1 max-w-[50ch] mx-auto">“{q}”</p>
    </div>
  )
}

/** What the engine understood: the analysis chosen and the entities it resolved. */
function Understood({ it }) {
  const p = it.parsed
  if (!p) return null
  const chips = [
    it.plan && ['Analysis', INTENT_BY_KEY[it.plan.intent]?.label],
    ...p.players.map(x => ['Player', x.person.name]),
    ...p.clubs.map(x => ['Club', x.club.name]),
    ...p.seasons.map(s => ['Season', s.label]),
    ...p.leagues.map(l => ['League', LEAGUES[l]]),
    p.age != null && ['Age', String(p.age)],
    p.maxAge != null && ['Age up to', String(p.maxAge)],
    ...p.positions.map(x => ['Position', x.label]),
    it.followUp && ['Follow-up', 'uses your last question'],
  ].filter(x => x && x[1])
  return chips.length ? (
    <div className="flex flex-wrap items-center gap-1.5 pb-6" aria-label="What we understood">
      <span className="text-caption text-muted pr-1">Understood:</span>
      {chips.map(([k, v]) => <span key={`${k}${v}`} className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-border bg-surface text-caption"><span className="text-muted">{k}</span><b className="text-primary font-semibold">{v}</b></span>)}
    </div>
  ) : null
}

function Unanswerable({ u, q, onAsk }) {
  return (
    <section className="lab-rise max-w-[60rem] rounded-2xl border border-border-strong bg-board/70 p-6 sm:p-8">
      <div className="text-[0.7rem] font-black tracking-[0.14em] uppercase text-warn">Can’t answer that reliably</div>
      <h1 className="mt-2 text-display-sm font-display text-primary">“{q}”</h1>
      <p className="mt-3 text-body-lg text-secondary max-w-[65ch]">{u.reason}</p>
      {u.suggestions?.length > 0 && <>
        <h2 className="pt-6 pb-2 text-title font-semibold text-primary">Questions we can answer</h2>
        <div className="flex flex-wrap gap-2">{u.suggestions.map(s => <button key={s} type="button" onClick={() => onAsk(s)} className={`text-left px-4 py-2 min-h-btn rounded-xl border border-border-strong bg-surface hover:border-brand-bright text-body text-secondary hover:text-primary ${FOCUS}`}>{s}</button>)}</div>
      </>}
      <p className="pt-6 text-caption text-muted">Coverage: outfield players and clubs, Premier League from 2015/16 (teams from 2014/15), La Liga, Serie A, Bundesliga and Ligue 1 from 2020/21. <Link to="/scout-lab" className="text-brand-bright hover:text-primary">Back to Discover</Link></p>
    </section>
  )
}

function RecentQuestions({ current, onAsk }) {
  const [list] = useState(() => history.get().filter(x => x !== current).slice(0, 5))
  if (!list.length) return null
  return (
    <nav aria-label="Your recent questions" className="pt-10 border-t border-border mt-10">
      <h2 className="text-caption font-semibold uppercase tracking-[0.1em] text-muted pb-2">Your recent questions</h2>
      <ul className="flex flex-wrap gap-2">{list.map(x => <li key={x}><button type="button" onClick={() => onAsk(x)} className={`px-3 h-btn-sm rounded-lg border border-border text-caption text-secondary hover:text-primary hover:border-brand-bright ${FOCUS}`}>{x}</button></li>)}</ul>
    </nav>
  )
}
