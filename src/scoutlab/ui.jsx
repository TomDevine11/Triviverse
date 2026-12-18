import { useEffect, useId, useRef, useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import BrandMark from '../components/BrandMark'
import SiteCrest from '../components/Crest'
import { LEARN } from './learn'
import { LEAGUES, POS, num, playerPath, searchPlayers } from './lab'
import { FOCUS } from './kit'

/** Club badges on a pale disc: several (Tottenham, Newcastle) are too dark for the night canvas. */
// TheStatsAPI club names that differ from Transfermarkt's, which the crest lookup uses.
const CREST_ALIAS = {
  Wolverhampton: 'Wolverhampton Wanderers', Osasuna: 'CA Osasuna', 'FC Bayern München': 'Bayern Munich', 'Olympique Lyonnais': 'Olympique Lyon',
  '1. FC Union Berlin': '1.FC Union Berlin', 'TSG Hoffenheim': 'TSG 1899 Hoffenheim', 'RC Strasbourg': 'RC Strasbourg Alsace', '1. FSV Mainz 05': '1.FSV Mainz 05',
  "Borussia M'gladbach": 'Borussia Mönchengladbach', Angers: 'Angers SCO', '1. FC Köln': '1.FC Köln', Mallorca: 'RCD Mallorca', 'VfL Bochum 1848': 'VfL Bochum',
  Auxerre: 'AJ Auxerre', Spezia: 'Spezia Calcio', '1. FC Heidenheim': '1.FC Heidenheim 1846', Bordeaux: 'Girondins Bordeaux',
  'Deportivo La Coruña': 'Deportivo A Coruña', 'SV 07 Elversberg': 'SV Elversberg',
}

export function Crest({ name, size = 28, className = '' }) {
  return <span className={`grid place-items-center shrink-0 rounded-full bg-primary ${className}`} style={{ width: size, height: size }}><SiteCrest name={CREST_ALIAS[name] || name} size={Math.round(size * 0.72)} /></span>
}

const NAV = [['/scout-lab', 'Discover', true], ['/scout-lab/similar', 'Similar players'], ['/scout-lab/types', 'Player types'], ['/scout-lab/explore', 'Stat explorer']]

export function LabChrome({ index }) {
  const navigate = useNavigate()
  const tab = ({ isActive }) => `relative px-3 h-btn inline-flex items-center rounded-lg text-title font-semibold whitespace-nowrap transition-colors duration-fast ${FOCUS} ${isActive ? 'text-primary after:absolute after:inset-x-3 after:-bottom-px after:h-0.5 after:rounded-full after:bg-brand-bright' : 'text-muted hover:text-primary'}`
  return (
    <header className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3 border-b border-border">
      <div className="flex items-center gap-2 text-[0.7rem] font-black tracking-[0.12em]">
        <Link to="/" className={`flex items-center gap-2 hover:opacity-80 transition-opacity rounded ${FOCUS}`}>
          <BrandMark className="w-3.5 h-3.5 text-brand-bright" />
          <span className="text-primary">TRIVIVERSE</span>
        </Link>
        <Link to="/scout-lab" className={`text-brand-bright rounded ${FOCUS}`}>SCOUT LAB</Link>
      </div>
      <nav aria-label="Scout Lab" className="order-3 lg:order-none w-full lg:w-auto flex items-center gap-1 -mx-3 lg:mx-0 overflow-x-auto">
        {NAV.map(([to, label, end]) => <NavLink key={to} end={end} to={to} className={tab}>{label}</NavLink>)}
      </nav>
      <div className="ml-auto w-full sm:w-64">
        {index ? <PlayerSearch players={index.people} placeholder="Find a player" compact onPick={p => navigate(playerPath(p))} />
          : <div className="h-btn rounded-lg border border-border bg-board" aria-hidden="true" />}
      </div>
    </header>
  )
}

/** A term with its explanation one tap away. Children are the visible label. */
export function Explain({ id, children, align = 'left' }) {
  const entry = LEARN[id]
  const [open, setOpen] = useState(false)
  const box = useRef(null), panel = useRef(null)
  const panelId = useId()
  useEffect(() => {
    if (!open) return
    const close = e => { if (e.type === 'keydown' ? e.key === 'Escape' : !box.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('pointerdown', close); document.addEventListener('keydown', close)
    // Keep the popover on screen, wherever its term sits.
    const r = panel.current.getBoundingClientRect()
    const shift = r.right > window.innerWidth - 12 ? window.innerWidth - 12 - r.right : r.left < 12 ? 12 - r.left : 0
    if (shift) panel.current.style.marginLeft = `${shift}px`
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close) }
  }, [open])
  return (
    <span ref={box} className="relative inline-flex items-center gap-1.5">
      {children}
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-controls={open ? panelId : undefined}
        aria-label={`Explain: ${entry.title}`}
        className={`relative w-[1.15rem] h-[1.15rem] shrink-0 rounded-full border text-[0.65rem] font-bold leading-none transition-colors duration-fast before:absolute before:-inset-2.5 before:content-[''] ${open ? 'bg-brand border-brand text-primary' : 'border-inert text-muted hover:border-brand-bright hover:text-primary'} ${FOCUS}`}>?</button>
      {open && (
        <span ref={panel} id={panelId} role="note"
          className={`lab-pop absolute z-dropdown top-full mt-2 ${align === 'right' ? 'right-0' : 'left-0'} w-72 max-w-[calc(100vw-1.5rem)] rounded-xl border border-border-strong bg-surface p-4 text-left shadow-float normal-case tracking-normal whitespace-normal`}>
          <b className="block text-title font-bold text-primary mb-1">{entry.title}</b>
          <span className="block text-body font-normal text-secondary">{entry.short}</span>
          {entry.maths && <span className="block mt-2.5 pt-2.5 border-t border-border text-caption font-normal text-muted">{entry.maths}</span>}
        </span>
      )}
    </span>
  )
}

export function Segmented({ label, options, value, onChange }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-lg border border-border bg-board p-0.5">
      {options.map(o => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
          className={`flex-1 min-w-0 h-btn px-2.5 rounded-md text-title font-semibold whitespace-nowrap transition-colors duration-fast ${value === o.value ? 'bg-brand-tint text-primary' : 'text-muted hover:text-primary'} ${FOCUS}`}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Slider({ label, value, min, max, step, onChange, display, help }) {
  const id = useId()
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="text-title font-medium text-secondary">{label}</label>
        <span className="flex items-center gap-2 text-caption text-muted tabular-nums">{display}{help}</span>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))}
        aria-valuetext={typeof display === 'string' ? display : undefined}
        style={{ '--fill': `${((value - min) / (max - min)) * 100}%` }} className="lab-range" />
    </div>
  )
}

