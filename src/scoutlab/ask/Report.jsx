import { Link, useNavigate } from 'react-router-dom'
import { FOCUS } from '../kit'
import { MATCH, SUBJECT, LEAGUE_COLOR } from '../palette'
import { fmtOf } from './format'
import { Figure } from '../viz/Figure'
import EmbeddingMap from '../viz/EmbeddingMap'
import { Beeswarm, DistributionRows } from '../viz/Distribution'
import { Dumbbell, RankedBars } from '../viz/Bars'
import { ParallelCoords, Trajectory } from '../viz/Lines'
import Fingerprint from '../charts/Fingerprint'
import Scatter from '../charts/Scatter'
import StyleMap from '../charts/StyleMap'
import ShotMap from '../charts/ShotMap'
import CreateContent from '../studio/CreateContent'
import Share from '../Share'

// Renders a report (see intents.js) as an editorial page: question, headline and standfirst,
// how the question was read, the numbers that matter, findings, then the evidence, each
// chart in the shared Figure frame with its own explanation and export. Report specs hold
// data, not components, so the same report could be rendered elsewhere (a share card, a PDF).


const CONF = { high: ['Strong evidence', 'text-success-bright border-success/40 bg-success/10'], medium: ['Reasonable evidence', 'text-brand-bright border-brand/40 bg-brand-tint'], low: ['Treat with care', 'text-warn border-warn/40 bg-warn/10'] }

export default function Report({ report, plan = null, question, onAsk, onControl }) {
  const r = report
  const figN = r.blocks.reduce((m, b, i) => (b.kind === 'figure' ? m.set(i, m.size) : m), new Map())
  const go = useNavigate()
  return (
    <article className="lab-rise pb-10" aria-labelledby="report-title">
      <header className="pt-2 pb-8 border-b border-border">
        <div className="flex flex-wrap items-center gap-2 pb-4">
          <span className="text-[0.7rem] font-black tracking-[0.14em] uppercase text-brand-bright">{r.eyebrow || r.intentLabel}</span>
          {r.confidence && <span className={`inline-flex items-center h-6 px-2 rounded-md border text-caption font-semibold ${CONF[r.confidence.level][1]}`} title={r.confidence.text}>{CONF[r.confidence.level][0]}</span>}
          <span className="ml-auto flex flex-wrap gap-2"><Share size="sm" title={r.headline} type="report" />{(plan || question) && <CreateContent size="sm" plan={plan} q={question} />}</span>
        </div>
        {question && <p className="text-body text-muted pb-2">You asked: <q className="text-secondary">{question}</q></p>}
        <h1 id="report-title" className="font-display text-[clamp(2.1rem,6vw,3.6rem)] leading-[0.98] tracking-[0.02em] text-primary text-balance max-w-[30ch]">{r.headline}</h1>
        <p className="mt-4 text-[1.075rem] leading-relaxed text-secondary max-w-[68ch]">{r.dek}</p>
        {r.assumptions?.length > 0 && (
          <div className="mt-5 rounded-xl border border-border bg-board/60 px-4 py-3 max-w-[78ch]">
            <div className="text-caption font-semibold uppercase tracking-[0.08em] text-muted pb-1">How we read the question</div>
            <ul className="space-y-1 text-body text-secondary list-disc pl-4 marker:text-faint">{r.assumptions.map(a => <li key={a}>{a}</li>)}</ul>
          </div>
        )}
        {r.controls?.length > 0 && <Controls controls={r.controls} onControl={onControl} />}
      </header>
      <div className="divide-y divide-border">
        {r.blocks.map((b, i) => <Block key={`${b.kind}${i}`} b={b} onAsk={onAsk} go={go} create={figN.has(i) && (plan || question) ? { plan, q: question, focus: figN.get(i) } : null} />)}
      </div>
      <footer className="pt-8 mt-2 border-t border-border grid gap-8 lg:grid-cols-2">
        {r.confidence && <section><h2 className="text-title-lg font-semibold text-primary pb-2">How confident is this?</h2><p className="text-body-lg text-secondary">{r.confidence.text}</p></section>}
        <section>
          <h2 className="text-title-lg font-semibold text-primary pb-2">How this was worked out</h2>
          <ul className="space-y-2 text-body text-secondary list-disc pl-4 marker:text-faint">{r.method.map(m => <li key={m}>{m}</li>)}</ul>
        </section>
        <section>
          <h2 className="text-title-lg font-semibold text-primary pb-2">Limits of the data</h2>
          <ul className="space-y-2 text-body text-secondary list-disc pl-4 marker:text-faint">{r.limits.map(m => <li key={m}>{m}</li>)}</ul>
        </section>
        {r.links?.length > 0 && <section>
          <h2 className="text-title-lg font-semibold text-primary pb-2">Explore further</h2>
          <ul className="space-y-1.5">{r.links.map(l => <li key={l.to}><Link to={l.to} className={`text-body-lg font-semibold text-brand-bright hover:text-primary rounded ${FOCUS}`}>{l.label} →</Link></li>)}</ul>
        </section>}
      </footer>
      {r.related?.length > 0 && <section className="pt-10" aria-labelledby="related">
        <h2 id="related" className="text-title-lg font-semibold text-primary pb-3">Ask next</h2>
        <div className="flex flex-wrap gap-2">{r.related.map(q => <button key={q} type="button" onClick={() => onAsk(q)} className={`text-left min-h-btn px-4 py-2 rounded-xl border border-border-strong bg-surface hover:border-brand-bright hover:bg-brand-tint text-body text-secondary hover:text-primary transition-colors ${FOCUS}`}>{q}</button>)}</div>
      </section>}
      {r.source && <p className="pt-8 text-caption text-muted">{r.source}</p>}
    </article>
  )
}

