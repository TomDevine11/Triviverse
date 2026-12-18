import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { LEAGUES, num, ordinal, word } from '../lab'
import { FINISH, finishOf, finishText, loadTeams, shortSeason, teamComparePath, teamPath } from '../teams'
import { FOCUS, buttonPrimary, buttonQuiet } from '../kit'
import { LEAGUE_COLOR } from '../palette'
import { Crest, Explain, Eyebrow, Segmented } from '../ui'
import StyleMap from '../charts/StyleMap'
import Fingerprint from '../charts/Fingerprint'

// Team Lab home: every top-five team-season on one style map, with questions that drive it.
export default function Teams() {
  const [data, setData] = useState(null), [error, setError] = useState(false)
  useEffect(() => { loadTeams().then(setData).catch(() => setError(true)) }, [])
  if (!data) return <Wait error={error} />
  return <Lab data={data} />
}

export function Wait({ error, what = 'every team-season' }) {
  return (
    <div className="min-h-[70vh] grid place-items-center text-center">
      {error ? <div><p className="text-body-lg text-secondary pb-4">The team data didn’t load. Check your connection and try again.</p><button type="button" className={buttonQuiet} onClick={() => window.location.reload()}>Try again</button></div>
        : <p className="text-body-lg text-muted" role="status">Loading {what}…</p>}
    </div>
  )
}

const YEARS = Array.from({ length: 13 }, (_, i) => 2014 + i)
const COLOR_MODES = [{ value: 'league', label: 'League' }, { value: 'season', label: 'Season' }, { value: 'finish', label: 'Finish' }]
// Season colour: one hue, darker for older seasons, brighter for recent ones.
const seasonColor = start => {
  const t = (start - 2014) / 12
  const mix = (a, b) => Math.round(a + (b - a) * t)
  return `rgb(${mix(92, 236)}, ${mix(72, 228)}, ${mix(190, 255)})`
}