/** Search footballers (one row each) or player-seasons (one row per season). */
export function PlayerSearch({ players, onPick, placeholder = 'Search for a player', autoFocus, compact, seasons }) {
  const [q, setQ] = useState(''), [active, setActive] = useState(0), [open, setOpen] = useState(false)
  const id = useId()
  const hits = searchPlayers(players, q, seasons ? 10 : 8)
  const pick = p => { onPick(p); setQ(''); setOpen(false) }
  const show = open && q.trim() !== ''
  return (
    <div className="relative" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
      <input type="text" role="combobox" aria-expanded={show} aria-controls={`${id}-list`} aria-autocomplete="list" autoFocus={autoFocus}
        aria-activedescendant={show && hits[active] ? `${id}-${active}` : undefined} aria-label="Search for a player"
        placeholder={placeholder} value={q} autoComplete="off" spellCheck="false"
        onFocus={() => setOpen(true)} onChange={e => { setQ(e.target.value); setActive(0); setOpen(true) }}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => Math.min(a + 1, hits.length - 1)) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(a - 1, 0)) }
          if (e.key === 'Enter' && hits[active]) { e.preventDefault(); pick(hits[active]) }
          if (e.key === 'Escape') setOpen(false)
        }}
        className={`w-full ${compact ? 'h-btn rounded-lg text-body-lg' : 'h-btn-lg rounded-xl text-body-lg'} border border-border-strong bg-board px-4 text-primary placeholder:text-muted ${FOCUS}`} />
      {show && (
        <ul id={`${id}-list`} role="listbox" className="lab-pop absolute z-dropdown inset-x-0 mt-2 max-h-96 overflow-auto rounded-xl border border-border-strong bg-surface p-1.5 shadow-float min-w-[18rem]">
          {hits.map((p, i) => (
            <li key={p.id} id={`${id}-${i}`} role="option" aria-selected={i === active} onPointerDown={e => e.preventDefault()} onClick={() => pick(p)} onPointerEnter={() => setActive(i)}
              className={`flex items-center gap-3 rounded-lg px-2.5 py-2 cursor-pointer ${i === active ? 'bg-brand-tint' : ''}`}>
              <Crest name={p.crest} size={24} />
              <span className="min-w-0 flex-1"><b className="block truncate text-title text-primary">{p.name}</b>
                <span className="block truncate text-caption text-muted">{seasons ? `${p.season} · ${p.club} · ${num(p.min)} min` : `${p.club} · ${POS[p.pos].toLowerCase()} · ${p.seasons} season${p.seasons === 1 ? '' : 's'}`}</span></span>
            </li>
          ))}
          {!hits.length && <li role="option" aria-selected="false" className="px-3 py-3 text-body text-muted">No outfield player matches “{q}”. We cover the Premier League from 2014/15 and La Liga, Serie A, the Bundesliga and Ligue 1 from 2020/21, for players with 600+ league minutes in a season.</li>}
        </ul>
      )}
    </div>
  )
}

export const Meta = ({ p, className = '' }) => (
  <span className={`text-caption text-muted ${className}`}>{p.club} · {p.season} {LEAGUES[p.league] ? shortLeague(p.league) : ''} · {POS[p.pos]}{p.age ? ` · ${p.age}` : ''} · {num(p.min)} min</span>
)
const shortLeague = l => ({ PL: 'PL', LL: 'La Liga', SA: 'Serie A', BL: 'Bundesliga', L1: 'Ligue 1' })[l]

/** Small uppercase label above a section. */
export const Eyebrow = ({ children, className = '' }) => <div className={`text-[0.7rem] font-black tracking-[0.13em] uppercase text-brand-bright ${className}`}>{children}</div>

/** A league-season chip, e.g. "2024/25 · PL". */
export const SeasonTag = ({ p, className = '' }) => <span className={`inline-flex items-center h-6 px-2 rounded-md bg-surface border border-border text-caption font-semibold text-secondary tabular-nums whitespace-nowrap ${className}`}>{p.season} · {shortLeague(p.league)}</span>

export function Fold({ title, children, open }) {
  return (
    <details open={open} className="lab-fold group border-t border-border">
      <summary className={`flex items-center justify-between gap-4 py-4 cursor-pointer text-title-lg font-semibold text-primary rounded ${FOCUS}`}>
        {title}<span aria-hidden="true" className="text-muted transition-transform duration-base group-open:rotate-45 text-display-sm leading-none">+</span>
      </summary>
      <div className="pb-6 text-body-lg text-secondary max-w-[65ch] space-y-3">{children}</div>
    </details>
  )
}
