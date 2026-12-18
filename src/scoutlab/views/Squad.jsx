import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { LEAGUES, num, ordinal, playerPath, surname } from '../lab'
import { loadSquad, recruitPath, replacePath, useRecruitData } from '../recruit'
import { finishText, teamPath } from '../teams'
import { FOCUS, buttonQuiet } from '../kit'
import { Crest, Explain } from '../ui'
import { Head, RecruitWait, RoleTag } from './RecruitKit'
import CreateContent from '../studio/CreateContent'
import { plans } from '../studio/context'

const KIND = {
  depth: { label: 'Squad depth', tone: 'Depth' },
  individual: { label: 'Individual performance', tone: 'Individual' },
  dropoff: { label: 'Drop-off behind first choice', tone: 'Depth' },
  reliance: { label: 'Reliance on one player', tone: 'Reliance' },
  departed: { label: 'Who left', tone: 'Depth' },
  style: { label: 'Possible style mismatch', tone: 'Fit' },
}
const NOUN = { cb: ['centre-back', 'centre-backs'], fb: ['full-back', 'full-backs'], cm: ['central midfielder', 'central midfielders'], am: ['attacking midfielder', 'attacking midfielders'], wide: ['wide attacker', 'wide attackers'], cf: ['centre-forward', 'centre-forwards'] }
const METRIC_WORD = { pass_pct: 'pass completion', long_pct: 'long-ball completion', key_passes: 'key passes', tackles: 'tackles', duel_pct: 'duels won' }

export default function Squad() {
  const { data, teams, error } = useRecruitData()
  if (!data || !teams) return <RecruitWait error={error} />
  return <Audit data={data} teams={teams} />
}

function Audit({ data, teams }) {
  const [sp, setSp] = useSearchParams()
  const clubs = useMemo(() => teams.rows.filter(t => t.current).sort((a, b) => a.name.localeCompare(b.name)), [teams])
  const club = clubs.find(c => c.tid === sp.get('club')) || null
  const [loaded, setLoaded] = useState({ tid: null, squad: null })
  useEffect(() => {
    let live = true
    if (club) loadSquad(club.tid).then(x => live && setLoaded({ tid: club.tid, squad: x || false })).catch(() => live && setLoaded({ tid: club.tid, squad: false }))
    return () => { live = false }
  }, [club])
  const squad = club && loaded.tid === club.tid ? loaded.squad : null
  return (
    <>
      <Head title="Squad audit">
        <p>Pick a club. We set its current squad against what top-five squads usually have, position by position, and flag four different kinds of issue: thin depth, a first choice whose numbers are weak, heavy reliance on one player, and a squad that may not suit how the team plays.</p>
        <p className="text-body text-muted">Evidence, not verdicts. Goalkeepers aren’t covered: the data has no goalkeeping stats.</p>
      </Head>
      <label className="sr-only" htmlFor="sq-club">Club</label>
      <select id="sq-club" value={club?.tid ?? ''} onChange={e => setSp(e.target.value ? { club: e.target.value } : {}, { replace: true })}
        className={`h-btn-lg w-full max-w-md rounded-xl border border-border-strong bg-board px-4 text-body-lg text-primary ${FOCUS}`}>
        <option value="">Pick a club…</option>
        {Object.entries(LEAGUES).map(([k, l]) => <optgroup key={k} label={l}>{clubs.filter(c => c.league === k).map(c => <option key={c.tid} value={c.tid}>{c.name}</option>)}</optgroup>)}
      </select>
      {club && squad === null && <p className="pt-6 text-body text-muted" role="status">Loading the squad…</p>}
      {club && squad === false && <p className="pt-6 text-body-lg text-secondary">We don’t have a current squad list for {club.name}.</p>}
      {club && squad && <div className="pt-5"><CreateContent plan={plans.sign(club.tid)} label={`Create content: who ${club.name} should sign`} /></div>}
      {club && squad && <Report data={data} teams={teams} club={club} squad={squad} />}
    </>
  )
}

