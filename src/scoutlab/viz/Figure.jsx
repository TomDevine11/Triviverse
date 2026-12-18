import { useEffect, useId, useRef, useState } from 'react'
import { FOCUS } from '../kit'
import { LAYOUTS, exportChart } from './exporter'

// The frame every analytical chart sits in: eyebrow, title and subtitle above; legend; the
// chart; then a "How to read this" panel (what is measured, against whom, in what units,
// and what it can't tell you), a source line and the export menu. One component so every
// chart in Scout Lab, and every chart in a report, reads the same way.

export function Legend({ items, className = '' }) {
  if (!items?.length) return null
  return (
    <ul className={`flex flex-wrap gap-x-4 gap-y-1.5 text-caption text-secondary ${className}`} aria-label="Legend">
      {items.map(it => (
        <li key={it.label} className="flex items-center gap-1.5">
          <LegendSwatch {...it} />
          <span>{it.label}</span>
        </li>
      ))}
    </ul>
  )
}

function LegendSwatch({ color, kind = 'dot', dashed }) {
  if (kind === 'line') return <svg width="18" height="8" aria-hidden="true"><line x1="1" x2="17" y1="4" y2="4" stroke={color} strokeWidth="2" strokeDasharray={dashed ? '4 3' : undefined} strokeLinecap="round" /></svg>
  if (kind === 'ring') return <svg width="12" height="12" aria-hidden="true"><circle cx="6" cy="6" r="4.5" fill="none" stroke={color} strokeWidth="2" /></svg>
  if (kind === 'band') return <i className="w-4 h-2.5 rounded-sm" style={{ background: color, opacity: 0.45 }} aria-hidden="true" />
  return <i className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: color }} aria-hidden="true" />
}

/** A floating tooltip anchored at (x, y) in the chart box's pixels. Flips to stay inside. */
export function Tooltip({ x, y, width, children, className = '' }) {
  if (x == null) return null
  const left = Math.min(Math.max(x, 8), width - 8)
  const flip = left > width * 0.62
  return (
    <div role="tooltip" className={`lab-pop pointer-events-none absolute z-dropdown rounded-lg border border-border-strong bg-surface/95 backdrop-blur-sm px-3 py-2 shadow-float text-caption text-secondary max-w-[17rem] ${className}`}
      style={{ left, top: y, transform: `translate(${flip ? 'calc(-100% - 12px)' : '12px'}, -50%)` }}>
      {children}
    </div>
  )
}

export function TipRow({ label, value, strong }) {
  return <div className="flex justify-between gap-4 tabular-nums"><span className="text-muted">{label}</span><span className={strong ? 'text-primary font-semibold' : 'text-secondary'}>{value}</span></div>
}

export function EmptyState({ children = 'Nothing to show for these settings.', height = 220 }) {
  return <div className="grid place-items-center rounded-xl border border-dashed border-border-strong text-center text-body text-muted px-6" style={{ minHeight: height }}>{children}</div>
}

export function ChartLoading({ height = 260, label = 'Drawing the chart…' }) {
  return (
    <div className="relative overflow-hidden rounded-xl bg-board" style={{ height }} role="status">
      <div className="absolute inset-0 lab-shimmer" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </div>
  )
}

/**
 * explain: { measure, population, units, reading, limits } — any subset, plain sentences.
 * exportable: true finds the chart's SVG (the first svg marked data-chart inside).
 */
export function Figure({ eyebrow, title, subtitle, legend, explain, source, exportable = true, exportTitle, actions, children, className = '', id }) {
  const body = useRef(null)
  const headingId = useId()
  return (
    <figure id={id} className={`lab-figure min-w-0 ${className}`} aria-labelledby={title ? headingId : undefined}>
      {(title || eyebrow) && (
        <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 pb-3">
          <div className="min-w-0 max-w-[62ch]">
            {eyebrow && <div className="text-[0.68rem] font-black tracking-[0.14em] uppercase text-brand-bright pb-1">{eyebrow}</div>}
            {title && <h3 id={headingId} className="text-title-lg font-semibold text-primary text-balance">{title}</h3>}
            {subtitle && <p className="mt-1 text-body text-secondary">{subtitle}</p>}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {actions}
            {exportable && <ExportMenu target={body} title={exportTitle || title} subtitle={subtitle} source={source} />}
          </div>
        </header>
      )}
      {legend && <Legend items={legend} className="pb-3" />}
      <div ref={body} className="relative min-w-0">{children}</div>
      {(explain || source) && <FigureNotes explain={explain} source={source} />}
    </figure>
  )
}

const NOTE_LABELS = [['measure', 'What it shows'], ['population', 'Compared with'], ['units', 'Units'], ['reading', 'How to read it'], ['limits', 'What it can’t tell you']]

