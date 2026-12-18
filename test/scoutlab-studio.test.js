// Content Studio: report → storyboard → scenes → frames. Generation is deterministic and
// reuses the Ask engine's reports, so these tests run the real analyses on the real data
// files, then check the storyboard, the editing operations, timing, formats, the renderer
// (against a recording 2D context, so no browser is needed) and the export helpers.
import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { buildIndex, loadPlayer } from '../src/scoutlab/lab.js'
import { buildTeams, loadClub, loadTeamShots } from '../src/scoutlab/teams.js'
import { buildRecruit, loadSquad } from '../src/scoutlab/recruit.js'
import { buildCatalog } from '../src/scoutlab/ask/parse.js'
import { interpret, execute } from '../src/scoutlab/ask/intents.js'
import { TEMPLATES, buildStoryboard, brief, templateFor, storyline, postCaption, visualOf } from '../src/scoutlab/studio/storyboard.js'
import { toVisual, thin } from '../src/scoutlab/studio/visuals.js'
import { FORMATS, FORMAT_KEYS, formatOf, layoutOf } from '../src/scoutlab/studio/formats.js'
import { MAX_DURATION, MIN_DURATION, activeScenes, captionChunks, moveScene, removeScene, restoreScene, sceneAt, setConcept, setDuration, setVisual, timeline, toggleHidden, totalDuration, updateScene } from '../src/scoutlab/studio/edit.js'
import { introCards, plans, readContext, studioPath, subjectOf } from '../src/scoutlab/studio/context.js'
import { countUp } from '../src/scoutlab/studio/canvas.js'
import { drawFrame, drawStill } from '../src/scoutlab/studio/render.js'
import { zipStore, crc32 } from '../src/scoutlab/studio/zip.js'
import { audioPlan } from '../src/scoutlab/studio/audio.js'
import { slug } from '../src/scoutlab/studio/exporter.js'

const read = f => JSON.parse(readFileSync(new URL(f, import.meta.url)))
let index, teams, recruit, clubs, cat, ctx
beforeAll(() => {
  index = buildIndex(read('../src/scoutlab/data/index.json'))
  teams = buildTeams(read('../src/scoutlab/data/teams/index.json'))
  recruit = buildRecruit(index, read('../src/scoutlab/data/recruit/index.json'))
  clubs = read('../src/scoutlab/data/teams/clubs.json')
  cat = buildCatalog({ people: index.people, clubs, seasons: index.seasons })
  ctx = { load: async () => ({ index, teams, recruit }), loaders: { player: loadPlayer, club: loadClub, squad: loadSquad, shots: loadTeamShots } }
})

async function storyFor({ q = null, plan = null, focus = null }) {
  if (!plan) {
    const it = interpret(q, cat)
    expect(it.unanswerable, `${q}: ${it.unanswerable?.reason}`).toBeFalsy()
    plan = it.plan
  }
  const out = await execute(plan, ctx)
  expect(out.report, `${q ?? plan.intent}: ${out.unanswerable?.reason}`).toBeTruthy()
  const meta = { subject: subjectOf(plan, { index, clubs }), cards: introCards(plan, { index, clubs, teams }), counts: { metrics: index.metrics.length, teamMetrics: teams.metrics.length } }
  return { sb: { ...buildStoryboard({ report: out.report, plan, meta, focus, q }), format: 'reels' }, report: out.report, plan }
}

function sound(sb) {
  const text = JSON.stringify(sb)
  expect(text).not.toMatch(/NaN|undefined|Infinity|\[object Object\]/)
  expect(sb.title.length).toBeGreaterThan(5)
  expect(sb.hook.length).toBeGreaterThan(5)
  expect(sb.description.length).toBeGreaterThan(20)
  expect(sb.cta).toBeTruthy()
  const kinds = sb.scenes.map(s => s.kind)
  expect(kinds[0]).toBe('hook')
  expect(kinds.at(-1)).toBe('conclusion')
  expect(kinds).toContain('discovery')
  expect(kinds).toContain('evidence')
  expect(new Set(sb.scenes.map(s => s.id)).size).toBe(sb.scenes.length)
  for (const s of sb.scenes) {
    expect(s.headline, s.kind).toBeTruthy()
    expect(s.duration).toBeGreaterThanOrEqual(MIN_DURATION)
    expect(s.duration).toBeLessThanOrEqual(MAX_DURATION)
    expect(['cut', 'slide', 'fade']).toContain(s.transition)
    if (s.visualId) expect(sb.visuals[s.visualId], `${s.kind} visual ${s.visualId}`).toBeTruthy()
    if (s.claim) expect(['measured', 'derived', 'modelled', 'interpretation']).toContain(s.claim)
  }
  // Every evidence scene shows a real chart from the report.
  for (const s of sb.scenes.filter(x => x.kind === 'evidence')) expect(visualOf(sb, s)).toBeTruthy()
  const total = totalDuration(sb)
  expect(total).toBeGreaterThan(20)
  expect(total).toBeLessThan(90)
}

