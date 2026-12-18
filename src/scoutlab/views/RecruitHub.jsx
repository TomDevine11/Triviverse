import { Link } from 'react-router-dom'
import { num } from '../lab'
import { recruitPath, useRecruitData, useShortlist } from '../recruit'
import { FOCUS } from '../kit'
import { Explain } from '../ui'
import { Head, RecruitWait } from './RecruitKit'

const TOOLS = [
  { to: 'replace', title: 'Find a replacement', blurb: 'Pick a player. Get current top-five players who do the same job, ranked on role, performance, age, value and team context, with your own weighting.' },
  { to: 'younger', title: 'Find the younger version', blurb: 'Who looks like Rodri did at 23? Today’s players compared with a star at the same age, and what happened to earlier look-alikes.' },
  { to: 'market', title: 'Market opportunities', blurb: 'Players whose estimated value is well below or above what their output, age, league and contract usually carry.' },
  { to: 'squad', title: 'Squad audit', blurb: 'Pick a club. See thin positions, weak links in the numbers, reliance on one player and possible style mismatches, each one leading to candidates.' },
]

export default function RecruitHub() {
  const { data, error } = useRecruitData()
  const list = useShortlist()
  if (!data) return <RecruitWait error={error} />
  const c = data.coverage, cw = c.crosswalk
  return (
    <>
      <Head title="Recruitment Lab">
        <p>From a squad’s needs to a shortlist: every player in a current top-five squad, his role, how well he does it, his age, estimated value and contract, and the club he plays for.</p>
      </Head>
      <div className="grid gap-3 sm:grid-cols-2">
        {TOOLS.map(t => (
          <Link key={t.to} to={recruitPath(t.to)} className={`group rounded-2xl border border-border-strong tv-board p-5 hover:border-brand-bright transition-colors duration-fast ${FOCUS}`}>
            <b className="block text-title-lg font-bold text-primary group-hover:text-brand-bright">{t.title} →</b>
            <span className="mt-1.5 block text-body text-secondary">{t.blurb}</span>
          </Link>
        ))}
      </div>
      <Link to={recruitPath('shortlist')} className={`mt-3 flex items-center justify-between rounded-2xl border border-border p-4 hover:border-brand-bright ${FOCUS}`}>
        <span className="text-title font-semibold text-primary">Your shortlist</span>
        <span className="text-body text-muted tabular-nums">{list.length} saved</span>
      </Link>

      <section aria-labelledby="rc-data" className="pt-10">
        <h2 id="rc-data" className="text-display-sm font-display text-primary">What it’s built on</h2>
        <dl className="pt-4 grid gap-3 grid-cols-2 lg:grid-cols-4">
          {[[num(c.current), 'players in current top-five squads'], [num(c.currentWithStats), 'of them with a 600-minute season since 2025/26'],
            [num(c.currentWithValue), 'with an estimated market value'], [num(c.currentWithContract), 'with a contract end date']].map(([v, l]) => (
            <div key={l} className="rounded-xl border border-border p-4"><dt className="text-caption text-muted">{l}</dt><dd className="text-display-sm font-display text-primary tabular-nums">{v}</dd></div>
          ))}
        </dl>
        <ul className="pt-5 space-y-2 text-body text-secondary max-w-[72ch] list-disc pl-5">
          <li><Explain id="roles">Roles</Explain>: 13 roles, read from each player’s stats against his own position group in his own league-season, plus where his touches are when a heatmap exists. {num(c.byConfidence.clear)} player-seasons read clearly, {num(c.byConfidence.likely)} likely, {num(c.byConfidence.mixed)} mixed between two roles.</li>
          <li><Explain id="identity">Identity</Explain>: {num(cw.byConfidence.high)} players matched to Transfermarkt with high confidence and {num(cw.byConfidence.medium)} probably; {num(cw.byConfidence.ambiguous + cw.byConfidence.unmatched)} left unlinked rather than guessed. Where both sources give a date of birth, all {num(cw.dobCheck.checked)} confident matches agree.</li>
          <li>Transfers: {num(c.tmMoves)} moves for matched players, {num(c.tmPaidFees)} with a reported fee. A fee is what was paid; an estimated market value is the provider’s estimate. The two are never mixed.</li>
          <li>Stats are league matches only, so cup, European and international games are never double-counted. Every stat is measured against the player’s own league that season; the data can’t say how strong one league is against another.</li>
        </ul>
      </section>
    </>
  )
}
