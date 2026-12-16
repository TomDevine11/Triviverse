import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { explain, metricWeights, neighbours } from '../engine'
import { surname } from '../lab'
import { FOCUS, buttonQuiet } from '../kit'
import { Crest, Explain, Fold, Meta, PlayerSearch, Segmented, Slider } from '../ui'
import Orbit from '../charts/Orbit'
import CosineDemo from '../charts/CosineDemo'
import Compare from './Compare'

const STARTERS = [38021, 120353, 31528, 8717, 370, 8422] // De Bruyne, Salah, Kanté, Kane, van Dijk, Zaha
const PRESETS = [
  { label: 'Balanced', w: {} },
  { label: 'Creating', w: { creativity: 3, progression: 2, passing: 1, shooting: 0.5, defending: 0, involvement: 0.5 } },
  { label: 'Finishing', w: { creativity: 0.5, progression: 0.5, passing: 0, shooting: 3, defending: 0, involvement: 0.5 } },
  { label: 'Defending', w: { creativity: 0, progression: 0.5, passing: 1, shooting: 0, defending: 3, involvement: 1 } },
]
const times = v => v === 0 ? 'ignored' : v === 1 ? 'normal' : `${v}×`

const readEmphasis = (sp, dims) => {
  const raw = (sp.get('w') || '').split('-').map(Number)
  const ok = raw.length === dims.length && raw.every(v => v >= 0 && v <= 3) && raw.some(v => v > 0)
  return Object.fromEntries(dims.map((d, i) => [d.key, ok ? raw[i] : 1]))
}

// Everything that defines an experiment can be shared as a link. State lives in React and
// is copied to the URL after a pause: a slider drag fires far faster than browsers allow
// the address bar to change, and reading back from it would lose quick successive moves.
function useExperiment(data) {
  const [sp, setSp] = useSearchParams()
  const dims = data.dimensions
  const url = sp.toString()
  const [local, setLocal] = useState(url)
  const written = useRef(url)

  useEffect(() => { // a link or the back button changed the address
    if (url !== written.current) { written.current = url; setLocal(url) }
  }, [url])
  useEffect(() => {
    if (local === written.current) return
    const t = setTimeout(() => { written.current = local; setSp(local, { replace: true, preventScrollReset: true }) }, 250)
    return () => clearTimeout(t)
  }, [local, setSp])

  const state = useMemo(() => {
    const q = new URLSearchParams(local)
    return {
      subject: data.byId.get(Number(q.get('player'))) || data.byId.get(STARTERS[0]),
      emphasis: readEmphasis(q, data.dimensions),
      min: Math.min(2700, Math.max(data.showMinutes, Number(q.get('min')) || data.refMinutes)),
      pos: ['ALL', 'DEF', 'MID', 'FWD'].includes(q.get('pos')) ? q.get('pos') : 'ALL',
      method: q.get('method') === 'cosine' ? 'cosine' : 'cityblock',
      vs: Number(q.get('vs')) || null,
    }
  }, [local, data])

  /** `emphasis` replaces all six; `nudge` ({ dimension: value }) changes just those given. */
  const set = patch => setLocal(prev => {
    const next = new URLSearchParams(prev)
    for (const [k, v] of Object.entries(patch)) {
      if (k === 'emphasis' || k === 'nudge') {
        const e = k === 'nudge' ? { ...readEmphasis(next, dims), ...v } : v
        const values = dims.map(d => e[d.key] ?? 1)
        if (!values.some(x => x > 0)) continue
        if (values.every(x => x === 1)) next.delete('w'); else next.set('w', values.join('-'))
      } else if (v == null) next.delete(k); else next.set(k, v)
    }
    return next.toString()
  })
  return [state, set]
}