describe('templates and context', () => {
  it('maps every analysis to one of the five templates', () => {
    expect(Object.keys(TEMPLATES).sort()).toEqual(['data-story', 'player-breakdown', 'player-comparison', 'recruitment', 'team-identity'])
    expect(templateFor('player.profile')).toBe('player-breakdown')
    expect(templateFor('player.compare')).toBe('player-comparison')
    expect(templateFor('team.style')).toBe('team-identity')
    expect(templateFor('recruit.sign')).toBe('recruitment')
    expect(templateFor('teams.unusual')).toBe('data-story')
    expect(templateFor('not.a.thing')).toBe('data-story')
  })

  it('round-trips a context through the Studio address and drops bad plans', () => {
    const plan = plans.compare({ pid: 'a1', season: '2024/25' }, { pid: 'b2', season: '2023/24' })
    const path = studioPath({ plan, q: 'Compare them', focus: 2, from: '/scout-lab/explore' })
    const sp = new URLSearchParams(path.split('?')[1])
    const got = readContext(sp)
    expect(got.plan.intent).toBe('player.compare')
    expect(got.plan.params).toEqual(plan.params)
    expect(got).toMatchObject({ q: 'Compare them', focus: 2, from: '/scout-lab/explore' })
    expect(readContext(new URLSearchParams('plan=%7Bbroken')).plan).toBeNull()
    expect(readContext(new URLSearchParams('plan=%7B%22x%22%3A1%7D')).plan).toBeNull()
    expect(readContext(new URLSearchParams('focus=abc')).focus).toBeNull()
    // Back only ever leads somewhere inside Scout Lab.
    expect(readContext(new URLSearchParams('from=https://evil.example')).from).toBeNull()
    expect(readContext(new URLSearchParams('from=/wordle')).from).toBeNull()
    expect(studioPath()).toBe('/scout-lab/studio')
  })

  it('looks up names and intro cards from ids, never inventing them', () => {
    const saka = interpret('Give me a breakdown of Bukayo Saka', cat).plan
    expect(subjectOf(saka, { index, clubs }).a).toBe('Bukayo Saka')
    const cards = introCards(saka, { index, clubs, teams })
    expect(cards[0]).toMatchObject({ label: 'Player', value: 'Bukayo Saka' })
    expect(subjectOf({ intent: 'x', params: { pid: 'nobody' } }, { index, clubs }).a).toBeNull()
    expect(introCards({ intent: 'x', params: { pid: 'nobody' } }, { index, clubs, teams })).toEqual([])
  })
})

