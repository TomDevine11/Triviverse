import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { LEAGUES, num, playerPath, similarPath, surname } from '../lab'
import { LEAGUE_LIST, historicalEchoes, useRecruitData, youngerVersions } from '../recruit'
import { FOCUS, buttonQuiet } from '../kit'
import { Crest, Explain } from '../ui'
import { Head, MarketLine, RecruitWait, RoleTag, SeasonPicker, ShortlistButton, Subject } from './RecruitKit'

const EXAMPLES = ['Kevin De Bruyne', 'Rodri', 'Mohamed Salah', 'Virgil van Dijk', 'Harry Kane', 'Trent Alexander-Arnold']
const BUDGETS = [null, 10e6, 25e6, 50e6, 100e6]

export default function Younger() {
  const { data, error } = useRecruitData()
  if (!data) return <RecruitWait error={error} />
  return <Tool data={data} />
}

function Tool({ data }) {
  const [sp, setSp] = useSearchParams()
  const star = data.byId.get(sp.get('player')) || null
  const pick = r => setSp({ player: r.id }, { replace: true, preventScrollReset: true })
  // Default to the star's youngest season with real minutes: the point is to compare early careers.
  const youngest = name => data.rows.filter(r => r.name === name && r.min >= 900).sort((a, b) => a.season.localeCompare(b.season))[0]
  const examples = EXAMPLES.map(youngest).filter(Boolean)
  return (
    <>
      <Head title="Find the younger version">
        <p>Pick an established player and a season. We find today’s players who, at about the same age, have a similar statistical profile: a current 21-year-old against the star at 21, never against the star at 30.</p>
        <p className="text-body text-muted">A similar profile is not a similar future. Below the matches, see what happened to earlier players who looked like the star at that age.</p>
      </Head>
      <div className="max-w-2xl"><SeasonPicker data={data} value={star} onPick={pick} label="Search an established player" describe={r => `age ${r.age ?? '?'}`} /></div>
      {!star && <div className="pt-5 flex flex-wrap gap-2" role="group" aria-label="Examples">
        {examples.map(r => <button key={r.id} type="button" onClick={() => pick(r)} className={`${buttonQuiet} gap-2`}><Crest name={r.crest} size={20} />{r.name} at {r.age}</button>)}
      </div>}
      {star && star.age == null && <p className="pt-6 text-body-lg text-secondary">We don’t have {star.name}’s date of birth, so we can’t match by age.</p>}
      {star && star.age != null && <Results key={star.id} data={data} star={star} />}
    </>
  )
}

