import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { LEAGUES, num, ordinal, playerPath } from '../lab'
import { LEAGUE_LIST, contractText, euro, marketView, replacePath, useRecruitData } from '../recruit'
import { FOCUS, buttonQuiet } from '../kit'
import { Crest, Explain } from '../ui'
import { Head, RecruitWait, RoleTag, ShortlistButton } from './RecruitKit'
import CreateContent from '../studio/CreateContent'
import { plans } from '../studio/context'

const VIEWS = [
  { value: 'under', label: 'Output above price' },
  { value: 'over', label: 'Price above output' },
  { value: 'young', label: 'Young and producing' },
  { value: 'contract', label: 'Contracts ending 2027' },
]
const MAX = [null, 5e6, 15e6, 30e6, 60e6]
// One decimal is honest for small gaps; beyond 10x the estimate itself is usually stale or a youth valuation.
const gapText = r => { const k = r < 1 ? 1 / r : r, w = r < 1 ? 'below' : 'above'; return k >= 10 ? `10×+ ${w}` : `${k.toFixed(1)}× ${w}` }

export default function Market() {
  const { data, error } = useRecruitData()
  if (!data) return <RecruitWait error={error} />
  return <Board data={data} />
}

function Board({ data }) {
  const [sp, setSp] = useSearchParams()
  const view = VIEWS.some(v => v.value === sp.get('view')) ? sp.get('view') : 'under'
  const [league, setLeague] = useState('')
  const [family, setFamily] = useState('')
  const [maxValue, setMaxValue] = useState(null)
  const [maxAge, setMaxAge] = useState(null)
  const [shown, setShown] = useState(30)
  const all = useMemo(() => marketView(data), [data])
  const list = useMemo(() => {
    let l = all.filter(m => (!league || m.row.league === league) && (!family || data.roles[m.row.role].family === family)
      && (maxValue == null || m.row.info.value <= maxValue) && (maxAge == null || m.row.info.ageNow <= maxAge))
    if (view === 'under') l = l.filter(m => m.ratio < 1).sort((a, b) => a.ratio - b.ratio)
    if (view === 'over') l = l.filter(m => m.ratio > 1).sort((a, b) => b.ratio - a.ratio)
    if (view === 'young') l = l.filter(m => m.row.info.ageNow <= 21).sort((a, b) => b.row.perf - a.row.perf)
    if (view === 'contract') l = l.filter(m => m.row.info.contract && m.row.info.contract <= '2027-06-30').sort((a, b) => b.row.perf - a.row.perf)
    return l
  }, [all, data, view, league, family, maxValue, maxAge])
  const m = data.model
  const select = `h-btn rounded-lg border border-border-strong bg-board px-3 text-title text-secondary ${FOCUS}`
  return (
    <>
      <Head title="Market opportunities">
        <p>Each current top-five player with a regular season (900+ minutes in 2025/26, or already this season) and an estimated market value, against what players with similar output, age, league, role, minutes, contract and team usually carry.</p>
        <p className="text-body text-muted">“Output above price” means the estimate is lower than the model expects for his numbers, not that he is undervalued: the market sees things this data can’t (injuries, character, potential, wages, demand).</p>
      </Head>
      <div className="pb-5"><CreateContent plan={plans.market({ leagues: league ? [league] : [], maxAge, budget: maxValue, overvalued: view === 'over' })} /></div>
      <div className="flex flex-wrap items-end gap-3 pb-4">
        <div role="group" aria-label="Show" className="w-full flex flex-wrap gap-1.5">
          {VIEWS.map(v => <button key={v.value} type="button" aria-pressed={view === v.value} onClick={() => setSp(v.value === 'under' ? {} : { view: v.value }, { replace: true })}
            className={`h-btn px-3.5 rounded-lg border text-title font-semibold transition-colors duration-fast ${view === v.value ? 'border-brand-bright bg-brand-tint text-primary' : 'border-border text-muted hover:text-primary'} ${FOCUS}`}>{v.label}</button>)}
        </div>
        <label className="text-caption text-muted">League<select value={league} onChange={e => setLeague(e.target.value)} className={`${select} block mt-1`}>
          <option value="">All five</option>{LEAGUE_LIST.map(l => <option key={l.key} value={l.key}>{l.label}</option>)}</select></label>
        <label className="text-caption text-muted">Position<select value={family} onChange={e => setFamily(e.target.value)} className={`${select} block mt-1`}>
          <option value="">All outfield</option>{data.families.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}</select></label>
        <label className="text-caption text-muted">Estimated value<select value={maxValue ?? ''} onChange={e => setMaxValue(e.target.value ? Number(e.target.value) : null)} className={`${select} block mt-1`}>
          {MAX.map(v => <option key={v ?? 'any'} value={v ?? ''}>{v ? `Up to €${v / 1e6}m` : 'Any'}</option>)}</select></label>
        <label className="text-caption text-muted">Age<select value={maxAge ?? ''} onChange={e => setMaxAge(e.target.value ? Number(e.target.value) : null)} className={`${select} block mt-1`}>
          <option value="">Any</option>{[21, 23, 25, 28].map(a => <option key={a} value={a}>{a} or under</option>)}</select></label>
      </div>
      <p className="pb-3 text-caption text-muted"><b className="text-secondary">{num(list.length)}</b> players · <Explain id="marketModel">How the typical value is estimated</Explain> · model explains {Math.round(m.r2cv * 100)}% of the spread in values on players it didn’t see ({num(m.n)} players), so a typical miss is a factor of about {Math.exp(m.rmse).toFixed(1)} either way. Only gaps bigger than that are worth a second look.</p>
      <ul className="md:hidden space-y-2.5" aria-label="Market opportunities">
        {list.slice(0, shown).map(x => {
          const r = x.row
          return (
            <li key={r.id} className="tv-board rounded-xl border border-border-strong p-3.5">
              <div className="flex items-start gap-2.5"><Crest name={r.info.clubName} size={28} />
                <div className="min-w-0 flex-1">
                  <Link to={playerPath(r, r.skey)} className={`font-semibold text-title text-primary hover:text-brand-bright rounded ${FOCUS}`}>{r.name}</Link>
                  <div className="text-caption text-muted">{r.info.clubName} · age {r.info.ageNow} · {r.season.slice(2)} {LEAGUES[r.league]} · {num(r.min)} min</div>
                  <div className="mt-1"><RoleTag data={data} row={r} compact /></div>
                </div>
                <b className="text-title text-primary tabular-nums whitespace-nowrap">{gapText(x.ratio)}</b>
              </div>
              <dl className="mt-2 grid grid-cols-4 gap-2 text-caption">
                <div><dt className="text-muted">Est. value</dt><dd className="text-secondary tabular-nums">{euro(r.info.value)}</dd></div>
                <div><dt className="text-muted">Typical</dt><dd className="text-secondary tabular-nums">{euro(Math.round(x.typical))}</dd></div>
                <div><dt className="text-muted">In role</dt><dd className="text-secondary tabular-nums">{ordinal(r.perf)}</dd></div>
                <div><dt className="text-muted">Contract</dt><dd className="text-secondary tabular-nums">{contractText(r.info.contract)}</dd></div>
              </dl>
              <div className="mt-2.5 flex gap-2">
                <Link to={replacePath(r.id)} aria-label={`Similar to ${r.name}`} className={`${buttonQuiet} !h-btn-sm !px-3 !text-caption`}>Similar</Link>
                <ShortlistButton row={r} reason={`${VIEWS.find(v => v.value === view).label}: ${euro(r.info.value)} against a typical ${euro(Math.round(x.typical))}`} from="market" className="!h-btn-sm !px-3 !text-caption" />
              </div>
            </li>
          )
        })}
      </ul>
      <div className="hidden md:block overflow-x-auto rounded-2xl border border-border-strong">
        <table className="w-full min-w-[46rem] text-body text-secondary" aria-label="Market opportunities">
          <thead><tr className="text-left text-caption text-muted border-b border-border">
            <th className="px-3 py-2 font-semibold">Player</th><th className="px-3 py-2 font-semibold">Role</th>
            <th className="px-3 py-2 font-semibold text-right">Age</th><th className="px-3 py-2 font-semibold text-right">Performance</th>
            <th className="px-3 py-2 font-semibold text-right">Est. value</th><th className="px-3 py-2 font-semibold text-right">Typical for output</th>
            <th className="px-3 py-2 font-semibold text-right">Gap</th><th className="px-3 py-2 font-semibold">Contract</th><th className="px-3 py-2"><span className="sr-only">Actions</span></th>
          </tr></thead>
          <tbody>
            {list.slice(0, shown).map(x => {
              const r = x.row
              const big = Math.abs(x.resid) > m.rmse
              return (
                <tr key={r.id} className="border-b border-border last:border-0 align-top">
                  <td className="px-3 py-2.5"><span className="flex items-center gap-2"><Crest name={r.info.clubName} size={24} /><span className="min-w-0">
                    <Link to={playerPath(r, r.skey)} className={`font-semibold text-primary hover:text-brand-bright rounded ${FOCUS}`}>{r.name}</Link>
                    <span className="block text-caption text-muted">{r.info.clubName} · {r.season.slice(2)} {LEAGUES[r.league]} · {num(r.min)} min</span></span></span></td>
                  <td className="px-3 py-2.5"><RoleTag data={data} row={r} compact /></td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{r.info.ageNow}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{ordinal(r.perf)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{euro(r.info.value)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-muted">{euro(Math.round(x.typical))}</td>
                  <td className={`px-3 py-2.5 text-right tabular-nums whitespace-nowrap ${big ? 'text-primary font-semibold' : 'text-muted'}`}>{gapText(x.ratio)}</td>
                  <td className="px-3 py-2.5 tabular-nums text-muted whitespace-nowrap">{contractText(r.info.contract)}</td>
                  <td className="px-3 py-2.5"><span className="flex gap-1.5 justify-end">
                    <Link to={replacePath(r.id)} className={`h-btn-sm px-2.5 inline-flex items-center rounded-md border border-border text-caption font-semibold text-muted hover:text-primary whitespace-nowrap ${FOCUS}`} aria-label={`Similar to ${r.name}`}>Similar</Link>
                    <ShortlistButton row={r} reason={`${VIEWS.find(v => v.value === view).label}: ${euro(r.info.value)} against a typical ${euro(Math.round(x.typical))}`} from="market" className="!h-btn-sm !px-2.5 !text-caption" />
                  </span></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {list.length === 0 && <p className="pt-4 text-body-lg text-secondary">No player fits those filters.</p>}
      {list.length > shown && <button type="button" onClick={() => setShown(s => s + 30)} className={`mt-4 h-btn px-4 rounded-lg border border-border-strong text-secondary hover:text-primary ${FOCUS}`}>Show more</button>}
      <p className="pt-4 text-caption text-muted max-w-[70ch]">Performance is his percentile among players in the same role across the five leagues, on that role’s key numbers, each measured against his own league. Estimated values are the provider’s, downloaded 18 December 2026. They are estimates, never transfer fees. A gap of 10× or more usually means the estimate hasn’t caught up (a youngster’s first valuation, a recent breakthrough), so check it before reading anything into it.</p>
    </>
  )
}
