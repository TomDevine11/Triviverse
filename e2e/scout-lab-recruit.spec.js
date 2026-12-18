import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const RODRI = '61981242', RODRI_NOW = `${RODRI}:2026-27-LL`, RODRI_23 = `${RODRI}:2019-20-PL`, CITY = '3039'
const enc = encodeURIComponent

for (const path of ['/scout-lab/recruitment', '/scout-lab/recruitment/replace', `/scout-lab/recruitment/replace?player=${enc(RODRI_NOW)}`,
  '/scout-lab/recruitment/younger', `/scout-lab/recruitment/younger?player=${enc(RODRI_23)}`, '/scout-lab/recruitment/market',
  '/scout-lab/recruitment/market?view=contract', '/scout-lab/recruitment/squad', `/scout-lab/recruitment/squad?club=${CITY}`, '/scout-lab/recruitment/shortlist']) {
  test(`${path} renders, fits the screen and is accessible`, async ({ page }) => {
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    const res = await page.goto(path)
    expect(res.status()).toBe(200)
    await expect(page.getByRole('navigation', { name: 'Recruitment tools' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('status')).toHaveCount(0, { timeout: 15000 })
    await page.waitForTimeout(700)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    expect(await page.evaluate(() => window.innerWidth)).toBe(page.viewportSize().width)
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('footer').analyze()
    expect(violations.map(v => `${v.id}: ${v.nodes.slice(0, 3).map(n => n.target).join(' | ')}`)).toEqual([])
    expect(errors).toEqual([])
  })
}

const candidates = page => page.getByRole('region', { name: 'Candidates' }).locator('ol > li')
const firstName = async page => (await candidates(page).first().locator('a').first().innerText()).trim()

test('replacement finder: pick a player, then budget, age, leagues and weights change the list', async ({ page }) => {
  await page.goto('/scout-lab/recruitment/replace')
  await page.getByRole('group', { name: 'Examples' }).getByRole('button', { name: /Rodri/ }).click()
  await expect(page).toHaveURL(/player=61981242/)
  await expect(candidates(page).first()).toBeVisible()
  const total = async () => Number((await page.getByText(/players in current top-five squads fit/).innerText()).match(/^[\d,]+/)[0].replace(',', ''))
  const all = await total()
  expect(all).toBeGreaterThan(20)
  const aside = page.getByRole('complementary', { name: 'What you need' })
  await aside.getByLabel(/Budget/).selectOption({ index: 2 })
  await expect.poll(total).toBeLessThan(all)
  await aside.getByLabel(/Budget/).selectOption({ index: 0 })
  await aside.getByLabel('Age from', { exact: true }).selectOption('20')
  await aside.getByLabel('to', { exact: true }).selectOption('24')
  for (const t of await candidates(page).locator('text=/Age \\d+/').allInnerTexts()) {
    const age = Number(t.match(/Age (\d+)/)[1])
    expect(age).toBeGreaterThanOrEqual(20); expect(age).toBeLessThanOrEqual(24)
  }
  await aside.getByRole('group', { name: 'Leagues' }).getByRole('button', { name: 'Serie A' }).click()
  for (const t of await candidates(page).locator('div.text-caption.text-muted').allInnerTexts()) expect(t).toContain('(Serie A)')
  // Each card explains itself.
  await expect(candidates(page).first()).toContainText('Why he fits')
  await expect(candidates(page).first()).toContainText('Role and style')
})

test('replacement finder: a destination club shows what its style asks for, and weights re-rank', async ({ page }) => {
  await page.goto(`/scout-lab/recruitment/replace?player=${enc(RODRI_NOW)}`)
  const first = await firstName(page)
  const aside = page.getByRole('complementary', { name: 'What you need' })
  await aside.locator('#rf-dest').selectOption({ label: 'Arsenal' })
  await expect(page).toHaveURL(/dest=/)
  const perf = aside.getByRole('slider', { name: /Performance/ })
  await perf.focus()
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft')
  const role = aside.getByRole('slider', { name: /Role and style/ })
  await role.focus()
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft')
  await expect.poll(() => firstName(page)).not.toBe(first)
})

test('candidate to comparison and shortlist, shortlist to comparison', async ({ page }) => {
  await page.goto(`/scout-lab/recruitment/replace?player=${enc(RODRI_NOW)}`)
  const cards = candidates(page)
  const a = await cards.nth(0).locator('a').first().innerText(), b = await cards.nth(1).locator('a').first().innerText()
  await cards.nth(0).getByRole('button', { name: /^Shortlist / }).click()
  await cards.nth(1).getByRole('button', { name: /^Shortlist / }).click()
  await expect(cards.nth(0).getByRole('button', { name: /^Shortlisted / })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('navigation', { name: 'Recruitment tools' }).getByRole('link', { name: 'Shortlist' }).click()
  await expect(page.getByText(a.trim()).first()).toBeVisible()
  await expect(page.getByText(/Replacement for Rodri/).first()).toBeVisible()
  await page.getByLabel(`Tick ${a.trim()} to compare`).check()
  await page.getByLabel(`Tick ${b.trim()} to compare`).check()
  await page.getByRole('button', { name: /Compare the two ticked/ }).click()
  await expect(page).toHaveURL(/\/scout-lab\/similar\?player=.+&vs=/)
  await page.goto('/scout-lab/recruitment/shortlist')
  await page.getByRole('button', { name: 'Remove' }).first().click()
  await expect(page.getByRole('button', { name: 'Remove' })).toHaveCount(1)
})

test('the younger version compares at the same age and shows what happened next', async ({ page }) => {
  await page.goto(`/scout-lab/recruitment/younger?player=${enc(RODRI_23)}`)
  await expect(page.getByRole('heading', { name: /most like Rodri at 23/ })).toBeVisible()
  for (const t of (await page.getByText(/age \d+ in 20\d\d\/\d\d/).allInnerTexts()).slice(0, 12)) {
    const age = Number(t.match(/age (\d+) in/)[1])
    expect(Math.abs(age - 23)).toBeLessThanOrEqual(1)
  }
  await page.getByLabel('Age gap').selectOption('0')
  for (const t of (await page.getByText(/age \d+ in 20\d\d\/\d\d/).allInnerTexts()).slice(0, 12)) expect(t).toMatch(/age 23 in/)
  await expect(page.getByRole('heading', { name: /what happened next/ })).toBeVisible()
  await expect(page.getByText(/this is a floor, not a rate/)).toBeVisible()
})

test('market: views and filters change the table, gaps never claim precision they lack', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the table is the desktop layout; phones get cards')
  await page.goto('/scout-lab/recruitment/market')
  const table = page.getByRole('table', { name: 'Market opportunities' })
  await expect(table.getByRole('row').nth(1)).toBeVisible()
  await expect(table).toContainText('below')
  await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Price above output' }).click()
  await expect(page).toHaveURL(/view=over/)
  await expect(table.getByRole('row').nth(1)).toContainText('above')
  await page.getByLabel('League').selectOption('BL')
  for (const t of (await table.locator('tbody tr').allInnerTexts()).slice(0, 10)) expect(t).toContain('Bundesliga')
  for (const t of await table.locator('tbody td:nth-child(7)').allInnerTexts()) expect(t).toMatch(/^(\d\.\d|10)×\+? (above|below)$/)
})

test('squad audit: findings are typed, explain themselves and lead to candidates for that club', async ({ page }) => {
  await page.goto(`/scout-lab/teams/${CITY}`)
  await page.getByRole('link', { name: 'Audit the current squad' }).click()
  await expect(page).toHaveURL(new RegExp(`/scout-lab/recruitment/squad\\?club=${CITY}`))
  await expect(page.getByRole('heading', { level: 2, name: 'Manchester City', exact: true })).toBeVisible()
  await expect(page.getByText('Reliance on one player', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'The squad by position' })).toBeVisible()
  await page.getByRole('link', { name: /Who else does what Haaland does/ }).click()
  await expect(page).toHaveURL(new RegExp(`/scout-lab/recruitment/replace\\?player=.+&dest=${CITY}`))
  await expect(page.getByRole('region', { name: 'Candidates' }).locator('ol > li').first()).toBeVisible()
})

test('a player profile leads into recruitment, keeping fees and estimates apart', async ({ page }) => {
  await page.goto(`/scout-lab/players/${RODRI}?season=2025-26-PL`)
  await expect(page.getByRole('heading', { name: 'Role and recruitment' })).toBeVisible()
  const transfers = page.getByRole('table', { name: 'Transfers' })
  await expect(transfers).toContainText('Man City')
  await expect(transfers.getByRole('columnheader').nth(2)).toHaveText('Fee')
  await page.getByRole('link', { name: 'Younger versions of Rodri' }).click()
  await expect(page).toHaveURL(/recruitment\/younger\?player=61981242/)
  await page.goBack()
  await page.getByRole('link', { name: 'Find replacements' }).click()
  await expect(page).toHaveURL(/recruitment\/replace\?player=61981242/)
  await expect(page.getByRole('region', { name: 'Candidates' }).locator('ol > li').first()).toBeVisible()
})

test('Recruitment is its own section in the navigation', async ({ page }) => {
  await page.goto('/scout-lab')
  const nav = page.getByRole('navigation', { name: 'Scout Lab' })
  await nav.getByRole('link', { name: 'Recruitment' }).click()
  await expect(page).toHaveURL(/\/scout-lab\/recruitment$/)
  await expect(nav.getByRole('link', { name: 'Recruitment' })).toHaveAttribute('aria-current', 'true')
  await page.getByRole('link', { name: /Squad audit →/ }).click()
  await expect(page).toHaveURL(/\/recruitment\/squad$/)
  await page.getByLabel('Club', { exact: true }).selectOption({ label: 'Arsenal' })
  await expect(page).toHaveURL(/club=/)
})
