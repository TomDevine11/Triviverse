import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { metricWeights, neighbours } from '../engine'
import { surname } from '../lab'
import { FOCUS } from '../kit'
import { Crest, Explain, Fold, PlayerSearch } from '../ui'
import PlayerMap from '../charts/PlayerMap'

const QUESTIONS = [38021, 31528, 8422, 370]

export default function Overview({ data, arch }) {
  const nav = useNavigate()
  const [q, setQ] = useState(QUESTIONS[0])
  const { metrics, twin, quality } = data
  const subject = data.byId.get(q)
  const top = useMemo(() => neighbours(subject, data.reference, { w: metricWeights(metrics), metrics }).slice(0, 5), [subject, data, metrics])
  const pop = arch.populations.ALL, sol = pop.solutions[7]
  const mapPlayers = useMemo(() => pop.ids.map(id => data.byId.get(id)), [pop, data])
  return (
    <>
      <section className="pt-6 sm:pt-8 pb-8">
        <h1 className="text-display-lg font-display text-primary text-balance">Football, measured touch by touch</h1>
        <p className="mt-3 text-body-lg text-secondary max-w-[58ch]">We took every recorded action from the 2017/18 Premier League, all {quality.events.toLocaleString('en-GB')} of them, and turned it into two experiments. No background in stats needed.</p>
        <div className="mt-5 max-w-md"><PlayerSearch players={data.players} onPick={p => nav(`/scout-lab/similarity?player=${p.id}`)} placeholder="Start with a player" /></div>
      </section>

      <section className="grid gap-6 lg:grid-cols-2" aria-label="Experiments">
        <div className="tv-board rounded-2xl border border-border-strong p-5 sm:p-7 flex flex-col">
          <h2 className="text-display-md font-display text-primary">Who plays like {surname(subject.name)}?</h2>
          <div className="flex flex-wrap gap-x-1 pt-2 -ml-2" role="group" aria-label="Example player">
            {QUESTIONS.map(id => <button key={id} type="button" aria-pressed={id === q} onClick={() => setQ(id)} className={`h-btn-sm px-2 rounded-md text-title font-semibold transition-colors ${id === q ? 'bg-brand-tint text-primary' : 'text-muted hover:text-primary'} ${FOCUS}`}>{surname(data.byId.get(id).name)}</button>)}
          </div>
          <ol className="flex-1 mt-4" key={q}>
            {top.map((r, i) => (
              <li key={r.player.id} className="lab-pop border-t border-border">
                <Link to={`/scout-lab/similarity?player=${q}&vs=${r.player.id}`} className={`flex items-center gap-4 py-3.5 rounded-lg group ${FOCUS}`}>
                  <span className="w-4 text-title text-muted tabular-nums">{i + 1}</span><Crest name={r.player.crest} size={34} />
                  <span className="min-w-0 flex-1"><b className="block truncate text-body-lg text-primary group-hover:text-brand-bright transition-colors">{r.player.name}</b><span className="block truncate text-caption text-muted">{r.player.club}</span></span>
                  <span className="text-display-sm font-display text-primary tabular-nums">{Math.round(r.score)}</span>
                </Link>
              </li>
            ))}
          </ol>
          <Link to={`/scout-lab/similarity?player=${q}`} className={`mt-4 self-start text-title font-bold text-brand-bright hover:text-primary rounded ${FOCUS}`}>Open the similarity engine →</Link>
        </div>

        <div className="tv-board rounded-2xl border border-border-strong p-5 sm:p-7 flex flex-col">
          <h2 className="text-display-md font-display text-primary">What kinds of player are there?</h2>
          <p className="pt-2 text-body text-secondary">{pop.ids.length} players, sorted into styles by an algorithm that was never told their positions.</p>
          <Link to="/scout-lab/archetypes" className={`flex-1 block my-3 rounded-xl ${FOCUS}`} aria-label="Open the archetype map" tabIndex={-1}>
            <PlayerMap compact players={mapPlayers} xy={pop.xy} labels={sol.labels} centers={sol.groups.map(() => [0, 0])} />
          </Link>
          <Link to="/scout-lab/archetypes" className={`self-start text-title font-bold text-brand-bright hover:text-primary rounded ${FOCUS}`}>Explore the map →</Link>
        </div>
      </section>

      <BlindTest data={data} twin={twin} />

      <section className="pt-14">
        <h2 className="text-display-md font-display text-primary pb-3">About the data</h2>
        <Fold title="Where the numbers come from" open>
          <p>Match events recorded by Wyscout and published for anyone to use by Pappalardo and colleagues in <i>Scientific Data</i> (2019), under a <a className="text-brand-bright underline underline-offset-4" href={data.source.licenceUrl} rel="noreferrer" target="_blank">{data.source.licence}</a> licence. <a className="text-brand-bright underline underline-offset-4" href={data.source.url} rel="noreferrer" target="_blank">Get the original data</a>. We calculated every stat here from those events, so the numbers won’t match other sites exactly.</p>
          <p>Clubs, names and badges come from Triviverse’s own player records.</p>
        </Fold>
        <Fold title="Why only 2017/18?">
          <p>Detailed match data is expensive, and most free sources don’t allow it on a site with adverts. This is the only complete Premier League season we found with every touch recorded and a licence that clearly lets us publish it. We’d rather show one season properly than ten seasons we can’t stand behind.</p>
        </Fold>
        <Fold title="How we checked it">
          <p>We compared our counts with separate appearance and goal records for the same season. Appearances match exactly for {Math.round(quality.appsExact * 100)}% of players with 450+ minutes, and goals for {Math.round(quality.goalsExact * 100)}%. The rest are out by one.</p>
          <p><Explain id="xg">Expected goals</Explain> come from our own model, tested on shots it hadn’t seen.</p>
          <p>Where a player had too few attempts to judge, the stat is left blank. It’s never counted as zero.</p>
        </Fold>
      </section>
    </>
  )
}

