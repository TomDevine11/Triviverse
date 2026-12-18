import { useEffect, useLayoutEffect, useRef, useState } from 'react'

// Hooks every chart shares: real width, reduced motion, and a one-frame delay so CSS
// transitions can draw a chart in.

/** The container's width in CSS pixels, so charts draw text at its true size. */
export function useWidth(initial = 640, min = 280) {
  const ref = useRef(null), [w, setW] = useState(initial)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([e]) => setW(Math.max(min, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [min])
  return [ref, w]
}

/** True when the visitor asked for less motion. Charts then jump straight to their end state. */
export function useReducedMotion() {
  const q = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
  const [still, setStill] = useState(() => !!q?.matches)
  useEffect(() => {
    if (!q) return
    const f = () => setStill(q.matches)
    q.addEventListener?.('change', f)
    return () => q.removeEventListener?.('change', f)
  }, [q])
  return still
}

/** False on first paint, true a frame later: lets CSS transitions draw a chart in. */
export function useEntered(key) {
  const [done, setDone] = useState(null)
  useEffect(() => {
    let r2 = 0
    const r = requestAnimationFrame(() => { r2 = requestAnimationFrame(() => setDone(key)) })
    return () => { cancelAnimationFrame(r); cancelAnimationFrame(r2) }
  }, [key])
  return done === key
}