export default function Similarity({ data }) {
  const [exp, set] = useExperiment(data)
  const { metrics, dimensions: dims } = data
  const [limit, setLimit] = useState(5)
  const detail = useRef(null)
  const weightKey = dims.map(d => exp.emphasis[d.key]).join('-')
  const w = useMemo(() => {
    const v = weightKey.split('-').map(Number)
    return metricWeights(metrics, Object.fromEntries(dims.map((d, i) => [d.key, v[i]])))
  }, [weightKey, metrics, dims])
  const pool = useMemo(() => data.players.filter(p => p.min >= exp.min && (exp.pos === 'ALL' || p.pos === exp.pos)), [data, exp.min, exp.pos])
  const live = useMemo(() => neighbours(exp.subject, pool, { w, metrics, method: exp.method }), [exp.subject, pool, w, metrics, exp.method])
  const results = useDeferredValue(live)
  const chosen = live.find(r => r.player.id === exp.vs) || live[0]

  // Remember the ranking under default settings, to show what the user's changes did.
  const before = useMemo(() => {
    const r = neighbours(exp.subject, pool, { w: metricWeights(metrics), metrics })
    return new Map(r.map((x, i) => [x.player.id, i + 1]))
  }, [exp.subject, pool, metrics])
  const changed = weightKey !== '1-1-1-1-1-1' || exp.method !== 'cityblock'

  useEffect(() => { document.title = `Who plays like ${exp.subject.name}? | Triviverse Scout Lab` }, [exp.subject])

  const compare = id => {
    set({ vs: id })
    requestAnimationFrame(() => detail.current?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }))
  }
  const pickSubject = p => { set({ player: p.id, vs: null }); setLimit(5) }
  const self = data.twin.selfScore[exp.method]

  return (
    <>
      <section className="pt-4 pb-6 grid gap-4 lg:grid-cols-[1fr_22rem] lg:items-end">
        <div>
          <h1 className="text-display-lg font-display text-primary text-balance">Who plays like {surname(exp.subject.name)}?</h1>
          <p className="mt-2 text-body-lg text-secondary max-w-[75ch]">
            {exp.subject.name} at {exp.subject.club}, 2017/18. Compared with {pool.filter(p => p.id !== exp.subject.id).length} players across 27 stats.
          </p>
        </div>
        <div>
          <PlayerSearch players={data.players} onPick={pickSubject} placeholder="Choose another player" />
          <div className="mt-2 flex flex-wrap gap-x-1 -ml-2">
            {STARTERS.map(id => data.byId.get(id)).filter(p => p && p.id !== exp.subject.id).map(p => (
              <button key={p.id} type="button" onClick={() => pickSubject(p)} className={`h-btn-sm px-2 rounded-md text-caption font-semibold text-brand-bright hover:text-primary transition-colors ${FOCUS}`}>{surname(p.name)}</button>
            ))}
          </div>
        </div>
      </section>

      {exp.subject.min < data.refMinutes && (
        <p className="mb-4 rounded-xl border border-warn/40 bg-warn/10 px-4 py-3 text-body text-secondary"><b className="text-warn">Small sample.</b> {exp.subject.name} played only {exp.subject.min} minutes, so these numbers could owe a lot to luck.</p>
      )}

      <div className="grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[17rem_minmax(0,1fr)_22rem]">
        <Controls {...{ data, exp, set, dims, changed }} />

        <section aria-label="Orbit of closest matches" className="tv-board rounded-2xl border border-border-strong p-3 sm:p-5 order-first lg:order-none self-start min-w-0">
          <div className="flex justify-between gap-3 text-title font-semibold text-primary">
            <Explain id="orbit">The 8 closest</Explain>
            <span className="text-caption font-normal text-muted">Centre = closer</span>
          </div>
          {results.length ? <Orbit subject={exp.subject} results={results} metrics={metrics} dims={dims} selfScore={self} selectedId={chosen?.player.id} onSelect={id => set({ vs: id })} />
            : <p className="py-24 text-center text-body text-muted">Nobody fits these filters. Lower the minutes or widen the position.</p>}
        </section>

        <section aria-label="Ranked matches" className="min-w-0 lg:col-start-2 xl:col-start-auto">
          <div className="flex items-center justify-between gap-3 pb-2 text-title font-semibold text-primary">
            <span>Ranked</span><Explain id="score" align="right"><span className="text-caption font-normal text-muted">Match score</span></Explain>
          </div>
          <ol className="border-t border-border">
            {results.slice(0, limit).map((r, i) => (
              <Row key={r.player.id} r={r} rank={i + 1} subject={exp.subject} w={w} metrics={metrics} on={chosen?.player.id === r.player.id}
                was={changed ? before.get(r.player.id) : null} onClick={() => compare(r.player.id)} />
            ))}
          </ol>
          <div className="mt-3 flex items-start justify-between gap-3">
            {limit < results.length && limit < 30 && <button type="button" className={buttonQuiet} onClick={() => setLimit(l => l + 5)}>Show more</button>}
            <span className="text-caption text-muted ml-auto text-right"><Explain id="self" align="right">A player against their own other half-season: {self}</Explain></span>
          </div>
        </section>
      </div>

      <div ref={detail} className="scroll-mt-4 pt-10">
        {chosen && <Compare data={data} a={exp.subject} b={chosen.player} score={chosen.score} distance={chosen.distance} w={w} method={exp.method} onSwap={() => pickSubject(chosen.player)} />}
      </div>

      <section className="pt-12">
        <h2 className="text-display-md font-display text-primary pb-3">How this works</h2>
        <Fold title="From a season of football to a ranked list" open>
          <p><b className="text-primary">1. Count.</b> Every pass, shot, duel and touch from all 380 matches becomes 27 stats per player. Volumes are per 90 minutes, so a regular and a rotation player compare fairly.</p>
          <p><b className="text-primary">2. Put them on one scale.</b> Each stat becomes “how far from average”, so 60 passes and 0.2 expected assists can be compared.</p>
          <p><b className="text-primary">3. Measure the gaps.</b> We compare the chosen player with everyone else, stat by stat, using your emphasis.</p>
          <p><b className="text-primary">4. Sort.</b> Smallest gap first. That’s nearest-neighbour search, the same idea that recommends songs and films.</p>
        </Fold>
        <Fold title="“Closest overall” or “Same shape”? Try it">
          <CosineDemo />
        </Fold>
        <Fold title="Why these methods?">
          <p>We ran a blind test on every combination. Split each player’s season in two, then see how often the method finds a player’s own other half among {data.twin.n}.</p>
          <MethodTable twin={data.twin} />
          <p>The top few are too close to separate, so the test doesn’t crown a winner. We use the average gap by default because its parts add up exactly, which lets us show you where every point of the score comes from. Cosine does just as well and answers a different question, so you can switch to it.</p>
        </Fold>
        <Fold title="What it can’t tell you">
          <p>It compares what players did on the ball. Off-the-ball runs, pressing, positioning and leadership aren’t in the data.</p>
          <p>Team style matters. A midfielder in a side with 70% of the ball will look different from the same midfielder in a relegation fight. Defensive numbers are adjusted for opposition possession, but nothing removes the effect completely.</p>
          <p>Similar doesn’t mean equally good. Goalkeepers are left out because these stats don’t describe their job.</p>
        </Fold>
      </section>
    </>
  )
}

