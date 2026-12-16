import { useEffect, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import SiteFooter from '../components/SiteFooter'
import { loadArchetypes, loadDataset } from './lab'
import { absolute, labRoute, metaTags } from './seo'
import { buttonQuiet } from './kit'
import { LabChrome } from './ui'
import Overview from './views/Overview'
import Similarity from './views/Similarity'
import Archetypes from './views/Archetypes'
import './scoutlab.css'

// Triviverse Scout Lab: its own section under /scout-lab with its own data, engine and
// copy. Shares the design tokens, brand mark, crests and footer with the rest of the site.
export default function ScoutLabApp() {
  const { pathname } = useLocation()
  const [loaded, setLoaded] = useState(null), [error, setError] = useState(false)

  useEffect(() => {
    Promise.all([loadDataset(), loadArchetypes()]).then(([data, arch]) => setLoaded({ data, arch })).catch(() => setError(true))
  }, [])

  useEffect(() => {
    const r = labRoute(pathname.replace(/\/$/, ''))
    document.title = r.title
    document.documentElement.lang = 'en'
    document.querySelectorAll('head [data-seo]').forEach(el => el.remove())
    const add = (tag, attrs) => {
      const el = document.createElement(tag)
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
      el.setAttribute('data-seo', '')
      document.head.appendChild(el)
    }
    add('link', { rel: 'canonical', href: absolute(r.path) })
    metaTags(r).forEach(m => add('meta', m))
  }, [pathname])

  return (
    <div className="tv-scene min-h-screen">
      <div className="max-w-[76rem] mx-auto px-4 sm:px-6">
        <LabChrome />
        <main>
          {loaded ? (
            <Routes>
              <Route index element={<Overview {...loaded} />} />
              <Route path="similarity" element={<Similarity {...loaded} />} />
              <Route path="archetypes" element={<Archetypes {...loaded} />} />
              <Route path="*" element={<Navigate to="/scout-lab" replace />} />
            </Routes>
          ) : (
            <div className="min-h-[80vh] grid place-items-center text-center">
              {error ? <div><p className="text-body-lg text-secondary pb-4">The player data didn’t load. Check your connection and try again.</p><button type="button" className={buttonQuiet} onClick={() => window.location.reload()}>Try again</button></div>
                : <p className="text-body-lg text-muted" role="status">Loading 358 players and 27 stats each…</p>}
            </div>
          )}
        </main>
        <SiteFooter />
      </div>
    </div>
  )
}
