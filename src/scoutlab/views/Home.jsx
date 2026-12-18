import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { dimScores, loadArch, loadPlayer, num, playerPath, similarPath, surname } from '../lab'
import { FOCUS, buttonPrimary, buttonQuiet } from '../kit'
import { LEAGUE_COLOR, MATCH, SUBJECT } from '../palette'
import { Crest, Eyebrow, Explain, Fold, PlayerSearch } from '../ui'
import { loadTeamDemo, teamComparePath } from '../teams'
import Orbit from '../charts/Orbit'
import Fingerprint from '../charts/Fingerprint'
import ShotMap from '../charts/ShotMap'
import Heatmap from '../charts/Heatmap'
import Scatter from '../charts/Scatter'
import PlayerMap from '../charts/PlayerMap'
import { AskBox } from '../ask/Ask'
import { askPath } from '../ask/suggestions'
import Recent from '../Recent'

const HERO_ORDER = ['Lamine Yamal', 'Erling Haaland', 'Florian Wirtz', 'Bruno Fernandes', 'Rodri', 'Alexander Isak', 'Kevin De Bruyne', 'Mohamed Salah', 'Jamal Musiala', 'Virgil van Dijk']
const SHOWCASE = 'Bukayo Saka'

// Cards in home.json carry standard scores multiplied by qz; this turns one into a player.
const decode = (c, qz) => ({ ...c, crest: c.club.split(' / ').at(-1), z: c.z.map(v => v == null ? null : v / qz) })

export default function Home({ home, index }) {
  const { meta } = home
  const dims = meta.dimensions, metrics = meta.metrics
  const hero = useMemo(() => HERO_ORDER.map(n => home.hero.find(h => h.subject.name === n)).filter(Boolean)
    .map(h => ({ subject: decode(h.subject, meta.qz), matches: h.matches.map(m => ({ player: decode(m, meta.qz), score: m.score })) })), [home, meta.qz])
  return (
    <>
      <Recent />
      <AskBand />
      <Hero hero={hero} dims={dims} metrics={metrics} index={index} twin={meta.twin} cov={home.coverage} />
      <Proof cov={home.coverage} />
      <Discoveries home={home} dims={dims} metrics={metrics} />
      <TeamDemo />
      <Windows index={index} />
      <Trust twin={meta.twin} cov={home.coverage} />
    </>
  )
}

// ── 0. Ask: the front door. A question in, an analytical report out ─────────────────────

const ASK_STARTERS = ['Who was Neymar’s closest statistical match in 2025/26?', 'Why has Manchester City’s performance changed between 2024/25 and 2025/26?', 'Who should Manchester United sign to improve their midfield?', 'Which teams have the most unusual playing styles?']

function AskBand() {
  return (
    <section aria-labelledby="ask-title" className="relative mt-6 rounded-3xl border border-border-strong tv-board px-5 py-7 sm:px-9 sm:py-9 overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute -top-24 -right-24 w-80 h-80 rounded-full bg-brand/20 blur-3xl" />
      <div className="relative grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center">
        <div>
          <Eyebrow>New · Ask Scout Lab</Eyebrow>
          <h2 id="ask-title" className="mt-2 text-display-md font-display text-primary text-balance">Ask a question. Get the analysis.</h2>
          <p className="mt-2 text-body-lg text-secondary max-w-[44ch]">Players, teams, styles, the market. Every answer is a report built from the data, with the charts and method shown.</p>
        </div>
        <div className="min-w-0">
          <AskBox placeholder="e.g. Who played most like Salah at 23?" />
          <div className="mt-3 flex flex-wrap gap-x-1 gap-y-1 -ml-2">
            {ASK_STARTERS.map(q => <Link key={q} to={askPath(q)} className={`px-2 py-1 rounded-md text-caption font-semibold text-brand-bright hover:text-primary hover:bg-brand-tint transition-colors ${FOCUS}`}>{q}</Link>)}
          </div>
        </div>
      </div>
    </section>
  )
}

// ── 1. The hero: a working similarity search, before anyone clicks anything ────────────