function Controls({ controls, onControl }) {
  return (
    <div className="mt-5 flex flex-wrap items-end gap-3" role="group" aria-label="Adjust the analysis">
      <span className="w-full text-caption font-semibold uppercase tracking-[0.08em] text-muted">Adjust and regenerate</span>
      {controls.map(c => (
        <label key={c.key} className="text-caption text-muted">
          <span className="block pb-1">{c.label}</span>
          <select value={c.value ?? ''} onChange={e => onControl(c.key, e.target.value)}
            className={`h-btn rounded-lg border border-border-strong bg-board px-3 pr-8 text-body text-primary ${FOCUS}`}>
            {c.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
      ))}
    </div>
  )
}

function Block({ b, onAsk, go, create }) {
  switch (b.kind) {
    case 'stats': return (
      <section className="py-7"><dl className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-6">
        {b.items.map(s => <div key={s.label} className="min-w-0 border-l-2 border-brand/50 pl-4">
          <dt className="text-caption font-semibold uppercase tracking-[0.08em] text-muted">{s.label}</dt>
          <dd className="mt-1 font-display text-[clamp(1.6rem,4vw,2.3rem)] leading-none tracking-[0.02em] text-primary tabular-nums truncate" title={String(s.value)}>{s.value}</dd>
          {s.note && <dd className="mt-1 text-caption text-muted">{s.note}</dd>}
        </div>)}
      </dl></section>
    )
    case 'findings': return b.items.length ? (
      <section className="py-7" aria-label={b.title}>
        <h2 className="text-title-lg font-semibold text-primary pb-3">{b.title}</h2>
        <ol className="space-y-3 max-w-[78ch]">{b.items.map((t, i) => <li key={t} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-2 text-body-lg text-secondary"><span className="font-display text-display-sm text-brand-bright tabular-nums leading-[1.1]">{i + 1}</span><span>{t}</span></li>)}</ol>
      </section>) : null
    case 'figure': return <section className="py-8"><Figure eyebrow={b.eyebrow} title={b.title} subtitle={b.subtitle} explain={b.explain} legend={b.legend} source="Scout Lab · TheStatsAPI data" actions={create && <CreateContent size="sm" label="Make a video of this" {...create} />}>{chart(b.chart, onAsk, go)}</Figure></section>
    case 'table': return <section className="py-8"><ReportTable b={b} /></section>
    case 'contrast': return (b.alike.length || b.different.length) ? (
      <section className="py-8 grid gap-8 md:grid-cols-2">
        {[['What they share', b.alike], ['Where they differ', b.different]].map(([t, items]) => <div key={t}>
          <h2 className="text-title-lg font-semibold text-primary pb-3">{t}</h2>
          {items.length ? <table className="w-full text-body"><thead><tr className="text-caption text-muted"><th className="text-left font-semibold pb-2"><span className="sr-only">Stat</span></th><th className="text-right font-semibold pb-2"><span className="inline-flex items-center gap-1.5"><i className="w-2 h-2 rounded-full" style={{ background: SUBJECT }} />{b.names[0].split(' ').at(-1)}</span></th><th className="text-right font-semibold pb-2 pl-3"><span className="inline-flex items-center gap-1.5"><i className="w-2 h-2 rounded-full" style={{ background: MATCH }} />{b.names[1].split(' ').at(-1)}</span></th></tr></thead>
            <tbody>{items.map(x => <tr key={x.text} className="border-t border-border"><td className="py-2 text-secondary">{x.text}</td><td className="py-2 text-right text-primary tabular-nums">{x.a}</td><td className="py-2 pl-3 text-right text-primary tabular-nums">{x.b}</td></tr>)}</tbody></table>
            : <p className="text-body text-muted">Nothing distinctive enough to report.</p>}
        </div>)}
      </section>) : null
    case 'text': return <section className="py-7 max-w-[72ch]"><h2 className="text-title-lg font-semibold text-primary pb-2">{b.title}</h2>{b.paragraphs.map(p => <p key={p} className="text-body-lg text-secondary pb-2">{p}</p>)}</section>
    default: return null
  }
}

function ReportTable({ b }) {
  return (
    <div>
      {b.title && <h2 className="text-title-lg font-semibold text-primary">{b.title}</h2>}
      {b.subtitle && <p className="text-body text-secondary pt-1">{b.subtitle}</p>}
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-body text-secondary min-w-[30rem]">
          <thead><tr className="text-caption text-muted border-b border-border">{b.columns.map(c => <th key={c.key} scope="col" className={`py-2 px-2 font-semibold ${c.align === 'right' ? 'text-right' : 'text-left'}`}>{c.label}</th>)}</tr></thead>
          <tbody>{b.rows.map(row => (
            <tr key={row.id} className="border-b border-border hover:bg-surface/60">
              {b.columns.map(c => {
                const v = row[c.key]
                const inner = c.bar ? <span className="flex items-center gap-2"><span className="relative w-24 h-1.5 rounded-full bg-inert overflow-hidden" aria-hidden="true"><span className="absolute inset-y-0 left-0 rounded-full bg-brand-bright" style={{ width: `${Math.max(0, Math.min(100, (v / c.bar) * 100))}%` }} /></span><b className="text-primary tabular-nums">{fmtOf(c.fmt)(v)}</b></span>
                  : c.link && row[c.link] ? <Link to={row[c.link]} className={`font-semibold text-primary hover:text-brand-bright rounded ${FOCUS}`}>{v}</Link> : v
                return <td key={c.key} className={`py-2.5 px-2 align-top ${c.align === 'right' ? 'text-right tabular-nums' : ''} ${c.muted ? 'text-muted text-caption max-w-[22rem]' : ''}`}>{inner}{c.subKey && row[c.subKey] && <span className="block text-caption text-muted">{row[c.subKey]}</span>}</td>
              })}
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  )
}


function chart(c, onAsk, go) {
  switch (c.type) {
    case 'embedding': return <EmbeddingMap population={c.population} weights={c.weights} refId={c.refId} neighbours={c.neighbours} metrics={c.metrics} onSelect={p => onAsk(`Who was ${p.name}’s closest statistical match in ${p.sub.split(' · ')[1]?.slice(0, 7) ?? ''}?`)} />
    case 'parallel': return <ParallelCoords axes={c.axes} players={c.players} />
    case 'distRows': return <DistributionRows rows={c.rows.map(r => ({ ...r, format: fmtOf(r.fmt) }))} names={c.names} />
    case 'beeswarm': return <Beeswarm points={c.points} highlight={new Map(c.highlight)} format={fmtOf(c.fmt)} axisLabel={c.axisLabel} />
    case 'ranked': return <RankedBars items={c.items} format={fmtOf(c.fmt)} reference={c.reference} referenceLabel={c.referenceLabel} max={c.max} unit={c.unit} numbered={c.numbered !== false} onSelect={it => it.href && go(it.href)} />
    case 'dumbbell': return <Dumbbell rows={c.rows} names={c.names} domain={c.domain} format={fmtOf(c.fmt)} axisLabel={c.axisLabel} />
    case 'trajectory': return <Trajectory series={c.series} xLabels={c.xLabels} yFormat={fmtOf(c.yFmt)} yLabel={c.yLabel} annotations={c.annotations} band={c.band} zeroLine={c.zeroLine} />
    case 'multiples': {
      // One shared scale, so panels can be compared at a glance.
      const all = c.items.flatMap(it => it.series.flatMap(s => s.points.map(p => p.y))).filter(v => v != null).concat(c.zeroLine ?? [])
      const lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo) * 0.08 || 0.5
      return (
      <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
        {c.items.map(it => <div key={it.key} className="min-w-0"><div className="text-title font-semibold text-primary pb-1">{it.title}</div>
          <Trajectory series={it.series} xLabels={c.xLabels} yFormat={fmtOf(c.yFmt)} annotations={[]} zeroLine={c.zeroLine} height={170} yDomain={[lo - pad, hi + pad]} /></div>)}
      </div>
    ) }
    case 'fingerprint': return <div className="max-w-[26rem] mx-auto"><Fingerprint dims={c.dims} a={c.a} b={c.b || undefined} names={c.names} /></div>
    case 'scatter': { const mk = new Set(c.marked || []); return <Scatter points={c.points} xLabel={c.xLabel} yLabel={c.yLabel} fx={fmtOf(c.fx || 'n2')} fy={fmtOf(c.fy || 'n2')} named={c.named} marked={c.marked ? new Set(c.marked) : undefined} colorOf={p => LEAGUE_COLOR[p.group] || (mk.has(p.id) ? MATCH : '#8c89a3')} diagonal={c.diagonal} refY={c.refY} trend={c.trend} means={!c.diagonal} /> }
    case 'stylemap': return <StyleMap points={c.points} axes={c.axes} colorOf={p => LEAGUE_COLOR[p.league]} selected={c.selected} links={c.links} marked={c.marked ? new Set(c.marked) : undefined} labels={c.labels} label="Every team-season on the two main style axes" />
    case 'shotmap': return <div className="max-w-[34rem] mx-auto"><ShotMap shots={c.shots} name={c.name} dense={c.dense} /></div>
    default: return null
  }
}
