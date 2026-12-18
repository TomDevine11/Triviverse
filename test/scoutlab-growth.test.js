// Scout Lab growth infrastructure: permanent URLs, the generated pages, the crawler policy
// and the growth report's classifiers. The page generator runs on the real data with the
// real engine (imported directly here, as Vite's SSR loader does at build time).
import { describe, it, expect, beforeAll } from 'vitest'
import path from 'node:path'
import { Buffer } from 'node:buffer'
import { fileURLToPath } from 'node:url'
import * as lab from '../src/scoutlab/lab.js'
import * as engine from '../src/scoutlab/engine.js'
import * as teams from '../src/scoutlab/teams.js'
import * as slug from '../src/scoutlab/slug.js'
import { buildPages } from '../scripts/scout-lab/pages.mjs'
import { robotsTxt, TRAINING_BOTS, SEARCH_AGENTS } from '../src/seo/crawlers.js'
import { LAB_ROUTES, LISTED } from '../src/scoutlab/seo.js'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

describe('permanent addresses', () => {
  it('slugs are readable and only the id is read back', () => {
    expect(slug.slugFor('Bukayo Saka', '45126714')).toBe('bukayo-saka-45126714')
    expect(slug.slugFor('Martin Ødegaard', '1')).toBe('martin-odegaard-1')
    expect(slug.slugFor('Ilkay Gündoğan', '2')).toBe('ilkay-gundogan-2')
    expect(slug.slugFor('1. FC Heidenheim', '44984')).toBe('1-fc-heidenheim-44984')
    expect(slug.slugFor('', '7')).toBe('7')
    expect(slug.idFromSlug('bukayo-saka-45126714')).toBe('45126714')
    expect(slug.idFromSlug('45126714')).toBe('45126714')
    expect(slug.idFromSlug('1-fc-heidenheim-44984')).toBe('44984')
  })
  it('the app links to the same addresses the build writes', () => {
    expect(lab.playerPath({ pid: '9', name: 'Rodri' })).toBe('/scout-lab/players/rodri-9')
    expect(lab.playerPath({ pid: '9', name: 'Rodri' }, '2022-23-PL')).toBe('/scout-lab/players/rodri-9?season=2022-23-PL')
    expect(lab.similarPlayerPath({ pid: '9', name: 'Rodri' })).toBe('/scout-lab/similar/rodri-9')
    expect(teams.teamPath({ tid: '9145', name: 'Arsenal' })).toBe('/scout-lab/teams/arsenal-9145')
  })
})

