import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { LEAGUES, fmt, num, ordinal, playerPath, word } from '../lab'
import { finishText, loadClub, loadTeamShots, loadTeams, teamComparePath, teamPath } from '../teams'
import { FOCUS, buttonQuiet } from '../kit'
import { GROUPS, LEAGUE_COLOR } from '../palette'
import { Crest, Explain, Eyebrow, Segmented } from '../ui'
import { Wait } from './Teams'
import { hasSquad, squadPath } from '../recruit'
import Fingerprint from '../charts/Fingerprint'
import CareerChart from '../charts/CareerChart'
import ShotMap from '../charts/ShotMap'
import PositionChart from '../charts/PositionChart'
import CreateContent from '../studio/CreateContent'
import { plans } from '../studio/context'
import { idFromSlug } from '../slug'
import Share from '../Share'
import { remember } from '../recentStore'

export default function Team() {
  const tid = idFromSlug(useParams().tid)
  const [data, setData] = useState(null), [error, setError] = useState(false)
  const [got, setGot] = useState({ tid: null })
  useEffect(() => { loadTeams().then(setData).catch(() => setError(true)) }, [])
  useEffect(() => {
    let live = true
    loadClub(tid).then(c => live && setGot({ tid, c })).catch(() => live && setGot({ tid, c: null }))
    return () => { live = false }
  }, [tid])
  const club = got.tid === tid ? got.c : undefined
  if (!data || club === undefined) return <Wait error={error} what="the team" />
  if (!club || !data.byClub.has(tid)) return (
    <div className="min-h-[60vh] grid place-items-center text-center">
      <div><p className="text-body-lg text-secondary pb-4">We don’t have that team. Team Lab covers Premier League clubs from 2014/15 and La Liga, Serie A, Bundesliga and Ligue 1 clubs from 2020/21.</p><Link to="/scout-lab/teams" className={buttonQuiet}>Back to Team Lab</Link></div>
    </div>
  )
  return <Profile key={tid} data={data} club={club} list={data.byClub.get(tid)} />
}

