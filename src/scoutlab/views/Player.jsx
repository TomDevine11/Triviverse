import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { metricWeights, neighbours } from '../engine'
import { LEAGUES, POS, dimScores, fmt, loadPlayer, num, ordinal, playerPath, similarPath, surname, word } from '../lab'
import { FOCUS, buttonQuiet } from '../kit'
import { LEAGUE_COLOR } from '../palette'
import { Crest, Eyebrow, Explain } from '../ui'
import { loadClubs, teamPath } from '../teams'
import Fingerprint from '../charts/Fingerprint'
import CareerChart from '../charts/CareerChart'
import ShotMap from '../charts/ShotMap'
import Heatmap from '../charts/Heatmap'
import PlayerRecruit from './PlayerRecruit'
import CreateContent from '../studio/CreateContent'
import { plans } from '../studio/context'
import { idFromSlug } from '../slug'
import Share from '../Share'
import { remember } from '../recentStore'

const CAREER = [['dim:shooting', 'Shooting'], ['dim:creating', 'Creating'], ['dim:passing', 'Passing'], ['dim:carrying', 'On the ball'], ['dim:defending', 'Defending'],
  ['goals', 'Goals'], ['key_passes', 'Key passes'], ['dribbles', 'Dribbles'], ['passes', 'Passes'], ['tackles', 'Tackles'], ['x:xg', 'xG']]

export default function Player({ index }) {
  const { id: slug } = useParams()
  const id = idFromSlug(slug)
  const [sp, setSp] = useSearchParams()
  const [got, setGot] = useState({ id: null })
  useEffect(() => {
    let live = true
    loadPlayer(id).then(p => live && setGot({ id, p })).catch(() => live && setGot({ id, p: null }))
    return () => { live = false }
  }, [id])
  const player = got.id === id ? got.p : undefined

  if (player === undefined) return <div className="min-h-[70vh] grid place-items-center text-body-lg text-muted" role="status">Loading the player…</div>
  if (!player) return (
    <div className="min-h-[60vh] grid place-items-center text-center">
      <div><p className="text-body-lg text-secondary pb-4">We don’t have that player. Scout Lab covers outfield players with 270+ league minutes in a season.</p><Link to="/scout-lab" className={buttonQuiet}>Back to Scout Lab</Link></div>
    </div>
  )
  return <Profile key={id} player={player} index={index} sp={sp} setSp={setSp} />
}