describe('generated pages', () => {
  let pages
  beforeAll(async () => { pages = await buildPages(ROOT, { modules: { lab, engine, teams, slug } }) }, 120000)

  it('covers players, similar players and clubs without excess', () => {
    const n = k => pages.filter(p => p.kind === k).length
    expect(n('player')).toBeGreaterThan(3000)
    expect(n('similar')).toBeGreaterThan(2000)
    expect(n('similar')).toBeLessThan(n('player'))
    expect(n('team')).toBeGreaterThan(100)
    expect(pages.length).toBeLessThan(12000) // Cloudflare's asset limit is 20,000 files in all
  })

  it('every page has a unique path, title and description, and sound text', () => {
    expect(new Set(pages.map(p => p.path)).size).toBe(pages.length)
    expect(new Set(pages.map(p => p.title)).size).toBeGreaterThan(pages.length * 0.98)
    for (const p of pages) {
      expect(p.path).toMatch(/^\/scout-lab\/(players|similar|teams)\/[a-z0-9-]+-\d+$/)
      expect(p.title.length).toBeLessThan(120)
      expect(p.description.length).toBeGreaterThan(60)
      expect(p.description.length).toBeLessThan(320)
      expect(p.body.length).toBeGreaterThan(800)
      expect(p.body + p.title + p.description).not.toMatch(/NaN|undefined|Infinity|\[object Object\]|null\/100/)
      for (const b of p.jsonLd) expect(() => JSON.stringify(b)).not.toThrow()
    }
  })

  it('internal links point at pages that exist', () => {
    const known = new Set([...pages.map(p => p.path), ...LAB_ROUTES.map(r => r.path)])
    let checked = 0
    for (const p of pages.slice(0, 1500)) {
      for (const [, href] of p.body.matchAll(/href="(\/scout-lab[^"?#]*)/g)) {
        if (/\/scout-lab\/(players|similar|teams)\//.test(href)) { expect(known.has(href), `${p.path} → ${href}`).toBe(true); checked++ }
      }
    }
    expect(checked).toBeGreaterThan(1000)
  })

  it('Saka’s pages say what the data says', () => {
    const player = pages.find(p => p.path === '/scout-lab/players/bukayo-saka-45126714')
    const similar = pages.find(p => p.path === '/scout-lab/similar/bukayo-saka-45126714')
    expect(player.h1).toBe('Bukayo Saka: stats and playing style')
    expect(player.body).toMatch(/Arsenal/)
    expect(player.body).toMatch(/percentile/)
    expect(similar.h1).toBe('Players similar to Bukayo Saka')
    expect(similar.body).toMatch(/Match score <strong>\d+<\/strong>\/100/)
    expect(similar.jsonLd[0].mainEntity.itemListElement.length).toBe(10)
    // Never the same player twice in the list, never Saka himself.
    const names = similar.jsonLd[0].mainEntity.itemListElement.map(x => x.name)
    expect(new Set(names).size).toBe(names.length)
    expect(names).not.toContain('Bukayo Saka')
  })

  it('share images carry small, decodable payloads', () => {
    for (const p of pages.filter(x => x.og).slice(0, 200)) {
      const c = new URL(`https://x${p.og}`).searchParams.get('c')
      const payload = JSON.parse(Buffer.from(c, 'base64url').toString('utf8'))
      expect(['p', 's']).toContain(payload.k)
      expect(payload.n).toBeTruthy()
      expect(p.og.length).toBeLessThan(1500)
    }
  })

  it('never exposes estimated market values or contracts', () => {
    for (const p of pages.slice(0, 2000)) expect(p.body + p.description).not.toMatch(/€|market value|contract/i)
  })
})

describe('crawler policy', () => {
  const txt = robotsTxt('https://triviverse.com', ['/sitemap.xml', '/sitemap-scout-lab.xml'])
  it('lets everyone crawl the site and AI search agents read Scout Lab', () => {
    expect(txt).toMatch(/^User-agent: \*\nAllow: \/\n/)
    for (const bot of SEARCH_AGENTS) expect(txt).not.toContain(`User-agent: ${bot}\n`)
  })
  it('keeps AI training crawlers out of Scout Lab only', () => {
    for (const bot of ['GPTBot', 'ClaudeBot', 'Google-Extended', 'CCBot']) expect(TRAINING_BOTS).toContain(bot)
    const group = txt.slice(txt.indexOf('User-agent: GPTBot'))
    expect(group).toMatch(/Disallow: \/scout-lab\/\nAllow: \//)
    expect(txt).toContain('Sitemap: https://triviverse.com/sitemap-scout-lab.xml')
  })
  it('Scout Lab is launched', () => expect(LISTED).toBe(true))
})

describe('growth report classifiers', async () => {
  const { channelOf, pageType } = await import('../scripts/seo/scout-lab-growth-lib.mjs')
  it('sorts traffic sources into channels', () => {
    expect(channelOf({ sessionSource: 'chatgpt.com', sessionMedium: 'referral' })).toBe('AI assistants')
    expect(channelOf({ sessionSource: 'perplexity.ai', sessionMedium: 'referral' })).toBe('AI assistants')
    expect(channelOf({ sessionSource: 'google', sessionMedium: 'organic' })).toBe('Search')
    expect(channelOf({ sessionSource: 'reddit.com', sessionMedium: 'referral' })).toBe('Social')
    expect(channelOf({ sessionSource: '(direct)', sessionMedium: '(none)' })).toBe('Direct')
  })
  it('names page types', () => {
    expect(pageType('/scout-lab')).toBe('Home')
    expect(pageType('/scout-lab/players/rodri-9')).toBe('Player page')
    expect(pageType('/scout-lab/similar/rodri-9')).toBe('Similar-to page')
    expect(pageType('/scout-lab/similar')).toBe('Similarity tool')
    expect(pageType('/scout-lab/teams/arsenal-9145')).toBe('Club page')
    expect(pageType('/scout-lab/teams/compare')).toBe('Team compare')
    expect(pageType('/scout-lab/studio')).toBe('Content Studio')
  })
})