function Lab({ data }) {
  const { rows, questions, pca } = data
  const [sp, setSp] = useSearchParams()
  // Several keys in one update: consecutive setSearchParams calls in one event would overwrite each other.
  const setAll = kv => setSp(prev => {
    const n = new URLSearchParams(prev)
    for (const [k, v] of Object.entries(kv)) { if (v == null || v === '') n.delete(k); else n.set(k, v) }
    return n
  }, { replace: true, preventScrollReset: true })
  const set = (k, v) => setAll({ [k]: v })
  const selected = data.byId.get(sp.get('team')) ? sp.get('team') : null
  const qKey = questions.some(q => q.key === sp.get('q')) ? sp.get('q') : null
  const club = data.byClub.has(sp.get('club')) ? sp.get('club') : null
  const color = COLOR_MODES.some(c => c.value === sp.get('color')) ? sp.get('color') : 'league'
  const [variant, setVariant] = useState('xg')
  const [leagues, setLeagues] = useState(() => new Set(Object.keys(LEAGUES)))
  const [from, setFrom] = useState(2014), [to, setTo] = useState(2026)
  const [bands, setBands] = useState(() => new Set(FINISH.map(f => f.key)))
  const [unusual, setUnusual] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)

  const points = useMemo(() => rows.filter(r => r.xy).map(r => ({
    ...r, short: `${r.name} ${shortSeason(r.season)}`, sub: `${LEAGUES[r.league]} · ${finishText(r, ordinal)} · ${r.pts} pts${r.current ? ' (season in progress)' : ''}`,
  })), [rows])
  const faded = r => !leagues.has(r.league) || r.start < from || r.start > to || !bands.has(finishOf(r).key)
  const q = questions.find(x => x.key === qKey)
  const items = q ? (q.variants ? q.variants.find(v => v.key === variant)?.items ?? q.variants[0].items : q.items) : null
  const unusualIds = useMemo(() => new Set(questions.find(x => x.key === 'unusual').items.map(it => rows[it.i].id)), [questions, rows])
  const marked = useMemo(() => {
    if (items) return new Set(items.map(it => rows[it.i].id))
    if (unusual) return unusualIds
    return new Set()
  }, [items, unusual, unusualIds, rows])
  const sel = selected ? data.byId.get(selected) : null
  const links = sel ? sel.nn.slice(0, 5).map(([j]) => rows[j].id) : []
  const trail = club ? data.byClub.get(club).filter(r => r.xy) : null
  const labels = new Set([...(sel ? [sel.id, ...links] : []), ...(items ? items.slice(0, 5).map(it => rows[it.i].id) : []),
    ...(trail ? [trail[0].id, trail.at(-1).id] : [])])
  const colorOf = r => color === 'league' ? LEAGUE_COLOR[r.league] : color === 'season' ? seasonColor(r.start) : finishOf(r).color
  const shown = points.filter(p => !faded(p)).length
  const clubs = useMemo(() => [...data.byClub.values()].map(l => l.at(-1)).sort((a, b) => a.name.localeCompare(b.name)), [data])
  const missing = rows.filter(r => !r.xy)

  return (
    <>
      <section className="pt-8 pb-6">
        <Eyebrow>Team Lab</Eyebrow>
        <h1 className="mt-2 text-display-lg font-display text-primary text-balance">Every team-season on one map</h1>
        <p className="mt-3 text-body-lg text-secondary max-w-[68ch]">
          {num(points.length)} seasons by {num(data.counts.clubs)} clubs in Europe’s top five leagues, each placed by how it played: control, directness, chances, shot quality, defending and duels, scored against its own league that season.
          Teams that played alike sit together, whatever their level. Tap a team to see its closest matches, or ask the map a question.
        </p>
      </section>

      <div className="flex flex-wrap items-center gap-2 pb-3">
        <div className="w-full sm:w-auto"><Segmented label="Colour by" options={COLOR_MODES} value={color} onChange={v => set('color', v === 'league' ? null : v)} /></div>
        <button type="button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(o => !o)} className={buttonQuiet}>
          Filters{shown < points.length && <span className="ml-2 tabular-nums text-brand-bright">{shown}/{points.length}</span>}
        </button>
        <button type="button" aria-pressed={unusual && !q} onClick={() => { setUnusual(u => !u); set('q', null) }} className={`${buttonQuiet} ${unusual && !q ? '!border-brand-bright !text-primary bg-brand-tint' : ''}`}>Show the unusual</button>
        <label className="sr-only" htmlFor="club-trail">Follow a club</label>
        <select id="club-trail" value={club ?? ''} onChange={e => set('club', e.target.value || null)} className={`h-btn rounded-lg border border-border-strong bg-board px-3 text-title text-secondary min-w-0 max-w-full ${FOCUS}`}>
          <option value="">Follow a club through time…</option>
          {clubs.map(c => <option key={c.tid} value={c.tid}>{c.name} ({data.byClub.get(c.tid).length})</option>)}
        </select>
      </div>
      {filtersOpen && <Filters {...{ leagues, setLeagues, from, setFrom, to, setTo, bands, setBands }} onReset={() => { setLeagues(new Set(Object.keys(LEAGUES))); setFrom(2014); setTo(2026); setBands(new Set(FINISH.map(f => f.key))) }} />}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)] items-start">
        <div className="min-w-0">
          <div className="tv-board rounded-2xl border border-border-strong p-1.5 sm:p-2">
            <StyleMap points={points} axes={pca.axes} colorOf={colorOf} hollow={r => r.current} faded={faded} marked={marked} selected={selected}
              links={links} trail={trail} labels={labels} onSelect={p => set('team', p.id === selected ? null : p.id)}
              label={`Style map of ${points.length} team-seasons. Left to right: ${pca.axes[0].lo} to ${pca.axes[0].hi}. Bottom to top: ${pca.axes[1].lo} to ${pca.axes[1].hi}.`} />
          </div>
          <Legend color={color} />
          <p className="pt-1 text-caption text-muted">
            The two directions explain {Math.round((pca.variance[0] + pca.variance[1]) * 100)}% of how team styles differ ({Math.round(pca.variance[0] * 100)}% across, {Math.round(pca.variance[1] * 100)}% up). Closeness on the map is approximate: the scores use all six dimensions.
            Hollow dots are the season in progress. {missing.length > 0 && <>Not placed: {[...new Set(missing.map(r => `${LEAGUES[r.league]} ${r.season}`))].join(', ')} (the provider recorded shots, chances and defensive stats for too few matches).</>}
          </p>
        </div>
        <aside aria-label={sel ? `${sel.name} ${sel.season}` : q ? q.title : 'How to read the map'} className="min-w-0 lg:sticky lg:top-4">
          {sel ? <TeamPanel r={sel} data={data} onPick={id => set('team', id)} onClose={() => set('team', null)} />
            : q ? <Answers q={q} items={items} data={data} variant={variant} setVariant={setVariant} onPick={id => set('team', id)} />
              : <Intro pca={pca} onExample={id => set('team', id)} data={data} />}
        </aside>
      </div>

      <section aria-labelledby="questions" className="pt-10">
        <h2 id="questions" className="text-display-sm font-display text-primary pb-1">Ask the map</h2>
        <p className="text-body text-muted pb-4">Each answer is calculated from the data. Pick a question to light up its teams. Completed seasons only.</p>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {questions.map(x => {
            const first = (x.items ?? x.variants[0].items)[0]
            const on = x.key === qKey
            return (
              <button key={x.key} type="button" aria-pressed={on} onClick={() => { setAll({ q: on ? null : x.key, team: null }); setUnusual(false) }}
                className={`text-left rounded-xl border p-3.5 transition-colors duration-fast ${on ? 'border-brand-bright bg-brand-tint' : 'border-border hover:border-border-strong bg-surface/40'} ${FOCUS}`}>
                <b className="block text-title font-semibold text-primary text-balance">{x.title}</b>
                {first && <span className="mt-2 flex items-center gap-2 text-caption text-muted"><Crest name={rows[first.i].crest} size={20} /><span className="truncate">{rows[first.i].name} {rows[first.i].season}</span></span>}
              </button>
            )
          })}
        </div>
      </section>
    </>
  )
}

