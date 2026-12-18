import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { idFromSlug } from '../slug'
import { explain, metricWeights, neighbours } from '../engine'
import { LEAGUES, num, playerPath, similarPlayerPath, surname } from '../lab'
import { FOCUS, buttonQuiet } from '../kit'
import { Crest, Explain, Fold, Meta, PlayerSearch, Segmented, Slider } from '../ui'
import Orbit from '../charts/Orbit'
import CosineDemo from '../charts/CosineDemo'
import Compare from './Compare'
import EmbeddingMap from '../viz/EmbeddingMap'
import { Figure } from '../viz/Figure'
import { popEntry } from '../ask/common'
import CreateContent from '../studio/CreateContent'
import { plans } from '../studio/context'
import Share from '../Share'
import { track } from '../../utils/analytics'

const STARTERS = ['Florian Wirtz', 'Lamine Yamal', 'Rodri', 'Erling Haaland', 'Virgil van Dijk', 'Bukayo Saka', 'Declan Rice', 'Pedri']
const ERAS = [{ value: 'ALL', label: 'Any' }, { value: 'OLD', label: '2014–20' }, { value: 'NEW', label: '2020–' }, { value: 'SAME', label: 'Same' }]
// A starter's most recent complete season: the current one is only part played.
const latest = (data, name) => {
  const done = new Set(data.seasons.filter(s => s.complete).map(s => s.key))
  const p = data.people.find(x => x.name === name), list = p ? data.byPlayer.get(p.pid).filter(x => x.min >= data.refMinutes) : []
  return list.filter(x => done.has(x.skey)).at(-1) || list.at(-1) || p
}
const PRESETS = [
  { label: 'Balanced', w: {} },
  { label: 'Creating', w: { creating: 3, passing: 1.5, carrying: 1, shooting: 0.5, defending: 0, duels: 0.5 } },
  { label: 'Finishing', w: { creating: 0.5, passing: 0, carrying: 0.5, shooting: 3, defending: 0, duels: 1 } },
  { label: 'Defending', w: { creating: 0, passing: 1, carrying: 0.5, shooting: 0, defending: 3, duels: 2 } },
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
function useExperiment(data, initial = null) {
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
      subject: data.byId.get(q.get('player')) || (initial && data.byId.get(initial)) || latest(data, STARTERS[0]),
      emphasis: readEmphasis(q, data.dimensions),
      min: Math.min(2700, Math.max(data.showMinutes, Number(q.get('min')) || data.refMinutes)),
      league: LEAGUES[q.get('league')] ? q.get('league') : 'ALL',
      era: ERAS.some(e => e.value === q.get('era')) ? q.get('era') : 'ALL',
      age: Math.min(40, Math.max(18, Number(q.get('age')) || 40)),
      pos: ['ALL', 'DEF', 'MID', 'FWD'].includes(q.get('pos')) ? q.get('pos') : 'ALL',
      method: q.get('method') === 'cosine' ? 'cosine' : 'cityblock',
      vs: q.get('vs') || null,
    }
  }, [local, data, initial])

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

