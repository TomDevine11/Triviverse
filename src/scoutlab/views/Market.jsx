import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { LEAGUES, num, ordinal, playerPath } from '../lab'
import { LEAGUE_LIST, contractText, euro, marketView, replacePath, useRecruitData } from '../recruit'
import { FOCUS } from '../kit'
import { Crest, Explain, Segmented } from '../ui'
import { Head, RecruitWait, RoleTag, ShortlistButton } from './RecruitKit'

const VIEWS = [
  { value: 'under', label: 'Output above price' },
  { value: 'over', label: 'Price above output' },
  { value: 'young', label: 'Young and producing' },
  { value: 'contract', label: 'Contracts ending 2027' },
]
const MAX = [null, 5e6, 15e6, 30e6, 60e6]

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
      <div className="flex flex-wrap items-end gap-3 pb-4">
        <div className="w-full md:w-auto"><Segmented label="Show" options={VIEWS} value={view} onChange={v => setSp(v === 'under' ? {} : { view: v }, { replace: true })} /></div>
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
      <div className="overflow-x-auto rounded-2xl border border-border-strong">
        <table className="w-full min-w-[46rem] text-body" aria-label="Market opportunities">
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
                  <td className={`px-3 py-2.5 text-right tabular-nums ${big ? 'text-primary font-semibold' : 'text-muted'}`}>{x.ratio < 1 ? `${(1 / x.ratio).toFixed(1)}× below` : `${x.ratio.toFixed(1)}× above`}</td>
                  <td className="px-3 py-2.5 tabular-nums text-muted whitespace-nowrap">{contractText(r.info.contract)}</td>
                  <td className="px-3 py-2.5"><span className="flex gap-1.5 justify-end">
                    <Link to={replacePath(r.id)} className={`h-btn-sm px-2.5 inline-flex items-center rounded-md border border-border text-caption font-semibold text-muted hover:text-primary whitespace-nowrap ${FOCUS}`}>Similar</Link>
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
      <p className="pt-4 text-caption text-muted max-w-[70ch]">Performance is his percentile among players in the same role across the five leagues, on that role’s key numbers, each measured against his own league. Estimated values are the provider’s, downloaded 18 December 2026. They are estimates, never transfer fees.</p>
    </>
  )
}