function Hero({ hero, dims, metrics, index, twin, cov }) {
  const [at, setAt] = useState(0), [picked, setPicked] = useState(null)
  const navigate = useNavigate()
  const h = hero[at]
  const chosen = h.matches.find(m => m.player.id === picked) || h.matches[0]
  const sd = dimScores(h.subject.z, metrics, dims), md = dimScores(chosen.player.z, metrics, dims)
  const choose = i => { setAt(i); setPicked(null) }
  return (
    <section aria-labelledby="hero-title" className="grid gap-8 lg:gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-center pt-8 pb-12 lg:pt-12">
      <div className="min-w-0">
        <Eyebrow>Football analytics you can play with</Eyebrow>
        <h1 id="hero-title" className="mt-3 text-display-lg font-display text-primary text-balance">Every player leaves a fingerprint</h1>
        <p className="mt-4 text-body-lg text-secondary max-w-[46ch]">
          We turned {num(cov.matches)} matches from Europe’s top five leagues into a style profile for every player, season by season since 2015.
          Pick a star and see who has played the same way, in any league, in any year.
        </p>
        <div className="mt-6">
          <div className="pb-2 text-caption font-semibold text-muted">Try one</div>
          <div role="group" aria-label="Example players" className="flex flex-wrap gap-1.5">
            {hero.map((x, i) => (
              <button key={x.subject.id} type="button" aria-pressed={i === at} onClick={() => choose(i)}
                className={`h-btn px-3 rounded-full border text-title font-semibold transition-colors duration-fast ${i === at ? 'border-brand-bright bg-brand-tint text-primary' : 'border-border text-secondary hover:text-primary hover:border-border-strong'} ${FOCUS}`}>
                {surname(x.subject.name)}
              </button>
            ))}
          </div>
          <div className="mt-4 max-w-sm">
            {index ? <PlayerSearch players={index.people} placeholder="…or search any player" onPick={p => navigate(playerPath(p))} />
              : <div className="h-btn-lg rounded-xl border border-border bg-board grid items-center px-4 text-body text-muted">Loading every player…</div>}
          </div>
        </div>
      </div>

      <div className="min-w-0 tv-board rounded-3xl border border-border-strong p-3 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-1">
          <div className="min-w-0">
            <div className="text-title font-semibold text-primary"><Explain id="neighbours">{h.subject.name}’s 8 closest seasons</Explain></div>
            <div className="text-caption text-muted">{h.subject.club}, {h.subject.season} · compared with {num(cov.regulars)} regular seasons</div>
          </div>
          <span className="text-caption text-muted">Centre = closer</span>
        </div>
        <Orbit subject={h.subject} results={h.matches} metrics={metrics} dims={dims} selfScore={twin.self} selectedId={chosen.player.id} onSelect={setPicked} />
        <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] sm:grid-cols-[9.5rem_minmax(0,1fr)] gap-4 items-center border-t border-border pt-4 px-1">
          <div className="self-start sm:self-center"><Fingerprint dims={dims} a={sd} b={md} size={220} labels={false} names={[h.subject.name, chosen.player.name]} /></div>
          <div className="min-w-0">
            <div className="flex items-baseline gap-3">
              <span className="text-display-md font-display text-primary tabular-nums">{chosen.score}</span>
              <span className="min-w-0 text-body text-secondary"><Explain id="score" align="right">match score</Explain> with <b className="text-primary">{chosen.player.name}</b>, {chosen.player.club} {chosen.player.season}</span>
            </div>
            <p className="mt-1 text-caption text-muted"><Swatch c={SUBJECT} /> {surname(h.subject.name)} <Swatch c={MATCH} className="ml-2" /> {surname(chosen.player.name)}. {pairLine(dims, sd, md)}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link to={similarPath(h.subject.id, chosen.player.id)} className={buttonPrimary}>See why they match</Link>
              <Link to={playerPath(h.subject, h.subject.id.split(':')[1])} className={buttonQuiet}>{surname(h.subject.name)}’s profile</Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

const Swatch = ({ c, className = '' }) => <i aria-hidden="true" className={`inline-block w-2.5 h-2.5 rounded-sm align-baseline ${className}`} style={{ background: c }} />

function pairLine(dims, a, b) {
  const both = dims.map((d, i) => ({ d, a: a[i], b: b[i] })).filter(x => x.a != null && x.b != null)
  const shared = both.filter(x => x.a > 0.35 && x.b > 0.35).sort((x, y) => Math.min(y.a, y.b) - Math.min(x.a, x.b))
  const gap = both.sort((x, y) => Math.abs(y.a - y.b) - Math.abs(x.a - x.b))[0]
  const s = shared.length ? `Both strong in ${shared.slice(0, 2).map(x => x.d.label.toLowerCase()).join(' and ')}.` : 'No shared standout area.'
  return gap && Math.abs(gap.a - gap.b) > 0.5 ? `${s} Biggest gap: ${gap.d.label.toLowerCase()}.` : s
}

// ── 2. Scale, and exactly where the data reaches ─────────────────────────────

function Proof({ cov }) {
  const stats = [[cov.matches, 'matches with player stats'], [cov.performances, 'player appearances'], [cov.shots, 'shots mapped'], [cov.players, 'players'], [cov.heatmaps, 'season heatmaps']]
  const years = Array.from({ length: 13 }, (_, i) => 2014 + i)
  return (
    <section aria-labelledby="proof" className="border-y border-border py-10">
      <h2 id="proof" className="sr-only">How much data</h2>
      <dl className="grid grid-cols-2 sm:grid-cols-5 gap-y-6 gap-x-4">
        {stats.map(([n, l]) => <div key={l}><dt className="order-2 text-caption text-muted">{l}</dt><dd className="text-display-md font-display text-primary tabular-nums"><Count to={n} /></dd></div>)}
      </dl>
      <div className="mt-8">
        <table className="w-full table-fixed border-separate border-spacing-[2px] sm:border-spacing-[3px] text-caption">
          <caption className="text-left text-title font-semibold text-primary pb-2">What we have, league by league <span className="font-normal text-muted">· 2026/27 is to mid-December</span></caption>
          <thead><tr><th className="w-9 sm:w-32"><span className="sr-only">League</span></th><>{years.map(y => <th key={y} scope="col" className="font-semibold text-muted tabular-nums text-center"><span className="sm:hidden" aria-hidden="true">’{String(y).slice(2)}</span><span className="max-sm:sr-only">{String(y).slice(2)}/{String(y + 1).slice(2)}</span></th>)}</></tr></thead>
          <tbody>{cov.leagues.map(l => (
            <tr key={l.short}>
              <th scope="row" className="text-left font-semibold text-secondary whitespace-nowrap pr-1 sm:pr-2"><span className="sm:hidden" aria-hidden="true">{l.short}</span><span className="max-sm:sr-only">{l.name}</span></th>
              {years.map(y => {
                const s = `${y}/${String(y + 1).slice(2)}`, have = s >= l.first, xg = l.xg && s >= l.xg, heat = l.heat.includes(s), part = l.partial?.includes(s)
                if (part) return <td key={y} title={`${l.name} ${s}: team data only (player stats for too few matches)`} className="h-7 rounded-md lab-partial border border-border"><span className="sr-only">team data only</span></td>
                return <td key={y} title={have ? `${l.name} ${s}: player stats and shots${xg ? ', xG' : ''}${heat ? ', heatmaps' : ''}` : `${l.name} ${s}: not covered`}
                  className={`h-7 rounded-md text-center align-middle ${have ? 'bg-brand-tint' : 'bg-board border border-border'}`}>
                  {have && <span className="inline-flex flex-col sm:flex-row gap-0.5 items-center">{xg && <i className="w-1.5 h-1.5 rounded-full bg-success-bright" />}{heat && <i className="w-1.5 h-1.5 rounded-sm bg-brand-bright" />}</span>}
                  <span className="sr-only">{have ? `stats${xg ? ', xG' : ''}${heat ? ', heatmap' : ''}` : 'none'}</span>
                </td>
              })}
            </tr>))}
          </tbody>
        </table>
        <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-caption text-muted">
          <span className="flex items-center gap-1.5"><i className="w-3 h-3 rounded bg-brand-tint" />Player stats and shot locations</span>
          <span className="flex items-center gap-1.5"><i className="w-1.5 h-1.5 rounded-full bg-success-bright" />Expected goals (xG)</span>
          <span className="flex items-center gap-1.5"><i className="w-1.5 h-1.5 rounded-sm bg-brand-bright" />Season heatmaps</span>
          {cov.partial?.length > 0 && <span className="flex items-center gap-1.5"><i className="w-3 h-3 rounded lab-partial border border-border" />Team data only: {cov.partial.map(p => `${p.comp} ${p.season} has player stats for ${p.usable} of ${p.fixtures} matches`).join('; ')}</span>}
        </p>
      </div>
    </section>
  )
}

/** Counts up once, when it first scrolls into view. */
// Plain numbers: they must be right for crawlers, screenshots and reduced motion alike.
const Count = ({ to }) => <span>{num(to)}</span>

// ── 3. Discoveries: findings calculated from the data, each one a door in ─────────

const TABS = [
  { key: 'echoes', label: 'Echoes', title: 'Today’s players, and the past season closest to theirs', blurb: 'For regulars in 2025/26, the most similar season by anyone from 2014/15 to 2018/19. Defenders’ profiles match most closely, so we show a mix of positions.' },
  { key: 'young', label: 'Same age', title: 'Young players, and the stars they resemble at the same age', blurb: 'Regulars aged 21 or under in 2025/26, matched only against well-known players’ seasons at exactly the same age.' },
  { key: 'unique', label: 'One of a kind', title: 'The seasons nobody else has come close to', blurb: 'Well-known players whose closest match anywhere, from more than 11,000 regular seasons, is still a long way off.' },
  { key: 'reinventions', label: 'Reinventions', title: 'The biggest change from one season to the next', blurb: 'The same player in back-to-back seasons, with the lowest match score between the two.' },
  { key: 'records', label: 'Records', title: 'The most extreme seasons in the data', blurb: 'Highest per-90 numbers for regulars (1,800+ minutes) since 2014/15, and the biggest gap between goals and expected goals.' },
]
const RECORD = {
  dribbles: ['dribbles completed per 90'], key_passes: ['key passes per 90'], tackles: ['tackles per 90, possession-adjusted'],
  aerials: ['headers won per 90'], interceptions: ['interceptions per 90, possession-adjusted'], shots: ['shots per 90'], beat_xg: ['more goals than xG'],
}

function Discoveries({ home, dims, metrics }) {
  const [tab, setTab] = useState('echoes')
  const t = TABS.find(x => x.key === tab)
  return (
    <section aria-labelledby="disc" className="pt-14">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5">
        <div className="max-w-[62ch]">
          <Eyebrow>Found in the data</Eyebrow>
          <h2 id="disc" className="mt-2 text-display-md font-display text-primary">{t.title}</h2>
          <p className="mt-2 text-body text-secondary">{t.blurb}</p>
        </div>
        <div role="tablist" aria-label="Discoveries" className="flex flex-wrap gap-1 rounded-xl border border-border bg-board p-1">
          {TABS.map(x => <button key={x.key} type="button" role="tab" aria-selected={tab === x.key} onClick={() => setTab(x.key)}
            className={`h-btn px-3 rounded-lg text-title font-semibold transition-colors duration-fast ${tab === x.key ? 'bg-brand-tint text-primary' : 'text-muted hover:text-primary'} ${FOCUS}`}>{x.label}</button>)}
        </div>
      </div>
      <div role="tabpanel" aria-label={t.label} key={tab} className="lab-pop grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tab === 'records' ? home.records.map(r => <RecordCard key={r.key} r={r} />)
          : home[tab].slice(0, 8).map(e => <PairCard key={e.a.id + e.b.id} e={e} kind={tab} dims={dims} metrics={metrics} qz={home.meta.qz} />)}
      </div>
    </section>
  )
}

