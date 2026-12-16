#!/usr/bin/env node
// Static HTML for the Scout Lab routes, so each URL is a real page with its own head.
// Runs after scripts/prerender.mjs (needs dist/app-shell.html). Adds the routes to the
// sitemap only once LISTED is true in src/scoutlab/seo.js.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { STATIC_PROSE, STATIC_CSS } from '../lib/static-prose.mjs'
import { LAB_ROUTES, LISTED, absolute, metaTags } from '../../src/scoutlab/seo.js'

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist')
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const shell = readFileSync(path.join(DIST, 'app-shell.html'), 'utf8')
  .replace(/\n?\s*<meta\s+name="(description|keywords|robots)"[^>]*>/gi, '')
  .replace(/\n?\s*<meta\s+(property="og:|name="twitter:)[^>]*>/gi, '')

const SITE_LINKS = [['/', 'Triviverse'], ['/about', 'About'], ['/contact', 'Contact'], ['/privacy', 'Privacy'], ['/terms', 'Terms']]
for (const r of LAB_ROUTES) {
  const head = [`<link rel="canonical" href="${absolute(r.path)}" data-seo>`,
    ...metaTags(r).map(m => `<meta ${m.name ? `name="${m.name}"` : `property="${m.property}"`} content="${esc(m.content)}" data-seo>`)].join('\n    ')
  const links = [...LAB_ROUTES.filter(o => o !== r).map(o => [o.path, o.name]), ...SITE_LINKS]
  const body = `<div style="background:#0b0a14;padding:2rem 1rem;font-family:system-ui,-apple-system,sans-serif">${STATIC_CSS}`
    + `<div class="static-prose" style="${STATIC_PROSE}"><h1 style="color:#fff;font-size:1.75rem">${esc(r.h1)}</h1>${r.body.map(p => `<p>${esc(p)}</p>`).join('')}`
    + `<nav><ul>${links.map(([h, l]) => `<li><a href="${h}">${esc(l)}</a></li>`).join('')}</ul></nav></div></div>`
  const html = shell
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(r.title)}</title>`)
    .replace(/<\/head>/i, `    ${head}\n  </head>`)
    .replace(/<div id="root">\s*<\/div>/i, `<div id="root">${body}</div>`)
  const dir = path.join(DIST, r.path.slice(1))
  mkdirSync(dir, { recursive: true })
  writeFileSync(path.join(dir, 'index.html'), html)
  console.error(`  ✓ ${r.path}`)
}
if (LISTED) {
  const f = path.join(DIST, 'sitemap.xml')
  const urls = LAB_ROUTES.map(r => `  <url>\n    <loc>${absolute(r.path)}</loc>\n    <lastmod>${new Date().toISOString().slice(0, 10)}</lastmod>\n  </url>`).join('\n')
  writeFileSync(f, readFileSync(f, 'utf8').replace('</urlset>', `${urls}\n</urlset>`))
}
