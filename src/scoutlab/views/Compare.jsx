import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { baseline, breakdown, explain } from '../engine'
import { MATCH, SUBJECT } from '../palette'
import { dimScores, fmt, loadPlayer, ordinal, playerPath, surname } from '../lab'
import { buttonQuiet } from '../kit'
import { Crest, Explain, Meta } from '../ui'
import Fingerprint from '../charts/Fingerprint'

/** Loads both players' season records (raw values and percentiles), then compares. */
export default function Compare(props) {
  const { a, b } = props
  const [got, setGot] = useState({})
  useEffect(() => {
    let live = true
    Promise.all([a, b].map(p => loadPlayer(p.pid).then(x => x?.seasons.find(s => s.key === p.skey))))
      .then(([ra, rb]) => { if (live) setGot({ a, b, rec: { a: { ...a, v: ra.v, pct: ra.pct }, b: { ...b, v: rb.v, pct: rb.pct } } }) })
    return () => { live = false }
  }, [a, b])
  const rec = got.a === a && got.b === b ? got.rec : null
  if (!rec) return <div className="min-h-[24rem] grid place-items-center text-body text-muted" role="status">Loading the comparison…</div>
  return <Head {...props} a={rec.a} b={rec.b} />
}

function Head({ data, a, b, score, distance, w, method, onSwap }) {
  const { metrics, dimensions: dims } = data
  const rows = useMemo(() => breakdown(a, b, w, metrics), [a, b, w, metrics])
  const { alike, different } = useMemo(() => explain(a, b, w, metrics, 4), [a, b, w, metrics])
  const A = surname(a.name), B = surname(b.name) === A ? b.name : surname(b.name)
  const pa = { pct: a.pct }, pb = { pct: b.pct }
  const maxShare = Math.max(...rows.map(r => r.share))
  const missing = rows.filter(r => r.missing)

  return (
    <section aria-labelledby="h2h">
      <h2 id="h2h" className="sr-only">{a.name} and {b.name} compared</h2>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-8 border-y border-border py-6">
        <Side p={a} color={SUBJECT} right />
        <div className="text-center">
          <div className="text-display-lg font-display text-primary tabular-nums">{Math.round(score)}</div>
          <div className="text-caption text-muted">match score</div>
        </div>
        <Side p={b} color={MATCH} />
      </div>

      <div className="grid gap-x-10 gap-y-8 pt-8 lg:grid-cols-2">
        <div className="min-w-0">
          <h3 className="text-title-lg font-semibold text-primary pb-2"><Explain id="fingerprint">Fingerprints, overlaid</Explain></h3>
          <Fingerprint dims={dims} a={dimScores(a.z, metrics, dims)} b={dimScores(b.z, metrics, dims)} size={380} names={[a.name, b.name]} className="max-w-[26rem] mx-auto" />
          <p className="flex justify-center gap-4 text-caption text-secondary">
            <span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-full" style={{ background: SUBJECT }} />{A}, {a.season}</span>
            <span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-full" style={{ background: MATCH }} />{B}, {b.season}</span>
          </p>
          <p className="pt-1 text-caption text-muted text-center">Each against their own league’s regulars that season. Dashed ring: league average.</p>
        </div>

        <div className="min-w-0 space-y-7">
          <div>
            <h3 className="text-title-lg font-semibold text-primary pb-2">Why they match</h3>
            {alike.length ? <ul className="space-y-2">{alike.map(r => {
              const m = metrics[r.i]
              return <li key={r.key} className="text-body-lg text-secondary">Both <b className="text-primary font-semibold">{m[r.high ? 'hi' : 'lo']}</b>. <span className="text-caption text-muted tabular-nums whitespace-nowrap">{m.short}: {fmt(a.v[r.i], m)} and {fmt(b.v[r.i], m)}</span></li>
            })}</ul> : <p className="text-body-lg text-secondary">They match by being close to average in the same places. Neither has a standout trait the other shares.</p>}
          </div>
          <div>
            <h3 className="text-title-lg font-semibold text-primary pb-2">Where they differ</h3>
            {different.length ? <ul className="space-y-2">{different.map(r => {
              const m = metrics[r.i], up = r.gap > 0
              return <li key={r.key} className="text-body-lg text-secondary"><b className="text-primary font-semibold">{m.label}</b>: {up ? A : B} is higher, <span className="tabular-nums whitespace-nowrap">{fmt(up ? a.v[r.i] : b.v[r.i], m)} to {fmt(up ? b.v[r.i] : a.v[r.i], m)}</span></li>
            })}</ul> : <p className="text-body-lg text-secondary">Nothing big. No stat is far apart.</p>}
          </div>
          <Sum {...{ dims, rows, score, distance, method, a, b, w, metrics }} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className={buttonQuiet} onClick={onSwap}>Find players like {B}</button>
            <Link to={playerPath(b, b.skey)} className={buttonQuiet}>{B}’s profile</Link>
          </div>
        </div>
      </div>

      <div className="pt-10">
        <div className="flex flex-wrap items-end justify-between gap-3 pb-1">
          <h3 className="text-title-lg font-semibold text-primary"><Explain id="standard">Every stat, side by side</Explain></h3>
          <p className="flex gap-4 text-caption text-secondary">
            <span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-full" style={{ background: SUBJECT }} />{A}</span>
            <span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-full" style={{ background: MATCH }} />{B}</span>
          </p>
        </div>
        <p className="text-caption text-muted pb-3">Dots show percentiles, each against their own league-season. The bar on the right is how much each stat adds to the total gap between them, with your emphasis applied.</p>
        {missing.length > 0 && <p className="text-caption text-muted pb-3">Too few attempts to judge, so left out of the score: {missing.map(r => metrics[r.i].label.toLowerCase()).join(', ')}.</p>}
        <div className="grid gap-x-12 gap-y-7 lg:grid-cols-2">
          {dims.map(d => {
            const rs = rows.filter(r => r.dim === d.key)
            return (
              <div key={d.key}>
                <div className="flex items-baseline justify-between border-b border-border-strong pb-1.5">
                  <h4 className="text-title font-bold text-primary">{d.label}</h4>
                  <span className="text-caption text-muted tabular-nums">{Math.round(rs.reduce((s, r) => s + r.share, 0) * 100)}% of the gap</span>
                </div>
                {rs.map(r => <StatRow key={r.key} m={metrics[r.i]} r={r} va={a.v[r.i]} vb={b.v[r.i]} pa={pa.pct[r.i]} pb={pb.pct[r.i]} max={maxShare} names={[A, B]} />)}
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}

function Side({ p, color, right }) {
  return (
    <div className={`min-w-0 flex flex-col gap-2 sm:items-center sm:gap-4 ${right ? 'items-end text-right sm:flex-row-reverse' : 'items-start sm:flex-row'}`}>
      <Crest name={p.crest} size={44} />
      <div className="min-w-0">
        <div className="text-body-lg sm:text-title-lg font-bold text-primary text-balance">{p.name}</div>
        <div className={`mt-1 h-1 w-10 rounded-full ${right ? 'ml-auto' : ''}`} style={{ background: color }} />
        <Meta p={p} className="block mt-1.5" />
      </div>
    </div>
  )
}

function StatRow({ m, r, va, vb, pa, pb, max, names }) {
  const [open, setOpen] = useState(false)
  const lo = Math.min(pa ?? pb ?? 0, pb ?? pa ?? 0), hi = Math.max(pa ?? pb ?? 0, pb ?? pa ?? 0)
  return (
    <div className="border-b border-border">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="w-full grid grid-cols-[minmax(0,1fr)_3.4rem_3.4rem] sm:grid-cols-[9.5rem_minmax(0,1fr)_3.4rem_3.4rem_3rem] items-center gap-x-3 gap-y-1 min-h-touch py-1.5 text-left rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-bright hover:bg-surface/60 transition-colors">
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
          <p>{m.definition}</p>
          <p className="text-muted tabular-nums">{names[0]}: {pa == null ? 'no percentile' : `${ordinal(pa)} percentile`}. {names[1]}: {pb == null ? 'no percentile' : `${ordinal(pb)} percentile`}. {r.missing ? 'Left out of the score.' : `Adds ${(r.share * 100).toFixed(1)}% of the gap.`}</p>
        </div>
      )}
    </div>
  )
}

/** The whole calculation, in the open. */
function Sum({ dims, rows, score, distance, method, a, b, w, metrics }) {
  const parts = dims.map(d => ({ d, share: rows.filter(r => r.dim === d.key).reduce((s, r) => s + r.share, 0) })).filter(p => p.share > 0.001).sort((x, y) => y.share - x.share)
  const base = baseline(a.z, b.z, w, metrics)
  return (
    <div>
      <h3 className="text-title-lg font-semibold text-primary pb-2"><Explain id={method === 'cosine' ? 'cosine' : 'score'}>Where {Math.round(score)} comes from</Explain></h3>
      {method === 'cosine'
        ? <p className="text-body-lg text-secondary">The two profiles point {score > 75 ? 'in almost the same direction' : score > 40 ? 'in a similar direction' : 'in different directions'}: a cosine of <b className="text-primary tabular-nums">{(score / 100).toFixed(2)}</b>, where 1 is identical in shape.</p>
        : <p className="text-body-lg text-secondary tabular-nums">Their average gap is <b className="text-primary">{distance.toFixed(2)}</b>. Two random players average <b className="text-primary">{base.toFixed(2)}</b>. So these two are {score >= 0 ? <>{Math.round(score)}% closer</> : <>{Math.round(-score)}% further apart</>} than a random pair.</p>}
      <p className="pt-3 pb-1.5 text-caption text-muted">{method === 'cosine' ? 'Where the profiles differ in size' : 'What the gap is made of'}</p>
      <div className="space-y-1.5">
        {parts.map(({ d, share }) => (
          <div key={d.key} className="grid grid-cols-[8rem_1fr_2.5rem] items-center gap-3 text-caption">
            <span className="text-secondary">{d.label}</span>
            <span className="h-2"><i className="lab-bar block h-full rounded-r bg-brand" style={{ transform: `scaleX(${share / parts[0].share})` }} /></span>
            <span className="text-right text-secondary tabular-nums">{Math.round(share * 100)}%</span>
          </div>
        ))}
      </div>
    </div>
  )
}