function PairCard({ e, kind, dims, metrics, qz }) {
  const a = decode(e.a, qz), b = decode(e.b, qz)
  const same = kind === 'reinventions'
  const label = { echoes: 'closest past season', young: 'at the same age', unique: 'even the closest is far', reinventions: 'match with the year before' }[kind]
  return (
    <Link to={similarPath(same ? b.id : a.id, same ? a.id : b.id)} className={`group flex flex-col rounded-2xl border border-border bg-surface/60 p-4 hover:border-brand-bright/60 hover:bg-surface transition-colors duration-fast ${FOCUS}`}>
      <div className="flex items-center gap-3">
        <div className="w-24 shrink-0"><Fingerprint dims={dims} a={dimScores(a.z, metrics, dims)} b={dimScores(b.z, metrics, dims)} size={160} labels={false} names={[a.name, b.name]} /></div>
        <div className="min-w-0">
          <div className="text-display-md font-display text-primary tabular-nums leading-none">{e.score}</div>
          <div className="text-caption text-muted">{label}</div>
        </div>
      </div>
      <div className="mt-3 space-y-2">
        <Who p={a} c={SUBJECT} />
        <Who p={b} c={MATCH} />
      </div>
      {e.shift && <p className="mt-3 text-caption text-secondary">Changed most: {e.shift.slice(0, 2).map(s => `${s.z > 0 ? 'more' : 'fewer'} ${metrics.find(m => m.key === s.key).label.toLowerCase()}`).join(', ')}.</p>}
      <span className="mt-auto pt-3 text-caption font-semibold text-brand-bright group-hover:text-primary">Compare them →</span>
    </Link>
  )
}

