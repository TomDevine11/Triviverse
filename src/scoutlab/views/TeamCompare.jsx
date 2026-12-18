import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { baseline, breakdown, cityBlock, explain } from '../engine'
import { LEAGUES, fmt, ordinal } from '../lab'
import { finishText, loadClub, loadTeams, teamPath } from '../teams'
import { FOCUS, buttonQuiet } from '../kit'
import { MATCH, SUBJECT } from '../palette'
import { Crest, Explain, Eyebrow, Segmented } from '../ui'
import { Wait } from './Teams'
import Fingerprint from '../charts/Fingerprint'
import CreateContent from '../studio/CreateContent'
import { plans } from '../studio/context'
import Share from '../Share'

const DEFAULT = ['Manchester City', '2017/18']

export default function TeamCompare() {
  const [data, setData] = useState(null), [error, setError] = useState(false)
  useEffect(() => { loadTeams().then(setData).catch(() => setError(true)) }, [])
  if (!data) return <Wait error={error} what="the teams" />
  return <Pick data={data} />
}

function Pick({ data }) {
  const [sp, setSp] = useSearchParams()
  const fallback = data.rows.find(r => r.name === DEFAULT[0] && r.season === DEFAULT[1]) ?? data.rows.find(r => r.xy)
  const a = data.byId.get(sp.get('a'))?.xy ? data.byId.get(sp.get('a')) : fallback
  const b = data.byId.get(sp.get('b'))?.xy ? data.byId.get(sp.get('b')) : data.rows[a.nn[0][0]]
  const set = (k, id) => setSp(prev => { const n = new URLSearchParams(prev); n.set(k, id); return n }, { replace: true, preventScrollReset: true })
  useEffect(() => { document.title = `${a.name} ${a.season} v ${b.name} ${b.season}: team styles compared | Triviverse Scout Lab` }, [a, b])
  return (
    <>
      <section className="pt-8 pb-4">
        <Eyebrow>Team Lab</Eyebrow>
        <h1 className="mt-2 text-display-lg font-display text-primary">Two teams, side by side</h1>
        <p className="mt-2 text-body-lg text-secondary max-w-[64ch]">How each played, against its own league that season, and separately how good each was. Two teams can share a style at very different levels.</p>
      </section>
      <div className="grid gap-3 sm:grid-cols-2 pb-6">
        <Picker label="First team" color={SUBJECT} value={a} data={data} onChange={id => set('a', id)} />
        <Picker label="Second team" color={MATCH} value={b} data={data} onChange={id => set('b', id)} />
      </div>
      {a.id !== b.id && <div className="pb-6 flex flex-wrap gap-2"><Share title={`${a.name} ${a.season} v ${b.name} ${b.season}`} type="team_compare" /><CreateContent plan={plans.teamCompare(a, b)} label="Create content from this comparison" /></div>}
      {a.id === b.id ? <p className="py-16 text-center text-body-lg text-muted">Pick two different team-seasons.</p> : <Loaded key={`${a.id}|${b.id}`} a={a} b={b} data={data} />}
    </>
  )
}

function Picker({ label, color, value, data, onChange }) {
  const clubs = useMemo(() => [...data.byClub.values()].filter(l => l.some(r => r.xy)).map(l => l.at(-1)).sort((x, y) => x.name.localeCompare(y.name)), [data])
  const seasons = data.byClub.get(value.tid).filter(r => r.xy)
  const cls = `h-btn w-full min-w-0 rounded-lg border border-border-strong bg-board px-3 text-title text-secondary ${FOCUS}`
  return (
    <fieldset className="rounded-xl border border-border p-3">
      <legend className="px-1 flex items-center gap-2 text-caption font-semibold text-muted"><i className="w-2.5 h-2.5 rounded-full" style={{ background: color }} />{label}</legend>
      <div className="grid grid-cols-[minmax(0,1fr)_8rem] gap-2">
        <label className="sr-only" htmlFor={`${label}-club`}>{label}: club</label>
        <select id={`${label}-club`} className={cls} value={value.tid} onChange={e => { const l = data.byClub.get(e.target.value).filter(r => r.xy); onChange((l.filter(r => !r.current).at(-1) ?? l.at(-1)).id) }}>
          {clubs.map(c => <option key={c.tid} value={c.tid}>{c.name}</option>)}
        </select>
        <label className="sr-only" htmlFor={`${label}-season`}>{label}: season</label>
        <select id={`${label}-season`} className={cls} value={value.id} onChange={e => onChange(e.target.value)}>
          {seasons.map(r => <option key={r.id} value={r.id}>{r.season}</option>)}
        </select>
      </div>
    </fieldset>
  )
}