function Controls({ data, exp, set, dims, changed }) {
  const [open, setOpen] = useState(false)
  const same = p => dims.every(d => (p.w[d.key] ?? 1) === exp.emphasis[d.key])
  return (
    <section aria-label="Experiment settings" className="min-w-0">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className={`lg:hidden w-full ${buttonQuiet} h-btn-lg`}>{open ? 'Hide settings' : 'Change what counts as similar'}</button>
      <div className={`${open ? 'mt-4' : 'hidden'} lg:block space-y-6`}>
        <div>
          <div className="pb-1 text-title font-semibold text-primary"><Explain id="weights">What matters most?</Explain></div>
          <div className="flex flex-wrap gap-1 pb-2 -ml-1.5">
            {PRESETS.map(p => <button key={p.label} type="button" aria-pressed={same(p)} onClick={() => set({ emphasis: p.w, vs: null })}
              className={`h-btn-sm px-1.5 rounded-md text-caption font-semibold transition-colors ${same(p) ? 'bg-brand-tint text-primary' : 'text-muted hover:text-primary'} ${FOCUS}`}>{p.label}</button>)}
          </div>
          {dims.map(d => {
            return <Slider key={d.key} label={d.label} value={exp.emphasis[d.key]} min={0} max={3} step={0.5} display={times(exp.emphasis[d.key])}
              onChange={v => set({ nudge: { [d.key]: v }, vs: null })} />
          })}
        </div>
        <div>
          <div className="pb-2 text-title font-semibold text-primary"><Explain id={exp.method === 'cosine' ? 'cosine' : 'gap'}>What counts as close?</Explain></div>
          <Segmented label="Method" value={exp.method} onChange={v => set({ method: v === 'cosine' ? v : null, vs: null })}
            options={[{ value: 'cityblock', label: 'Closest overall' }, { value: 'cosine', label: 'Same shape' }]} />
        </div>
        <div>
          <div className="pb-2 text-title font-semibold text-primary">Compare with</div>
          <Segmented label="Position" value={exp.pos} onChange={v => set({ pos: v === 'ALL' ? null : v, vs: null })}
            options={[{ value: 'ALL', label: 'All' }, { value: 'DEF', label: 'Def' }, { value: 'MID', label: 'Mid' }, { value: 'FWD', label: 'Fwd' }]} />
          <div className="pt-3"><Slider label="Minimum minutes" value={exp.min} min={data.showMinutes} max={2700} step={90} display={exp.min.toLocaleString('en-GB')} help={<Explain id="minutes" align="right" />} onChange={v => set({ min: v === data.refMinutes ? null : v, vs: null })} /></div>
          <p className="mt-2 text-caption text-muted">Premier League 2017/18 only. It’s the one season with full event data we’re allowed to publish.</p>
        </div>
        {(changed || exp.pos !== 'ALL' || exp.min !== data.refMinutes) && <button type="button" className={buttonQuiet} onClick={() => set({ emphasis: {}, method: null, pos: null, min: null, vs: null })}>Reset</button>}
      </div>
    </section>
  )
}