describe('storyboards from real analyses', () => {
  it('Player breakdown', async () => {
    const { sb, report } = await storyFor({ q: 'Give me a breakdown of Bukayo Saka in 2024/25' })
    sound(sb)
    expect(sb.template).toBe('player-breakdown')
    expect(sb.title).toMatch(/Saka/)
    // The discovery's big numbers are the report's own numbers, verbatim.
    const disc = sb.scenes.find(s => s.kind === 'discovery')
    const facts = disc.visual?.facts ?? disc.visual?.stats ?? []
    const shown = report.blocks.find(b => b.kind === 'stats')?.items.map(x => String(x.value)) ?? []
    for (const f of facts) expect(shown).toContain(String(f.value))
  })

  it('Player comparison', async () => {
    const { sb } = await storyFor({ q: 'Compare Saka and Salah' })
    sound(sb)
    expect(sb.template).toBe('player-comparison')
    expect(sb.subject).toMatchObject({ a: 'Bukayo Saka', b: 'Mohamed Salah' })
  })

  it('Team identity', async () => {
    const { sb } = await storyFor({ q: 'How do Arsenal play?' })
    sound(sb)
    expect(sb.template).toBe('team-identity')
    expect(sb.scenes.find(s => s.kind === 'context').visual.facts[0].value).toBe('Arsenal')
  })

  it('Team comparison from a page plan', async () => {
    const tid = clubs.find(c => c.name === 'Arsenal').id, tid2 = clubs.find(c => c.name === 'Liverpool').id
    const { sb } = await storyFor({ plan: plans.teamCompare({ tid, season: '2024/25' }, { tid: tid2, season: '2024/25' }) })
    sound(sb)
  })

  it('Recruitment discovery', async () => {
    const { sb } = await storyFor({ q: 'Who should Manchester United sign to improve their midfield?' })
    sound(sb)
    expect(sb.template).toBe('recruitment')
    expect(sb.scenes.some(s => s.claim === 'modelled' || s.claim === 'derived')).toBe(true)
  })

  it('Data story', async () => {
    const { sb } = await storyFor({ q: 'Which teams have the most unusual playing styles?' })
    sound(sb)
    expect(sb.template).toBe('data-story')
  })

  it('Similarity and market', async () => {
    sound((await storyFor({ q: 'Who was Neymar’s closest statistical match in 2025/26?' })).sb)
    sound((await storyFor({ q: 'Which players are undervalued?' })).sb)
  })

  it('a chart focus leads the evidence', async () => {
    const plain = await storyFor({ q: 'Compare Saka and Salah' })
    const figs = plain.report.blocks.filter(b => b.kind === 'figure')
    const last = figs.length - 1
    const { sb } = await storyFor({ q: 'Compare Saka and Salah', focus: last })
    const first = sb.scenes.find(s => s.kind === 'evidence')
    expect(sb.visuals[first.visualId].label).toBe(figs[last].title)
  })

  it('is deterministic', async () => {
    const a = await storyFor({ q: 'How do Arsenal play?' }), b = await storyFor({ q: 'How do Arsenal play?' })
    expect(JSON.stringify(a.sb)).toBe(JSON.stringify(b.sb))
  })

  it('copes with a thin report and refuses an empty one', () => {
    const report = { eyebrow: 'Test', headline: 'A headline worth showing', dek: 'Some context about it.', assumptions: [], blocks: [{ kind: 'stats', items: [{ label: 'Goals', value: '12' }] }], method: ['Counted.'], limits: ['Small.'], related: [] }
    const sb = buildStoryboard({ report, plan: { intent: 'teams.unusual', params: {} } })
    expect(sb.scenes[0].kind).toBe('hook')
    expect(sb.scenes.at(-1).kind).toBe('conclusion')
    expect(sb.scenes.some(s => s.kind === 'evidence')).toBe(false)
    expect(JSON.stringify(sb)).not.toMatch(/NaN|undefined/)
    expect(() => buildStoryboard({ report: null })).toThrow()
  })

  it('writes a post caption and a storyline', async () => {
    const { sb } = await storyFor({ q: 'Compare Saka and Salah' })
    expect(postCaption(sb)).toMatch(/triviverse\.com\/scout-lab/)
    expect(storyline(sb)[0]).toBe('Hook')
  })
})

describe('report charts as scene visuals', () => {
  it('converts every chart type the reports produce', () => {
    const fig = chart => ({ kind: 'figure', title: 'T', chart })
    expect(toVisual(fig({ type: 'ranked', items: Array.from({ length: 20 }, (_, i) => ({ label: `P${i}`, value: 20 - i, display: String(20 - i) })) })).items.length).toBeLessThanOrEqual(8)
    expect(toVisual(fig({ type: 'nonsense' }))).toBeNull()
    expect(toVisual(null)).toBeNull()
    expect(thin(Array.from({ length: 1000 }, (_, i) => i), 100).length).toBeLessThanOrEqual(100)
  })

  it('keeps whole sentences when shortening', () => {
    expect(brief('One two three. Four five six seven eight nine.', 4)).toBe('One two three.')
    expect(brief('A gap of 0.39 sd apart. Next.', 20)).toBe('A gap of 0.39 sd apart. Next.')
    expect(brief('', 5)).toBe('')
  })
})