function Legend({ color }) {
  const items = color === 'league' ? Object.entries(LEAGUES).map(([k, l]) => [LEAGUE_COLOR[k], l])
    : color === 'finish' ? FINISH.map(f => [f.color, f.label]) : null
  return (
    <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-secondary">
      {items ? items.map(([c, l]) => <span key={l} className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-full" style={{ background: c }} />{l}</span>)
        : <span className="flex items-center gap-2">2014/15<i className="w-32 h-2 rounded-full" style={{ background: `linear-gradient(90deg, ${seasonColor(2014)}, ${seasonColor(2026)})` }} />2026/27</span>}
      <span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-full border-[1.5px] border-muted" />Season in progress</span>
    </div>
  )
}

function Filters({ leagues, setLeagues, from, setFrom, to, setTo, bands, setBands, onReset }) {
  const toggle = (set, setter, k) => setter(() => { const n = new Set(set); if (n.has(k)) { if (n.size > 1) n.delete(k) } else n.add(k); return n })
  const chip = on => `h-btn-sm px-2.5 rounded-md border text-caption font-semibold transition-colors duration-fast ${on ? 'border-brand-bright bg-brand-tint text-primary' : 'border-border text-muted hover:text-primary'} ${FOCUS}`
  const sel = `h-btn-sm rounded-md border border-border-strong bg-board px-2 text-caption text-secondary ${FOCUS}`
  return (
    <div className="lab-pop mb-4 rounded-2xl border border-border-strong bg-surface/60 p-4 grid gap-4 sm:grid-cols-3">
      <div role="group" aria-label="Leagues">
        <div className="pb-1.5 text-caption font-semibold text-muted">League</div>
        <div className="flex flex-wrap gap-1">{Object.entries(LEAGUES).map(([k, l]) => <button key={k} type="button" aria-pressed={leagues.has(k)} onClick={() => toggle(leagues, setLeagues, k)} className={chip(leagues.has(k))}>{l}</button>)}</div>
      </div>
      <div>
        <div className="pb-1.5 text-caption font-semibold text-muted">Seasons</div>
        <div className="flex items-center gap-2 text-caption text-muted">
          <label className="sr-only" htmlFor="from">From</label>
          <select id="from" value={from} onChange={e => { const v = +e.target.value; setFrom(v); if (v > to) setTo(v) }} className={sel}>{YEARS.map(y => <option key={y} value={y}>{y}/{String(y + 1).slice(2)}</option>)}</select>
          to
          <label className="sr-only" htmlFor="to">To</label>
          <select id="to" value={to} onChange={e => { const v = +e.target.value; setTo(v); if (v < from) setFrom(v) }} className={sel}>{YEARS.map(y => <option key={y} value={y}>{y}/{String(y + 1).slice(2)}</option>)}</select>
        </div>
      </div>
      <div role="group" aria-label="Finishing position">
        <div className="pb-1.5 text-caption font-semibold text-muted">Finish</div>
        <div className="flex flex-wrap gap-1">{FINISH.map(f => <button key={f.key} type="button" aria-pressed={bands.has(f.key)} onClick={() => toggle(bands, setBands, f.key)} className={chip(bands.has(f.key))}>{f.label}</button>)}</div>
      </div>
      <div className="sm:col-span-3"><button type="button" onClick={onReset} className="text-caption font-semibold text-brand-bright hover:text-primary rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-bright">Reset filters</button></div>
    </div>
  )
}

function Intro({ pca, onExample, data }) {
  const ex = [['Manchester City', '2017/18'], ['Bayer 04 Leverkusen', '2023/24'], ['Burnley', '2021/22'], ['Atalanta', '2022/23']]
    .map(([n, s]) => data.rows.find(r => r.name === n && r.season === s)).filter(Boolean)
  return (
    <div className="rounded-2xl border border-border p-4 sm:p-5 space-y-3">
      <h2 className="text-title-lg font-semibold text-primary"><Explain id="teamMap">How to read the map</Explain></h2>
      <p className="text-body text-secondary"><b className="text-primary">Across:</b> {pca.axes[0].lo.toLowerCase()} on the left, {pca.axes[0].hi.toLowerCase()} on the right.</p>
      <p className="text-body text-secondary"><b className="text-primary">Up:</b> {pca.axes[1].hi.toLowerCase()} at the top, {pca.axes[1].lo.toLowerCase()} at the bottom.</p>
      <p className="text-body text-secondary">Position says nothing about how good a team was: a relegated side can sit beside a champion. Colour by finish to see where the good teams cluster.</p>
      <div>
        <div className="pb-2 text-caption font-semibold text-muted">Try one</div>
        <div className="flex flex-wrap gap-1.5">
          {ex.map(r => <button key={r.id} type="button" onClick={() => onExample(r.id)} className={`inline-flex items-center gap-2 h-btn-sm pl-1 pr-2.5 rounded-full border border-border hover:border-brand-bright text-caption font-semibold text-secondary hover:text-primary ${FOCUS}`}><Crest name={r.crest} size={20} />{r.name} {shortSeason(r.season)}</button>)}
        </div>
      </div>
    </div>
  )
}

function TeamPanel({ r, data, onPick, onClose }) {
  const nn = r.nn.slice(0, 5).map(([j, s]) => ({ t: data.rows[j], s }))
  return (
    <div className="lab-pop rounded-2xl border border-border-strong bg-surface/60 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <Crest name={r.crest} size={44} />
        <div className="min-w-0 flex-1">
          <h2 className="text-title-lg font-bold text-primary leading-tight">{r.name}</h2>
          <p className="text-caption text-muted">{r.season} {LEAGUES[r.league]} · {finishText(r, ordinal)}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className={`w-8 h-8 shrink-0 rounded-full border border-border text-muted hover:text-primary grid place-items-center ${FOCUS}`}>×</button>
      </div>
      <p className="mt-3 text-caption text-secondary tabular-nums">P{r.p} · W{r.w} D{r.d} L{r.l} · {r.gf}–{r.ga} · <b className="text-primary">{r.pts} pts</b>{r.ded ? ` (${r.ded} deducted)` : ''}</p>
      <Fingerprint dims={data.dims} a={r.dims} size={340} className="max-w-[17rem] mx-auto mt-1" />
      <ul className="grid grid-cols-2 gap-x-4 gap-y-1">
        {data.dims.map((d, i) => <li key={d.key} className="flex items-baseline justify-between gap-2 border-b border-border pb-1 text-caption"><span className="text-secondary">{d.label}</span><span className="font-semibold text-primary text-right">{word(r.dims[i])}</span></li>)}
      </ul>
      <h3 className="pt-4 pb-1 text-title font-semibold text-primary"><Explain id="teamStyle">Closest team-seasons</Explain></h3>
      <ol>
        {nn.map(({ t, s }, k) => (
          <li key={t.id}>
            <button type="button" onClick={() => onPick(t.id)} className={`w-full grid grid-cols-[1rem_1.5rem_minmax(0,1fr)_auto] gap-x-2.5 items-center py-1.5 px-1.5 rounded-lg hover:bg-surface text-left ${FOCUS}`}>
              <span className="text-caption text-muted tabular-nums">{k + 1}</span>
              <Crest name={t.crest} size={22} />
              <span className="min-w-0"><b className="block truncate text-title text-primary">{t.name}</b><span className="block truncate text-caption text-muted">{t.season} {LEAGUES[t.league]} · {finishText(t, ordinal)}</span></span>
              <span className="text-title-lg font-display text-primary tabular-nums">{s}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="pt-4 flex flex-wrap gap-2">
        <Link to={teamPath(r, r.skey)} className={buttonPrimary.replace('h-btn-lg', 'h-btn')}>Open profile</Link>
        {nn[0] && <Link to={teamComparePath(r.id, nn[0].t.id)} className={buttonQuiet}>Compare with {nn[0].t.name}</Link>}
      </div>
    </div>
  )
}

function Answers({ q, items, data, variant, setVariant, onPick }) {
  const v = q.variants?.find(x => x.key === variant) ?? q.variants?.[0]
  const unit = v?.unit ?? q.unit
  const fmtV = it => q.key === 'relegated' ? `${Math.round(it.v)}` : q.key === 'setpieces' ? `${it.v.toFixed(1)}%` : (it.v > 0 && (q.key === 'second' || q.key === 'wasteful') ? '+' : '') + it.v.toFixed(2)
  return (
    <div className="lab-pop rounded-2xl border border-border-strong bg-surface/60 p-4 sm:p-5">
      <h2 className="text-title-lg font-semibold text-primary text-balance">{q.title}</h2>
      <p className="mt-1 text-caption text-muted">{q.blurb}</p>
      {q.variants && <div className="mt-3"><Segmented label="Measure" options={q.variants.map(x => ({ value: x.key, label: x.key === 'xg' ? 'xG (2022/23 on)' : 'Big chances (all)' }))} value={v.key} onChange={setVariant} /></div>}
      <ol className="mt-3">
        {items.slice(0, 10).map((it, k) => {
          const t = data.rows[it.i], other = it.match != null ? data.rows[it.match] : it.prev != null ? data.rows[it.prev] : null
          return (
            <li key={t.id} className="border-b border-border last:border-0">
              <div className="grid grid-cols-[1rem_1.5rem_minmax(0,1fr)_auto] gap-x-2.5 items-center py-1.5">
                <span className="text-caption text-muted tabular-nums">{k + 1}</span>
                <Crest name={t.crest} size={22} />
                <button type="button" onClick={() => onPick(t.id)} className={`min-w-0 text-left rounded ${FOCUS}`}>
                  <b className="block truncate text-title text-primary hover:text-brand-bright">{t.name} <span className="font-normal text-muted">{t.season}</span></b>
                  <span className="block truncate text-caption text-muted">{other ? (it.match != null ? `like ${other.name} ${other.season} (${ordinal(other.pos)})` : `from ${other.season}`) : `${LEAGUES[t.league]} · ${finishText(t, ordinal)}`}</span>
                </button>
                <span className="text-title font-semibold text-primary tabular-nums">{fmtV(it)}</span>
              </div>
            </li>
          )
        })}
      </ol>
      <p className="pt-2 text-caption text-muted">Value: {unit}. Tap a team to see it on the map{q.key === 'relegated' || q.key === 'change' ? ', or compare the pair' : ''}.</p>
      {(q.key === 'relegated' || q.key === 'change') && items[0] && <Link to={teamComparePath(data.rows[items[0].i].id, data.rows[items[0].match ?? items[0].prev].id)} className={`${buttonQuiet} mt-3`}>Compare the top pair</Link>}
    </div>
  )
}

