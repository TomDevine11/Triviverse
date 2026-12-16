import { useEffect, useRef, useState } from 'react'

export const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-bright'

/** Eases an array of numbers towards its target, so charts move between states. */
export function useTween(target, ms = 420) {
  const [value, setValue] = useState(target)
  const from = useRef(target), raf = useRef(0)
  const key = target.join()
  useEffect(() => {
    const goal = key.split(',').map(Number)
    const a = from.current.length === goal.length ? from.current : goal
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const t0 = performance.now()
    const tick = now => {
      const t = still ? 1 : Math.min(1, (now - t0) / ms), e = 1 - (1 - t) ** 3
      from.current = goal.map((g, i) => a[i] + (g - a[i]) * e)
      setValue(from.current)
      if (t < 1) raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf.current)
  }, [key, ms])
  return value.length === target.length ? value : target
}

export const buttonPrimary = `inline-flex items-center justify-center h-btn-lg px-5 rounded-xl bg-brand hover:bg-brand-hover text-primary text-title font-bold transition-colors duration-fast ${FOCUS}`
export const buttonQuiet = `inline-flex items-center justify-center h-btn px-4 whitespace-nowrap rounded-lg border border-border-strong text-secondary hover:text-primary hover:border-brand-bright text-title font-semibold transition-colors duration-fast ${FOCUS}`