function Row({ r, rank, subject, w, metrics, on, was, onClick }) {
  const { alike, different } = useMemo(() => explain(subject, r.player, w, metrics, 2), [subject, r.player, w, metrics])
  const phrase = x => metrics[x.i][x.high ? 'hi' : 'lo']
  const p = r.player, move = was ? was - rank : 0
  return (
    <li className="border-b border-border">
      <button type="button" onClick={onClick} aria-pressed={on} className={`w-full grid grid-cols-[1.25rem_1.875rem_minmax(0,1fr)_auto] gap-x-3 items-center py-3 px-2 -mx-0 rounded-lg text-left transition-colors duration-fast ${on ? 'bg-warn/10' : 'hover:bg-surface'} ${FOCUS}`}>
        <span className="text-title font-semibold text-muted tabular-nums text-right">{rank}</span>
        <Crest name={p.crest} size={30} />
        <span className="min-w-0">
          <b className="block truncate text-body-lg font-semibold text-primary">{p.name}
            {move !== 0 && <span className="ml-2 text-caption font-semibold text-brand-bright tabular-nums" title={`Ranked ${was} with balanced settings`}>{move > 0 ? '▲' : '▼'}{Math.abs(move)}<span className="sr-only"> places compared with balanced settings</span></span>}</b>
          <Meta p={p} className="block" />
        </span>
        <span className="text-display-sm font-display text-primary tabular-nums">{Math.round(r.score)}</span>
        <span className="col-start-3 col-span-2 mt-1.5 text-caption text-secondary">
          {alike.length > 0 ? <>Both {alike.map(phrase).join(' and ')}.</> : 'No standout trait in common.'}
          {different[0] && <span className="text-muted"> Biggest gap: {metrics[different[0].i].label.toLowerCase().replace('(no penalties)', '').trim()}, where {surname(p.name)} is {different[0].gap < 0 ? 'higher' : 'lower'}.</span>}
        </span>
      </button>
    </li>
  )
}

function MethodTable({ twin }) {
  const NAMES = { 'City-block': 'Average gap', Cosine: 'Cosine', Euclidean: 'Straight-line distance' }
  return (
    <div className="overflow-x-auto"><table className="w-full text-body tabular-nums">
      <thead><tr className="text-left text-caption text-muted"><th className="py-2 font-semibold">Method</th><th className="font-semibold">Scaling</th><th className="text-right font-semibold">Found 1st</th><th className="text-right font-semibold">In top 5</th></tr></thead>
      <tbody>{[...twin.results].sort((a, b) => b.mrr - a.mrr).map(r => (
        <tr key={r.method + r.scaler} className={`border-t border-border ${r.method === 'City-block' && r.scaler === 'Standard' ? 'text-primary font-semibold' : ''}`}>
          <td className="py-2">{NAMES[r.method]}{r.method === 'City-block' && r.scaler === 'Standard' && ' (default)'}</td><td>{r.scaler}</td>
          <td className="text-right">{(r.top1 * 100).toFixed(1)}%</td><td className="text-right">{(r.top5 * 100).toFixed(1)}%</td>
        </tr>))}
        <tr className="border-t border-border text-muted"><td className="py-2" colSpan="2">Guessing at random</td><td className="text-right">{(twin.chance * 100).toFixed(1)}%</td><td className="text-right">{(twin.chance * 500).toFixed(1)}%</td></tr>
      </tbody></table></div>
  )
}

