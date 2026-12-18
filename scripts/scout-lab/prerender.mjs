#!/usr/bin/env node
// Static HTML for Scout Lab: the hub routes (src/scoutlab/seo.js LAB_ROUTES) and the
// generated player, "similar to" and club pages (scripts/scout-lab/pages.mjs), so every URL
// is a real page with its own head and crawlable content. Runs after scripts/prerender.mjs
// (needs dist/app-shell.html and dist/sitemap.xml). Writes dist/sitemap-scout-lab.xml and
// lists it in robots.txt once LISTED is true in src/scoutlab/seo.js.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { STATIC_PROSE, STATIC_CSS } from '../lib/static-prose.mjs'
import { LAB_ROUTES, LISTED, absolute, metaTags } from '../../src/scoutlab/seo.js'
import { buildPages } from './pages.mjs'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const DIST = path.join(ROOT, 'dist')
const SITE = 'https://triviverse.com'
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
// The no-ads shell: Scout Lab pages never carry the ad script (src/ads/adFree.js).
const shell = readFileSync(path.join(DIST, 'app-shell.html'), 'utf8')
  .replace(/\n?\s*<meta\s+name="(description|keywords|robots)"[^>]*>/gi, '')
  .replace(/\n?\s*<meta\s+(property="og:|name="twitter:)[^>]*>/gi, '')
const TABLE_CSS = '<style>#root .static-prose table{border-collapse:collapse;width:100%;font-size:.9rem}#root .static-prose th,#root .static-prose td{border-bottom:1px solid #2c2947;padding:.35rem .5rem;text-align:left}#root .static-prose th{color:#e9e7f2}</style>'
const SITE_LINKS = [['/', 'Triviverse'], ['/about', 'About'], ['/contact', 'Contact'], ['/privacy', 'Privacy'], ['/terms', 'Terms']]
const HUBS = LAB_ROUTES.filter(r => !/shortlist|studio/.test(r.path)).map(r => [r.path, r.name])

const ogTags = (title, description, url, image) => [
  ['property', 'og:type', 'website'], ['property', 'og:site_name', 'Triviverse Scout Lab'], ['property', 'og:title', title],
  ['property', 'og:description', description], ['property', 'og:url', url],
  ...(image ? [['property', 'og:image', image], ['property', 'og:image:width', '1200'], ['property', 'og:image:height', '630'], ['name', 'twitter:image', image]] : []),
  ['name', 'twitter:card', image ? 'summary_large_image' : 'summary'], ['name', 'twitter:title', title], ['name', 'twitter:description', description],
]

