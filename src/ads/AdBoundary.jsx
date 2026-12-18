import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { AD_FREE_PATH } from './adFree'

const adScriptLoaded = () => !!document.querySelector('script[src*="scriptwrapper.com"]')
// Did this page load start in the ad-free section? Then leaving it should bring ads back.
const startedAdFree = typeof window !== 'undefined' && AD_FREE_PATH.test(window.location.pathname)
const live = () => import.meta.env.PROD && /(^|\.)triviverse\.com$/.test(window.location.hostname)

/** Reloads the page once when navigation crosses into or out of an ad-free section. */
export default function AdBoundary() {
  const { pathname } = useLocation()
  useEffect(() => {
    const adFree = AD_FREE_PATH.test(pathname)
    if (adFree && adScriptLoaded()) window.location.reload()
    else if (!adFree && startedAdFree && !adScriptLoaded() && live()) window.location.reload()
  }, [pathname])
  return null
}