const Who = ({ p, c }) => (
  <div className="flex items-center gap-2.5 min-w-0">
    <i aria-hidden="true" className="w-1 self-stretch rounded-full" style={{ background: c }} />
    <Crest name={p.crest} size={26} />
    <span className="min-w-0"><b className="block truncate text-title text-primary">{p.name}</b><span className="block truncate text-caption text-muted">{p.club} · {p.season}{p.age ? ` · age ${p.age}` : ''}</span></span>
  </div>
)

function RecordCard({ r }) {
  const p = { ...r, crest: r.club.split(' / ').at(-1) }
  return (
    <Link to={playerPath({ pid: r.id.split(':')[0], name: r.name }, r.id.split(':')[1])} className={`group flex flex-col rounded-2xl border border-border bg-surface/60 p-4 hover:border-brand-bright/60 hover:bg-surface transition-colors duration-fast ${FOCUS}`}>
      <div className="text-display-md font-display text-primary tabular-nums">{r.key === 'beat_xg' ? `+${r.value}` : r.value.toFixed(2)}</div>
      <div className="text-caption text-muted">{RECORD[r.key][0]}{r.key === 'beat_xg' && ` (${r.goals} from ${r.xg} xG)`}</div>
      <div className="mt-4"><Who p={p} c={LEAGUE_COLOR[r.league]} /></div>
      <span className="mt-auto pt-3 text-caption font-semibold text-brand-bright group-hover:text-primary">Open the profile →</span>
    </Link>
  )
}

