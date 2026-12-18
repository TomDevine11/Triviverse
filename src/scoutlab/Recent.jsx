import { useState } from 'react'
import { Link } from 'react-router-dom'
import { FOCUS } from './kit'
import { readRecent } from './recentStore'

/** "Pick up where you left off": the players and clubs this browser looked at last. */
export default function Recent() {
  const [items] = useState(() => (typeof window === 'undefined' ? [] : readRecent()))
  if (!items.length) return null
  return (
    <section aria-labelledby="recent-title" className="pt-6">
      <h2 id="recent-title" className="text-caption font-semibold uppercase tracking-[0.1em] text-muted pb-2">Recently viewed</h2>
      <ul className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
        {items.map(x => (
          <li key={x.path} className="shrink-0">
            <Link to={x.path} className={`flex flex-col rounded-xl border border-border bg-surface/60 px-3 py-2 hover:border-brand-bright transition-colors ${FOCUS}`}>
              <span className="text-body font-semibold text-primary whitespace-nowrap">{x.name}</span>
              {x.sub && <span className="text-caption text-muted whitespace-nowrap">{x.sub}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