function Report({ data, teams, club, squad }) {
  const rows = data.rows
  const fam = Object.fromEntries(data.families.map(f => [f.key, f.label]))
  const roleOf = i => data.roles[rows[i].role]
  const name = i => rows[i].name
  const pLink = i => <Link to={playerPath(rows[i], rows[i].skey)} className={`font-semibold text-primary hover:text-brand-bright rounded ${FOCUS}`}>{name(i)}</Link>
  const findReplacement = (i, label = `Find options like ${surname(name(i))}`) => <Link to={replacePath(rows[i].id, { dest: club.tid })} className={`${buttonQuiet} !h-btn-sm !px-3 !text-caption`}>{label}</Link>
  const last = squad.last ? teams.byId.get(squad.last) : null
  const byFam = {}
  for (const m of squad.members) if (m.family) (byFam[m.family] ||= []).push(m)
  for (const f in byFam) byFam[f].sort((a, b) => b.curMin - a.curMin || rows[b.row].min - rows[a.row].min)
  const noStats = squad.members.filter(m => m.row == null)

  const text = f => {
    switch (f.type) {
      case 'depth': return <>Only <b>{f.have}</b> {NOUN[f.family][f.have === 1 ? 0 : 1]} with a 600-minute league season in 2025/26 or 2026/27. A typical top-five squad has {f.median}. Youngsters without that record, and goalkeepers, aren’t counted.</>
      case 'individual': return <>{pLink(f.row)}, first choice among the {NOUN[f.family][1]} this season, ranks <b>{ordinal(f.perf)}</b> percentile among {roleOf(f.row).label.toLowerCase()}s on that role’s key numbers ({rows[f.row].season}). One season’s numbers: injuries, instructions or a struggling team can explain it.</>
      case 'dropoff': return <>Behind {pLink(f.row)}, the best alternative among the {NOUN[f.family][1]} is {pLink(f.alt)}, <b>{Math.round(f.gap)} points</b> lower on performance in role. If the first choice is missing, the side loses more here than elsewhere.</>
      case 'reliance': return <>{pLink(f.row)} {f.key === 'goals' ? 'scored' : 'set up'} <b>{Math.round(f.share * 100)}%</b> of the club’s league {f.key} in {last?.season}.{f.stayed ? ' He is still here: much depends on him staying fit.' : ' He has left, so that output has to come from somewhere else.'}</>
      case 'departed': return <>{f.rows.length} regulars from {last?.season} have gone ({f.rows.map(i => surname(name(i))).join(', ')}): <b>{num(f.minutes)}</b> league minutes{f.goalShare != null && <> and {f.goals} goals, {Math.round(f.goalShare * 100)}% of the total</>}.</>
      case 'style': return <>{club.name} {f.words} (Team Lab {f.dimScore > 0 ? '+' : ''}{f.dimScore.toFixed(1)} on {f.dim}), but {pLink(f.row)}, first choice among the {NOUN[f.family][1]}, ranks <b>{ordinal(f.pct)}</b> among {roleOf(f.row).label.toLowerCase()}s for {METRIC_WORD[f.metric] ?? f.metric}. A possible mismatch, or a deliberate choice the data can’t see.</>
      default: return null
    }
  }
  const action = f => f.row != null && f.type !== 'reliance' ? findReplacement(f.row) : f.type === 'reliance' ? findReplacement(f.row, `Who else does what ${surname(name(f.row))} does`)
    : f.type === 'depth' && byFam[f.family]?.[0] ? findReplacement(byFam[f.family][0].row, `Find another ${NOUN[f.family][0]}`)
      : f.type === 'departed' && f.rows[0] != null ? findReplacement(f.rows[0], `Replace ${surname(name(f.rows[0]))}`) : null

  return (
    <div className="pt-6 space-y-8">
      <div className="tv-board rounded-2xl border border-border-strong p-4 flex flex-wrap items-center gap-4">
        <Crest name={club.name} size={48} />
        <div className="min-w-0 flex-1">
          <h2 className="text-title-lg font-bold text-primary">{club.name}</h2>
          <p className="text-caption text-muted">{LEAGUES[club.league]} · {club.season}: {finishText(club, ordinal)} after {club.pData} matches · {squad.members.length} players in the squad list</p>
        </div>
        <Link to={teamPath(club, club.skey)} className={buttonQuiet}>Team profile</Link>
      </div>

      <section aria-labelledby="sq-findings">
        <h2 id="sq-findings" className="text-display-sm font-display text-primary"><Explain id="squadAudit">What the numbers flag</Explain></h2>
        {squad.findings.length === 0 && <p className="pt-3 text-body-lg text-secondary">Nothing crosses our thresholds. That doesn’t mean the squad has no needs, only that none show in these numbers.</p>}
        <ul className="pt-3 grid gap-3 md:grid-cols-2">
          {squad.findings.map((f, k) => (
            <li key={k} className="rounded-2xl border border-border-strong p-4 space-y-2">
              <div className="flex items-center justify-between gap-2"><b className="text-title text-primary">{KIND[f.type].label}</b>
                {f.family && <span className="text-caption text-muted">{fam[f.family]}</span>}</div>
              <p className="text-body text-secondary">{text(f)}</p>
              {action(f)}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="sq-squad">
        <h2 id="sq-squad" className="text-display-sm font-display text-primary">The squad by position</h2>
        <p className="pt-1 text-caption text-muted">Each player’s role and performance in role from his latest season with 600+ league minutes (2025/26 or 2026/27, at any top-five club). Minutes are for {club.name} this season.</p>
        <div className="pt-3 grid gap-4 md:grid-cols-2">
          {data.families.map(f => (
            <div key={f.key} className="rounded-2xl border border-border p-4">
              <h3 className="text-title font-semibold text-primary pb-2">{f.label} <span className="text-caption text-muted font-normal">({(byFam[f.key] || []).length})</span></h3>
              {(byFam[f.key] || []).length === 0 && <p className="text-caption text-muted">Nobody with a recent 600-minute season.</p>}
              <ul className="space-y-2">
                {(byFam[f.key] || []).map(m => { const r = rows[m.row]; return (
                  <li key={m.pid} className="flex items-center gap-3">
                    <span className="min-w-0 flex-1"><Link to={playerPath(r, r.skey)} className={`font-semibold text-primary hover:text-brand-bright rounded ${FOCUS}`}>{r.name}</Link>
                      <span className="block"><RoleTag data={data} row={r} compact /></span></span>
                    <span className="w-20 text-right text-caption text-muted tabular-nums">{num(m.curMin)}′ now</span>
                    <span className="w-24"><span className="block h-1.5 rounded-full bg-board overflow-hidden" aria-hidden="true"><span className="block h-full bg-brand-bright rounded-full" style={{ width: `${r.perf ?? 0}%` }} /></span>
                      <span className="block text-[0.7rem] text-muted tabular-nums text-right">{r.perf == null ? 'n/a' : `${ordinal(r.perf)} in role`}</span></span>
                  </li>) })}
              </ul>
            </div>
          ))}
        </div>
        {noStats.length > 0 && <p className="pt-3 text-caption text-muted">Not assessed ({noStats.length}): goalkeepers, and players without a 600-minute top-five league season since 2025/26 (youngsters, new arrivals from other leagues, long-term injured).</p>}
      </section>

      {squad.shares.length > 0 && (
        <section aria-labelledby="sq-shares">
          <h2 id="sq-shares" className="text-display-sm font-display text-primary">Who carried {last?.season}</h2>
          <div className="pt-3 grid gap-4 sm:grid-cols-2">
            {squad.shares.map(s => (
              <div key={s.key} className="rounded-2xl border border-border p-4">
                <h3 className="text-title font-semibold text-primary capitalize">{s.key} <span className="text-caption text-muted font-normal">({s.total} in the league)</span></h3>
                <ul className="pt-2 space-y-1.5">{s.top.map(([i, v]) => <li key={i} className="flex justify-between text-body"><span>{pLink(i)}{!squad.members.some(m => m.pid === rows[i].pid) && <span className="text-caption text-muted"> (left)</span>}</span><span className="tabular-nums text-secondary">{v} · {Math.round(100 * v / s.total)}%</span></li>)}</ul>
              </div>
            ))}
          </div>
        </section>
      )}
      <p className="text-caption text-muted max-w-[70ch]">Thresholds: depth below the bottom quarter of top-five squads; a first choice below the 30th percentile in his role; an alternative 25+ points behind; one player with 30%+ of the goals or assists; a team-style dimension 0.75+ above its league with the relevant first choice below the 30th percentile. For estimated values, see <Link to={recruitPath('market')} className="underline hover:text-primary">Market</Link>.</p>
    </div>
  )
}