describe('editing', () => {
  let sb
  beforeAll(async () => { sb = (await storyFor({ q: 'Compare Saka and Salah' })).sb })

  it('reorders, hides, removes and restores without mutating', () => {
    const ids = sb.scenes.map(s => s.id)
    const moved = moveScene(sb, ids[2], -1)
    expect(moved.scenes.map(s => s.id).slice(0, 3)).toEqual([ids[0], ids[2], ids[1]])
    expect(sb.scenes.map(s => s.id)).toEqual(ids)
    expect(moveScene(sb, ids[0], -1).scenes.map(s => s.id)).toEqual(ids)
    const hidden = toggleHidden(sb, ids[1])
    expect(activeScenes(hidden).length).toBe(activeScenes(sb).length - 1)
    expect(toggleHidden(hidden, ids[1]).scenes[1].hidden).toBe(false)
    const removed = removeScene(sb, ids[3])
    expect(timeline(removed).some(e => e.scene.id === ids[3])).toBe(false)
    expect(restoreScene(removed, ids[3]).scenes[3].removed).toBe(false)
  })

  it('moves past removed scenes', () => {
    const ids = sb.scenes.map(s => s.id)
    const x = moveScene(removeScene(sb, ids[2]), ids[3], -1)
    const live = x.scenes.filter(s => !s.removed).map(s => s.id)
    expect(live.indexOf(ids[3])).toBe(live.indexOf(ids[1]) - 1)
  })

  it('clamps and rounds durations', () => {
    const id = sb.scenes[1].id
    expect(setDuration(sb, id, 0.1).scenes[1].duration).toBe(MIN_DURATION)
    expect(setDuration(sb, id, 99).scenes[1].duration).toBe(MAX_DURATION)
    expect(setDuration(sb, id, 4.3).scenes[1].duration).toBe(4.5)
    expect(setDuration(sb, id, 'x').scenes[1].duration).toBe(MIN_DURATION)
  })

  it('keeps the hook and the call to action in sync with their scenes', () => {
    const a = setConcept(sb, 'hook', 'A new opening')
    expect(a.scenes[0].headline).toBe('A new opening')
    const b = updateScene(sb, sb.scenes[0].id, { headline: 'Typed in the scene' })
    expect(b.hook).toBe('Typed in the scene')
    expect(setConcept(sb, 'branding', false).branding).toBe(false)
  })

  it('swaps a scene’s visual within the pool', () => {
    const ev = sb.scenes.find(s => s.kind === 'evidence')
    const other = Object.keys(sb.visuals).find(k => k !== ev.visualId)
    expect(setVisual(sb, ev.id, other).scenes.find(s => s.id === ev.id).visualId).toBe(other)
  })

  it('finds the scene at any time and times captions within it', () => {
    const tl = timeline(sb)
    expect(sceneAt(tl, 0).index).toBe(0)
    expect(sceneAt(tl, tl[2].start + 0.01).index).toBe(2)
    expect(sceneAt(tl, 1e6).index).toBe(tl.length - 1)
    expect(sceneAt(tl, -5).index).toBe(0)
    const chunks = captionChunks('One two three four five six seven eight nine ten eleven twelve.', 6)
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks[0].start).toBeGreaterThanOrEqual(0)
    expect(chunks.at(-1).end).toBeLessThanOrEqual(6)
    for (let i = 1; i < chunks.length; i++) expect(chunks[i].start).toBeCloseTo(chunks[i - 1].end)
    expect(captionChunks('', 4)).toEqual([])
  })
})

describe('formats', () => {
  it('has the three outputs at their platform sizes', () => {
    expect(FORMAT_KEYS).toEqual(['reels', 'youtube', 'carousel'])
    expect([FORMATS.reels.w, FORMATS.reels.h]).toEqual([1080, 1920])
    expect([FORMATS.youtube.w, FORMATS.youtube.h]).toEqual([1920, 1080])
    expect([FORMATS.carousel.w, FORMATS.carousel.h]).toEqual([1080, 1350])
    expect(formatOf('nope').key).toBe('reels')
  })

  it('lays out inside the safe area of every format', () => {
    for (const k of FORMAT_KEYS) {
      const f = FORMATS[k], L = layoutOf(f)
      for (const box of L.landscape ? [L.text, L.visual] : [L.text]) {
        expect(box.x).toBeGreaterThanOrEqual(f.safe.left)
        expect(box.y).toBeGreaterThanOrEqual(f.safe.top)
        expect(box.x + box.w).toBeLessThanOrEqual(f.w - f.safe.right + 0.5)
        expect(box.y + box.h).toBeLessThanOrEqual(f.h - f.safe.bottom + 0.5)
        expect(box.w).toBeGreaterThan(200)
      }
      if (!L.landscape) expect(L.bottom).toBeLessThanOrEqual(f.h - f.safe.bottom)
      expect(Boolean(L.caption)).toBe(f.kind === 'video')
    }
  })
})

