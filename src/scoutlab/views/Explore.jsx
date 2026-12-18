import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { LEAGUES, POS, archSeasons, fmt, loadArch, playerPath, surname } from '../lab'
import { FOCUS } from '../kit'
import { GROUPS } from '../palette'
import { Crest, Eyebrow, Explain, PlayerSearch } from '../ui'
import Scatter from '../charts/Scatter'

const SEASON_KEYS = [...archSeasons].sort((a, b) => b.localeCompare(a))
const DEFAULT_SEASON = SEASON_KEYS.find(k => k.startsWith('2025-26-PL')) || SEASON_KEYS[0]
const PRESETS = [
  ['Dribblers who create', 'dribbles', 'key_passes'], ['Volume v safety', 'passes', 'pass_pct'], ['Shooting range', 'shot_dist', 'shots'],
  ['Ball-winners', 'tackles', 'interceptions'], ['Aerial defenders', 'aerials', 'clearances'], ['Crossers', 'crosses', 'big_chances'],
]
const POS_COLOR = { DEF: GROUPS[0].color, MID: GROUPS[2].color, FWD: GROUPS[1].color }

export default function Explore({ data }) {
  const [sp, setSp] = useSearchParams()
  const keys = data.metrics.map(m => m.key)
  const skey = SEASON_KEYS.includes(sp.get('season')) ? sp.get('season') : DEFAULT_SEASON
  const xk = keys.includes(sp.get('x')) ? sp.get('x') : 'dribbles', yk = keys.includes(sp.get('y')) ? sp.get('y') : 'key_passes'
  const pos = ['DEF', 'MID', 'FWD'].includes(sp.get('pos')) ? sp.get('pos') : 'ALL'
  const [arch, setArch] = useState(null)
  useEffect(() => { let live = true; loadArch(skey).then(a => live && setArch(a)); return () => { live = false } }, [skey])
  const set = patch => setSp(prev => { const n = new URLSearchParams(prev); for (const [k, v] of Object.entries(patch)) v == null ? n.delete(k) : n.set(k, v); return n }, { replace: true, preventScrollReset: true })
  const xi = keys.indexOf(xk), yi = keys.indexOf(yk), mx = data.metrics[xi], my = data.metrics[yi]

  const pts = useMemo(() => {
    if (!arch || arch.key !== skey) return []
    const pop = arch.populations.ALL
    return pop.ids.map((id, n) => {
      const p = data.byId.get(id)
      return { id, x: pop.v[n][xi], y: pop.v[n][yi], name: p.name, short: surname(p.name), sub: `${p.club} · ${POS[p.pos]} · ${p.min.toLocaleString('en-GB')} min`, pos: p.pos, p }
    }).filter(p => p.x != null && p.y != null && (pos === 'ALL' || p.pos === pos))
  }, [arch, skey, data, xi, yi, pos])
  const marked = useMemo(() => new Set(sp.get('player') && pts.some(p => p.id === sp.get('player')) ? [sp.get('player')] : []), [sp, pts])
  const stats = useMemo(() => summarise(pts), [pts])
  const named = useMemo(() => new Set(stats ? [...stats.both.slice(0, 3), ...stats.above].map(p => p.id) : []), [stats])

  return (
    <>
      <section className="pt-6 pb-4">
        <Eyebrow>Stat explorer</Eyebrow>
        <h1 className="mt-2 text-display-lg font-display text-primary text-balance">Plot any stat against any other</h1>
        <p className="mt-2 text-body-lg text-secondary max-w-[62ch]">Every regular (900+ minutes) in one league-season. Find who breaks the pattern, then open them up.</p>
      </section>
      <div role="group" aria-label="Ready-made questions" className="flex flex-wrap gap-1.5 pb-4">
        {PRESETS.map(([l, x, y]) => <button key={l} type="button" aria-pressed={x === xk && y === yk} onClick={() => set({ x, y })}
          className={`h-btn px-3 rounded-full border text-title font-semibold transition-colors duration-fast ${x === xk && y === yk ? 'border-brand-bright bg-brand-tint text-primary' : 'border-border text-secondary hover:text-primary'} ${FOCUS}`}>{l}</button>)}
      </div>
      <div className="grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <aside aria-label="Chart settings" className="space-y-4 min-w-0">
          <Select label="Across (x)" value={xk} onChange={v => set({ x: v })} options={data.metrics.map(m => [m.key, m.label])} />
          <Select label="Up (y)" value={yk} onChange={v => set({ y: v })} options={data.metrics.map(m => [m.key, m.label])} />
          <Select label="League" value={skey.slice(8)} onChange={v => set({ season: SEASON_KEYS.find(k => k.endsWith(v) && k.startsWith(skey.slice(0, 7))) || SEASON_KEYS.find(k => k.endsWith(v)), player: null })}
            options={Object.entries(LEAGUES)} />
          <Select label="Season" value={skey} onChange={v => set({ season: v, player: null })} options={SEASON_KEYS.filter(k => k.endsWith(skey.slice(8))).map(k => [k, k.slice(0, 7).replace('-', '/')])} />
          <Select label="Positions" value={pos} onChange={v => set({ pos: v === 'ALL' ? null : v })} options={[['ALL', 'Everyone'], ['DEF', 'Defenders'], ['MID', 'Midfielders'], ['FWD', 'Forwards']]} />
          <div><div className="pb-1.5 text-caption font-semibold text-secondary">Highlight a player</div>
            <PlayerSearch players={pts.map(p => ({ ...p.p, total: p.p.min }))} seasons compact placeholder="Search this chart" onPick={p => set({ player: p.id })} /></div>
        </aside>
        <section aria-label="Chart" className="min-w-0">
          <div className="tv-board rounded-2xl border border-border-strong p-3 sm:p-4">
            {pts.length > 2 ? <Scatter points={pts} xLabel={mx.label} yLabel={my.label} fx={v => fmtAxis(v, mx)} fy={v => fmtAxis(v, my)} marked={marked} named={named}
              colorOf={p => POS_COLOR[p.pos]} trend onSelect={p => set({ player: p.id })} label={`${my.label} against ${mx.label}, ${pts.length} players`} />
              : <div className="aspect-[4/3] grid place-items-center text-body text-muted" role="status">{arch ? 'Not enough players with both stats.' : 'Loading…'}</div>}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 px-1">
              <p className="flex gap-4 text-caption text-secondary">{Object.entries(POS_COLOR).map(([k, c]) => <span key={k} className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-full" style={{ background: c }} />{POS[k]}s</span>)}</p>
              <p className="text-caption text-muted">Dashed lines: averages. Solid line: the overall trend, with its correlation (r). {mx.unit === '%' || my.unit === '%' ? 'Rates need a minimum number of attempts; players below it are left off.' : 'Per 90 minutes.'}</p>
            </div>
          </div>
          {stats && <Insight stats={stats} mx={mx} my={my} sp={sp} skey={skey} />}
        </section>
      </div>
    </>
  )
}

const fmtAxis = (v, m) => m.unit === '%' ? `${Math.round(v)}%` : v.toFixed(m.dp > 1 ? 1 : m.dp)

function Select({ label, value, onChange, options }) {
  return (
    <label className="flex flex-col gap-1.5 text-caption font-semibold text-secondary">{label}
      <select value={value} onChange={e => onChange(e.target.value)} className={`h-btn rounded-lg border border-border-strong bg-board px-3 text-body text-primary ${FOCUS}`}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  )
}

/** Correlation, the line through the cloud, and who sits furthest from it. */
function summarise(pts) {
  if (pts.length < 10) return null
  const n = pts.length, mx = pts.reduce((s, p) => s + p.x, 0) / n, my = pts.reduce((s, p) => s + p.y, 0) / n
  let sxy = 0, sxx = 0, syy = 0
  for (const p of pts) { sxy += (p.x - mx) * (p.y - my); sxx += (p.x - mx) ** 2; syy += (p.y - my) ** 2 }
  const r = sxy / Math.sqrt(sxx * syy), slope = sxy / sxx
  const sdx = Math.sqrt(sxx / n), sdy = Math.sqrt(syy / n)
  const both = [...pts].sort((a, b) => ((b.x - mx) / sdx + (b.y - my) / sdy) - ((a.x - mx) / sdx + (a.y - my) / sdy)).slice(0, 5)
  const resid = p => (p.y - (my + slope * (p.x - mx))) / sdy
  const above = [...pts].sort((a, b) => resid(b) - resid(a)).slice(0, 3)
  return { r, both, above, n }
}

function Insight({ stats, mx, my, skey }) {
  const strength = Math.abs(stats.r) > 0.6 ? 'strongly' : Math.abs(stats.r) > 0.3 ? 'loosely' : 'barely'
  return (
    <div className="grid gap-6 pt-6 md:grid-cols-2">
      <div>
        <h2 className="text-title-lg font-semibold text-primary"><Explain id="correlation">What the cloud says</Explain></h2>
        <p className="mt-1 text-body text-secondary">Across {stats.n} players, {mx.label.toLowerCase()} and {my.label.toLowerCase()} are {strength} {stats.r >= 0 ? 'linked' : 'opposed'}: a correlation of <b className="text-primary tabular-nums">{stats.r.toFixed(2)}</b>{stats.r >= 0 ? '' : ', so doing more of one tends to mean less of the other'}.</p>
        <h3 className="pt-4 text-title font-semibold text-primary">More {my.label.toLowerCase()} than their {mx.label.toLowerCase()} suggests</h3>
        <PlayerList ps={stats.above} skey={skey} mx={mx} my={my} />
      </div>
      <div>
        <h2 className="text-title-lg font-semibold text-primary">Best at both</h2>
        <p className="mt-1 text-body text-secondary">Furthest above average on the two together.</p>
        <PlayerList ps={stats.both} skey={skey} mx={mx} my={my} />
      </div>
    </div>
  )
}

const PlayerList = ({ ps, skey, mx, my }) => (
  <ol className="mt-2 border-t border-border">{ps.map(p => (
    <li key={p.id} className="border-b border-border"><Link to={playerPath(p.p, skey)} className={`flex items-center gap-3 py-2 px-1 rounded-lg hover:bg-surface transition-colors ${FOCUS}`}>
      <Crest name={p.p.crest} size={26} /><span className="min-w-0 flex-1"><b className="block truncate text-title text-primary">{p.name}</b><span className="block truncate text-caption text-muted">{p.p.club}</span></span>
      <span className="text-caption text-secondary tabular-nums text-right">{fmt(p.x, mx)}<br />{fmt(p.y, my)}</span>
    </Link></li>))}
  </ol>
)