function Profile({ player, index, sp, setSp }) {
  const { metrics, dims, extras } = index
  const seasons = player.seasons
  const main = seasons.filter(s => s.min >= index.showMinutes)
  const s = seasons.find(x => x.key === sp.get('season')) || main.at(-1) || seasons.at(-1)
  const rid = `${player.id}:${s.key}`
  const inIndex = index.byId.get(rid)
  const z = s.z.map(v => v == null ? null : v / index.qz)
  const ds = dimScores(z, metrics, dims)
  const pick = key => setSp(prev => { const n = new URLSearchParams(prev); n.set('season', key); return n }, { replace: true, preventScrollReset: true })
  const chips = useRef(null)
  useEffect(() => { // keep the chosen season's chip in view on narrow screens
    const el = chips.current?.querySelector('[aria-pressed="true"]')
    if (!el) return
    const box = chips.current, a = el.getBoundingClientRect(), b = box.getBoundingClientRect()
    box.scrollLeft += a.left - b.left - (b.width - a.width) / 2
  }, [s.key])
  useEffect(() => { document.title = `${player.name} stats ${s.season}: playing style, percentiles and similar players | Scout Lab` }, [player, s])
  useEffect(() => { remember({ path: playerPath({ pid: player.id, name: player.name }), name: player.name, sub: `${s.club.split(' / ').at(-1)} · ${s.season}` }) }, [player, s])

  const [clubs, setClubs] = useState(null)
  useEffect(() => { loadClubs().then(c => setClubs(new Map(c.map(x => [x.name, x])))).catch(() => {}) }, [])
  const bio = [player.nat, player.dob && `born ${new Date(player.dob).getFullYear()}`, player.height && `${player.height} cm`, player.foot && player.foot !== 'unknown' && `${player.foot}-footed`, player.now && `now at ${player.now}`].filter(Boolean)
  const shots = s.shots?.length ? s.shots : null

  return (
    <>
      <section className="pt-6 pb-6 border-b border-border">
        <div className="flex flex-wrap items-center gap-4">
          <Crest name={s.club.split(' / ').at(-1)} size={56} />
          <div className="min-w-0 flex-1">
            <Eyebrow>Player profile</Eyebrow>
            <h1 className="text-display-lg font-display text-primary leading-none">{player.name}</h1>
            <p className="mt-1 text-body text-secondary">{bio.join(' · ')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Share url={playerPath({ pid: player.id, name: player.name })} title={`${player.name}: stats and playing style`} type="player" />
            <CreateContent plan={plans.player({ pid: player.id, season: s.season })} />
          </div>
        </div>
        <div className="mt-5">
          <div className="pb-2 text-caption font-semibold text-muted">Season</div>
          <div ref={chips} role="group" aria-label="Season" className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
            {seasons.map(x => (
              <button key={x.key} type="button" aria-pressed={x.key === s.key} onClick={() => pick(x.key)}
                className={`shrink-0 flex flex-col items-start rounded-xl border px-3 py-1.5 text-left transition-colors duration-fast ${x.key === s.key ? 'border-brand-bright bg-brand-tint' : 'border-border hover:border-border-strong'} ${FOCUS}`}>
                <span className="flex items-center gap-1.5 text-title font-semibold text-primary tabular-nums"><i className="w-2 h-2 rounded-full" style={{ background: LEAGUE_COLOR[short(x.comp)] }} />{x.season}</span>
                <span className="text-caption text-muted whitespace-nowrap">{x.club.length > 22 ? `${x.club.slice(0, 20)}…` : x.club} · {num(x.min)}′</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {s.min < index.showMinutes && <p className="mt-6 rounded-xl border border-warn/40 bg-warn/10 px-4 py-3 text-body text-secondary"><b className="text-warn">Small sample.</b> {num(s.min)} minutes is too few to judge a style, so this season isn’t used for matching. The numbers are shown, but treat them lightly.</p>}

      <div className="grid gap-8 pt-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section aria-labelledby="fp" className="min-w-0">
          <h2 id="fp" className="text-title-lg font-semibold text-primary"><Explain id="fingerprint">Style fingerprint</Explain></h2>
          <p className="text-caption text-muted">{s.season} {s.comp}, {s.club.split(' / ').map((c, i) => <span key={c}>{i ? ' / ' : ''}{clubs?.get(c) ? <Link to={teamPath(clubs.get(c), s.key)} className={`text-secondary underline decoration-border-strong underline-offset-2 hover:text-primary rounded ${FOCUS}`}>{c}</Link> : c}</span>)} · {POS[s.pos]} · against the league’s regulars that season</p>
          <Fingerprint dims={dims} a={ds} size={360} className="max-w-[24rem] mx-auto mt-2" />
          <ul className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1.5">
            {dims.map((d, i) => <li key={d.key} className="flex items-baseline justify-between gap-2 border-b border-border pb-1.5">
              <span className="text-body text-secondary">{d.label}</span><span className="text-caption font-semibold text-primary">{word(ds[i])}</span>
            </li>)}
          </ul>
        </section>

        <section aria-labelledby="near" className="min-w-0">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="near" className="text-title-lg font-semibold text-primary"><Explain id="neighbours">Closest seasons, anywhere</Explain></h2>
            {inIndex && <Link to={similarPath(rid)} className={`text-title font-semibold text-brand-bright hover:text-primary rounded ${FOCUS}`}>Tune the search →</Link>}
          </div>
          {inIndex ? <Matches subject={inIndex} index={index} /> : <p className="py-10 text-body text-muted">Matching needs {index.showMinutes}+ minutes in the season.</p>}
        </section>
      </div>

      <PlayerRecruit rid={rid} pid={player.id} name={player.name} />

      <StatTable s={s} metrics={metrics} extras={extras} dims={dims} />

      <section aria-labelledby="career" className="pt-12">
        <Career seasons={seasons} index={index} selected={s.key} onSelect={pick} name={player.name} />
      </section>

      <section aria-labelledby="pitch" className="pt-12 grid gap-8 lg:grid-cols-2">
        <div className="min-w-0">
          <h2 id="pitch" className="text-title-lg font-semibold text-primary pb-1"><Explain id="xg">Shots, {s.season}</Explain></h2>
          {shots ? <>{!s.shotsFull && <p className="pb-2 text-caption text-warn">Some of this season’s matches have no shot data, so the map is incomplete.</p>}<ShotMap key={s.key} shots={shots} name={player.name} /></>
            : <Empty>No shots recorded for this season.</Empty>}
        </div>
        <div className="min-w-0">
          <h2 className="text-title-lg font-semibold text-primary pb-1"><Explain id="heatmap">Where they touched the ball</Explain></h2>
          {s.heat ? <><Heatmap heat={s.heat} name={player.name} season={s.season} /><p className="pt-2 text-caption text-muted">{num(s.heat.n)} touches, attacking left to right. Darker means more of them.</p></>
            : <Empty>No heatmap for {s.season} {s.comp}. The data provider has them for {heatNote(s.comp)}.</Empty>}
        </div>
      </section>

      {s.club.split(' / ').some(c => clubs?.get(c)) && <section className="pt-12 flex flex-wrap gap-3">
        {s.club.split(' / ').filter(c => clubs?.get(c)).map(c => <Link key={c} to={teamPath(clubs.get(c), s.key)} className={buttonQuiet}>{c} in {s.season}: the team’s profile</Link>)}
      </section>}
      {inIndex && <section className="pt-3 flex flex-wrap gap-3">
        <Link to={`/scout-lab/types?season=${s.key}&player=${encodeURIComponent(rid)}`} className={buttonQuiet}>See {surname(player.name)} on the {s.season} player-type map</Link>
        <Link to={`/scout-lab/explore?season=${s.key}&player=${encodeURIComponent(rid)}`} className={buttonQuiet}>Plot {surname(player.name)} in the stat explorer</Link>
      </section>}
    </>
  )
}

const short = comp => Object.keys(LEAGUES).find(k => LEAGUES[k] === comp)
const heatNote = comp => comp === 'Premier League' ? 'every Premier League season from 2018/19' : 'some recent seasons only'
const Empty = ({ children }) => <div className="aspect-[4/3] grid place-items-center rounded-2xl border border-dashed border-border-strong text-center px-6 text-body text-muted">{children}</div>

function Matches({ subject, index }) {
  const w = useMemo(() => metricWeights(index.metrics), [index])
  const res = useMemo(() => {
    const pool = index.players.filter(p => p.pid !== subject.pid && p.min >= index.refMinutes)
    return neighbours(subject, pool, { w, metrics: index.metrics }).slice(0, 6)
  }, [subject, index, w])
  return (
    <ol className="mt-2 border-t border-border">
      {res.map((r, i) => (
        <li key={r.player.id} className="border-b border-border">
          <Link to={similarPath(subject.id, r.player.id)} className={`grid grid-cols-[1.25rem_1.875rem_minmax(0,1fr)_auto] gap-x-3 items-center py-2.5 px-2 rounded-lg hover:bg-surface transition-colors duration-fast ${FOCUS}`}>
            <span className="text-title font-semibold text-muted tabular-nums text-right">{i + 1}</span>
            <Crest name={r.player.crest} size={30} />
            <span className="min-w-0"><b className="block truncate text-body-lg font-semibold text-primary">{r.player.name}</b>
              <span className="block truncate text-caption text-muted">{r.player.club} · {r.player.season} · {POS[r.player.pos]}</span></span>
            <span className="text-display-sm font-display text-primary tabular-nums">{Math.round(r.score)}</span>
          </Link>
        </li>
      ))}
    </ol>
  )
}

function StatTable({ s, metrics, extras, dims }) {
  const hasX = extras.map((m, i) => s.x[i] != null)
  return (
    <section aria-labelledby="stats" className="pt-12">
      <div className="flex flex-wrap items-baseline justify-between gap-3 pb-3">
        <h2 id="stats" className="text-title-lg font-semibold text-primary"><Explain id="percentile">Every number, {s.season}</Explain></h2>
        <p className="text-caption text-muted tabular-nums">{s.apps} apps ({s.starts} starts) · {num(s.min)} min · {s.goals} goals{s.pens ? ` (${s.pens} pen)` : ''} · {s.assists} assists{s.xg != null ? ` · ${s.xg} xG · ${s.xa} xA` : ''}</p>
      </div>
      <div className="grid gap-x-10 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
        {dims.map(d => (
          <div key={d.key} className="min-w-0">
            <h3 className="text-caption font-black tracking-[0.13em] uppercase text-muted pb-1">{d.label}</h3>
            <ul>{metrics.map((m, i) => m.dim === d.key && <StatRow key={m.key} m={m} v={s.v[i]} pct={s.pct[i]} />)}
              {extras.map((m, i) => m.dim === d.key && hasX[i] && <StatRow key={m.key} m={m} v={s.x[i]} pct={s.xpct[i]} extra />)}</ul>
          </div>
        ))}
      </div>
      <p className="pt-3 text-caption text-muted">Bars show the percentile against the league’s regulars (900+ minutes) that season. Blank means too few attempts to judge, never zero.</p>
    </section>
  )
}

function StatRow({ m, v, pct, extra }) {
  const bad = m.invert
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 items-center py-1.5 border-b border-border" title={m.definition}>
      <span className="text-body text-secondary truncate">{m.label}{extra && <span className="text-caption text-muted"> · extra</span>}</span>
      <span className="text-title font-semibold text-primary tabular-nums">{fmt(v, m)}</span>
      <span className="col-span-2 mt-1 flex items-center gap-2">
        <span className="relative flex-1 h-1.5 rounded-full bg-inert overflow-hidden">{pct != null && <i className={`lab-bar absolute inset-y-0 left-0 rounded-full ${bad ? 'bg-muted' : 'bg-brand-bright'}`} style={{ width: `${Math.max(2, pct)}%` }} />}</span>
        <span className="w-9 text-right text-caption text-muted tabular-nums">{pct == null ? '–' : ordinal(pct)}</span>
      </span>
    </li>
  )
}

function Career({ seasons, index, selected, onSelect, name }) {
  const [metric, setMetric] = useState('dim:creating')
  const { metrics, dims, extras } = index
  const list = seasons.filter(s => s.min >= 270)
  const pts = list.map(s => {
    let value
    if (metric.startsWith('dim:')) { const d = dims.findIndex(x => x.key === metric.slice(4)); value = dimScores(s.z.map(v => v == null ? null : v / index.qz), metrics, dims)[d] }
    else if (metric.startsWith('x:')) value = s.x[extras.findIndex(m => m.key === metric.slice(2))]
    else value = s.v[metrics.findIndex(m => m.key === metric)]
    return { label: s.season, value, sub: `${s.club}, ${s.comp} · ${num(s.min)} min`, league: short(s.comp), solid: s.min >= 900 }
  })
  const isDim = metric.startsWith('dim:')
  const sel = list.findIndex(s => s.key === selected)
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3 pb-3">
        <div>
          <h2 id="career" className="text-title-lg font-semibold text-primary">Career, season by season</h2>
          <p className="text-caption text-muted">{isDim ? 'Score against the league’s regulars: 0 is average, 1 is roughly the top sixth.' : 'Per 90 minutes.'} Hollow dots: under 900 minutes. Tap a season to open it.</p>
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-caption text-muted">{[...new Set(list.map(s => short(s.comp)))].map(l => <span key={l} className="flex items-center gap-1.5"><i className="w-2 h-2 rounded-full" style={{ background: LEAGUE_COLOR[l] }} />{LEAGUES[l]}</span>)}</div>
      </div>
      <div role="group" aria-label="Career measure" className="flex flex-wrap gap-1 pb-3">
        {CAREER.map(([k, l]) => <button key={k} type="button" aria-pressed={metric === k} onClick={() => setMetric(k)}
          className={`h-btn-sm px-2.5 rounded-md text-caption font-semibold transition-colors duration-fast ${metric === k ? 'bg-brand-tint text-primary' : 'text-muted hover:text-primary'} ${FOCUS}`}>{l}</button>)}
      </div>
      <div className="tv-board rounded-2xl border border-border-strong p-3 sm:p-4">
        {pts.length > 1 ? <CareerChart points={pts} zero={isDim ? 0 : undefined} selected={sel} onSelect={i => onSelect(list[i].key)} format={v => v.toFixed(isDim || metric === 'goals' || metric === 'x:xg' ? 2 : 1)} unit={isDim ? '' : 'per 90'} />
          : <p className="py-12 text-center text-body text-muted">Only one season of {name} in our data so far.</p>}
      </div>
    </>
  )
}

