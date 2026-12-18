import { Suspense, lazy, useEffect, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import SiteFooter from '../components/SiteFooter'
import { loadHome, loadIndex } from './lab'
import { absolute, labRoute, metaTags } from './seo'
import { buttonQuiet } from './kit'
import { LabChrome } from './ui'
import Home from './views/Home'
import Player from './views/Player'
import Similarity, { SimilarFor } from './views/Similarity'
import Archetypes from './views/Archetypes'
import Explore from './views/Explore'
import Teams from './views/Teams'
import Team from './views/Team'
import TeamCompare from './views/TeamCompare'
import RecruitHub from './views/RecruitHub'
import Replace from './views/Replace'
import Younger from './views/Younger'
import Market from './views/Market'
import Squad from './views/Squad'
import Shortlist from './views/Shortlist'
import Ask from './ask/Ask'
import './scoutlab.css'

// The Studio (canvas renderer, editor, exporters) loads only when it is opened.
const Studio = lazy(() => import('./studio/Studio'))

// Triviverse Scout Lab: its own section under /scout-lab with its own data, engine and
// copy. Shares the design tokens, brand mark, crests and footer with the rest of the site.
// The landing page needs only home.json (small); the index of every player-season loads
// alongside it and every other page waits for it.
export default function ScoutLabApp() {
  const { pathname, search } = useLocation()
  const [home, setHome] = useState(null), [index, setIndex] = useState(null), [error, setError] = useState(false)

  useEffect(() => {
    loadHome().then(setHome).catch(() => setError(true))
    loadIndex().then(setIndex).catch(() => setError(true))
  }, [])

  useEffect(() => {
    const r = labRoute(pathname.replace(/\/$/, ''))
    // A prerendered page (player, similar, team) arrives with its own title, description,
    // share image and structured data: keep them on first load rather than replacing them
    // with the generic route's. In-app navigation replaces them as usual.
    const baked = document.querySelector('head link[rel="canonical"][data-seo]')?.getAttribute('href')
    if (baked === absolute(pathname.replace(/\/$/, '')) && document.querySelector('head script[type="application/ld+json"][data-seo]')) return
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

  useEffect(() => { window.scrollTo(0, 0) }, [pathname])

  const wait = (el, need = index) => need ? el : <Loading error={error} />
  return (
    <div className="tv-scene min-h-screen">
      <div className="max-w-[78rem] mx-auto px-4 sm:px-6">
        <LabChrome index={index} />
        <main>
          <Routes>
            <Route index element={wait(home && <Home home={home} index={index} />, home)} />
            <Route path="players/:id" element={wait(<Player index={index} />)} />
            <Route path="similar" element={wait(<Similarity data={index} />)} />
            <Route path="similar/:slug" element={wait(<SimilarFor data={index} />)} />
            <Route path="types" element={wait(<Archetypes data={index} />)} />
            <Route path="explore" element={wait(<Explore data={index} />)} />
            <Route path="teams" element={<Teams />} />
            <Route path="teams/compare" element={<TeamCompare />} />
            <Route path="teams/:tid" element={<Team />} />
            <Route path="ask" element={<Ask />} />
            <Route path="studio" element={<Suspense fallback={<div className="py-24 text-center text-body-lg text-muted" role="status">Opening the Studio…</div>}><Studio /></Suspense>} />
            <Route path="recruitment" element={<RecruitHub />} />
            <Route path="recruitment/replace" element={<Replace />} />
            <Route path="recruitment/younger" element={<Younger />} />
            <Route path="recruitment/market" element={<Market />} />
            <Route path="recruitment/squad" element={<Squad />} />
            <Route path="recruitment/shortlist" element={<Shortlist />} />
            <Route path="similarity" element={<Navigate to={`/scout-lab/similar${search}`} replace />} />
            <Route path="archetypes" element={<Navigate to={`/scout-lab/types${search}`} replace />} />
            <Route path="*" element={<Navigate to="/scout-lab" replace />} />
          </Routes>
        </main>
        <SiteFooter />
      </div>
    </div>
  )
}

function Loading({ error }) {
  return (
    <div className="min-h-[80vh] grid place-items-center text-center">
      {error ? <div><p className="text-body-lg text-secondary pb-4">The player data didn’t load. Check your connection and try again.</p><button type="button" className={buttonQuiet} onClick={() => window.location.reload()}>Try again</button></div>
        : <p className="text-body-lg text-muted" role="status">Loading 13 seasons of players…</p>}
    </div>
  )
}