export default function Similarity({ data, initial = null }) {
  const [exp, set] = useExperiment(data, initial)
  const { metrics, dimensions: dims } = data
  const [limit, setLimit] = useState(5)
  const detail = useRef(null)
  const weightKey = dims.map(d => exp.emphasis[d.key]).join('-')
  const w = useMemo(() => {
    const v = weightKey.split('-').map(Number)
    return metricWeights(metrics, Object.fromEntries(dims.map((d, i) => [d.key, v[i]])))
  }, [weightKey, metrics, dims])
  const pool = useMemo(() => data.players.filter(p => p.pid !== exp.subject.pid && p.min >= exp.min && (exp.pos === 'ALL' || p.pos === exp.pos)
    && (exp.league === 'ALL' || p.league === exp.league) && (exp.age >= 40 || (p.age != null && p.age < exp.age))
    && (exp.era === 'ALL' || (exp.era === 'SAME' ? p.season === exp.subject.season : exp.era === 'OLD' ? p.season < '2020' : p.season >= '2020'))),
  [data, exp.subject, exp.min, exp.pos, exp.league, exp.age, exp.era])
  const live = useMemo(() => neighbours(exp.subject, pool, { w, metrics, method: exp.method }), [exp.subject, pool, w, metrics, exp.method])
  const results = useDeferredValue(live)
  const chosen = live.find(r => r.player.id === exp.vs) || live[0]

  // Remember the ranking under default settings, to show what the user's changes did.
  const before = useMemo(() => {
    const r = neighbours(exp.subject, pool, { w: metricWeights(metrics), metrics })
    return new Map(r.map((x, i) => [x.player.id, i + 1]))
  }, [exp.subject, pool, metrics])
  const changed = weightKey !== '1-1-1-1-1-1' || exp.method !== 'cityblock'

  useEffect(() => { document.title = `Players similar to ${exp.subject.name} (${exp.subject.season}): closest statistical matches | Scout Lab` }, [exp.subject])

  const compare = id => {
    set({ vs: id })
    track('scoutlab_compare', { type: 'player' })
    requestAnimationFrame(() => detail.current?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }))
  }
  const pickSubject = p => { set({ player: p.id, vs: null }); setLimit(5) }
  const self = exp.method === 'cityblock' ? data.twin.self : null
  // Share the permanent page (it has its own preview image) when the subject is the season it
  // describes; the rest of the settings ride along in the query string.
  const { search } = useLocation()
  const permanent = data.byPlayer.get(exp.subject.pid)?.filter(r => r.min >= data.refMinutes).at(-1)?.id === exp.subject.id
  const rest = new URLSearchParams(search); rest.delete('player')
  const shareUrl = permanent ? `${similarPlayerPath(exp.subject)}${rest.size ? `?${rest}` : ''}` : null

  return (
    <>
      <section className="pt-4 pb-6 grid gap-4 lg:grid-cols-[1fr_22rem] lg:items-end">
        <div>
          <h1 className="text-display-lg font-display text-primary text-balance">Who plays like {surname(exp.subject.name)}?</h1>
          <p className="mt-2 text-body-lg text-secondary max-w-[75ch]">
            {exp.subject.name} at {exp.subject.club}, {exp.subject.season} {exp.subject.comp}. Compared with {num(pool.length)} player-seasons across {metrics.length} stats, each measured against its own league and season. <Link to={playerPath(exp.subject, exp.subject.skey)} className="text-brand-bright hover:text-primary font-semibold">Open profile →</Link>
          </p>
        </div>
        <div>
          <PlayerSearch players={data.players} onPick={pickSubject} placeholder="Choose a player and season" seasons />
          <div className="mt-3 flex flex-wrap gap-2">
            <Share size="sm" url={shareUrl} title={`Players similar to ${exp.subject.name}`} type={chosen && exp.vs ? 'compare' : 'similar'} />
            <CreateContent size="sm" plan={plans.similar(exp.subject, exp.subject.season)} label="Create content: closest matches" />
            {chosen && <CreateContent size="sm" plan={plans.compare(exp.subject, chosen.player)} label={`Create content: v ${surname(chosen.player.name)}`} />}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-1 -ml-2">
            {STARTERS.map(n => latest(data, n)).filter(p => p && p.id !== exp.subject.id).map(p => (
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
            {self != null && <span className="text-caption text-muted ml-auto text-right"><Explain id="self" align="right">A player against their own other half-season: {self}</Explain></span>}
          </div>
        </section>
      </div>

      {results.length > 20 && <NeighbourMap subject={exp.subject} results={results} w={w} metrics={metrics} onSelect={id => compare(id)} />}

      <div ref={detail} className="scroll-mt-4 pt-10">
        {chosen && <Compare data={data} a={exp.subject} b={chosen.player} score={chosen.score} distance={chosen.distance} w={w} method={exp.method} onSwap={() => pickSubject(chosen.player)} />}
      </div>

      <section className="pt-12">
        <h2 className="text-display-md font-display text-primary pb-3">How this works</h2>
        <Fold title="From a season of football to a ranked list" open>
          <p><b className="text-primary">1. Count.</b> Every league match a player appeared in becomes {metrics.length} stats, from shots and key passes to tackles and headers won. Volumes are per 90 minutes, so a regular and a rotation player compare fairly.</p>
          <p><b className="text-primary">2. Put them on one scale.</b> Each stat becomes “how far from average”, measured against the regulars in that player’s own league and season. That keeps a 2015 Premier League season and a 2025 Serie A season comparable.</p>
          <p><b className="text-primary">3. Measure the gaps.</b> We compare the chosen season with every other one, stat by stat, using your emphasis.</p>
          <p><b className="text-primary">4. Sort.</b> Smallest gap first. That’s nearest-neighbour search, the same idea that recommends songs and films.</p>
        </Fold>
        <Fold title="“Closest overall” or “Same shape”? Try it">
          <CosineDemo />
        </Fold>
        <Fold title="How well does it work?">
          <p>We split every regular’s 2024/25 season into odd and even matches and searched {num(data.twin.n)} half-seasons from all five leagues. The method found a player’s own other half first {Math.round(data.twin.top1 * 100)}% of the time, and in the top five {Math.round(data.twin.top5 * 100)}%. Guessing would manage {(data.twin.chance * 100).toFixed(2)}%.</p>
          <p>Half a season is noisy, so even the same player only scores about {data.twin.self} against themselves. A score in the 50s or 60s is a strong match.</p>
        </Fold>
        <Fold title="What it can’t tell you">
          <p>It compares what players did on the ball. Off-the-ball runs, pressing, positioning and leadership aren’t in the data.</p>
          <p>Team style matters. A midfielder in a side with 70% of the ball will look different from the same midfielder in a relegation fight. Tackles, interceptions and clearances are adjusted for opposition possession, but nothing removes the effect completely.</p>
          <p>Similar doesn’t mean equally good: each season is measured against its own league. Expected goals are left out because they only exist from 2022/23. Goalkeepers are left out because these stats don’t describe their job.</p>
        </Fold>
      </section>
    </>
  )
}

// The whole comparison pool on one flat map: where the closest matches sit among everyone else.
// Capped at the 1,200 nearest so the map stays quick on phones.
function NeighbourMap({ subject, results, w, metrics, onSelect }) {
  const population = useMemo(() => [subject, ...results.slice(0, 1200).map(r => r.player)].map(popEntry), [subject, results])
  // The whole ranking, not just the drawn matches: the tooltip gives every dot its true rank.
  const near = useMemo(() => results.slice(0, 1200).map(r => ({ id: r.player.id, score: r.score })), [results])
  return (
    <section className="pt-10">
      <Figure eyebrow="Similarity map" title={`${surname(subject.name)} among everyone compared`}
        subtitle={`The ${num(population.length - 1)} closest player-seasons under your settings, flattened to two dimensions. Numbers are true ranks.`}
        explain={{
          measure: 'Each dot is a player-season, placed by the two strongest directions of variation in its standard scores, weighted by your emphasis.',
          population: 'The player-seasons that pass your filters, up to the 1,200 closest.',
          reading: 'Closer usually means more similar, but the ranking is calculated from every stat. A grey dot beside the reference only looks close: hover it to see its true rank and the stats that keep it out of the matches.',
          limits: 'Flattening many stats into two bends some distances. It is not a map of the pitch, and the axes have no fixed football meaning.',
        }} source="Scout Lab · TheStatsAPI data">
        <EmbeddingMap population={population} weights={w} refId={subject.id} neighbours={near} metrics={metrics} onSelect={p => p.id !== subject.id && onSelect(p.id)} />
      </Figure>
    </section>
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
          <div className="pt-3"><div className="pb-1.5 text-caption font-semibold text-secondary">League</div>
            <Segmented label="League" value={exp.league} onChange={v => set({ league: v === 'ALL' ? null : v, vs: null })}
              options={[{ value: 'ALL', label: 'All' }, ...Object.keys(LEAGUES).map(k => ({ value: k, label: k }))]} /></div>
          <div className="pt-3"><div className="pb-1.5 text-caption font-semibold text-secondary">Seasons</div>
            <Segmented label="Seasons" value={exp.era} onChange={v => set({ era: v === 'ALL' ? null : v, vs: null })} options={ERAS} /></div>
          <div className="pt-3"><Slider label="Younger than" value={exp.age} min={18} max={40} step={1} display={exp.age >= 40 ? 'any age' : `${exp.age}`} onChange={v => set({ age: v >= 40 ? null : v, vs: null })} /></div>
        </div>
        {(changed || exp.pos !== 'ALL' || exp.min !== data.refMinutes || exp.league !== 'ALL' || exp.era !== 'ALL' || exp.age < 40) && <button type="button" className={buttonQuiet} onClick={() => set({ emphasis: {}, method: null, pos: null, min: null, league: null, era: null, age: null, vs: null })}>Reset</button>}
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

/**
 * /scout-lab/similar/<name>-<id>: the permanent "players similar to" page. Opens the tool on
 * the player's latest regular season (the same one the prerendered page describes).
 */
export function SimilarFor({ data }) {
  const pid = idFromSlug(useParams().slug)
  const rows = data.byPlayer.get(pid) || []
  const row = rows.filter(r => r.min >= data.refMinutes).at(-1) || rows.at(-1)
  if (!row) return <Navigate to="/scout-lab/similar" replace />
  return <Similarity key={row.id} data={data} initial={row.id} />
}
