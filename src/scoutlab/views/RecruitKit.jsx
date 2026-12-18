import { useState } from 'react'
import { Link } from 'react-router-dom'
import { LEAGUES, POS, num, ordinal, playerPath, searchPlayers } from '../lab'
import { CONF_TEXT, contractText, euro, shortlist, useShortlist } from '../recruit'
import { FOCUS, buttonQuiet } from '../kit'
import { Crest, Explain, Eyebrow } from '../ui'
import { Wait } from './Teams'

// Pieces shared by the Recruitment Lab pages.

export function RecruitWait({ error }) {
  return <Wait error={error} what="the recruitment data" />
}

export function Head({ eyebrow = 'Recruitment Lab', title, children }) {
  return (
    <section className="pt-8 pb-6">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h1 className="mt-2 text-display-lg font-display text-primary text-balance">{title}</h1>
      {children && <div className="mt-3 text-body-lg text-secondary max-w-[68ch] space-y-2">{children}</div>}
    </section>
  )
}

/** "Inside forward · likely", with the runner-up role when it's close. */
export function RoleTag({ data, row, compact }) {
  if (row.role == null) return <span className="text-caption text-muted">Role not measured</span>
  const r = data.roles[row.role], r2 = row.role2 != null ? data.roles[row.role2] : null
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 text-caption">
      <b className="font-semibold text-primary">{compact ? r.short : r.label}</b>
      {r2 && <span className="text-muted">/ {compact ? r2.short : r2.label}</span>}
      {row.conf && <span className={`px-1.5 rounded ${row.conf === 'clear' ? 'bg-brand-tint text-primary' : 'bg-surface text-muted'}`}>{CONF_TEXT[row.conf]}</span>}
    </span>
  )
}

/** Value, contract and identity, each labelled as what it is. */
export function MarketLine({ info, className = '' }) {
  if (!info) return null
  return (
    <span className={`text-caption text-muted tabular-nums ${className}`}>
      <span title="Estimated market value (provider's estimate, 18 Dec 2026), not a transfer fee">Est. value <b className="text-secondary font-semibold">{euro(info.value)}</b></span>
      {' · '}Contract to <b className="text-secondary font-semibold">{contractText(info.contract)}</b>
      {info.ageNow != null && <> · Age <b className="text-secondary font-semibold">{info.ageNow}</b></>}
    </span>
  )
}

export function ShortlistButton({ row, reason, from, className = '' }) {
  const list = useShortlist()
  const on = list.some(x => x.id === row.id)
  return (
    <button type="button" aria-pressed={on} aria-label={`${on ? 'Shortlisted' : 'Shortlist'} ${row.name}`} onClick={() => on ? shortlist.remove(row.id) : shortlist.add(row.id, reason, from)}
      className={`${buttonQuiet} ${on ? '!border-brand-bright !text-primary bg-brand-tint' : ''} ${className}`}>
      {on ? '★ Shortlisted' : '☆ Shortlist'}
    </button>
  )
}

/** A 0-100 component score as a thin bar, or "no data". */
export function Bar({ label, value, help, sub, empty = 'no data' }) {
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2 text-caption">
        <span className="text-muted truncate">{help ? <Explain id={help}>{label}</Explain> : label}</span>
        <b className="tabular-nums text-secondary font-semibold">{value == null ? empty : Math.round(value)}</b>
      </div>
      <div className="mt-1 h-1.5 rounded-full bg-board overflow-hidden" aria-hidden="true">
        {value != null && <div className="h-full rounded-full bg-brand-bright" style={{ width: `${Math.max(2, value)}%` }} />}
      </div>
      {sub && <div className="mt-0.5 text-[0.7rem] text-muted">{sub}</div>}
    </div>
  )
}

/** Pick a footballer, then one of his seasons. */
export function SeasonPicker({ data, value, onPick, label = 'Pick a player', minMinutes = 900, describe }) {
  const [q, setQ] = useState('')
  const hits = q.trim() ? searchPlayers(data.index.people, q, 6) : []
  const seasons = value ? (data.byPlayer.get(value.pid) || []).filter(r => r.min >= Math.min(minMinutes, 600)) : []
  return (
    <div className="space-y-3">
      <div className="relative">
        <label className="sr-only" htmlFor="season-picker">{label}</label>
        <input id="season-picker" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={value ? `Change player (now ${value.name})` : label} autoComplete="off"
          className={`w-full h-btn-lg rounded-xl border border-border-strong bg-board px-4 text-body-lg text-primary placeholder:text-muted ${FOCUS}`} />
        {hits.length > 0 && (
          <ul className="lab-pop absolute z-dropdown inset-x-0 mt-2 rounded-xl border border-border-strong bg-surface p-1.5 shadow-float">
            {hits.map(p => (
              <li key={p.pid}><button type="button" onClick={() => { const list = (data.byPlayer.get(p.pid) || []).filter(r => r.min >= 900); onPick(list.at(-1) || data.byPlayer.get(p.pid).at(-1)); setQ('') }}
                className={`w-full flex items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-brand-tint ${FOCUS}`}>
                <Crest name={p.crest} size={24} />
                <span className="min-w-0"><b className="block truncate text-title text-primary">{p.name}</b><span className="block truncate text-caption text-muted">{p.club} · {POS[p.pos].toLowerCase()} · {p.seasons} season{p.seasons === 1 ? '' : 's'}</span></span>
              </button></li>
            ))}
          </ul>
        )}
      </div>
      {value && seasons.length > 1 && (
        <div role="group" aria-label="Season" className="flex flex-wrap gap-1.5">
          {seasons.map(r => (
            <button key={r.id} type="button" aria-pressed={r.id === value.id} onClick={() => onPick(r)}
              className={`h-btn-sm px-2.5 rounded-md border text-caption font-semibold tabular-nums ${r.id === value.id ? 'border-brand-bright bg-brand-tint text-primary' : 'border-border text-muted hover:text-primary'} ${FOCUS}`}>
              {r.season.slice(2)} {r.league}{describe ? ` · ${describe(r)}` : ''}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** The player-season the tool is working from. */
export function Subject({ data, row, children }) {
  const info = row.info
  return (
    <div className="tv-board rounded-2xl border border-border-strong p-4 flex flex-wrap items-center gap-4">
      <Crest name={row.crest} size={44} />
      <div className="min-w-0 flex-1">
        <Link to={playerPath(row, row.skey)} className={`text-title-lg font-bold text-primary hover:text-brand-bright rounded ${FOCUS}`}>{row.name}</Link>
        <div className="text-caption text-muted">{row.club} · {row.season} {LEAGUES[row.league]} · age {row.age ?? 'n/a'} then · {num(row.min)} min</div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1"><RoleTag data={data} row={row} />
          {row.perf != null && <span className="text-caption text-muted">performance in role <b className="text-secondary tabular-nums">{ordinal(row.perf)}</b> percentile</span>}</div>
        {info?.club && <MarketLine info={info} className="block mt-1" />}
      </div>
      {children}
    </div>
  )
}

