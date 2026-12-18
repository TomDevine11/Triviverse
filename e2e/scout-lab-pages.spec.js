import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

// Scout Lab's generated pages: real HTML for crawlers, the app on top for people.
const PAGES = ['/scout-lab/players/bukayo-saka-45126714', '/scout-lab/similar/bukayo-saka-45126714', '/scout-lab/teams/arsenal-9145']

for (const url of PAGES) {
  test(`crawlable without JavaScript: ${url}`, async ({ request }) => {
    const res = await request.get(url)
    expect(res.status()).toBe(200)
    const html = await res.text()
    expect(html).toMatch(/<title>[^<]+\| Scout Lab<\/title>/)
    expect(html).toContain(`<link rel="canonical" href="https://triviverse.com${url}"`)
    expect(html).toMatch(/<meta name="robots" content="index, follow/)
    expect(html).toContain('application/ld+json')
    expect(html).toMatch(/<h1[^>]*>[^<]+<\/h1>/)
    expect((html.match(/href="\/scout-lab\/(players|similar|teams)\//g) || []).length).toBeGreaterThan(5)
    expect(html).not.toMatch(/mediavine|journeymv/i)
  })
}

test('the app takes over and keeps the page’s own head', async ({ page }) => {
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('/scout-lab/similar/bukayo-saka-45126714')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Saka', { timeout: 20000 })
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://triviverse.com/scout-lab/similar/bukayo-saka-45126714')
  expect(await page.locator('script[type="application/ld+json"]').count()).toBeGreaterThan(0)
  await expect(page.getByRole('button', { name: 'Share' })).toBeVisible()
  expect(errors).toEqual([])
})

test('player page: profile, share, and it is remembered on the Scout Lab home', async ({ page }) => {
  await page.goto('/scout-lab/players/bukayo-saka-45126714')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Bukayo Saka/i, { timeout: 20000 })
  await expect(page.getByRole('button', { name: 'Share' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).exclude('footer').analyze()
  expect(violations.map(v => v.id)).toEqual([])
  await page.goto('/scout-lab')
  await expect(page.getByRole('region', { name: 'Recently viewed' }).getByRole('link', { name: /Bukayo Saka/ })).toBeVisible({ timeout: 20000 })
})

test('robots, sitemap and llms.txt describe Scout Lab', async ({ request }) => {
  const robots = await (await request.get('/robots.txt')).text()
  expect(robots).toMatch(/User-agent: GPTBot[\s\S]*Disallow: \/scout-lab\//)
  expect(robots).toContain('sitemap-scout-lab.xml')
  const sitemap = await (await request.get('/sitemap-scout-lab.xml')).text()
  expect((sitemap.match(/<loc>/g) || []).length).toBeGreaterThan(5000)
  expect(sitemap).toContain('https://triviverse.com/scout-lab/similar/bukayo-saka-45126714')
  const llms = await (await request.get('/llms.txt')).text()
  expect(llms).toContain('## Scout Lab (football analytics)')
})

test('the Triviverse home page links to Scout Lab', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('link', { name: /Scout Lab/ }).first()).toBeVisible({ timeout: 20000 })
  await expect(page.locator('footer').getByRole('link', { name: 'Scout Lab' })).toHaveAttribute('href', '/scout-lab')
})
