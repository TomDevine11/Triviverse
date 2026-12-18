import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const SAKA = '45126714', KANE = '7269793:2022-23-PL', SALAH = '4016958:2017-18-PL'
const ranked = page => page.locator('section[aria-label="Ranked matches"] ol b.block')
const names = async page => (await ranked(page).allInnerTexts()).map(t => t.replace(/\s*[▲▼].*$/s, '').trim())
const pageSearch = page => page.locator('main').getByRole('combobox', { name: 'Search for a player' })

for (const path of ['/scout-lab', '/scout-lab/similar', `/scout-lab/players/${SAKA}`, '/scout-lab/types', `/scout-lab/types?season=2024-25-LL`, '/scout-lab/explore']) {
  test(`${path} renders, fits the screen and is accessible`, async ({ page }) => {
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    const res = await page.goto(path)
    expect(res.status()).toBe(200)
    await expect(page.getByRole('navigation', { name: 'Scout Lab' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('status')).toHaveCount(0, { timeout: 15000 })
    await page.waitForTimeout(700)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    // A phone widens the whole page to fit anything too wide, which hides the overflow above.
    expect(await page.evaluate(() => window.innerWidth)).toBe(page.viewportSize().width)
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .exclude('footer').analyze()
    expect(violations.map(v => `${v.id}: ${v.nodes.slice(0, 3).map(n => n.target).join(' | ')}`)).toEqual([])
    expect(errors).toEqual([])
  })
}

test('old addresses redirect to the new ones', async ({ page }) => {
  await page.goto('/scout-lab/similarity')
  await expect(page).toHaveURL(/\/scout-lab\/similar$/)
  await page.goto('/scout-lab/archetypes')
  await expect(page).toHaveURL(/\/scout-lab\/types$/)
})

test('the home demo switches player and links on to the full search', async ({ page }) => {
  await page.goto('/scout-lab')
  const chips = page.getByRole('group', { name: 'Example players' }).getByRole('button')
  await chips.nth(1).click()
  await expect(chips.nth(1)).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('link', { name: /See why they match/ }).click()
  await expect(page).toHaveURL(/\/scout-lab\/similar\?player=/)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
})

test('search, emphasis, filters and minutes all change the matches', async ({ page, isMobile }) => {
  await page.goto('/scout-lab/similar')
  await pageSearch(page).fill('kevin de bru')
  await page.getByRole('option', { name: /De Bruyne.*2019\/20/ }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/De Bruyne/)
  const start = await names(page)
  expect(start).toHaveLength(5)
  if (isMobile) await page.getByRole('button', { name: 'Change what counts as similar' }).click()

  await page.getByRole('slider', { name: 'Defending' }).fill('3')
  await page.getByRole('slider', { name: 'Creating' }).fill('0')
  await expect.poll(() => names(page)).not.toEqual(start)
  const weighted = await names(page)
  await page.getByRole('button', { name: 'Same shape' }).click()
  await expect.poll(() => names(page)).not.toEqual(weighted)
  await page.getByRole('button', { name: 'Reset' }).click()
  await expect.poll(() => names(page)).toEqual(start)
  await page.getByRole('group', { name: 'League' }).getByRole('button', { name: 'SA' }).click()
  await expect(page.locator('section[aria-label="Ranked matches"] li').first()).toContainText('Serie A')
  await page.getByRole('button', { name: 'Reset' }).click()
  await page.getByRole('slider', { name: 'Minimum minutes' }).fill('2400')
  await expect.poll(() => names(page)).not.toEqual(start)
})

test('a shared link restores the comparison', async ({ page }) => {
  await page.goto(`/scout-lab/similar?player=${encodeURIComponent(KANE)}&vs=${encodeURIComponent(SALAH)}`)
  await expect(page.getByRole('heading', { name: 'Harry Kane and Mohamed Salah compared' })).toBeAttached()
  await page.getByRole('button', { name: /^Crosses/ }).click()
  await expect(page.getByText(/crosses/i).first()).toBeVisible()
})

test('a profile switches season, and its matches lead to the comparison', async ({ page }) => {
  await page.goto(`/scout-lab/players/${SAKA}?season=2022-23-PL`)
  await expect(page.getByRole('heading', { level: 1, name: 'Bukayo Saka' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Season' }).getByRole('button', { name: /2022\/23/ })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('group', { name: 'Season' }).getByRole('button', { name: /2023\/24/ }).click()
  await expect(page).toHaveURL(/season=2023-24-PL/)
  await expect(page.getByText(/Shots, 2023\/24/)).toBeVisible()
  await page.locator('section[aria-labelledby="near"] ol a').first().click()
  await expect(page).toHaveURL(/\/scout-lab\/similar\?player=45126714/)
})

test('the global search opens a profile', async ({ page }) => {
  await page.goto('/scout-lab')
  await page.getByRole('navigation', { name: 'Scout Lab' }).locator('..').getByRole('combobox').fill('saka')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(new RegExp(`/scout-lab/players/${SAKA}`))
})

test('player types: league-season, groups, players and the K-Means replay respond', async ({ page }) => {
  await page.goto('/scout-lab/types?season=2025-26-PL')
  await expect(page.getByRole('heading', { name: /The \d groups/ })).toBeVisible()
  await page.getByRole('group', { name: 'Number of groups' }).getByRole('button', { name: '4' }).click()
  await expect(page.getByRole('heading', { name: 'The 4 groups' })).toBeVisible()
  await page.getByRole('button', { name: 'Watch it sort them' }).click()
  await expect(page.getByText(/Round 2 of/)).toBeVisible()
  await page.getByRole('button', { name: 'Skip to the end' }).click()
  await page.getByLabel('Season').selectOption('2024-25-PL')
  await expect(page).toHaveURL(/season=2024-25-PL/)
  await pageSearch(page).fill('saka')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Bukayo Saka' })).toBeVisible()
  await expect(page.getByText(/Why group \d and not group \d/)).toBeVisible()
})

test('stat explorer: presets change the axes and a click opens a profile', async ({ page }) => {
  await page.goto('/scout-lab/explore')
  await page.getByRole('button', { name: 'Ball-winners' }).click()
  await expect(page).toHaveURL(/x=tackles&y=interceptions/)
  await expect(page.getByText(/correlation of/)).toBeVisible()
  await page.locator('main ol a').first().click()
  await expect(page).toHaveURL(/\/scout-lab\/players\//)
})

test('explanations open, stay on screen and close with Escape', async ({ page }) => {
  await page.goto('/scout-lab/similar')
  await page.getByRole('button', { name: 'Explain: What the match score means' }).first().click()
  const note = page.getByRole('note')
  await expect(note).toBeVisible()
  const box = await note.boundingBox()
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width)
  await page.keyboard.press('Escape')
  await expect(note).toHaveCount(0)
})
