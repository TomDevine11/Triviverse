import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const ask = q => `/scout-lab/ask?q=${encodeURIComponent(q)}`
const QUESTIONS = [
  'Who was Neymar’s closest statistical match in 2025/26?',
  'Who played most like Salah at 23?',
  'Which players are performing best relative to their estimated market value?',
  'Which teams have the most unusual playing styles?',
  'Why has Manchester City’s performance changed between 2024/25 and 2025/26?',
  'Who should Manchester United sign to improve their midfield?',
]

async function settled(page) {
  await expect(page.getByRole('status')).toHaveCount(0, { timeout: 20000 })
  await page.waitForTimeout(700)
}
async function healthy(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  expect(await page.evaluate(() => window.innerWidth)).toBe(page.viewportSize().width)
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('footer').analyze()
  expect(violations.map(v => `${v.id}: ${v.nodes.slice(0, 3).map(n => n.target).join(' | ')}`)).toEqual([])
}

test('the Ask page offers suggestions and is accessible', async ({ page }) => {
  const res = await page.goto('/scout-lab/ask')
  expect(res.status()).toBe(200)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Ask a football question')
  await expect(page.getByRole('region', { name: 'Suggested questions' }).getByRole('button')).not.toHaveCount(0)
  await healthy(page)
})

for (const q of QUESTIONS) {
  test(`report: ${q}`, async ({ page }) => {
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(ask(q))
    await settled(page)
    await expect(page.locator('#report-title')).toBeVisible()
    expect(await page.locator('svg[data-chart]').count()).toBeGreaterThan(0)
    await expect(page.getByRole('heading', { name: 'Limits of the data' })).toBeVisible()
    await healthy(page)
    expect(errors).toEqual([])
  })
}

test('typing a question runs it, and a related question follows on', async ({ page }) => {
  await page.goto('/scout-lab/ask')
  await page.getByLabel('Ask Scout Lab a football question').fill('Compare Saka and Salah')
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
  await expect(page).toHaveURL(/q=Compare/)
  await settled(page)
  await expect(page.locator('#report-title')).toContainText(/Saka|Salah/)
  const related = page.getByRole('region', { name: 'Ask next' }).getByRole('button').first()
  const text = await related.innerText()
  await related.click()
  await expect(page).toHaveURL(/after=Compare/)
  await settled(page)
  await expect(page.getByText(`You asked: ${text}`, { exact: false })).toBeVisible()
})

test('a question it cannot answer says so and offers ones it can', async ({ page }) => {
  await page.goto(ask('Which goalkeepers save the most?'))
  await settled(page)
  await expect(page.getByText('Can’t answer that reliably')).toBeVisible()
  const next = page.getByRole('heading', { name: 'Questions we can answer' })
  await expect(next).toBeVisible()
  await healthy(page)
})

test('adjusting a report regenerates it and keeps the setting in the address', async ({ page }) => {
  await page.goto(ask('Which players are performing best relative to their estimated market value?'))
  await settled(page)
  const before = await page.locator('#report-title').innerText()
  await page.getByRole('group', { name: 'Adjust the analysis' }).getByLabel('League').selectOption({ index: 2 })
  await expect(page).toHaveURL(/p\.leagues=/)
  await settled(page)
  await expect.poll(() => page.locator('#report-title').innerText()).not.toBe(before)
})

test('charts export as SVG with title and branding', async ({ page }) => {
  await page.goto(ask('Which teams have the most unusual playing styles?'))
  await settled(page)
  await page.getByRole('button', { name: /Export/ }).first().click()
  const dl = page.waitForEvent('download')
  await page.getByRole('button', { name: /^SVG/ }).click()
  const file = await dl
  const text = await (await file.createReadStream()).toArray().then(b => Buffer.concat(b).toString())
  expect(text).toContain('<svg')
  expect(text).toContain('TRIVIVERSE SCOUT LAB')
})

test('with reduced motion, report charts appear without animating', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  await page.goto(ask('Why has Manchester City’s performance changed between 2024/25 and 2025/26?'))
  await settled(page)
  const moving = await page.evaluate(() => [...document.querySelectorAll('svg[data-chart] *')].filter(el => {
    const s = getComputedStyle(el)
    return parseFloat(s.transitionDuration) > 0.01 || (s.animationName !== 'none' && parseFloat(s.animationDuration) > 0.01)
  }).length)
  expect(moving).toBe(0)
  await ctx.close()
})

test('Discover links into Ask', async ({ page }) => {
  await page.goto('/scout-lab')
  await expect(page.getByRole('heading', { name: 'Ask a question. Get the analysis.' })).toBeVisible()
  await page.getByRole('link', { name: 'Ask', exact: true }).click()
  await expect(page).toHaveURL(/\/scout-lab\/ask$/)
})