function write(p, { title, head, h1, body }) {
  const html = shell
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(title)}</title>`)
    .replace(/<\/head>/i, `    ${head}\n  </head>`)
    .replace(/<div id="root">\s*<\/div>/i, `<div id="root"><div style="background:#0b0a14;padding:2rem 1rem;font-family:system-ui,-apple-system,sans-serif">${STATIC_CSS}${TABLE_CSS}`
      + `<div class="static-prose" style="${STATIC_PROSE}"><h1 style="color:#fff;font-size:1.75rem">${esc(h1)}</h1>${body}`
      + `<nav aria-label="Scout Lab"><h2>Scout Lab</h2><ul>${[...HUBS, ...SITE_LINKS].map(([h, l]) => `<li><a href="${h}">${esc(l)}</a></li>`).join('')}</ul></nav></div></div></div>`)
  const dir = path.join(DIST, p.slice(1))
  mkdirSync(dir, { recursive: true })
  writeFileSync(path.join(dir, 'index.html'), html)
}

const robots = LISTED ? 'index, follow, max-image-preview:large' : 'noindex, follow'
const started = Date.now()
const pages = await buildPages(ROOT)
const byKind = k => pages.filter(p => p.kind === k)

// Hubs link into the generated pages, so crawlers can reach all of them by links as well
// as through the sitemap: recent players with the most minutes, and every club.
// `weight` orders by profile (estimated market value, used only for this ordering).
const featured = byKind('similar').filter(p => p.priority === '0.8').sort((a, b) => b.weight - a.weight).slice(0, 80)
const linkList = (heading, items) => items.length ? `<h2>${esc(heading)}</h2><ul>${items.map(p => `<li><a href="${p.path}">${esc(p.h1)}</a></li>`).join('')}</ul>` : ''
const extraFor = {
  '/scout-lab': linkList('Players similar to…', featured.slice(0, 40)),
  '/scout-lab/similar': linkList('Popular comparisons', featured),
  '/scout-lab/teams': linkList('Every club', byKind('team').slice().sort((a, b) => a.h1.localeCompare(b.h1))),
}

for (const r of LAB_ROUTES) {
  const head = [`<link rel="canonical" href="${absolute(r.path)}" data-seo>`,
    ...metaTags(r).map(m => `<meta ${m.name ? `name="${m.name}"` : `property="${m.property}"`} content="${esc(m.content)}" data-seo>`),
    `<meta property="og:image" content="${SITE}/og/sl.png?c=${Buffer.from(JSON.stringify({ k: 'h', t: r.name, d: r.description })).toString('base64url')}" data-seo>`].join('\n    ')
  write(r.path, { title: r.title, head, h1: r.h1, body: r.body.map(p => `<p>${esc(p)}</p>`).join('') + (extraFor[r.path] ?? '') })
  console.error(`  ✓ ${r.path}`)
}

for (const p of pages) {
  const url = SITE + p.path, image = p.og ? SITE + p.og : null
  const head = [`<link rel="canonical" href="${url}" data-seo>`, `<meta name="description" content="${esc(p.description)}" data-seo>`, `<meta name="robots" content="${robots}" data-seo>`,
    ...ogTags(p.title, p.description, url, image).map(([a, k, v]) => `<meta ${a}="${k}" content="${esc(v)}" data-seo>`),
    ...p.jsonLd.map(b => `<script type="application/ld+json" data-seo>${JSON.stringify(b).replace(/</g, '\\u003c')}</script>`)].join('\n    ')
  write(p.path, { title: p.title, head, h1: p.h1, body: p.body })
}
console.error(`  ✓ Scout Lab pages: ${byKind('player').length} players, ${byKind('similar').length} similar, ${byKind('team').length} clubs (${((Date.now() - started) / 1000).toFixed(1)}s)`)

if (LISTED) {
  const today = new Date().toISOString().slice(0, 10)
  const entry = (loc, priority) => `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${today}</lastmod>\n    <priority>${priority}</priority>\n  </url>`
  const hubs = LAB_ROUTES.filter(r => !/shortlist/.test(r.path)).map(r => entry(absolute(r.path), r.path === '/scout-lab' ? '0.9' : '0.7'))
  writeFileSync(path.join(DIST, 'sitemap-scout-lab.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...hubs, ...pages.map(p => entry(SITE + p.path, p.priority))].join('\n')}\n</urlset>\n`)
  const rf = path.join(DIST, 'robots.txt')
  const rob = readFileSync(rf, 'utf8')
  if (!rob.includes('sitemap-scout-lab.xml')) writeFileSync(rf, `${rob.trimEnd()}\nSitemap: ${SITE}/sitemap-scout-lab.xml\n`)
  console.error(`  ✓ sitemap-scout-lab.xml (${hubs.length + pages.length} URLs)`)

  // The AI-assistant read: what Scout Lab is, how its numbers are made, where to look.
  const about = `\n## Scout Lab (football analytics)\n\nTriviverse Scout Lab is a free football analytics site built on league match data for Europe's top five leagues: the Premier League from 2014/15, and La Liga, Serie A, Bundesliga and Ligue 1 from 2020/21 (data: TheStatsAPI; analysis: Triviverse Scout Lab). It covers ${byKind('player').length.toLocaleString('en-GB')} outfield players with at least one 900-minute league season and ${byKind('team').length} clubs.\n\nMethod: each player-season is described by 23 per-90 and percentage stats, each converted to standard deviations from the average of that league and season (so a La Liga season is judged against La Liga). Percentiles compare a player with every player in the same league and season with 900+ minutes. The similarity "match score" compares two profiles stat by stat, weighted equally across six style dimensions (shooting, creating, passing, on the ball, defending, duels): 100 means identical, about 0 means no more alike than two random players; the two halves of one player's season score 51 on average. It measures how a player played, not how good he is. When citing, please attribute "Triviverse Scout Lab" and link the page.\n\nURL patterns: ${SITE}/scout-lab/players/<name>-<id> (a player's stats, percentiles and style), ${SITE}/scout-lab/similar/<name>-<id> (players statistically similar to him), ${SITE}/scout-lab/teams/<name>-<id> (a club's style and seasons). Full list: ${SITE}/sitemap-scout-lab.xml\n\n`
    + LAB_ROUTES.filter(r => !/shortlist|studio/.test(r.path)).map(r => `- [${r.name}](${absolute(r.path)}): ${r.description}`).join('\n') + '\n'
  for (const f of ['llms.txt', 'llms-full.txt']) {
    const fp = path.join(DIST, f)
    const extra = f === 'llms-full.txt' ? `\n### Players similar to…\n\n${featured.map(p => `- [${p.h1}](${SITE + p.path}): ${p.description}`).join('\n')}\n` : ''
    writeFileSync(fp, readFileSync(fp, 'utf8').trimEnd() + '\n' + about + extra)
  }
  console.error('  ✓ llms.txt + llms-full.txt (Scout Lab)')
}