// ── 4. Three more windows into the same data, each a live sample ─────────────────

// ── Teams: the same idea for clubs ───────────────────────────────────────────

function TeamDemo() {
  const [demo, setDemo] = useState(null), [k, setK] = useState(0)
  useEffect(() => { loadTeamDemo().then(setDemo).catch(() => {}) }, [])
  if (!demo?.pairs.length) return null
  const p = demo.pairs[k]
  return (
    <section aria-labelledby="teams-demo" className="py-12 border-t border-border">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-center">
        <div className="min-w-0">
          <Eyebrow>Team Lab</Eyebrow>
          <h2 id="teams-demo" className="mt-2 text-display-md font-display text-primary text-balance">Teams leave fingerprints too</h2>
          <p className="mt-3 text-body-lg text-secondary max-w-[46ch]">Every top-five team-season, scored on how it played rather than how well. Pick a club and see its closest team-season ever, from any league.</p>
          <div role="group" aria-label="Example teams" className="mt-5 flex flex-wrap gap-1.5">
            {demo.pairs.map((x, i) => <button key={x.a.id} type="button" aria-pressed={i === k} onClick={() => setK(i)}
              className={`inline-flex items-center gap-2 h-btn-sm pl-1 pr-2.5 rounded-full border text-caption font-semibold transition-colors duration-fast ${i === k ? 'border-brand-bright bg-brand-tint text-primary' : 'border-border text-secondary hover:text-primary hover:border-border-strong'} ${FOCUS}`}>
              <Crest name={x.a.crest} size={20} />{x.a.name} {x.a.season.slice(2)}</button>)}
          </div>
          <Link to="/scout-lab/teams" className={`${buttonPrimary} mt-6`}>Open the team style map</Link>
        </div>
        <Link to={teamComparePath(p.a.id, p.b.id)} className={`tv-board block rounded-2xl border border-border-strong p-4 sm:p-6 hover:border-brand-bright transition-colors duration-fast ${FOCUS}`}>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <TeamSide t={p.a} color={SUBJECT} right />
            <div className="text-center"><div className="text-display-md font-display text-primary tabular-nums">{p.score}</div><div className="text-caption text-muted">style match</div></div>
            <TeamSide t={p.b} color={MATCH} />
          </div>
          <Fingerprint dims={demo.dims} a={p.a.dims} b={p.b.dims} size={320} names={[`${p.a.name} ${p.a.season}`, `${p.b.name} ${p.b.season}`]} className="max-w-[19rem] mx-auto mt-2" />
          <p className="text-center text-caption text-muted">{p.a.ppm.toFixed(2)} v {p.b.ppm.toFixed(2)} points a game · compare them in full →</p>
        </Link>
      </div>
    </section>
  )
}