// A 2D context that records nothing but checks every number it is given.
function fakeContext() {
  const bad = []
  const grad = { addColorStop: () => {} }
  const state = { font: '10px sans-serif', globalAlpha: 1 }
  const g = new Proxy(state, {
    get(t, k) {
      if (k === 'measureText') return s => ({ width: String(s).length * (parseFloat(/(\d+(\.\d+)?)px/.exec(t.font)?.[1]) || 10) * 0.55 })
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => grad
      if (k === 'getTransform') return () => ({ a: 1, d: 1 })
      if (k in t) return t[k]
      return (...args) => { for (const a of args) if (typeof a === 'number' && !Number.isFinite(a)) bad.push(`${String(k)}(${args.join(',')})`) }
    },
    set(t, k, v) { if (typeof v === 'number' && !Number.isFinite(v)) bad.push(`${String(k)}=${v}`); t[k] = v; return true },
  })
  return { g, bad }
}

describe('rendering', () => {
  it('draws every scene of every template in every format without bad numbers', async () => {
    const qs = ['Give me a breakdown of Bukayo Saka', 'Compare Saka and Salah', 'How do Arsenal play?', 'Who should Manchester United sign to improve their midfield?', 'Which teams have the most unusual playing styles?', 'Who was Neymar’s closest statistical match in 2025/26?']
    for (const q of qs) {
      const { sb } = await storyFor({ q })
      for (const k of FORMAT_KEYS) {
        const f = FORMATS[k], { g, bad } = fakeContext()
        const total = totalDuration(sb)
        for (let t = 0; t <= total; t += 0.37) drawFrame(g, sb, f, t)
        timeline(sb).forEach((_, i) => drawStill(g, sb, f, i, { slides: k === 'carousel' }))
        expect(bad, `${q} / ${k}`).toEqual([])
      }
    }
  }, 60000)

  it('animates numbers from zero without losing their format', () => {
    expect(countUp('2,225', 1)).toBe('2,225')
    expect(countUp('0.84', 1)).toBe('0.84')
    expect(countUp('+1.3 sd', 1)).toBe('+1.3 sd')
    expect(countUp('€45m', 0)).toMatch(/^€0/)
    expect(countUp('1st', 1)).toBe('1st')
    expect(countUp('Yamal', 0.5)).toBe('Yamal')
  })
})

describe('export helpers', () => {
  it('builds a valid stored ZIP', () => {
    const enc = new TextEncoder()
    const zip = zipStore([{ name: 'a.txt', bytes: enc.encode('hello') }, { name: 'b.txt', bytes: enc.encode('world!') }])
    const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)
    expect(dv.getUint32(0, true)).toBe(0x04034b50)
    expect(dv.getUint32(zip.length - 22, true)).toBe(0x06054b50)
    expect(dv.getUint16(zip.length - 22 + 10, true)).toBe(2)
    expect(crc32(enc.encode('hello'))).toBe(0x3610a686)
  })

  it('schedules a full track and per-scene clips, trimmed to fit', async () => {
    const { sb } = await storyFor({ q: 'Compare Saka and Salah' })
    const tl = timeline(sb), total = totalDuration(sb)
    const track = { name: 't', duration: 999 }, clip = { name: 'c', duration: 60 }
    const plan = audioPlan(tl, { track, scenes: { [tl[2].scene.id]: clip } })
    expect(plan[0]).toMatchObject({ at: 0, duration: total })
    expect(plan[1].at).toBe(tl[2].start)
    expect(plan[1].duration).toBe(tl[2].end - tl[2].start)
    // A reorder moves the clip with its scene.
    const moved = timeline(moveScene(sb, tl[2].scene.id, 1))
    expect(audioPlan(moved, { scenes: { [tl[2].scene.id]: clip } })[0].at).toBe(moved.find(e => e.scene.id === tl[2].scene.id).start)
    expect(audioPlan(tl, {})).toEqual([])
  })

  it('names files safely', () => {
    expect(slug('Bukayo Saka v Mohamed Salah')).toBe('bukayo-saka-v-mohamed-salah')
    expect(slug('FC Bayern München')).toBe('fc-bayern-munchen')
    expect(slug('')).toBe('scout-lab')
  })
})
