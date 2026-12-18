import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { explain } from '../engine'
import { LEAGUES, num, ordinal, playerPath, similarPath, surname } from '../lab'
import { COMPONENTS, DEFAULT_WEIGHTS, LEAGUE_LIST, STAGES, currentTeam, idConfText, replacements, rolePct, styleNeeds, useRecruitData } from '../recruit'
import { FOCUS, buttonQuiet } from '../kit'
import { Crest, Explain, Segmented, Slider } from '../ui'
import { Bar, Head, MarketLine, RecruitWait, RoleTag, SeasonPicker, ShortlistButton, Subject } from './RecruitKit'
import CreateContent from '../studio/CreateContent'
import { plans } from '../studio/context'

const BUDGETS = [null, 5e6, 10e6, 20e6, 30e6, 50e6, 75e6, 100e6, 150e6]
const AGES = Array.from({ length: 24 }, (_, i) => 16 + i)
const CONTRACTS = [{ v: '', l: 'Any contract' }, { v: '2027-06-30', l: 'Ends by June 2027' }, { v: '2028-06-30', l: 'Ends by June 2028' }]
const EXAMPLES = ['Rodri', 'Bukayo Saka', 'Virgil van Dijk', 'Mohamed Salah', 'Declan Rice', 'Erling Haaland']

export default function Replace() {
  const { data, teams, error } = useRecruitData()
  if (!data || !teams) return <RecruitWait error={error} />
  return <Finder data={data} teams={teams} />
}

function Finder({ data, teams }) {
  const [sp, setSp] = useSearchParams()
  const set = kv => setSp(prev => {
    const n = new URLSearchParams(prev)
    for (const [k, v] of Object.entries(kv)) { if (v == null || v === '') n.delete(k); else n.set(k, v) }
    return n
  }, { replace: true, preventScrollReset: true })
  const target = data.byId.get(sp.get('player')) || null
  const dest = sp.get('dest') && currentTeam(teams, sp.get('dest')) ? sp.get('dest') : null
  const examples = EXAMPLES.map(n => data.rows.filter(r => r.name === n && r.min >= 900 && r.role != null).at(-1)).filter(Boolean)

  return (
    <>
      <Head title="Find a replacement">
        <p>Pick a player and season. We look through every player in a current top-five squad for someone who does the same job, judged on five things you can weigh: role and style, performance in that role, age, estimated value and team context.</p>
        <p className="text-body text-muted">A match on paper, not a prediction that a transfer would work.</p>
      </Head>
      <div className="max-w-2xl"><SeasonPicker data={data} value={target} onPick={r => set({ player: r.id, role: null })} label="Who are you replacing? Search a player" /></div>
      {!target && (
        <div className="pt-5 flex flex-wrap gap-2" role="group" aria-label="Examples">
          {examples.map(r => <button key={r.id} type="button" onClick={() => set({ player: r.id })} className={`${buttonQuiet} gap-2`}><Crest name={r.crest} size={20} />{r.name} {r.season.slice(2)}</button>)}
        </div>
      )}
      {target && target.role == null && <p className="pt-6 text-body-lg text-secondary">We can’t place {target.name} in {target.season} in a role: too few minutes or stats. Pick another season.</p>}
      {target && target.role != null && <div className="pt-5"><CreateContent plan={plans.similar(target, target.season)} label={`Create content: who plays like ${target.name}`} /></div>}
      {target && target.role != null && <Results key={target.id} data={data} teams={teams} target={target} dest={dest} sp={sp} set={set} />}
    </>
  )
}