function TeamSide({ t, color, right }) {
  return (
    <div className={`min-w-0 flex flex-col gap-1.5 ${right ? 'items-end text-right' : 'items-start'}`}>
      <Crest name={t.crest} size={36} />
      <b className="text-title font-bold text-primary text-balance leading-tight">{t.name}</b>
      <span className="h-1 w-8 rounded-full" style={{ background: color }} />
      <span className="text-caption text-muted">{t.season} · {['', '1st', '2nd', '3rd'][t.pos] ?? `${t.pos}th`}</span>
    </div>
  )
}

function Windows({ index }) {
  const [saka, setSaka] = useState(null), [arch, setArch] = useState(null)
  const showcase = index?.people.find(p => p.name === SHOWCASE)
  useEffect(() => { if (showcase) loadPlayer(showcase.pid).then(setSaka) }, [showcase])
  useEffect(() => { loadArch('2025-26-PL').then(setArch) }, [])
  const best = saka?.seasons.filter(s => s.comp === 'Premier League' && s.shots && s.heat).at(-1)
  return (
    <section aria-labelledby="windows" className="pt-16">
      <Eyebrow>Go deeper</Eyebrow>
      <h2 id="windows" className="mt-2 text-display-md font-display text-primary">Three more ways in</h2>
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Window to={showcase ? playerPath(showcase) : '/scout-lab'} title="Player profiles" cta={`Open ${SHOWCASE}’s profile`}
          text="Every season of a career: style fingerprint, closest matches, where they shot from and where they touched the ball.">
          {best ? <div className="grid grid-cols-2 gap-2 items-end"><ShotMap shots={best.shots} name={SHOWCASE} compact /><div><Heatmap heat={best.heat} name={SHOWCASE} season={best.season} /><p className="pt-1 text-caption text-muted">{SHOWCASE}, {best.season}</p></div></div> : <Placeholder />}
        </Window>
        <Window to="/scout-lab/types" title="Player types" cta="Explore the map"
          text="An algorithm sorts a league’s regulars into styles without being told anyone’s position. Watch it work, round by round.">
          {arch ? <MiniMap arch={arch} index={index} /> : <Placeholder />}
        </Window>
        <Window to="/scout-lab/explore" title="Stat explorer" cta="Plot your own"
          text="Put any two stats against each other for any league and season, and find the players who break the pattern.">
          {arch && index ? <MiniScatter arch={arch} index={index} /> : <Placeholder />}
        </Window>
      </div>
    </section>
  )
}

