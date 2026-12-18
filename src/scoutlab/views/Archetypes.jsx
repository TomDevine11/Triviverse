import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { LEAGUES, archSeasons, loadArch, playerPath, similarPath } from '../lab'
import { featureMatrix, kmeansSteps, project, squaredDistance, whyGroup } from '../engine'
import { fmt, surname } from '../lab'
import { FOCUS, buttonPrimary, buttonQuiet } from '../kit'
import { Crest, Explain, Fold, Meta, PlayerSearch, Segmented } from '../ui'
import PlayerMap, { GroupMark } from '../charts/PlayerMap'

const DEFAULT_K = { ALL: 7, DEF: 4, MID: 5, FWD: 4 }
const POPS = [{ value: 'ALL', label: 'Everyone' }, { value: 'DEF', label: 'Defenders' }, { value: 'MID', label: 'Midfielders' }, { value: 'FWD', label: 'Forwards' }]
const STEP_MS = 1000, LATE_STEP_MS = 450 // slow while the big moves happen

const SEASON_KEYS = [...archSeasons].sort((a, b) => b.localeCompare(a))
const DEFAULT_SEASON = SEASON_KEYS.find(k => k.startsWith('2025-26-PL')) || SEASON_KEYS[0]

/** Loads the chosen league-season's model, then draws the map. */
export default function Archetypes({ data }) {
  const [sp, setSp] = useSearchParams()
  const skey = SEASON_KEYS.includes(sp.get('season')) ? sp.get('season') : DEFAULT_SEASON
  const [arch, setArch] = useState(null)
  useEffect(() => { let live = true; loadArch(skey).then(a => live && setArch(a)); return () => { live = false } }, [skey])
  const ready = arch?.key === skey ? arch : null
  const change = v => setSp(prev => { const n = new URLSearchParams(prev); n.set('season', v); n.delete('player'); n.delete('k'); return n }, { replace: true, preventScrollReset: true })
  return (
    <>
      <section className="pt-6 pb-4">
        <h1 className="text-display-lg font-display text-primary text-balance">What kinds of player are there?</h1>
        <p className="mt-2 text-body-lg text-secondary max-w-[62ch]">An algorithm sorts one league-season’s regulars by how they play, without being told anyone’s position. The group names come from what each group does most.</p>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1.5 text-caption font-semibold text-secondary">League
            <select value={skey.slice(8)} onChange={e => change(SEASON_KEYS.find(k => k.endsWith(e.target.value) && k.startsWith(skey.slice(0, 7))) || SEASON_KEYS.find(k => k.endsWith(e.target.value)))}
              className={`h-btn rounded-lg border border-border-strong bg-board px-3 text-body text-primary ${FOCUS}`}>
              {Object.entries(LEAGUES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select></label>
          <label className="flex flex-col gap-1.5 text-caption font-semibold text-secondary">Season
            <select value={skey} onChange={e => change(e.target.value)} className={`h-btn rounded-lg border border-border-strong bg-board px-3 text-body text-primary tabular-nums ${FOCUS}`}>
              {SEASON_KEYS.filter(k => k.endsWith(skey.slice(8))).map(k => <option key={k} value={k}>{k.slice(0, 7).replace('-', '/')}</option>)}
            </select></label>
        </div>
      </section>
      {ready ? <TypeMap key={skey} data={data} arch={ready} skey={skey} sp={sp} setSp={setSp} /> : <div className="min-h-[60vh] grid place-items-center text-body text-muted" role="status">Loading the map…</div>}
    </>
  )
}

function TypeMap({ data, arch, skey, sp, setSp }) {
  const popKey = arch.populations[sp.get('pop')] ? sp.get('pop') : 'ALL'
  const pop = arch.populations[popKey]
  const ks = Object.keys(pop.solutions).map(Number)
  const k = ks.includes(Number(sp.get('k'))) ? Number(sp.get('k')) : DEFAULT_K[popKey]
  const sol = pop.solutions[k]
  const selected = data.byId.get(sp.get('player'))
  const selIdx = selected ? pop.ids.indexOf(selected.id) : -1
  const [group, setGroup] = useState(null)
  const [step, setStep] = useState(null) // null = finished result, otherwise the replay frame
  const side = useRef(null)
  const { metrics } = data

  const set = patch => setSp(prev => {
    const n = new URLSearchParams(prev)
    for (const [key, v] of Object.entries(patch)) v == null ? n.delete(key) : n.set(key, v)
    return n
  }, { replace: true, preventScrollReset: true })

  const players = useMemo(() => pop.ids.map((id, n) => ({ ...data.byId.get(id), v: pop.v[n] })), [pop, data])
  const X = useMemo(() => featureMatrix(pop.v, pop, data.weights, data.clip), [pop, data])
  // The same K-Means scikit-learn ran, step by step, from the same starting players.
  const steps = useMemo(() => kmeansSteps(X, sol.init), [X, sol])
  const frame = step == null ? steps.at(-1) : steps[Math.min(step, steps.length - 1)]
  const centers2d = useMemo(() => frame.centers.map(c => project(c, pop.pca)), [frame, pop])

  useEffect(() => {
    if (step == null) return
    const t = setTimeout(() => setStep(s => s == null ? null : s + 1 >= steps.length ? null : s + 1), step < 4 ? STEP_MS : LATE_STEP_MS)
    return () => clearTimeout(t)
  }, [step, steps])

  const axes = useMemo(() => {
    const ends = l => {
      const r = l.map((v, i) => ({ v: v / Math.sqrt(data.weights[i]), m: metrics[i] })).sort((a, b) => b.v - a.v)
      const phrase = (xs, side) => { const s = xs.slice(0, 2).map(x => x.m[side]).join(', '); return s[0].toUpperCase() + s.slice(1) }
      // The low end: stats that rise in the other direction, or simply less of the first two.
      return [r.at(-1).v < -0.5 * r[0].v ? phrase([...r].reverse(), 'hi') : phrase(r, 'lo'), phrase(r, 'hi')]
    }
    return { x: ends(pop.pca.loadings[0]), y: ends(pop.pca.loadings[1]) }
  }, [pop, data.weights, metrics])

  const top = i => sol.groups[i].z.map((z, j) => ({ z, m: metrics[j], j })).sort((a, b) => Math.abs(b.z) - Math.abs(a.z))
  const tip = p => {
    const g = frame.labels[pop.ids.indexOf(p.id)]
    return (step == null ? top(g).slice(0, 4) : metrics.map((m, j) => ({ m, j })).filter(x => ['key_passes', 'shots', 'tackles', 'touches'].includes(x.m.key)))
      .map(({ m, j }) => ({ label: m.short, value: fmt(p.v[j], m) }))
  }
  const change = patch => { setGroup(null); setStep(null); set(patch) }
  const pickPlayer = id => { setGroup(null); set({ player: id }); if (window.innerWidth < 1024) requestAnimationFrame(() => side.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })) }
  const pickGroup = g => { setGroup(g); set({ player: null }) }

  return (
    <>
      <p className="pb-5 text-body text-secondary max-w-[62ch]">
        {pop.ids.length} {popKey === 'ALL' ? 'regulars' : pop.label.toLowerCase()} with 900+ minutes in {skey.slice(0, 7).replace('-', '/')} {LEAGUES[skey.slice(8)]}. {popKey === 'ALL' ? 'It was never told anyone’s position.' : 'Same listed position, very different jobs.'}
      </p>

      <div className="flex flex-wrap items-end gap-x-8 gap-y-4 pb-5">
        <div className="w-full sm:w-auto"><div className="pb-1.5 text-title font-semibold text-primary"><Explain id="clustering">Players</Explain></div>
          <Segmented label="Players" value={popKey} onChange={v => change({ pop: v === 'ALL' ? null : v, k: null, player: null })} options={POPS} /></div>
        <div><div className="pb-1.5 text-title font-semibold text-primary"><Explain id="chooseK">Number of groups <span className="text-caption font-normal text-muted tabular-nums">({Math.round(sol.stability * 100)}% repeatable)</span></Explain></div>
          <div role="group" aria-label="Number of groups" className="flex gap-1">
            {ks.map(n => (
              <button key={n} type="button" aria-pressed={n === k} onClick={() => change({ k: n === DEFAULT_K[popKey] ? null : n })} title={`${Math.round(pop.solutions[n].stability * 100)}% repeatable`}
                className={`relative w-11 h-[2.875rem] pb-1 rounded-lg border text-title font-bold tabular-nums transition-colors duration-fast ${n === k ? 'border-brand-bright bg-brand-tint text-primary' : 'border-border bg-board text-muted hover:text-primary'} ${FOCUS}`}>
                {n}<span aria-hidden="true" className="absolute inset-x-2 bottom-1.5 h-[3px] rounded-full bg-border-strong"><i className="block h-full rounded-full bg-brand-bright" style={{ width: `${Math.max(0, pop.solutions[n].stability) * 100}%` }} /></span>
              </button>
            ))}
          </div></div>
        <div className="w-full sm:w-64 lg:ml-auto"><PlayerSearch players={players} onPick={p => pickPlayer(p.id)} placeholder="Find a player" seasons /></div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-label="Player map" className="min-w-0">
          <div className="tv-board rounded-2xl border border-border-strong p-3 sm:p-5">
            <PlayerMap players={players} xy={pop.xy} labels={frame.labels} centers={centers2d} groups={step == null ? sol.groups : null} focusGroup={step == null ? group : null}
              selectedId={selIdx >= 0 ? selected.id : null} onSelect={pickPlayer} tip={tip} axes={axes} />
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-3">
            <button type="button" className={step == null ? buttonPrimary : buttonQuiet} onClick={() => { setGroup(null); setStep(step == null ? 0 : null) }}>{step == null ? 'Watch it sort them' : 'Skip to the end'}</button>
            <p className="text-body text-secondary flex-1 min-w-[14rem]" aria-live="polite">
              {step == null ? <Explain id="kmeans">{`It took ${steps.length} rounds to settle.`}</Explain>
                : step === 0 ? `Round 1 of ${steps.length}: ${k} players become the first centres, and everyone joins the nearest.`
                  : frame.moved ? `Round ${step + 1} of ${steps.length}: centres move to the middle of their groups. ${frame.moved} ${frame.moved === 1 ? 'player switches' : 'players switch'}.`
                    : `Round ${step + 1} of ${steps.length}: nobody switches, so it stops.`}
            </p>
            <span className="text-caption text-muted"><Explain id="pca" align="right">Map keeps {Math.round((pop.pca.variance[0] + pop.pca.variance[1]) * 100)}% of the variation</Explain></span>
          </div>
        </section>

        <aside ref={side} aria-label="Details" className="min-w-0 scroll-mt-4">
          {selIdx >= 0 ? <PlayerPanel {...{ p: players[selIdx], x: X[selIdx], centers: steps.at(-1).centers, label: sol.labels[selIdx], sol, metrics, pop }} onClose={() => set({ player: null })} onGroup={pickGroup} />
            : group != null ? <GroupPanel {...{ g: sol.groups[group], i: group, traits: top(group), pop, data, roles: players.reduce((o, p, j) => (sol.labels[j] === group ? { ...o, [p.pos]: (o[p.pos] || 0) + 1 } : o), {}) }} onClose={() => setGroup(null)} onPlayer={pickPlayer} />
              : <GroupList {...{ sol, data }} onGroup={pickGroup} />}
        </aside>
      </div>

      <section className="pt-12">
        <h2 className="text-display-md font-display text-primary pb-3">How this works</h2>
        <Fold title="Sorting players nobody has labelled" open>
          <p>Each player becomes {metrics.length} numbers, scaled so no stat dominates and each of the six areas counts equally. K-Means then looks for groups of players whose numbers sit close together.</p>
          <p>Press “Watch it sort them” to see the real calculation, round by round. A few players act as the first centres, everyone joins the nearest, the centres move, and players switch until it settles.</p>
        </Fold>
        <Fold title="Where the group names come from">
          <p>We don’t look at who is in a group and make up a label. The name is the two traits that set the group’s average furthest from everyone else’s, skipping traits that say nearly the same thing. If the numbers changed, the name would too.</p>
        </Fold>
        <Fold title="How far to trust it">
          <p>Playing styles overlap, so the edges are soft. At {k} groups the average silhouette score is {sol.silhouette.toFixed(2)}, on a scale where 1 means clean separation and 0 means groups running into each other. That’s normal for footballers: think regions on a map, not boxes.</p>
          <p>Open any player to see how firmly they belong. Borderline players are often the most interesting ones.</p>
          <p>A few of the {pop.ids.length} have too few shots or passes to judge a rate. Clustering can’t skip a stat, so those gaps are filled with the middle value for the players shown.</p>
        </Fold>
      </section>
    </>
  )
}

