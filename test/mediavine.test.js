import { describe, it, expect } from 'vitest'
import { withMediavine, adsTxtRedirect, MEDIAVINE_SITE_ID } from '../scripts/lib/mediavine.mjs'

const page = '<html><head><title>x</title></head><body></body></html>'

describe('Mediavine tag', () => {
  it('goes in the head once', () => {
    const out = withMediavine(page, 'wordle.html')
    expect(out.indexOf(MEDIAVINE_SITE_ID)).toBeLessThan(out.indexOf('</head>'))
    expect(withMediavine(out, 'wordle.html')).toBe(out)
  })
  it('stays off the policy, contact and 404 pages', () => {
    for (const f of ['privacy.html', 'terms.html', 'contact.html', '404.html']) expect(withMediavine(page, f)).toBe(page)
  })
  it('is fully off without a site id', () => {
    expect(withMediavine(page, 'wordle.html', '')).toBe(page)
    expect(adsTxtRedirect('')).toEqual([])
  })
})

describe('ad-free sections', () => {
  it('keeps the tag off every Scout Lab page and its app shell', () => {
    for (const f of ['scout-lab.html', 'scout-lab/ask.html', 'scout-lab/recruitment/market.html', 'scout-lab\\teams.html', 'app-shell-noads.html']) expect(withMediavine(page, f)).toBe(page)
  })
  it('still tags the games and the normal app shell', () => {
    for (const f of ['wordle.html', 'app-shell.html', 'geography.html']) expect(withMediavine(page, f)).not.toBe(page)
  })
})
