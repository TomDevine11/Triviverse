import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { LEAGUES, num, ordinal, playerPath, similarPath } from '../lab'
import { contractText, euro, recruitPath, replacePath, shortlist, useRecruitData, useShortlist } from '../recruit'
import { FOCUS, buttonPrimary, buttonQuiet } from '../kit'
import { Crest } from '../ui'
import { Head, RecruitWait, RoleTag } from './RecruitKit'

export default function Shortlist() {
  const { data, error } = useRecruitData()
  if (!data) return <RecruitWait error={error} />
  return <List data={data} />
}

function List({ data }) {
  const items = useShortlist()
  const [picked, setPicked] = useState([])
  const navigate = useNavigate()
  const rows = items.map(x => ({ ...x, row: data.byId.get(x.id) })).filter(x => x.row)
  const gone = items.length - rows.length
  const toggle = id => setPicked(p => p.includes(id) ? p.filter(x => x !== id) : [...p.slice(-1), id])
  return (
    <>
      <Head title="Shortlist">
        <p>Players you’ve saved from the recruitment tools, with why. Saved in this browser only: nothing is sent anywhere.</p>
      </Head>
      {rows.length === 0 && (
        <div className="rounded-2xl border border-border p-6 space-y-3">
          <p className="text-body-lg text-secondary">Nobody yet. Use ☆ Shortlist next to any player in the recruitment tools or on a player profile.</p>
          <div className="flex flex-wrap gap-2"><Link to={recruitPath('replace')} className={buttonQuiet}>Find a replacement</Link><Link to={recruitPath('market')} className={buttonQuiet}>Market opportunities</Link></div>
        </div>
      )}
      {rows.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2 pb-3">
            <button type="button" disabled={picked.length !== 2} onClick={() => navigate(similarPath(picked[0], picked[1]))} className={`${buttonPrimary} disabled:opacity-40 disabled:cursor-not-allowed`}>
              Compare {picked.length === 2 ? 'the two ticked' : 'two (tick them)'}</button>
            <button type="button" onClick={() => { if (window.confirm('Remove everyone from the shortlist?')) { shortlist.clear(); setPicked([]) } }} className={buttonQuiet}>Clear the list</button>
          </div>
          <ul className="space-y-3">
            {rows.map(({ id, row: r, reason, note, added }) => {
              const info = r.info || {}
              const latest = (data.byPlayer.get(r.pid) || []).at(-1)
              return (
                <li key={id} className="tv-board rounded-2xl border border-border-strong p-4">
                  <div className="flex flex-wrap items-start gap-3">
                    <input type="checkbox" checked={picked.includes(id)} onChange={() => toggle(id)} aria-label={`Tick ${r.name} to compare`} className="mt-2 w-4 h-4 accent-brand-bright" />
                    <Crest name={info.clubName ?? r.crest} size={36} />
                    <div className="min-w-0 flex-1">
                      <Link to={playerPath(r, r.skey)} className={`text-title-lg font-bold text-primary hover:text-brand-bright rounded ${FOCUS}`}>{r.name}</Link>
                      <div className="text-caption text-muted">{info.clubName ?? `${latest.club} (not in a current top-five squad)`} · saved {added} for the {r.season} {LEAGUES[r.league]} season ({num(r.min)} min)</div>
                      <div className="mt-1"><RoleTag data={data} row={r} /></div>
                    </div>
                    <dl className="grid grid-cols-4 gap-x-4 text-right text-caption">
                      <div><dt className="text-muted">Age</dt><dd className="text-title text-primary tabular-nums">{info.ageNow ?? 'n/a'}</dd></div>
                      <div><dt className="text-muted">Est. value</dt><dd className="text-title text-primary tabular-nums">{euro(info.value)}</dd></div>
                      <div><dt className="text-muted">Contract</dt><dd className="text-title text-primary tabular-nums">{contractText(info.contract)}</dd></div>
                      <div><dt className="text-muted">In role</dt><dd className="text-title text-primary tabular-nums">{r.perf == null ? 'n/a' : ordinal(r.perf)}</dd></div>
                    </dl>
                  </div>
                  <p className="mt-2 text-caption text-secondary"><b className="text-primary">Why:</b> {reason || 'Saved from a profile.'}</p>
                  <label className="mt-2 block text-caption text-muted">Your note
                    <input type="text" defaultValue={note} onBlur={e => shortlist.note(id, e.target.value)} placeholder="e.g. watch against a low block"
                      className={`mt-1 w-full h-btn rounded-lg border border-border bg-board px-3 text-body text-primary placeholder:text-muted ${FOCUS}`} /></label>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link to={replacePath(r.id)} className={`${buttonQuiet} !h-btn-sm !px-3 !text-caption`}>Find players like him</Link>
                    <button type="button" onClick={() => shortlist.remove(id)} className={`${buttonQuiet} !h-btn-sm !px-3 !text-caption`}>Remove</button>
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}
      {gone > 0 && <p className="pt-3 text-caption text-muted">{gone} saved season{gone === 1 ? ' is' : 's are'} no longer in the data and can’t be shown.</p>}
    </>
  )
}