function GroupList({ sol, data, onGroup }) {
  return (
    <>
      <h2 className="text-title-lg font-semibold text-primary pb-2">The {sol.groups.length} groups</h2>
      <ul className="border-t border-border">
        {sol.groups.map((g, i) => (
          <li key={g.name} className="border-b border-border">
            <button type="button" onClick={() => onGroup(i)} className={`w-full flex items-start gap-3 px-2 py-3 rounded-lg text-left hover:bg-surface transition-colors ${FOCUS}`}>
              <span className="flex items-center gap-1.5 pt-0.5 text-title font-bold text-muted tabular-nums"><GroupMark i={i} />{i + 1}</span>
              <span className="min-w-0 flex-1">
                <b className="block text-body-lg leading-snug font-semibold text-primary">{g.name}</b>
                <span className="block text-caption text-muted">{g.reps.slice(0, 3).map(id => surname(data.byId.get(id).name)).join(', ')}</span>
              </span>
              <span className="text-title text-muted tabular-nums">{g.size}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="pt-3 text-caption text-muted">Choose a group, or tap any player on the map.</p>
    </>
  )
}

const Back = ({ onClick }) => <button type="button" onClick={onClick} className={`h-btn -ml-2 px-2 rounded-md text-title font-semibold text-brand-bright hover:text-primary ${FOCUS}`}>‹ All groups</button>

function GroupPanel({ g, i, traits, pop, data, onClose, onPlayer, roles: counts }) {
  const roles = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([r, n]) => `${n} ${{ DEF: 'defender', MID: 'midfielder', FWD: 'forward' }[r]}${n === 1 ? '' : 's'}`)
  const hi = traits.filter(t => t.z > 0).slice(0, 3), lo = traits.filter(t => t.z < 0).slice(0, 2)
  return (
    <div className="lab-pop">
      <Back onClick={onClose} />
      <h2 className="flex items-start gap-2 text-title-lg font-bold text-primary"><span className="pt-1.5"><GroupMark i={i} /></span>{g.name}</h2>
      <p className="pt-2 text-body-lg text-secondary">These {g.size} players {hi.map(t => t.m.hi).join(', ').replace(/, ([^,]*)$/, ' and $1')}.{lo.length > 0 && <> They {lo.map(t => t.m.lo).join(' and ')}.</>}</p>
      {pop.label.startsWith('All') && <p className="pt-2 text-caption text-muted">Listed positions, which the algorithm never saw: {roles.join(', ')}.</p>}
      <h3 className="pt-5 pb-1 text-title font-semibold text-primary">Most typical</h3>
      <ul>{g.reps.map(id => data.byId.get(id)).map(p => (
        <li key={p.id}><button type="button" onClick={() => onPlayer(p.id)} className={`w-full flex items-center gap-3 px-2 py-2 -mx-2 rounded-lg text-left hover:bg-surface transition-colors ${FOCUS}`}><Crest name={p.crest} size={24} /><span className="min-w-0"><b className="block text-title text-primary truncate">{p.name}</b><span className="block text-caption text-muted truncate">{p.club}</span></span></button></li>
      ))}</ul>
      <h3 className="pt-5 pb-2 text-title font-semibold text-primary"><Explain id="standard" align="right">What sets them apart</Explain></h3>
      <Diverging rows={traits.slice(0, 8).map(t => ({ key: t.m.key, label: t.m.label, v: t.z, note: `${fmt(pop.mean[t.j] + t.z * pop.sd[t.j], t.m)} v ${fmt(pop.mean[t.j], t.m)}` }))} />
      <p className="pt-2 text-caption text-muted">Group average v everyone on the map.</p>
    </div>
  )
}

function Diverging({ rows }) {
  const max = Math.max(...rows.map(r => Math.abs(r.v)))
  return (
    <ul className="space-y-2">{rows.map(r => (
      <li key={r.key}>
        <span className="flex justify-between gap-3 text-caption"><span className="text-secondary">{r.label}</span><span className="text-muted tabular-nums">{r.note}</span></span>
        <span className="relative block h-2 mt-1"><i className="absolute left-1/2 -top-0.5 -bottom-0.5 w-px bg-inert" />
          <i className={`lab-move absolute h-full ${r.v > 0 ? 'bg-brand-bright rounded-r' : 'bg-muted rounded-l'}`} style={{ left: r.v > 0 ? '50%' : `${50 - Math.abs(r.v) / max * 50}%`, width: `${Math.abs(r.v) / max * 50}%` }} /></span>
      </li>))}</ul>
  )
}

function PlayerPanel({ p, x, centers, label, sol, metrics, pop, onClose, onGroup }) {
  const d = centers.map((c, i) => ({ i, d: Math.sqrt(squaredDistance(x, c)) })).sort((a, b) => a.d - b.d)
  const next = d.find(e => e.i !== label), own = d.find(e => e.i === label)
  const margin = 1 - own.d / next.d
  const verdict = margin > 0.25 ? 'a clear member of' : margin > 0.1 ? 'a comfortable fit for' : 'on the edge of'
  const pulls = whyGroup(x, centers[label], centers[next.i])
  const note = r => fmt(p.v[r.i], metrics[r.i])
  const pro = pulls.slice(0, 4), con = pulls.slice(-2).reverse().filter(r => r.pull < 0)
  return (
    <div className="lab-pop">
      <Back onClick={onClose} />
      <div className="flex items-center gap-3"><Crest name={p.crest} size={40} /><div className="min-w-0"><h2 className="text-title-lg font-bold text-primary">{p.name}</h2><Meta p={p} className="block" /></div></div>
      <p className="pt-4 text-body-lg text-secondary">{surname(p.name)} is {verdict} <button type="button" onClick={() => onGroup(label)} className={`inline text-left font-semibold text-primary underline decoration-inert underline-offset-4 hover:decoration-brand-bright rounded ${FOCUS}`}>{sol.groups[label].name.toLowerCase()}</button>. The next closest group is {sol.groups[next.i].name.toLowerCase()}.</p>
      <div className="pt-4 space-y-2">
        {d.slice(0, 3).map(e => (
          <div key={e.i} className="grid grid-cols-[2.4rem_1fr_2.6rem] items-center gap-2 text-caption">
            <span className="flex items-center gap-1.5 font-bold text-muted"><GroupMark i={e.i} size={12} />{e.i + 1}</span>
            <span className="h-2"><i className="lab-bar block h-full rounded-r bg-muted" style={{ transform: `scaleX(${e.d / d[2].d})` }} /></span>
            <span className="text-right text-secondary tabular-nums">{e.d.toFixed(2)}</span>
          </div>))}
        <p className="text-caption text-muted">Distance to the middle of each group. Shorter means a better fit.</p>
      </div>
      <h3 className="pt-5 pb-1 text-title font-semibold text-primary">Why group {label + 1} and not group {next.i + 1}</h3>
      <ul className="divide-y divide-border">{pro.map(r => (
        <li key={r.i} className="py-2 flex justify-between gap-3 text-title"><span className="text-secondary">{metrics[r.i].label}</span><span className="text-right tabular-nums"><b className="text-primary">{note(r)}</b><span className="block text-caption text-muted">{fmt(avg(pop, sol, label, r.i), metrics[r.i])} in {label + 1}, {fmt(avg(pop, sol, next.i, r.i), metrics[r.i])} in {next.i + 1}</span></span></li>))}</ul>
      {con.length > 0 && <p className="pt-2 text-caption text-muted">Pulling the other way: {con.map(r => `${metrics[r.i].label.toLowerCase()} (${note(r)})`).join(', ')}.</p>}
      <div className="mt-5 flex flex-wrap gap-2"><Link to={similarPath(p.id)} className={buttonQuiet}>Find players like {surname(p.name)}</Link><Link to={playerPath(p, p.skey)} className={buttonQuiet}>Profile</Link></div>
    </div>
  )
}
const avg = (pop, sol, g, i) => pop.mean[i] + sol.groups[g].z[i] * pop.sd[i]