const Placeholder = () => <div className="aspect-[4/3] rounded-xl bg-board animate-pulse" />

function Window({ to, title, text, cta, children }) {
  return (
    <Link to={to} className={`group flex flex-col rounded-3xl border border-border-strong tv-board p-4 sm:p-5 hover:border-brand-bright/60 transition-colors duration-fast ${FOCUS}`}>
      <div className="min-h-[11rem] grid items-center" aria-hidden="true">{children}</div>
      <h3 className="mt-4 text-title-lg font-semibold text-primary">{title}</h3>
      <p className="mt-1 text-body text-secondary">{text}</p>
      <span className="mt-auto pt-4 text-title font-semibold text-brand-bright group-hover:text-primary">{cta} →</span>
    </Link>
  )
}

function MiniMap({ arch, index }) {
  const pop = arch.populations.ALL, sol = pop.solutions['6']
  const players = pop.ids.map(id => index?.byId.get(id) || { id, name: '', crest: '' })
  return <PlayerMap players={players} xy={pop.xy} labels={sol.labels} centers={sol.groups} groups={sol.groups} focusGroup={null} selectedId={null} onSelect={() => {}} tip={() => []} axes={null} compact />
}

function MiniScatter({ arch, index }) {
  const pop = arch.populations.ALL, mk = index.metrics, xi = mk.findIndex(m => m.key === 'dribbles'), yi = mk.findIndex(m => m.key === 'key_passes')
  const pts = pop.ids.map((id, n) => ({ id, x: pop.v[n][xi], y: pop.v[n][yi], name: index.byId.get(id)?.name ?? '', sub: '', short: surname(index.byId.get(id)?.name ?? '') })).filter(p => p.x != null && p.y != null)
  const top = new Set([...pts].sort((a, b) => b.x + b.y * 2 - (a.x + a.y * 2)).slice(0, 3).map(p => p.id))
  return <Scatter points={pts} xLabel="Dribbles" yLabel="Key passes" fx={v => v.toFixed(1)} fy={v => v.toFixed(1)} marked={top} colorOf={() => LEAGUE_COLOR.PL} label="Dribbles against key passes, Premier League 2025/26" />
}

// ── 5. How far to trust it ──────────────────────────────────────────────────

function Trust({ twin, cov }) {
  return (
    <section aria-labelledby="trust" className="pt-16">
      <h2 id="trust" className="text-display-md font-display text-primary pb-3">How far to trust it</h2>
      <Fold title="Can it recognise a player from numbers alone?" open>
        <p>We split every regular’s 2024/25 season into odd and even matches, then asked: is a player’s closest match their own other half? Among {num(twin.n)} half-seasons from all five leagues, it picked the right one first <b className="text-primary">{Math.round(twin.top1 * 100)}%</b> of the time, and in the top five <b className="text-primary">{Math.round(twin.top5 * 100)}%</b>. Guessing would manage {(twin.chance * 100).toFixed(2)}%.</p>
        <p>A player against their own other half typically scores {twin.self}. So a match score in the 50s and 60s between two different players is genuinely close.</p>
      </Fold>
      <Fold title="Where the numbers come from">
        <p>Match-by-match player stats, shot locations and season heatmaps from TheStatsAPI, for the Premier League from {cov.leagues[0].first} and La Liga, Serie A, the Bundesliga and Ligue 1 from 2020/21. We calculate every rate, score and comparison ourselves.</p>
        <p>Expected goals (xG) start in 2022/23, so we leave xG out of the similarity search and only show it where it exists. Heatmaps cover some seasons, not all: the grid above shows which.</p>
      </Fold>
      <Fold title="What it can’t tell you">
        <p>These are on-the-ball numbers. Pressing, off-the-ball runs and positioning aren’t in the data. Each player is measured against their own league and season, so a match means a similar role and style, not equal quality.</p>
      </Fold>
    </section>
  )
}