function Profile({ data, club, list }) {
  const [sp, setSp] = useSearchParams()
  const r = list.find(x => x.skey === sp.get('season')) || list.filter(x => !x.current).at(-1) || list.at(-1)
  const s = club.seasons.find(x => x.key === r.skey)
  const pick = key => setSp(prev => { const n = new URLSearchParams(prev); n.set('season', key); return n }, { replace: true, preventScrollReset: true })
  const chips = useRef(null)
  useEffect(() => {
    const el = chips.current?.querySelector('[aria-pressed="true"]')
    if (!el) return
    const box = chips.current, a = el.getBoundingClientRect(), b = box.getBoundingClientRect()
    box.scrollLeft += a.left - b.left - (b.width - a.width) / 2
  }, [r.skey])
  useEffect(() => { document.title = `${r.name} stats and playing style, ${r.season} | Scout Lab` }, [r])
  useEffect(() => { remember({ path: teamPath(r), name: r.name, sub: `Team · ${r.season}` }) }, [r])
  const series = useMemo(() => s.series.map(([date, opp, home, gf, ga, pos, poss, shots, shotsAg, xg, xga]) => ({ date, opp, home, gf, ga, pos, poss, shots, shotsAg, xg, xga })), [s])
  const oppName = id => club.opponents[id] ?? id

  return (
    <>
      <section className="pt-6 pb-6 border-b border-border">
        <div className="flex flex-wrap items-center gap-4">
          <Crest name={r.crest} size={60} />
          <div className="min-w-0 flex-1">
            <Eyebrow>Team profile</Eyebrow>
            <h1 className="text-display-lg font-display text-primary leading-none">{r.name}</h1>
            <p className="mt-1.5 text-body text-secondary tabular-nums">
              {r.season} {LEAGUES[r.league]} · <b className="text-primary">{finishText(r, ordinal)}</b> · {r.pts} pts from {r.p} · W{r.w} D{r.d} L{r.l} · goals {r.gf}–{r.ga}
            </p>
            {r.pData < r.p && <p className="mt-1 text-caption text-warn">{r.p - r.pData === 1 ? 'One league match is' : `${r.p - r.pData} league matches are`} missing from the source data: the record is the official table, the stats cover {r.pData} matches.</p>}
            {r.awarded && <p className="mt-1 text-caption text-warn">One result was changed after the match ({r.awarded}); the record is the official table, the stats are from the match as played.</p>}
            {r.ded > 0 && <p className="mt-1 text-caption text-warn">The final table includes a {r.ded}-point deduction; positions during the season are from results alone.</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {hasSquad(r.tid) && <Link to={squadPath(r.tid)} className={buttonQuiet}>Audit the current squad</Link>}
            <Share url={teamPath(r)} title={`${r.name}: stats and playing style`} type="team" />
            <CreateContent plan={plans.team(r.tid, r.season)} />
          </div>
        </div>
        <div className="mt-5">
          <div className="pb-2 text-caption font-semibold text-muted">Season</div>
          <div ref={chips} role="group" aria-label="Season" className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
            {list.map(x => (
              <button key={x.skey} type="button" aria-pressed={x.skey === r.skey} onClick={() => pick(x.skey)}
                className={`shrink-0 flex flex-col items-start rounded-xl border px-3 py-1.5 text-left transition-colors duration-fast ${x.skey === r.skey ? 'border-brand-bright bg-brand-tint' : 'border-border hover:border-border-strong'} ${FOCUS}`}>
                <span className="flex items-center gap-1.5 text-title font-semibold text-primary tabular-nums"><i className="w-2 h-2 rounded-full" style={{ background: LEAGUE_COLOR[x.league] }} />{x.season}</span>
                <span className="text-caption text-muted whitespace-nowrap">{ordinal(x.pos)}{x.current ? ' so far' : ''} · {x.pts} pts</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {r.current && <p className="mt-6 rounded-xl border border-warn/40 bg-warn/10 px-4 py-3 text-body text-secondary"><b className="text-warn">Season in progress.</b> {r.p} matches so far. Averages from part of a season swing more than full ones{r.rank ? '' : ', so this team is left out of rankings until it has played 10'}.</p>}

      <div className="grid gap-8 pt-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section aria-labelledby="fp" className="min-w-0">
          <h2 id="fp" className="text-title-lg font-semibold text-primary"><Explain id="teamStyle">Style fingerprint</Explain></h2>
          <p className="text-caption text-muted">{r.season} {LEAGUES[r.league]} · against the league’s {r.teams} teams that season</p>
          {r.xy ? <>
            <Fingerprint dims={data.dims} a={r.dims} size={360} className="max-w-[24rem] mx-auto mt-2" />
            <ul className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1.5">
              {data.dims.map((d, i) => <li key={d.key} className="flex items-baseline justify-between gap-2 border-b border-border pb-1.5" title={d.blurb}>
                <span className="text-body text-secondary">{d.label}</span><span className="text-caption font-semibold text-primary text-right">{word(r.dims[i])}</span>
              </li>)}
            </ul>
            <SetPieces r={r} s={s} />
          </> : <Empty>The provider recorded shots, chances and defensive stats for too few of this season’s matches to profile its style. Results, possession and the league table are complete.</Empty>}
        </section>
        <section aria-labelledby="near" className="min-w-0">
          <Closest r={r} data={data} />
        </section>
      </div>

      <section aria-labelledby="table" className="pt-12">
        <h2 id="table" className="text-title-lg font-semibold text-primary">League position, match by match</h2>
        <p className="text-caption text-muted pb-3">Position after each league match, from results in date order (ties: points, goal difference, goals scored). Tap or hover for the match.</p>
        <div className="tv-board rounded-2xl border border-border-strong p-3 sm:p-4"><PositionChart series={series} teams={r.teams} oppName={oppName} /></div>
      </section>

      <Stats r={r} s={s} data={data} />

      <section className="pt-12 grid gap-8 lg:grid-cols-2">
        <Luck r={r} />
        <Halves r={r} />
      </section>

      <Shots r={r} />

      <Squad r={r} s={s} />

      <section aria-labelledby="career" className="pt-12">
        <Career list={list} club={club} data={data} selected={r.skey} onSelect={pick} />
      </section>

      <section className="pt-12 flex flex-wrap gap-3">
        {r.xy && <Link to={`/scout-lab/teams?team=${encodeURIComponent(r.id)}`} className={buttonQuiet}>See {r.name} {r.season} on the style map</Link>}
        <Link to={`/scout-lab/teams?club=${r.tid}`} className={buttonQuiet}>Follow {r.name} through time</Link>
      </section>
    </>
  )
}

const Empty = ({ children }) => <div className="mt-3 min-h-[12rem] grid place-items-center rounded-2xl border border-dashed border-border-strong text-center px-6 py-8 text-body text-muted">{children}</div>

function SetPieces({ r, s }) {
  if (r.spShare == null) return <p className="mt-4 text-caption text-muted">Set-piece share needs every match’s shots; not available for this season.</p>
  const pct = s.extra.pct.sp_shot_share
  return (
    <div className="mt-5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-body text-secondary"><Explain id="setPieces">Set-piece reliance</Explain></span>
        <span className="text-title font-semibold text-primary tabular-nums">{r.spShare.toFixed(1)}% of shots</span>
      </div>
      <span className="mt-1.5 flex items-center gap-2">
        <span className="relative flex-1 h-1.5 rounded-full bg-inert overflow-hidden"><i className="lab-bar absolute inset-y-0 left-0 rounded-full bg-brand-bright" style={{ width: `${Math.max(2, pct ?? 0)}%` }} /></span>
        <span className="w-9 text-right text-caption text-muted tabular-nums">{pct == null ? '–' : ordinal(pct)}</span>
      </span>
      <p className="mt-1 text-caption text-muted">Non-penalty shots from corners, free kicks, throw-ins and other set plays{s.extra.spGoals != null ? `; ${s.extra.spGoals} set-piece goals${s.extra.spGoal != null ? ` (${s.extra.spGoal.toFixed(0)}% of non-penalty goals)` : ''}` : ''}. Kept apart from the six style dimensions.</p>
    </div>
  )
}

function Closest({ r, data }) {
  const [mode, setMode] = useState('style')
  const list = (mode === 'style' ? r.nn : r.nns).map(([j, s]) => ({ t: data.rows[j], s }))
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="near" className="text-title-lg font-semibold text-primary"><Explain id={mode === 'style' ? 'teamStyle' : 'teamStrength'}>Closest team-seasons</Explain></h2>
        <div className="w-full sm:w-auto"><Segmented label="Match on" options={[{ value: 'style', label: 'Style' }, { value: 'strength', label: 'Style and strength' }]} value={mode} onChange={setMode} /></div>
      </div>
      <p className="pt-1 text-caption text-muted">{mode === 'style' ? 'Played the same way, at any level. Other clubs only.' : 'Played the same way and dominated their league about as much (points, goal difference, shot share).'}</p>
      {list.length ? <ol className="mt-2 border-t border-border">
        {list.map(({ t, s }, i) => (
          <li key={t.id} className="border-b border-border">
            <Link to={teamComparePath(r.id, t.id)} className={`grid grid-cols-[1.25rem_1.875rem_minmax(0,1fr)_auto] gap-x-3 items-center py-2.5 px-2 rounded-lg hover:bg-surface transition-colors duration-fast ${FOCUS}`}>
              <span className="text-title font-semibold text-muted tabular-nums text-right">{i + 1}</span>
              <Crest name={t.crest} size={30} />
              <span className="min-w-0"><b className="block truncate text-body-lg font-semibold text-primary">{t.name}</b>
                <span className="block truncate text-caption text-muted">{t.season} {LEAGUES[t.league]} · {finishText(t, ordinal)} · {t.ppm.toFixed(2)} pts a game</span></span>
              <span className="text-display-sm font-display text-primary tabular-nums">{s}</span>
            </Link>
          </li>
        ))}
      </ol> : <p className="py-10 text-body text-muted">Matching needs a style profile for this season.</p>}
      {list.length > 0 && <p className="pt-2 text-caption text-muted">100 is an identical profile; 0 is no closer than two random team-seasons. Tap one to compare.</p>}
    </>
  )
}

function Stats({ r, s, data }) {
  const { metrics, dims } = data
  const x = s.extra
  const xgRows = r.luck.xg != null ? [['xG for', r.luck.xg / r.luck.xgN, null], ['xG against', r.luck.xga / r.luck.xgN, null]] : []
  return (
    <section aria-labelledby="stats" className="pt-12">
      <div className="flex flex-wrap items-baseline justify-between gap-3 pb-3">
        <h2 id="stats" className="text-title-lg font-semibold text-primary"><Explain id="percentile">Attack and defence, {r.season}</Explain></h2>
        <p className="text-caption text-muted tabular-nums">{r.p} matches · shots recorded in {Math.round(r.shotCover * 100)}% of them</p>
      </div>
      <div className="grid gap-x-10 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
        {dims.map(d => (
          <div key={d.key} className="min-w-0">
            <h3 className="text-caption font-black tracking-[0.13em] uppercase text-muted pb-1">{d.label}</h3>
            <ul>{metrics.map((m, i) => m.dim === d.key && <Row key={m.key} label={m.label} title={m.definition} value={fmt(s.v[i], m)} pct={s.pct[i]} bad={m.invert} />)}
              {d.key === 'creation' && xgRows[0] && <Row label="Expected goals (xG)" title="The provider's xG per match, 2022/23 on." value={xgRows[0][1].toFixed(2)} pct={x.pct.xg_pm} extra />}
              {d.key === 'defence' && xgRows[1] && <Row label="xG conceded" title="The provider's xG against, per match, 2022/23 on." value={xgRows[1][1].toFixed(2)} pct={x.pct.xga_pm} bad extra />}
              {d.key === 'quality' && x.corners != null && <Row label="Corners" title="Corners won per match." value={x.corners.toFixed(1)} pct={x.pct.corners} extra />}</ul>
          </div>
        ))}
      </div>
      <p className="pt-3 text-caption text-muted">Per match unless marked. Bars show the percentile among the league’s {r.teams} teams that season; grey bars are stats where more is worse for the team. Blank means the source didn’t cover enough matches, never zero.{r.start < 2022 ? ' No expected goals before 2022/23: the provider’s xG doesn’t cover every match until then.' : ''}</p>
    </section>
  )
}

function Row({ label, title, value, pct, bad, extra }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 items-center py-1.5 border-b border-border" title={title}>
      <span className="text-body text-secondary truncate">{label}{extra && <span className="text-caption text-muted"> · extra</span>}</span>
      <span className="text-title font-semibold text-primary tabular-nums">{value}</span>
      <span className="col-span-2 mt-1 flex items-center gap-2">
        <span className="relative flex-1 h-1.5 rounded-full bg-inert overflow-hidden">{pct != null && <i className={`lab-bar absolute inset-y-0 left-0 rounded-full ${bad ? 'bg-muted' : 'bg-brand-bright'}`} style={{ width: `${Math.max(2, pct)}%` }} />}</span>
        <span className="w-9 text-right text-caption text-muted tabular-nums">{pct == null ? '–' : ordinal(pct)}</span>
      </span>
    </li>
  )
}

const signed = (v, dp = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(dp)}`

function Luck({ r }) {
  const L = r.luck
  return (
    <div className="min-w-0">
      <h2 className="text-title-lg font-semibold text-primary pb-1"><Explain id="teamLuck">Finishing and luck</Explain></h2>
      {L.xg != null ? <>
        <p className="text-caption text-muted pb-3">Goals against the provider’s expected goals ({L.xgN} matches).</p>
        <div className="grid grid-cols-2 gap-3">
          <Tile label="Scored" big={L.xgGf} sub={`from ${L.xg.toFixed(1)} xG`} delta={L.xgGf - L.xg} good={L.xgGf >= L.xg} />
          <Tile label="Conceded" big={L.xgGa} sub={`from ${L.xga.toFixed(1)} xG against`} delta={L.xgGa - L.xga} good={L.xgGa <= L.xga} />
        </div>
      </> : <p className="text-caption text-muted pb-3">No expected goals for {r.season}: the provider’s xG covers every match only from 2022/23. Conversion against the league’s average stands in for it.</p>}
      {L.bcExp != null && <div className="mt-4 space-y-2">
        <Bar label="Goals per big chance" value={L.bcRate} league={L.lgBcRate} note={`${L.bcGf} goals from ${L.bc} big chances. At the league’s rate they’d have scored ${L.bcExp.toFixed(0)}.`} />
        {L.boxRate != null && <Bar label="Goals per shot in the box" value={L.boxRate} league={L.lgBoxRate} note={`${L.box} shots inside the box.`} />}
        <p className="text-caption text-muted">Both count every goal, including penalties and long shots, against the matches where chances were recorded.</p>
      </div>}
      {L.bcExp == null && L.xg == null && <p className="text-body text-muted">Not enough chance data for this season.</p>}
    </div>
  )
}

function Tile({ label, big, sub, delta, good }) {
  return (
    <div className="rounded-xl border border-border p-3">
      <div className="text-caption text-muted">{label}</div>
      <div className="flex items-baseline gap-2"><span className="text-display-md font-display text-primary tabular-nums">{big}</span>
        <span className={`text-title font-semibold tabular-nums ${good ? 'text-success-bright' : 'text-warn'}`}>{signed(delta)}</span></div>
      <div className="text-caption text-muted tabular-nums">{sub}</div>
    </div>
  )
}

function Bar({ label, value, league, note }) {
  const max = Math.max(value, league) * 1.15
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-body"><span className="text-secondary">{label}</span>
        <span className="tabular-nums"><b className="text-primary">{(value * 100).toFixed(1)}%</b> <span className="text-caption text-muted">league {(league * 100).toFixed(1)}%</span></span></div>
      <div className="relative mt-1 h-2 rounded-full bg-inert">
        <i className="lab-bar absolute inset-y-0 left-0 rounded-full bg-brand-bright" style={{ width: `${(value / max) * 100}%` }} />
        <i className="absolute -top-1 -bottom-1 w-0.5 rounded bg-primary" style={{ left: `${(league / max) * 100}%` }} title="League average" />
      </div>
      <p className="mt-1 text-caption text-muted">{note}</p>
    </div>
  )
}

function Halves({ r }) {
  const h = r.halves
  const rows = [
    h.poss && ['Possession', h.poss[0], h.poss[1], null, null, v => `${v.toFixed(0)}%`],
    h.shots && ['Shots', h.shots[0], h.shots[1], h.shots[2], h.shots[3], v => v.toFixed(1)],
    h.bc && ['Big chances', h.bc[0], h.bc[1], h.bc[2], h.bc[3], v => v.toFixed(2)],
    h.xg && ['xG', h.xg[0], h.xg[1], h.xg[2], h.xg[3], v => v.toFixed(2)],
    h.goals && ['Goals', h.goals[0] / h.goalsN, h.goals[1] / h.goalsN, h.goals[2] / h.goalsN, h.goals[3] / h.goalsN, v => v.toFixed(2)],
  ].filter(Boolean)
  return (
    <div className="min-w-0">
      <h2 className="text-title-lg font-semibold text-primary pb-1"><Explain id="teamHalves">First half and second half</Explain></h2>
      <p className="text-caption text-muted pb-3">Per match. {h.goals ? (h.src === 'ht' ? 'Goals by half from half-time scores.' : `Goals by half from the shot list, in the ${h.goalsN} matches where it accounts for every goal.`) : 'Goals by half aren’t available: the shot list doesn’t account for every goal this season.'}</p>
      {rows.length ? <table className="w-full text-body tabular-nums">
        <thead><tr className="text-caption text-muted"><th className="text-left font-semibold pb-1.5"><span className="sr-only">Measure</span></th><th className="font-semibold text-right">1st half</th><th className="font-semibold text-right">2nd half</th><th className="font-semibold text-right">Change</th></tr></thead>
        <tbody>
          {rows.flatMap(([l, a, b, oa, ob, f]) => [
            <tr key={l} className="border-t border-border"><th scope="row" className="text-left font-normal text-secondary py-1.5">{l}</th><td className="text-right text-primary font-semibold">{f(a)}</td><td className="text-right text-primary font-semibold">{f(b)}</td><td className={`text-right ${b > a ? 'text-success-bright' : b < a ? 'text-warn' : 'text-muted'}`}>{signed(b - a, l === 'Possession' ? 0 : 2)}</td></tr>,
            oa != null && <tr key={`${l}o`}><th scope="row" className="text-left font-normal text-muted text-caption pb-1.5 pl-3">opponents</th><td className="text-right text-muted">{f(oa)}</td><td className="text-right text-muted">{f(ob)}</td><td className="text-right text-muted">{signed(ob - oa, 2)}</td></tr>,
          ])}
        </tbody>
      </table> : <p className="text-body text-muted">No half-by-half data for this season.</p>}
    </div>
  )
}

function Shots({ r }) {
  const [got, setGot] = useState({ key: null })
  useEffect(() => {
    let live = true
    loadTeamShots(r.skey, r.tid).then(x => live && setGot({ key: r.id, x })).catch(() => live && setGot({ key: r.id, x: null }))
    return () => { live = false }
  }, [r])
  const shots = got.key === r.id ? got.x : undefined
  return (
    <section aria-labelledby="shots" className="pt-12">
      <h2 id="shots" className="text-title-lg font-semibold text-primary"><Explain id="xg">Shots for and against, {r.season}</Explain></h2>
      <p className="text-caption text-muted pb-3">Every league shot, penalties included; shootouts and own goals left out.{r.start < 2022 ? ' No xG before 2022/23, so every dot is the same size.' : ''}</p>
      {shots === undefined ? <p className="py-16 text-center text-body text-muted" role="status">Loading the shots…</p>
        : !shots ? <Empty>The provider recorded shots for only {Math.round(r.shotCover * 100)}% of this season’s matches, so we don’t map it.</Empty>
          : <div className="grid gap-8 lg:grid-cols-2">
            <div className="min-w-0"><h3 className="text-title font-semibold text-secondary pb-2">{r.name}’s shots</h3><ShotMap key={`${r.id}f`} shots={shots.for} name={r.name} dense /></div>
            <div className="min-w-0"><h3 className="text-title font-semibold text-secondary pb-2">Opponents’ shots</h3><ShotMap key={`${r.id}a`} shots={shots.against} name={`${r.name}’s opponents`} dense /></div>
          </div>}
    </section>
  )
}

const SQUAD_MEASURES = [['min', 'Minutes'], ['shots', 'Shots'], ['goals', 'Goals'], ['kp', 'Key passes'], ['drb', 'Dribbles'], ['ti', 'Tackles + int.'], ['touches', 'Touches']]
const POS_LABEL = { G: 'GK', D: 'DEF', M: 'MID', F: 'FWD' }

function Squad({ r, s }) {
  const [measure, setMeasure] = useState('goals'), [sort, setSort] = useState({ key: 'min', dir: -1 })
  if (!s.squad) return (
    <section aria-labelledby="squad" className="pt-12">
      <h2 id="squad" className="text-title-lg font-semibold text-primary">Who carried the team</h2>
      <Empty>Player stats exist for too few of {r.season}’s matches to split the team’s output between its players.</Empty>
    </section>
  )
  const players = s.squad.map(([pid, name, pos, min, apps, shots, goals, kp, drb, ti, touches, profile]) => ({ pid, name, pos, min, apps, shots, goals, kp, drb, ti, touches, profile }))
  const totals = Object.fromEntries(SQUAD_MEASURES.map(([k]) => [k, players.reduce((a, p) => a + p[k], 0)]))
  const ranked = [...players].sort((a, b) => b[measure] - a[measure])
  const top = ranked.filter(p => p[measure] > 0).slice(0, 7)
  const rest = totals[measure] - top.reduce((a, p) => a + p[measure], 0)
  const share = (p, k) => totals[k] ? (100 * p[k]) / totals[k] : null
  const sorted = [...players].sort((a, b) => sort.key === 'name' ? sort.dir * a.name.localeCompare(b.name) : sort.dir * (a[sort.key] - b[sort.key]))
  const head = (k, l) => (
    <th key={k} scope="col" aria-sort={sort.key === k ? (sort.dir < 0 ? 'descending' : 'ascending') : undefined} className={`py-1.5 font-semibold ${k === 'name' ? 'text-left' : 'text-right'}`}>
      <button type="button" onClick={() => setSort(x => ({ key: k, dir: x.key === k ? -x.dir : k === 'name' ? 1 : -1 }))} className={`rounded hover:text-primary ${sort.key === k ? 'text-primary' : ''} ${FOCUS}`}>{l}{sort.key === k ? (sort.dir < 0 ? ' ↓' : ' ↑') : ''}</button>
    </th>
  )
  return (
    <section aria-labelledby="squad" className="pt-12">
      <h2 id="squad" className="text-title-lg font-semibold text-primary"><Explain id="squadShare">Who carried the team</Explain></h2>
      <p className="text-caption text-muted pb-3">Each player’s share of the team’s league total, from their match stats.</p>
      <div role="group" aria-label="Share of" className="flex flex-wrap gap-1 pb-3">
        {SQUAD_MEASURES.map(([k, l]) => <button key={k} type="button" aria-pressed={measure === k} onClick={() => setMeasure(k)}
          className={`h-btn-sm px-2.5 rounded-md text-caption font-semibold transition-colors duration-fast ${measure === k ? 'bg-brand-tint text-primary' : 'text-muted hover:text-primary'} ${FOCUS}`}>{l}</button>)}
      </div>
      {totals[measure] > 0 ? <>
        <div className="flex h-9 rounded-lg overflow-hidden gap-[2px]" role="img" aria-label={top.map(p => `${p.name} ${Math.round(share(p, measure))}%`).join(', ')}>
          {top.map((p, i) => <span key={p.pid} className="h-full grid place-items-center text-[0.7rem] font-bold text-canvas overflow-hidden" style={{ width: `${share(p, measure)}%`, background: GROUPS[i].color }} title={`${p.name}: ${Math.round(share(p, measure))}%`}>{share(p, measure) >= 7 ? `${Math.round(share(p, measure))}%` : ''}</span>)}
          {rest > 0 && <span className="h-full bg-inert" style={{ width: `${(100 * rest) / totals[measure]}%` }} title={`Everyone else: ${Math.round((100 * rest) / totals[measure])}%`} />}
        </div>
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-caption text-secondary">
          {top.map((p, i) => <li key={p.pid} className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-sm" style={{ background: GROUPS[i].color }} />{p.name} <span className="text-muted tabular-nums">{Math.round(share(p, measure))}%</span></li>)}
          {rest > 0 && <li className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-sm bg-inert" />Everyone else</li>}
        </ul>
      </> : <p className="text-body text-muted">No {SQUAD_MEASURES.find(m => m[0] === measure)[1].toLowerCase()} recorded.</p>}
      <div className="mt-5 overflow-x-auto">
        <table className="w-full min-w-[40rem] text-body tabular-nums">
          <caption className="sr-only">{r.name} {r.season} squad, sortable</caption>
          <thead className="text-caption text-muted border-b border-border-strong"><tr>
            {head('name', 'Player')}<th scope="col" className="py-1.5 font-semibold text-left">Pos</th>{head('apps', 'Apps')}
            {SQUAD_MEASURES.map(([k, l]) => head(k, l))}
          </tr></thead>
          <tbody>
            {sorted.map(p => (
              <tr key={p.pid} className="border-b border-border">
                <th scope="row" className="py-1.5 text-left font-normal">{p.profile ? <Link to={playerPath({ pid: p.pid }, r.skey)} className={`text-primary font-semibold hover:text-brand-bright rounded ${FOCUS}`}>{p.name}</Link> : <span className="text-secondary">{p.name}</span>}</th>
                <td className="text-left text-muted text-caption">{POS_LABEL[p.pos] ?? p.pos}</td>
                <td className="text-right text-secondary">{p.apps}</td>
                {SQUAD_MEASURES.map(([k]) => <td key={k} className="text-right"><span className="text-primary">{num(p[k])}</span> <span className="inline-block w-8 text-caption text-muted">{share(p, k) && p[k] ? `${share(p, k).toFixed(0)}%` : ''}</span></td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="pt-2 text-caption text-muted">Names link to player profiles where the player has one (outfield, 600+ minutes in a season).</p>
    </section>
  )
}

const CAREER = [['dim:0', 'Control'], ['dim:1', 'Directness'], ['dim:2', 'Chances'], ['dim:3', 'Shot quality'], ['dim:4', 'Defending'], ['dim:5', 'Duels'],
  ['ppm', 'Points per match'], ['pos', 'Finish'], ['v:possession', 'Possession'], ['v:shots', 'Shots']]

function Career({ list, club, data, selected, onSelect }) {
  const [metric, setMetric] = useState('dim:0')
  const isDim = metric.startsWith('dim:')
  const pts = list.map(t => {
    const s = club.seasons.find(x => x.key === t.skey)
    let value
    if (isDim) value = t.dims[+metric.slice(4)]
    else if (metric === 'ppm') value = t.ppm
    else if (metric === 'pos') value = -t.pos
    else value = s.v[data.metrics.findIndex(m => m.key === metric.slice(2))]
    return { label: t.season, value, sub: `${LEAGUES[t.league]} · ${finishText(t, ordinal)}`, league: t.league, solid: !t.current }
  })
  const sel = list.findIndex(t => t.skey === selected)
  const fmtV = v => metric === 'pos' ? ordinal(-v) : metric === 'v:possession' ? `${v.toFixed(0)}%` : v.toFixed(isDim || metric === 'ppm' ? 2 : 1)
  return (
    <>
      <div className="pb-3">
        <h2 id="career" className="text-title-lg font-semibold text-primary">Season by season</h2>
        <p className="text-caption text-muted">{isDim ? 'Score against each season’s league: 0 is average.' : metric === 'pos' ? 'Final position (higher is better).' : 'Per match.'} Hollow dot: season in progress. Tap a season to open it.</p>
      </div>
      <div role="group" aria-label="Measure" className="flex flex-wrap gap-1 pb-3">
        {CAREER.map(([k, l]) => <button key={k} type="button" aria-pressed={metric === k} onClick={() => setMetric(k)}
          className={`h-btn-sm px-2.5 rounded-md text-caption font-semibold transition-colors duration-fast ${metric === k ? 'bg-brand-tint text-primary' : 'text-muted hover:text-primary'} ${FOCUS}`}>{l}</button>)}
      </div>
      <div className="tv-board rounded-2xl border border-border-strong p-3 sm:p-4">
        {pts.length > 1 ? <CareerChart points={pts} zero={isDim ? 0 : undefined} selected={sel} onSelect={i => onSelect(list[i].skey)} format={fmtV} unit="" />
          : <p className="py-12 text-center text-body text-muted">Only one season of {club.name} in our data so far.</p>}
      </div>
    </>
  )
}