function FigureNotes({ explain, source }) {
  const [open, setOpen] = useState(false)
  const rows = explain ? NOTE_LABELS.filter(([k]) => explain[k]) : []
  return (
    <figcaption className="pt-3 text-caption text-muted">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {rows.length > 0 && <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
          className={`inline-flex items-center gap-1.5 h-btn-sm -ml-1 px-1 rounded-md font-semibold text-brand-bright hover:text-primary transition-colors ${FOCUS}`}>
          <span aria-hidden="true" className={`inline-block transition-transform duration-fast ${open ? 'rotate-90' : ''}`}>›</span>How to read this
        </button>}
        {source && <span>{source}</span>}
      </div>
      {open && <dl className="lab-pop mt-2 grid gap-x-6 gap-y-2 sm:grid-cols-[9rem_minmax(0,1fr)] rounded-xl border border-border bg-board/60 p-4 text-body text-secondary max-w-[75ch]">
        {rows.map(([k, label]) => <div key={k} className="contents"><dt className="text-caption font-semibold uppercase tracking-[0.08em] text-muted pt-0.5">{label}</dt><dd>{explain[k]}</dd></div>)}
      </dl>}
    </figcaption>
  )
}

function ExportMenu({ target, title, subtitle, source }) {
  const [open, setOpen] = useState(false), [layout, setLayout] = useState('landscape'), [brand, setBrand] = useState(true), [busy, setBusy] = useState(false)
  const [heading, setHeading] = useState(title || ''), [sub, setSub] = useState(subtitle || '')
  const box = useRef(null), id = useId()
  useEffect(() => {
    if (!open) return
    const close = e => { if (e.type === 'keydown' ? e.key === 'Escape' : !box.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('pointerdown', close); document.addEventListener('keydown', close)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close) }
  }, [open])
  const go = async format => {
    const svg = target.current?.querySelector('svg[data-chart]')
    if (!svg) return
    setBusy(true)
    try { await exportChart(svg, { format, layout, brand, title: heading, subtitle: sub, source: typeof source === 'string' ? source : 'Data: TheStatsAPI, Transfermarkt' }) } finally { setBusy(false) }
  }
  const field = `w-full h-btn-sm rounded-md border border-border-strong bg-board px-2 text-caption text-primary ${FOCUS}`
  return (
    <div ref={box} className="relative" data-export="skip">
      <button type="button" onClick={() => { if (!open) { setHeading(title || ''); setSub(typeof subtitle === 'string' ? subtitle : '') } setOpen(o => !o) }} aria-expanded={open} aria-controls={open ? id : undefined} aria-label={`Export chart${title ? `: ${title}` : ''}`}
        className={`inline-flex items-center gap-1.5 h-btn-sm px-2.5 rounded-md border border-border text-caption font-semibold text-muted hover:text-primary hover:border-brand-bright transition-colors ${FOCUS}`}>
        <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M8 2v8M4.5 6.5 8 10l3.5-3.5M2.5 13.5h11" /></svg>Export
      </button>
      {open && (
        <div id={id} role="dialog" aria-label="Export chart" className="lab-pop absolute right-0 top-full mt-2 z-dropdown w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-border-strong bg-surface p-4 shadow-float space-y-3">
          <label className="block text-caption text-muted">Title<input className={`${field} mt-1`} value={heading} onChange={e => setHeading(e.target.value)} /></label>
          <label className="block text-caption text-muted">Subtitle<input className={`${field} mt-1`} value={sub} onChange={e => setSub(e.target.value)} /></label>
          <div role="group" aria-label="Layout" className="grid grid-cols-3 gap-1">
            {Object.entries(LAYOUTS).map(([k, l]) => (
              <button key={k} type="button" aria-pressed={layout === k} onClick={() => setLayout(k)}
                className={`h-btn-sm rounded-md text-caption font-semibold transition-colors ${layout === k ? 'bg-brand-tint text-primary' : 'text-muted hover:text-primary border border-border'} ${FOCUS}`}>{l.label.split(' ')[0]}</button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-caption text-secondary cursor-pointer"><input type="checkbox" checked={brand} onChange={e => setBrand(e.target.checked)} className="w-4 h-4 accent-brand" />Scout Lab branding</label>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => go('png')} className={`h-btn-sm rounded-md bg-brand hover:bg-brand-hover text-caption font-bold text-primary disabled:opacity-60 ${FOCUS}`}>PNG (2×)</button>
            <button type="button" disabled={busy} onClick={() => go('svg')} className={`h-btn-sm rounded-md border border-border-strong text-caption font-semibold text-secondary hover:text-primary disabled:opacity-60 ${FOCUS}`}>SVG</button>
          </div>
          <p className="text-[0.7rem] text-muted">{LAYOUTS[layout].w * 2} × {LAYOUTS[layout].h * 2} px PNG. Drawn from the data on this page.</p>
        </div>
      )}
    </div>
  )
}
