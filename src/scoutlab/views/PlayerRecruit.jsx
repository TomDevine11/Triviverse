import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ordinal, surname } from '../lab'
import { contractText, euro, idConfText, loadRecruit, loadTM, replacePath, youngerPath } from '../recruit'
import { buttonQuiet } from '../kit'
import { Explain } from '../ui'
import { MarketLine, RoleTag, ShortlistButton } from './RecruitKit'

const FEE = { paid: f => euro(f), loanfee: f => `Loan, ${euro(f)} fee`, free: () => 'Free', loan: () => 'Loan', loanend: () => 'End of loan', unknown: () => 'Fee not disclosed', none: () => '–' }

// On a player profile: his role, market data and transfers, and the way into the recruitment tools.
export default function PlayerRecruit({ rid, pid, name }) {
  const [data, setData] = useState(null)
  const [tm, setTm] = useState({ pid: null, v: null })
  useEffect(() => { loadRecruit().then(setData).catch(() => {}) }, [])
  useEffect(() => {
    let live = true
    loadTM(pid).then(v => live && setTm({ pid, v })).catch(() => {})
    return () => { live = false }
  }, [pid])
  const row = data?.byId.get(rid)
  if (!data) return null
  const info = data.players[pid]
  const transfers = tm.pid === pid && tm.v ? tm.v.transfers.filter(t => t[5] !== 'none' || t[7]).slice(-10).reverse() : []
  const groupRoles = row ? data.roles.filter(r => row.fits[r.i] != null) : []
  return (
    <section aria-labelledby="recruit" className="pt-12">
      <h2 id="recruit" className="text-title-lg font-semibold text-primary"><Explain id="roles">Role and recruitment</Explain></h2>
      <div className="pt-3 grid gap-6 lg:grid-cols-2">
        <div className="min-w-0">
          {row && row.role != null ? <>
            <RoleTag data={data} row={row} />
            <p className="pt-1 text-caption text-muted">{data.roles[row.role].blurb}{row.perf != null && <> In this role he ranks <b className="text-secondary">{ordinal(row.perf)}</b> percentile among its regulars on its key numbers.</>}</p>
            <ul className="pt-3 space-y-1.5" aria-label="Fit for each role">
              {groupRoles.sort((a, b) => row.fits[b.i] - row.fits[a.i]).map(r => {
                const f = row.fits[r.i]
                return (
                  <li key={r.key} className="grid grid-cols-[9rem_1fr_3rem] items-center gap-2 text-caption">
                    <span className={r.i === row.role ? 'text-primary font-semibold' : 'text-muted'}>{r.short}</span>
                    <span className="relative h-1.5 rounded-full bg-board" aria-hidden="true">
                      <span className="absolute top-0 bottom-0 left-1/2 w-px bg-border-strong" />
                      <span className={`absolute top-0 bottom-0 rounded-full ${f >= 0 ? 'left-1/2 bg-brand-bright' : 'right-1/2 bg-inert'}`} style={{ width: `${Math.min(50, Math.abs(f) / 2 * 50)}%` }} />
                    </span>
                    <span className="text-right tabular-nums text-secondary">{f > 0 ? '+' : ''}{f.toFixed(2)}</span>
                  </li>
                )
              })}
            </ul>
            <p className="pt-2 text-[0.7rem] text-muted">Fit for each role open to his position: the average of the role’s stats in standard scores against his position group that season. Right of centre fits, left doesn’t.{row.width == null ? ' No heatmap this season, so width on the pitch isn’t used.' : ''}</p>
          </> : <p className="text-body text-muted">Not enough minutes this season to read a role.</p>}
        </div>
        <div className="min-w-0 space-y-3">
          {info?.club ? <MarketLine info={info} className="block" /> : <p className="text-caption text-muted">Not in a current top-five squad, so no current estimated value or contract.</p>}
          {row && <div className="flex flex-wrap gap-2">
            <Link to={replacePath(rid)} className={buttonQuiet}>Find replacements</Link>
            <Link to={youngerPath(rid)} className={buttonQuiet}>Younger versions of {surname(name)}</Link>
            <ShortlistButton row={row} reason="Saved from his profile" from="profile" />
          </div>}
          <div>
            <h3 className="text-title font-semibold text-primary">Transfers <span className="text-caption text-muted font-normal">{info ? `· ${idConfText(info.idConf)}` : ''}</span></h3>
            {transfers.length ? (
              <table className="mt-2 w-full text-caption" aria-label="Transfers">
                <thead><tr className="text-left text-muted border-b border-border"><th className="py-1 font-semibold">Date</th><th className="py-1 font-semibold">Move</th><th className="py-1 font-semibold text-right">Fee</th><th className="py-1 font-semibold text-right"><Explain id="marketValue" align="right">Est. value then</Explain></th></tr></thead>
                <tbody>{transfers.map((t, k) => (
                  <tr key={k} className="border-b border-border last:border-0"><td className="py-1.5 tabular-nums text-muted whitespace-nowrap pr-2">{t[0] ? contractText(t[0]) : '?'}</td>
                    <td className="py-1.5 text-secondary">{t[2]} → {t[4]}</td>
                    <td className="py-1.5 text-right tabular-nums text-primary whitespace-nowrap">{FEE[t[5]](t[6])}</td>
                    <td className="py-1.5 text-right tabular-nums text-muted whitespace-nowrap">{euro(t[7])}</td></tr>))}</tbody>
              </table>
            ) : <p className="mt-1 text-caption text-muted">{info?.tm ? 'No moves recorded.' : 'No linked Transfermarkt record, so no transfer history.'}</p>}
            {transfers.length > 0 && <p className="pt-1 text-[0.7rem] text-muted">Fees are what was reported as paid. The value column is the estimate at the time, never a fee.</p>}
          </div>
        </div>
      </div>
    </section>
  )
}
