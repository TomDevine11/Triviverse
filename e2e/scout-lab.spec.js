import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const ranked = page => page.locator('section[aria-label="Ranked matches"] ol b.block')
const names = async page => (await ranked(page).allInnerTexts()).map(t => t.replace(/\s*[▲▼].*$/s, '').trim())

for (const path of ['/scout-lab', '/scout-lab/similarity', '/scout-lab/archetypes', '/scout-lab/archetypes?player=38021']) {
  test(`${path} renders, fits the screen and is accessible`, async ({ page }) => {
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    const res = await page.goto(path)
    expect(res.status()).toBe(200)
    await expect(page.getByRole('navigation', { name: 'Scout Lab' })).toBeVisible()
    await page.waitForTimeout(700)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .exclude('footer').analyze()
    expect(violations.map(v => `${v.id}: ${v.nodes.slice(0, 3).map(n => n.target).join(' | ')}`)).toEqual([])
    expect(errors).toEqual([])
  })
}

test('search, emphasis, method, position and minutes all change the matches', async ({ page, isMobile }) => {
  await page.goto('/scout-lab/similarity')
  await page.getByRole('combobox', { name: 'Search for a player' }).fill('ozil')
  await page.getByRole('option', { name: /Mesut Özil/ }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Özil/)
  const start = await names(page)
  expect(start).toHaveLength(5)
  if (isMobile) await page.getByRole('button', { name: 'Change what counts as similar' }).click()

  await page.getByRole('slider', { name: 'Defending' }).fill('3')
  await page.getByRole('slider', { name: 'Creativity' }).fill('0')
  await expect.poll(() => names(page)).not.toEqual(start)
  await expect(page).toHaveURL(/w=0-1-1-1-3-1/)
  const weighted = await names(page)
  await page.getByRole('button', { name: 'Same shape' }).click()
  await expect.poll(() => names(page)).not.toEqual(weighted)
  await page.getByRole('button', { name: 'Def', exact: true }).click()
  await expect(page.locator('section[aria-label="Ranked matches"] li').first()).toContainText('Defender')
  await page.getByRole('button', { name: 'Reset' }).click()
  await expect.poll(() => names(page)).toEqual(start)
  await page.getByRole('slider', { name: 'Minimum minutes' }).fill('2700')
  await expect.poll(() => names(page)).not.toEqual(start)
})

test('a shared link restores the experiment, and choosing a match opens the comparison', async ({ page }) => {
  await page.goto('/scout-lab/similarity?player=8717&vs=120353&pos=FWD')
  await expect(page.getByRole('heading', { name: 'Harry Kane and Mohamed Salah compared' })).toBeAttached()
  await page.locator('section[aria-label="Ranked matches"] li button').nth(1).click()
  await expect(page.getByRole('heading', { name: 'Harry Kane and Mohamed Salah compared' })).toHaveCount(0)
  await page.getByRole('button', { name: /^Crosses/ }).click()
  await expect(page.getByText('Open-play crosses attempted.')).toBeVisible()
})

test('archetypes: groups, players and the K-Means replay respond', async ({ page }) => {
  await page.goto('/scout-lab/archetypes')
  await expect(page.getByRole('heading', { name: 'The 7 groups' })).toBeVisible()
  await page.getByRole('group', { name: 'Number of groups' }).getByRole('button', { name: '4' }).click()
  await expect(page.getByRole('heading', { name: 'The 4 groups' })).toBeVisible()
  await page.getByRole('button', { name: 'Watch it sort them' }).click()
  await expect(page.getByText(/Round 2 of/)).toBeVisible()
  await page.getByRole('button', { name: 'Skip to the end' }).click()
  await page.getByRole('combobox').fill('kante')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'N\'Golo Kanté' })).toBeVisible()
  await expect(page.getByText(/Why group \d and not group \d/)).toBeVisible()
})

test('explanations open, stay on screen and close with Escape', async ({ page }) => {
  await page.goto('/scout-lab/similarity')
  await page.getByRole('button', { name: 'Explain: What the match score means' }).first().click()
  const note = page.getByRole('note')
  await expect(note).toBeVisible()
  const box = await note.boundingBox()
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width)
  await page.keyboard.press('Escape')
  await expect(note).toHaveCount(0)
})