function Loaded({ a, b, data }) {
  const [got, setGot] = useState(null)
  useEffect(() => {
    let live = true
    Promise.all([a, b].map(t => loadClub(t.tid).then(c => c.seasons.find(s => s.key === t.skey)))).then(([sa, sb]) => live && setGot({ sa, sb }))
    return () => { live = false }
  }, [a, b])
  if (!got) return <p className="py-16 text-center text-body text-muted" role="status">Loading the comparison…</p>
  return <Head a={{ ...a, v: got.sa.v, pct: got.sa.pct }} b={{ ...b, v: got.sb.v, pct: got.sb.pct }} data={data} />
}

function Head({ a, b, data }) {
  const [mode, setMode] = useState('style')
  const { metrics, dims } = data
  const M = mode === 'style' ? metrics : data.strength.metrics
  const w = mode === 'style' ? data.weights : data.strength.weights
  const za = mode === 'style' ? a.z : a.zs, zb = mode === 'style' ? b.z : b.zs
  const distance = cityBlock(za, zb, w)
  const score = 100 * (1 - distance / baseline(za, zb, w, M))
  const styleScore = 100 * (1 - cityBlock(a.z, b.z, data.weights) / baseline(a.z, b.z, data.weights, metrics))
  const rows = useMemo(() => breakdown({ z: za }, { z: zb }, w, M), [za, zb, w, M])
  const { alike, different } = useMemo(() => explain({ z: a.z }, { z: b.z }, data.weights, metrics, 4), [a, b, data, metrics])
  const gapPpm = Math.abs(a.ppm - b.ppm)
  const verdict = styleScore >= 45 ? (gapPpm >= 0.5 ? 'Same style, different level' : 'Same style, similar level') : styleScore >= 20 ? (gapPpm >= 0.5 ? 'Related styles, different level' : 'Related styles, similar level') : 'Different styles'
  const A = a.name, B = b.name === a.name ? `${b.name} ${b.season}` : b.name
  const parts = [...dims, ...(mode === 'strength' ? [{ key: 'level', label: 'Strength' }] : [])]
    .map(d => ({ d, share: rows.filter(r => r.dim === d.key).reduce((s, r) => s + r.share, 0) })).filter(p => p.share > 0.001).sort((x, y) => y.share - x.share)
  const maxShare = Math.max(...rows.map(r => r.share))
  const missing = rows.filter(r => r.missing && r.dim !== 'level')
  return (
    <section aria-labelledby="h2h">
      <h2 id="h2h" className="sr-only">{A} {a.season} and {B} {b.season} compared</h2>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-8 border-y border-border py-6">
        <Side t={a} color={SUBJECT} right />
        <div className="text-center">
          <div className="text-display-lg font-display text-primary tabular-nums">{Math.round(score)}</div>
          <div className="text-caption text-muted">{mode === 'style' ? 'style match' : 'style and strength'}</div>
        </div>
        <Side t={b} color={MATCH} />
      </div>

      <div className="pt-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-display-sm font-display text-primary">{verdict}</p>
        <div className="w-full sm:w-auto"><Segmented label="Match on" options={[{ value: 'style', label: 'Style' }, { value: 'strength', label: 'Style and strength' }]} value={mode} onChange={setMode} /></div>
      </div>
      <Quality a={a} b={b} />

      <div className="grid gap-x-10 gap-y-8 pt-8 lg:grid-cols-2">
        <div className="min-w-0">
          <h3 className="text-title-lg font-semibold text-primary pb-2"><Explain id="teamStyle">Fingerprints, overlaid</Explain></h3>
          <Fingerprint dims={dims} a={a.dims} b={b.dims} size={380} names={[`${A} ${a.season}`, `${B} ${b.season}`]} className="max-w-[26rem] mx-auto" />
          <p className="flex flex-wrap justify-center gap-4 text-caption text-secondary">
            <span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-full" style={{ background: SUBJECT }} />{A}, {a.season}</span>
            <span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-full" style={{ background: MATCH }} />{B}, {b.season}</span>
          </p>
          <p className="pt-1 text-caption text-muted text-center">Each against its own league that season. Dashed ring: league average.</p>
        </div>
        <div className="min-w-0 space-y-7">
          <div>
            <h3 className="text-title-lg font-semibold text-primary pb-2">Why they match</h3>
            {alike.length ? <ul className="space-y-2">{alike.map(r => {
              const m = metrics[r.i]
              return <li key={r.key} className="text-body-lg text-secondary">Both <b className="text-primary font-semibold">{m[r.high ? 'hi' : 'lo']}</b>. <span className="text-caption text-muted tabular-nums whitespace-nowrap">{m.short}: {fmt(a.v[r.i], m)} and {fmt(b.v[r.i], m)}</span></li>
            })}</ul> : <p className="text-body-lg text-secondary">No standout trait in common: they match, if at all, by being ordinary in the same places.</p>}
          </div>
          <div>
            <h3 className="text-title-lg font-semibold text-primary pb-2">Where they differ</h3>
            {different.length ? <ul className="space-y-2">{different.map(r => {
              const m = metrics[r.i], up = r.gap > 0
              return <li key={r.key} className="text-body-lg text-secondary"><b className="text-primary font-semibold">{m.label}</b>: {up ? A : B} is higher, <span className="tabular-nums whitespace-nowrap">{fmt(up ? a.v[r.i] : b.v[r.i], m)} to {fmt(up ? b.v[r.i] : a.v[r.i], m)}</span></li>
            })}</ul> : <p className="text-body-lg text-secondary">Nothing big. No stat is far apart.</p>}
          </div>
          <div>
            <h3 className="text-title-lg font-semibold text-primary pb-2"><Explain id="teamStyle">Where {Math.round(score)} comes from</Explain></h3>
            <p className="text-body-lg text-secondary tabular-nums">Their average gap is <b className="text-primary">{distance.toFixed(2)}</b>. Two random team-seasons average <b className="text-primary">{baseline(za, zb, w, M).toFixed(2)}</b>. So these two are {score >= 0 ? <>{Math.round(score)}% closer</> : <>{Math.round(-score)}% further apart</>} than a random pair.</p>
            <p className="pt-3 pb-1.5 text-caption text-muted">What the gap is made of</p>
            <div className="space-y-1.5">
              {parts.map(({ d, share }) => (
                <div key={d.key} className="grid grid-cols-[8.5rem_1fr_2.5rem] items-center gap-3 text-caption">
                  <span className="text-secondary">{d.label}</span>
                  <span className="h-2"><i className="lab-bar block h-full rounded-r bg-brand" style={{ transform: `scaleX(${share / parts[0].share})` }} /></span>
                  <span className="text-right text-secondary tabular-nums">{Math.round(share * 100)}%</span>
                </div>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to={teamPath(a, a.skey)} className={buttonQuiet}>{A}’s profile</Link>
            <Link to={teamPath(b, b.skey)} className={buttonQuiet}>{B}’s profile</Link>
          </div>
        </div>
      </div>

      <div className="pt-10">
        <h3 className="text-title-lg font-semibold text-primary pb-1"><Explain id="percentile">Every stat, side by side</Explain></h3>
        <p className="text-caption text-muted pb-3">Dots show percentiles, each among its own league’s teams that season. The bar on the right is how much each stat adds to the gap between them.</p>
        {missing.length > 0 && <p className="text-caption text-muted pb-3">Not recorded for one of them, so left out of the score: {missing.map(r => metrics[r.i].label.toLowerCase()).join(', ')}.</p>}
        <div className="grid gap-x-12 gap-y-7 lg:grid-cols-2">
          {dims.map(d => {
            const rs = rows.filter(r => r.dim === d.key)
            return (
              <div key={d.key}>
                <div className="flex items-baseline justify-between border-b border-border-strong pb-1.5">
                  <h4 className="text-title font-bold text-primary">{d.label}</h4>
                  <span className="text-caption text-muted tabular-nums">{Math.round(rs.reduce((s, r) => s + r.share, 0) * 100)}% of the gap</span>
                </div>
                {rs.map(r => <StatRow key={r.key} m={metrics[r.i]} r={r} va={a.v[r.i]} vb={b.v[r.i]} pa={a.pct[r.i]} pb={b.pct[r.i]} max={maxShare} names={[A, B]} />)}
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}

function Side({ t, color, right }) {
  return (
    <div className={`min-w-0 flex flex-col gap-2 sm:items-center sm:gap-4 ${right ? 'items-end text-right sm:flex-row-reverse' : 'items-start sm:flex-row'}`}>
      <Crest name={t.crest} size={48} />
      <div className="min-w-0">
        <Link to={teamPath(t, t.skey)} className={`block text-body-lg sm:text-title-lg font-bold text-primary text-balance hover:text-brand-bright rounded ${FOCUS}`}>{t.name}</Link>
        <div className={`mt-1 h-1 w-10 rounded-full ${right ? 'ml-auto' : ''}`} style={{ background: color }} />
        <span className="block mt-1.5 text-caption text-muted">{t.season} {LEAGUES[t.league]} · {finishText(t, ordinal)}</span>
      </div>
    </div>
  )
}

/** How good each team was, kept apart from how it played. */
function Quality({ a, b }) {
  const items = [
    ['Points per match', a.ppm.toFixed(2), b.ppm.toFixed(2), a.ppm - b.ppm],
    ['Goal difference per match', sign(a.gdpm), sign(b.gdpm), a.gdpm - b.gdpm],
    ['Finish', `${ordinal(a.pos)}/${a.teams}`, `${ordinal(b.pos)}/${b.teams}`, null],
    ['Share of the shots', a.shotShare == null ? 'n/a' : `${a.shotShare.toFixed(0)}%`, b.shotShare == null ? 'n/a' : `${b.shotShare.toFixed(0)}%`, a.shotShare != null && b.shotShare != null ? a.shotShare - b.shotShare : null],
    ...(a.xgd != null && b.xgd != null ? [['xG difference per match', sign(a.xgd), sign(b.xgd), a.xgd - b.xgd]] : []),
  ]
  return (
    <div role="group" aria-label="How good each team was" className="mt-4 rounded-2xl border border-border bg-surface/40 p-4">
      <div className="pb-2 text-caption font-semibold text-muted"><Explain id="teamStrength">Level, kept apart from style</Explain></div>
      <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-6 gap-y-3">
        {items.map(([l, va, vb]) => (
          <div key={l}>
            <dt className="text-caption text-muted">{l}</dt>
            <dd className="flex items-baseline gap-2 tabular-nums text-title font-semibold">
              <span className="flex items-center gap-1" style={{ color: SUBJECT }}>{va}</span><span className="text-muted text-caption">v</span><span style={{ color: MATCH }}>{vb}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
const sign = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}`

function StatRow({ m, r, va, vb, pa, pb, max, names }) {
  const [open, setOpen] = useState(false)
  const lo = Math.min(pa ?? pb ?? 0, pb ?? pa ?? 0), hi = Math.max(pa ?? pb ?? 0, pb ?? pa ?? 0)
  return (
    <div className="border-b border-border">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className={`w-full grid grid-cols-[minmax(0,1fr)_3.6rem_3.6rem] sm:grid-cols-[10.5rem_minmax(0,1fr)_3.6rem_3.6rem_3rem] items-center gap-x-3 gap-y-1 min-h-touch py-1.5 text-left rounded hover:bg-surface/60 transition-colors ${FOCUS}`}>
        <span className="text-title text-secondary">{m.label}</span>
        <span className="relative h-3 order-last col-span-full sm:order-none sm:col-span-1 mx-1.5" aria-hidden="true">
          <i className="absolute inset-x-0 top-1/2 h-px bg-border-strong" /><i className="absolute left-1/2 top-0.5 bottom-0.5 w-px bg-inert" />
          <i className="lab-move absolute top-1/2 h-[3px] -mt-[1.5px] bg-inert" style={{ left: `${lo}%`, width: `${hi - lo}%` }} />
          {pb != null && <i className="lab-move absolute top-0 w-3 h-3 -ml-1.5 rounded-full ring-2 ring-canvas" style={{ left: `${pb}%`, background: MATCH }} />}
          {pa != null && <i className="lab-move absolute top-0 w-3 h-3 -ml-1.5 rounded-full ring-2 ring-canvas" style={{ left: `${pa}%`, background: SUBJECT }} />}
        </span>
        <span className="text-title font-semibold text-primary tabular-nums text-right"><span className="sr-only">{names[0]}: </span>{fmt(va, m)}</span>
        <span className="text-title font-semibold text-primary tabular-nums text-right"><span className="sr-only">{names[1]}: </span>{fmt(vb, m)}</span>
        <span className="hidden sm:block h-1.5" title={`${(r.share * 100).toFixed(1)}% of the gap`}><i className="lab-bar block h-full rounded-r-sm bg-muted" style={{ transform: `scaleX(${max ? r.share / max : 0})` }} /></span>
      </button>
      {open && (
        <div className="lab-pop pb-3 text-caption text-secondary max-w-[60ch] space-y-1">
          <p>{m.definition} {m.unit && m.unit !== '%' && m.unit !== 'm' ? `(${m.unit})` : ''}</p>
          <p className="text-muted tabular-nums">{names[0]}: {pa == null ? 'no percentile' : `${ordinal(pa)} percentile`}. {names[1]}: {pb == null ? 'no percentile' : `${ordinal(pb)} percentile`}. {r.missing ? 'Left out of the score.' : `Adds ${(r.share * 100).toFixed(1)}% of the gap.`}</p>
        </div>
      )}
    </div>
  )
}