function Results({ data, star }) {
  const [spread, setSpread] = useState(1)
  const [leagues, setLeagues] = useState([])
  const [budget, setBudget] = useState(null)
  const [minMinutes, setMinMinutes] = useState(900)
  const list = useMemo(() => youngerVersions(data, star, { spread, leagues, budget, minMinutes }), [data, star, spread, leagues, budget, minMinutes])
  const echoes = useMemo(() => historicalEchoes(data, star), [data, star])
  const select = `h-btn rounded-lg border border-border-strong bg-board px-3 text-title text-secondary ${FOCUS}`
  const name = surname(star.name)
  const regular = e => e.later.filter(l => +l.season.slice(0, 4) <= +e.row.season.slice(0, 4) + 2 && l.min >= 1800).length
  return (
    <div className="pt-6 space-y-8">
      <Subject data={data} row={star} />
      <section aria-labelledby="yv-now">
        <h2 id="yv-now" className="text-display-sm font-display text-primary"><Explain id="younger">Today’s players most like {name} at {star.age}</Explain></h2>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="text-caption text-muted">Age gap<select value={spread} onChange={e => setSpread(Number(e.target.value))} className={`${select} block mt-1`}>
            <option value={0}>Same age ({star.age})</option><option value={1}>{star.age - 1} to {star.age + 1}</option><option value={2}>{star.age - 2} to {star.age + 2}</option></select></label>
          <label className="text-caption text-muted">Estimated value<select value={budget ?? ''} onChange={e => setBudget(e.target.value ? Number(e.target.value) : null)} className={`${select} block mt-1`}>
            {BUDGETS.map(b => <option key={b ?? 'any'} value={b ?? ''}>{b ? `Up to €${b / 1e6}m` : 'Any'}</option>)}</select></label>
          <label className="text-caption text-muted">Minutes<select value={minMinutes} onChange={e => setMinMinutes(Number(e.target.value))} className={`${select} block mt-1`}>
            {[600, 900, 1500].map(m => <option key={m} value={m}>{num(m)}+</option>)}</select></label>
          <div role="group" aria-label="Leagues" className="flex flex-wrap gap-1.5">
            {LEAGUE_LIST.map(l => { const on = leagues.includes(l.key); return <button key={l.key} type="button" aria-pressed={on} onClick={() => setLeagues(on ? leagues.filter(x => x !== l.key) : [...leagues, l.key])}
              className={`h-btn-sm px-2.5 rounded-md border text-caption font-semibold ${on ? 'border-brand-bright bg-brand-tint text-primary' : 'border-border text-muted hover:text-primary'} ${FOCUS}`}>{l.label}</button> })}
          </div>
        </div>
        <p className="pt-3 text-caption text-muted">Current top-five squad players, judged on their 2025/26 or 2026/27 season, against {name}’s {star.season} season. Every number is measured against its own league that season.</p>
        {list.length === 0 && <p className="pt-4 text-body-lg text-secondary">Nobody that age fits those filters. Widen the age gap or the budget.</p>}
        <ol className="pt-3 grid gap-2.5 md:grid-cols-2">
          {list.slice(0, 12).map(x => (
            <li key={x.row.id} className="tv-board rounded-xl border border-border-strong p-3.5 flex items-start gap-3">
              <Crest name={x.info.clubName ?? x.row.crest} size={32} />
              <div className="min-w-0 flex-1">
                <Link to={playerPath(x.row, x.row.skey)} className={`font-bold text-title text-primary hover:text-brand-bright rounded ${FOCUS}`}>{x.row.name}</Link>
                <div className="text-caption text-muted">{x.info.clubName} · age {x.row.age} in {x.row.season} · {num(x.row.min)} min</div>
                <div className="mt-1"><RoleTag data={data} row={x.row} compact /></div>
                <MarketLine info={x.info} className="block mt-1" />
                <div className="mt-2 flex flex-wrap gap-2">
                  <Link to={similarPath(star.id, x.row.id)} aria-label={`Compare ${x.row.name}`} className={`${buttonQuiet} !h-btn-sm !px-3 !text-caption`}>Compare</Link>
                  <ShortlistButton row={x.row} reason={`Profile like ${star.name} at ${star.age}`} from="younger" className="!h-btn-sm !px-3 !text-caption" />
                </div>
              </div>
              <div className="text-right"><div className="text-title-lg font-display text-primary tabular-nums">{Math.round(x.score)}</div><div className="text-[0.7rem] text-muted">match</div></div>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="yv-then">
        <h2 id="yv-then" className="text-display-sm font-display text-primary">Who looked like {name} at {star.age} before, and what happened next</h2>
        <p className="pt-1 text-body text-muted max-w-[68ch]">Players in seasons up to {data.currentStart - 2}/{String(data.currentStart - 1).slice(2)} who were {star.age} and played most like {name} did then. Their later seasons are facts, not forecasts. Seasons outside the top five leagues aren’t in our data, so “no later seasons” can mean a move elsewhere, not a decline.</p>
        {echoes.length > 0 && <p className="pt-2 text-body text-secondary">At least <b className="text-primary">{echoes.filter(e => regular(e) > 0).length} of {echoes.length}</b> had a season of 1,800+ minutes within the next two that our data covers (the Premier League from 2015/16, the other four leagues from 2020/21), so this is a floor, not a rate.</p>}
        <ul className="pt-3 space-y-2">
          {echoes.map(e => (
            <li key={e.row.id} className="rounded-xl border border-border p-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="w-12 text-title font-display text-primary tabular-nums">{Math.round(e.score)}</span>
              <span className="min-w-[12rem] flex-1"><Link to={playerPath(e.row, e.row.skey)} className={`font-semibold text-primary hover:text-brand-bright rounded ${FOCUS}`}>{e.row.name}</Link>
                <span className="block text-caption text-muted">{e.row.club} · {e.row.season} {LEAGUES[e.row.league]} · age {e.row.age}</span></span>
              <span className="flex flex-wrap gap-1.5">
                {e.later.length ? e.later.slice(0, 4).map(l => <span key={l.id} className="px-2 py-0.5 rounded-md bg-surface text-caption text-secondary tabular-nums" title={`${l.club}, ${l.season} ${LEAGUES[l.league]}`}>{l.season.slice(2)} {l.club.split(' / ').at(-1)} · {num(l.min)}′</span>)
                  : <span className="text-caption text-muted">No later top-five seasons with 600+ minutes</span>}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
