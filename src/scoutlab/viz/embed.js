import { useMemo } from 'react'
import { pca2 } from './scale'

// The similarity map's projection and its honesty check, apart from the component.

export function useEmbedding(population, weights) {
  return useMemo(() => {
    if (!population?.length || population.length < 3) return null
    return pca2(population.map(p => p.z), weights)
  }, [population, weights])
}

/** Of the true k nearest, how many are also among the k nearest on the map. */
export function mapAgreement(xy, refIndex, trueOrder, k = 10) {
  if (refIndex < 0 || !trueOrder.length) return null
  const [rx, ry] = xy[refIndex]
  const flat = xy.map(([x, y], i) => ({ i, d: (x - rx) ** 2 + (y - ry) ** 2 })).filter(d => d.i !== refIndex).sort((a, b) => a.d - b.d).slice(0, k).map(d => d.i)
  const top = new Set(trueOrder.slice(0, k))
  return { hits: flat.filter(i => top.has(i)).length, k: Math.min(k, trueOrder.length) }
}