function Results({ data, teams, target, dest, sp, set }) {
  const groupRoles = data.roles.filter(r => r.groups.includes(target.pos))
  const role = groupRoles.find(r => r.key === sp.get('role')) || data.roles[target.role]
  const [budget, setBudget] = useState(null)
  const [ageMin, setAgeMin] = useState(null), [ageMax, setAgeMax] = useState(null)
  const [stage, setStage] = useState('any')
  const [leagues, setLeagues] = useState([])
  const [minMinutes, setMinMinutes] = useState(900)
  const [contractBy, setContractBy] = useState('')
  const [weights, setWeights] = useState(DEFAULT_WEIGHTS)
  const [shown, setShown] = useState(12)
  // About 3,000 candidates, scored in a few milliseconds: no need to memoise.
  const res = replacements(data, teams, target, { budget, ageMin, ageMax, stage, leagues, minMinutes, dest, weights, role: role.key, contractBy: contractBy || null })
  const destRow = currentTeam(teams, dest)
  const clubs = useMemo(() => teams.rows.filter(t => t.current).sort((a, b) => a.name.localeCompare(b.name)), [teams])
  const needs = styleNeeds(teams, destRow)
  const select = `h-btn rounded-lg border border-border-strong bg-board px-3 text-title text-secondary min-w-0 w-full ${FOCUS}`

  return (
    <div className="pt-6 space-y-6">
      <Subject data={data} row={target}>
        <Link to={playerPath(target, target.skey)} className={buttonQuiet}>Profile</Link>
      </Subject>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] items-start">
        <aside aria-label="What you need" className="space-y-5 lg:sticky lg:top-4">
          <div className="space-y-2">
            <label className="block text-title font-medium text-secondary" htmlFor="rf-role"><Explain id="roles">Role to fill</Explain></label>
            <select id="rf-role" value={role.key} onChange={e => set({ role: e.target.value === data.roles[target.role].key ? null : e.target.value })} className={select}>
              {groupRoles.map(r => <option key={r.key} value={r.key}>{r.label}{r.i === target.role ? ` (${surname(target.name)}’s role)` : ''}</option>)}
            </select>
            <p className="text-caption text-muted">{role.blurb}</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 space-y-1"><label className="text-title font-medium text-secondary" htmlFor="rf-budget"><Explain id="marketValue">Budget (estimated value)</Explain></label>
              <select id="rf-budget" value={budget ?? ''} onChange={e => setBudget(e.target.value ? Number(e.target.value) : null)} className={select}>
                {BUDGETS.map(b => <option key={b ?? 'any'} value={b ?? ''}>{b ? `Up to €${b / 1e6}m` : 'No limit'}</option>)}
              </select></div>
            <div className="space-y-1"><label className="text-title font-medium text-secondary" htmlFor="rf-amin">Age from</label>
              <select id="rf-amin" value={ageMin ?? ''} onChange={e => setAgeMin(e.target.value ? Number(e.target.value) : null)} className={select}>
                <option value="">Any</option>{AGES.map(a => <option key={a} value={a}>{a}</option>)}</select></div>
            <div className="space-y-1"><label className="text-title font-medium text-secondary" htmlFor="rf-amax">to</label>
              <select id="rf-amax" value={ageMax ?? ''} onChange={e => setAgeMax(e.target.value ? Number(e.target.value) : null)} className={select}>
                <option value="">Any</option>{AGES.map(a => <option key={a} value={a}>{a}</option>)}</select></div>
          </div>
          <div className="space-y-1"><span className="text-title font-medium text-secondary">Age preference in the score</span>
            <Segmented label="Age preference" options={STAGES.map(s => ({ value: s.key, label: s.label }))} value={stage} onChange={setStage} /></div>
          <div className="space-y-1"><span className="text-title font-medium text-secondary">Leagues he plays in now</span>
            <div role="group" aria-label="Leagues" className="flex flex-wrap gap-1.5">
              {LEAGUE_LIST.map(l => { const on = leagues.includes(l.key); return (
                <button key={l.key} type="button" aria-pressed={on} onClick={() => setLeagues(on ? leagues.filter(x => x !== l.key) : [...leagues, l.key])}
                  className={`h-btn-sm px-2.5 rounded-md border text-caption font-semibold ${on ? 'border-brand-bright bg-brand-tint text-primary' : 'border-border text-muted hover:text-primary'} ${FOCUS}`}>{l.label}</button>) })}
            </div><p className="text-caption text-muted">{leagues.length ? '' : 'All five.'}</p></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><label className="text-title font-medium text-secondary" htmlFor="rf-min">Minimum minutes</label>
              <select id="rf-min" value={minMinutes} onChange={e => setMinMinutes(Number(e.target.value))} className={select}>
                {[600, 900, 1500, 2000].map(m => <option key={m} value={m}>{num(m)} in a season</option>)}</select></div>
            <div className="space-y-1"><label className="text-title font-medium text-secondary" htmlFor="rf-contract">Contract</label>
              <select id="rf-contract" value={contractBy} onChange={e => setContractBy(e.target.value)} className={select}>
                {CONTRACTS.map(c => <option key={c.v} value={c.v}>{c.l}</option>)}</select></div>
          </div>
          <div className="space-y-1"><label className="text-title font-medium text-secondary" htmlFor="rf-dest"><Explain id="destination">Your club (optional)</Explain></label>
            <select id="rf-dest" value={dest ?? ''} onChange={e => set({ dest: e.target.value || null })} className={select}>
              <option value="">None: compare with {surname(target.name)}’s team</option>
              {clubs.map(c => <option key={c.tid} value={c.tid}>{c.name}</option>)}
            </select>
            {destRow && needs.length > 0 && <p className="text-caption text-muted">{destRow.name} this season: {needs.map(n => `${n.label.toLowerCase()} well above its league`).join(', ')}. Each candidate shows how he does on the stats that style leans on.</p>}
          </div>
          <fieldset className="space-y-3 pt-2 border-t border-border">
            <legend className="pt-3 text-title font-semibold text-primary"><Explain id="replaceScore">What matters most</Explain></legend>
            {COMPONENTS.map(c => (
              <Slider key={c.key} label={c.label} value={weights[c.key]} min={0} max={3} step={1} onChange={v => setWeights({ ...weights, [c.key]: v })}
                display={['Ignore', 'A little', 'Some', 'A lot'][weights[c.key]]} />
            ))}
            {Object.values(weights).every(w => !w) && <p className="text-caption text-warn">Everything is set to Ignore: there is nothing to rank on.</p>}
          </fieldset>
        </aside>

        <section aria-label="Candidates" className="min-w-0">
          <p className="pb-3 text-body text-muted" aria-live="polite">
            <b className="text-primary tabular-nums">{num(res.list.length)}</b> players in current top-five squads fit as a {role.label.toLowerCase()} on their 2025/26 or 2026/27 numbers{budget ? ` within €${budget / 1e6}m` : ''}.
            {res.noValue > 0 && <> {res.noValue} more have no estimated value, so a budget leaves them out.</>}
          </p>
          {res.list.length === 0 && <div className="rounded-2xl border border-border p-6 text-body-lg text-secondary">Nobody fits all of that. Try a bigger budget, a wider age range, more leagues or fewer minutes.</div>}
          <ol className="space-y-3">
            {res.list.slice(0, shown).map((c, k) => <Candidate key={c.id} k={k} c={c} data={data} target={target} stage={stage} role={role} needs={needs} destRow={destRow} />)}
          </ol>
          {res.list.length > shown && <button type="button" onClick={() => setShown(s => s + 12)} className={`${buttonQuiet} mt-4`}>Show more</button>}
        </section>
      </div>
    </div>
  )
}