function BlindTest({ data, twin }) {
  const [hover, setHover] = useState(null)
  const best = twin.results.find(r => r.method === 'City-block' && r.scaler === 'Standard')
  const tested = useMemo(() => data.reference.filter(p => p.twin != null).sort((a, b) => a.twin - b.twin || b.min - a.min), [data])
  const tone = r => r === 1 ? 'bg-brand-bright' : r <= 5 ? 'bg-brand' : 'bg-inert'
  return (
    <section className="pt-14 grid gap-8 lg:grid-cols-[1fr_1.15fr] lg:items-center" aria-labelledby="blind">
      <div>
        <h2 id="blind" className="text-display-md font-display text-primary text-balance">Can you recognise a footballer from numbers alone?</h2>
        <p className="pt-3 text-body-lg text-secondary max-w-[52ch]">We cut every player’s season in half, removed the names, and asked the model to find each player’s missing half among {twin.n}.</p>
        <p className="pt-3 text-body-lg text-secondary max-w-[52ch]">It picked the right one first <b className="text-primary">{Math.round(best.top1 * 100)}%</b> of the time. Guessing would manage {(twin.chance * 100).toFixed(1)}%.</p>
        <p className="pt-3 text-caption text-muted"><Explain id="twin">How the test works</Explain></p>
      </div>
      <div>
        <div className="flex flex-wrap gap-[3px]" onPointerLeave={() => setHover(null)} role="img" aria-label={`${tested.filter(p => p.twin === 1).length} of ${tested.length} players found first, ${tested.filter(p => p.twin > 1 && p.twin <= 5).length} more in the top five.`}>
          {tested.map(p => <i key={p.id} onPointerEnter={() => setHover(p)} onPointerDown={() => setHover(p)} className={`w-[17px] h-[17px] sm:w-5 sm:h-5 rounded-[4px] ${tone(p.twin)} ${hover === p ? 'outline outline-2 outline-primary' : ''}`} />)}
        </div>
        <p className="pt-3 min-h-[2.75rem] text-title text-secondary" aria-hidden="true">
          {hover ? <><b className="text-primary">{hover.name}</b> {hover.twin === 1 ? 'was found first.' : `was found at number ${hover.twin}.`}</>
            : <span className="flex flex-wrap gap-x-5 gap-y-1 text-caption"><Key c="bg-brand-bright">Found first</Key><Key c="bg-brand">In the top five</Key><Key c="bg-inert">Further down</Key><span className="text-muted">One square per player</span></span>}
        </p>
      </div>
    </section>
  )
}
const Key = ({ c, children }) => <span className="flex items-center gap-1.5"><i className={`w-3 h-3 rounded-[3px] ${c}`} />{children}</span>
