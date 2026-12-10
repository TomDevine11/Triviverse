import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { ARTICLES, CATEGORIES } from '../src/articles/content/index.js'
import { FIGURES } from '../src/articles/content/figures.js'
import { ARTICLE_LINKS, articlesForGame } from '../src/articles/index.js'
import { RETIRED } from '../src/seo/retired.js'
import { famousPlayers } from '../src/data/famousPlayers.js'
import { TENABLE_QUESTIONS, TENABLE_DAILY_QUESTIONS } from '../src/data/tenable.js'
import { indexableRoutes } from '../src/seo/seoConfig.js'
import { GEO_ROUTES } from '../src/geography/seo.js'

const livePaths = new Set(['/', '/about', '/contact', '/privacy', '/terms', '/articles',
  ...indexableRoutes().map(r => r.path), ...GEO_ROUTES.map(r => r.path)])
const linksIn = a => JSON.stringify(a.body).match(/\]\((\/[^)\s]*)\)/g)?.map(m => m.slice(2, -1)) ?? []

describe('articles', () => {
  it('the app index mirrors the full content exactly', () => {
    expect(ARTICLE_LINKS).toEqual(ARTICLES.map(a => ({ slug: a.slug, title: a.h1, games: (a.games || []).map(g => g.href) })))
  })

  it('slugs are unique and URL-safe; every article has the required fields', () => {
    expect(new Set(ARTICLES.map(a => a.slug)).size).toBe(ARTICLES.length)
    for (const a of ARTICLES) {
      expect(a.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      expect(CATEGORIES[a.category], a.slug).toBeTruthy()
      expect(a.published).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      for (const k of ['title', 'h1', 'dek', 'description']) expect(a[k], `${a.slug}.${k}`).toBeTruthy()
      expect(a.description.length, `${a.slug} description`).toBeLessThanOrEqual(200)
    }
  })

  it('each article is substantial (600+ words of body text)', () => {
    for (const a of ARTICLES) {
      const text = a.body.map(b => [b.p, b.h2, b.note, ...(b.ul || []), ...(b.ol || [])].filter(Boolean).join(' ')).join(' ')
      expect(text.split(/\s+/).length, a.slug).toBeGreaterThanOrEqual(600)
    }
  })

  it('every internal link points at a live page, never a retired one', () => {
    const slugs = new Set(ARTICLES.map(a => `/articles/${a.slug}`))
    for (const a of ARTICLES) {
      for (const href of [...linksIn(a), ...(a.games || []).map(g => g.href), ...a.body.filter(b => b.cta).map(b => b.cta.href)]) {
        expect(livePaths.has(href) || slugs.has(href), `${a.slug} → ${href}`).toBe(true)
      }
    }
  })

  it('no prerendered page hides its guide in a clipped box', () => {
    for (const f of ['scripts/prerender.mjs', 'scripts/geography/prerender.mjs']) {
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/clip:rect\(0,0,0,0\)/)
    }
  })

  it('every article has a chart, a phone chart, a share image, alt text and a caption', () => {
    const sizes = JSON.parse(readFileSync('src/articles/content/figures.generated.json', 'utf8'))
    const slugs = ARTICLES.map(a => a.slug).sort()
    expect(Object.keys(FIGURES).sort()).toEqual(slugs)
    expect(Object.keys(sizes).sort()).toEqual(slugs)
    for (const s of slugs) {
      expect(FIGURES[s].alt.length, s).toBeGreaterThan(40)
      expect(FIGURES[s].caption, s).toBeTruthy()
      for (const f of [`public/article-img/${s}.webp`, `public/article-img/${s}-m.webp`, `public/og/articles/${s}.png`]) expect(existsSync(f), f).toBe(true)
    }
  })

  it('both hubs show a full set of featured articles', () => {
    expect(articlesForGame('/')).toHaveLength(4)
    expect(articlesForGame('/geography')).toHaveLength(4)
  })

  it('retired article URLs redirect to an article that exists', () => {
    const slugs = new Set(ARTICLES.map(a => `/articles/${a.slug}`))
    for (const [from, to] of RETIRED.filter(([f]) => f.startsWith('/articles/'))) {
      expect(slugs.has(from), from).toBe(false)
      expect(slugs.has(to), to).toBe(true)
    }
  })

  // The hub, About and the "how it is made" article state how many questions each
  // game has. If a pool changes size, change the copy in those three places.
  it('the question counts quoted in the copy are still true', () => {
    const json = f => JSON.parse(readFileSync(f, 'utf8'))
    const pointless = json('src/data/pointless/questions.generated.json').meta
    expect(famousPlayers.length).toBe(442)
    expect(json('src/data/football501/daily.curated.generated.json').sequence.length).toBe(370)
    expect([pointless.candidates, pointless.eligible, pointless.shipped]).toEqual([1824, 140, 124])
    expect([TENABLE_QUESTIONS.length, TENABLE_DAILY_QUESTIONS.length]).toEqual([99, 66])
    expect(json('src/geography/data/milestones.generated.json').meta.count).toBe(172)
    expect(json('src/geography/data/postcards.generated.json').meta.count).toBe(133)
  })

  it('the site never describes its questions as auto-generated', () => {
    for (const f of ['src/seo/guides.js', 'public/about/index.html', 'src/articles/content/football.js']) {
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/not written by hand|questions are generated|is written by hand/i)
    }
  })
})