function Candidate({ k, c, data, target, role, needs, destRow, stage }) {
  const r = c.row, metrics = data.index.metrics
  const w = metrics.map(m => m.weight)
  const { alike, different } = useMemo(() => explain(target, r, w, metrics, 2), [target, r, w, metrics])
  const phrase = x => metrics[x.i][x.high ? 'hi' : 'lo']
  const refLeague = destRow?.league ?? target.league
  const why = role.keyMetrics.map(m => ({ m, label: metrics.find(x => x.key === m).short, p: rolePct(data, role, r, m) })).filter(x => x.p != null)
  return (
    <li className="tv-board rounded-2xl border border-border-strong p-4">
      <div className="flex flex-wrap items-start gap-3">
        <span className="w-6 pt-1 text-caption text-muted tabular-nums">{k + 1}</span>
        <Crest name={c.info.clubName ?? r.crest} size={36} />
        <div className="min-w-0 flex-1">
          <Link to={playerPath(r, r.skey)} className={`text-title-lg font-bold text-primary hover:text-brand-bright rounded ${FOCUS}`}>{r.name}</Link>
          <div className="text-caption text-muted">{c.info.clubName} ({LEAGUES[c.league] ?? 'n/a'}) · stats from {r.season} {r.league !== c.league ? LEAGUES[r.league] : ''} · {num(r.min)} min</div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1"><RoleTag data={data} row={r} compact /><MarketLine info={c.info} /></div>
        </div>
        <div className="text-right">
          <div className="text-display-sm font-display text-primary tabular-nums leading-none">{Math.round(c.overall)}</div>
          <div className="text-[0.7rem] text-muted">overall fit</div>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 sm:grid-cols-5 gap-x-4 gap-y-2">
        <Bar label="Role and style" value={c.role} />
        <Bar label="Performance" value={c.perf} sub={target.perf != null && role.i === target.role ? `${surname(target.name)}: ${Math.round(target.perf)}` : null} />
        <Bar label="Age" value={c.age} empty={stage === 'any' ? 'not scored' : 'no data'} />
        <Bar label="Affordability" value={c.value} empty={c.info?.value == null ? 'no value' : 'not scored'} />
        <Bar label="Team context" value={c.context} />
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 text-caption text-secondary">
        <p><b className="text-primary">Why he fits:</b> {alike.length ? <>like {surname(target.name)}, he tends to {alike.map(phrase).join(' and ')}.</> : 'similar shape overall, no single trait stands out.'}
          {' '}Among {role.label.toLowerCase()}s: {why.slice(0, 3).map(x => `${x.label} ${ordinal(x.p)}`).join(', ')}.</p>
        <p><b className="text-primary">Differences:</b> {different.length ? different.map(x => `${metrics[x.i].short.toLowerCase()} ${x.gap < 0 ? 'higher' : 'lower'}`).join(', ') : 'no large gaps'}.
          {c.league && c.league !== refLeague && <> Plays in {LEAGUES[c.league]}: his numbers are measured against that league, and the data can’t say how the levels compare.</>}</p>
        {needs.length > 0 && <p className="sm:col-span-2"><b className="text-primary">For {destRow.name}’s style:</b> {needs.flatMap(n => n.metrics.map(m => {
          const p = rolePct(data, role, r, m); return p == null ? null : `${metrics.find(x => x.key === m).short.toLowerCase()} ${ordinal(p)}`
        })).filter(Boolean).join(', ')} (percentile among {role.label.toLowerCase()}s).</p>}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Link to={similarPath(target.id, r.id)} aria-label={`Compare with ${surname(target.name)}: ${r.name}`} className={buttonQuiet}>Compare with {surname(target.name)}</Link>
        <ShortlistButton row={r} reason={`Replacement for ${target.name} (${role.label.toLowerCase()})`} from="replace" />
        <span className="text-[0.7rem] text-muted">{idConfText(c.info.idConf)}{r.conf === 'mixed' || r.conf === 'weak' ? ' · role reading is uncertain' : ''}</span>
      </div>
    </li>
  )
}
