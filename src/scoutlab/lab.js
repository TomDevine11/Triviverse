// Loads the two generated files once, when a Scout Lab page first opens.
import { zVector } from './engine'

let datasetP, archP

export function loadDataset() {
  datasetP ??= import('./data/dataset.json').then(({ default: d }) => {
    const players = d.players.map(p => ({
      ...p, z: zVector(p.v, d.metrics, d.clip), crest: p.club.split(' / ')[0],
      key: fold(`${p.name} ${p.club}`),
    }))
    return { ...d, players, byId: new Map(players.map(p => [p.id, p])), reference: players.filter(p => p.min >= d.refMinutes) }
  })
  return datasetP
}

export function loadArchetypes() {
  archP ??= import('./data/archetypes.json').then(m => m.default)
  return archP
}

export const fold = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ø/gi, 'o').replace(/ß/g, 'ss').toLowerCase()

export function searchPlayers(players, q, limit = 8) {
  const t = fold(q.trim())
  if (!t) return []
  return players.filter(p => p.key.includes(t))
    .sort((a, b) => (b.key.startsWith(t) || b.key.includes(` ${t}`)) - (a.key.startsWith(t) || a.key.includes(` ${t}`)) || b.min - a.min)
    .slice(0, limit)
}

export const POS = { DEF: 'Defender', MID: 'Midfielder', FWD: 'Forward' }
export const surname = n => {
  const w = n.split(' ')
  return w.length < 2 ? n : /^(de|van|di|da|dos|el|la)$/i.test(w[w.length - 2]) || w.length > 2 && /^(de|van)$/i.test(w[1]) ? w.slice(1).join(' ') : w[w.length - 1]
}
export const fmt = (v, m) => v == null ? 'n/a' : `${v.toFixed(m.dp)}${m.unit === '%' ? '%' : m.unit === 'm' ? ' m' : ''}`
export const ordinal = n => { const r = Math.round(n), t = r % 100; return `${r}${t > 10 && t < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][r % 10] || 'th'}` }
