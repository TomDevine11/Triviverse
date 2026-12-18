import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

// Content Studio: open from a page, preview, edit, switch format, export.
const studio = q => `/scout-lab/studio?q=${encodeURIComponent(q)}`

async function ready(page) {
  await expect(page.getByRole('radiogroup', { name: 'Output format' })).toBeVisible({ timeout: 30000 })
  await page.waitForTimeout(400)
}
async function healthy(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('footer').analyze()
  expect(violations.map(v => `${v.id}: ${v.nodes.slice(0, 3).map(n => n.target).join(' | ')}`)).toEqual([])
}
// The preview canvas has drawn something other than the background.
const painted = page => page.locator('canvas').first().evaluate(c => {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
  let lit = 0
  for (let i = 0; i < d.length; i += 4 * 97) if (d[i] + d[i + 1] + d[i + 2] > 300) lit++
  return lit
})

test('the Studio landing page offers recipes and is accessible', async ({ page }) => {
  const res = await page.goto('/scout-lab/studio')
  expect(res.status()).toBe(200)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('video or a carousel')
  await expect(page.getByRole('link', { name: /Compare Saka and Salah/ })).toBeVisible()
  await healthy(page)
})

test('a report opens in the Studio with Create content', async ({ page }) => {
  await page.goto(`/scout-lab/ask?q=${encodeURIComponent('Compare Saka and Salah')}`)
  await expect(page.locator('#report-title')).toBeVisible({ timeout: 20000 })
  await page.getByRole('link', { name: 'Create content' }).first().click()
  await expect(page).toHaveURL(/\/scout-lab\/studio\?/)
  await ready(page)
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/Saka/i)
  expect(await painted(page)).toBeGreaterThan(20)
  await expect(page.getByRole('link', { name: 'Back' })).toHaveAttribute('href', /\/scout-lab\/ask/)
})

test('player and team pages offer Create content', async ({ page }) => {
  await page.goto('/scout-lab/teams/compare')
  await expect(page.getByRole('link', { name: /Create content/ })).toBeVisible({ timeout: 20000 })
  await page.getByRole('link', { name: /Create content/ }).click()
  await ready(page)
  await expect(page.locator('ol li')).not.toHaveCount(0)
})

test('editing, formats and the slide export', async ({ page }) => {
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(studio('How do Arsenal play?'))
  await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('scoutlab.studio')).forEach(k => localStorage.removeItem(k)))
  await page.reload()
  await ready(page)
  await healthy(page)

  // Edit the hook: the first scene's headline follows.
  const hook = page.getByLabel('Hook (opening line)')
  await hook.fill('What makes Arsenal Arsenal?')
  await expect(page.locator('ol li').first()).toContainText('What makes Arsenal Arsenal?')

  // Hide, remove and restore a scene: the total length changes and comes back.
  const total = async () => Number((await page.getByRole('heading', { name: /^Scenes ·/ }).textContent()).match(/([\d.]+) s/)[1])
  const before = await total()
  await page.getByRole('button', { name: 'Remove scene 3' }).click()
  expect(await total()).toBeLessThan(before)
  await page.getByRole('button', { name: /^Restore/ }).click()
  expect(await total()).toBe(before)
  await page.getByRole('button', { name: 'Hide scene 2' }).click()
  expect(await total()).toBeLessThan(before)
  await page.getByRole('button', { name: 'Show scene 2' }).click()

  // Open a scene, change its duration.
  await page.locator('ol li').nth(1).getByRole('button').first().click()
  await page.getByLabel('Duration (s)').fill('9')
  await expect(page.locator('ol li').nth(1)).toContainText('9s')

  // Edits survive a reload (kept in this browser).
  await page.reload()
  await ready(page)
  await expect(page.getByLabel('Hook (opening line)')).toHaveValue('What makes Arsenal Arsenal?')

  // Switch to the carousel: one slide per scene, ZIP download.
  await page.getByRole('radio', { name: /Instagram carousel/ }).click()
  await expect(page.getByText(/Slide 1 of \d+/)).toBeVisible()
  const box = await page.locator('canvas').first().boundingBox()
  expect(Math.abs(box.width / box.height - 1080 / 1350)).toBeLessThan(0.02)
  expect(await painted(page)).toBeGreaterThan(20)
  const [zip] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Download all \d+ slides/ }).click()])
  expect(zip.suggestedFilename()).toMatch(/carousel-slides\.zip$/)

  // YouTube is landscape.
  await page.getByRole('radio', { name: /YouTube/ }).click()
  const wide = await page.locator('canvas').first().boundingBox()
  expect(Math.abs(wide.width / wide.height - 16 / 9)).toBeLessThan(0.02)

  // Reset returns the generated storyboard.
  await page.getByRole('button', { name: 'Reset to generated' }).click()
  await expect(page.getByLabel('Hook (opening line)')).not.toHaveValue('What makes Arsenal Arsenal?')
  expect(errors).toEqual([])
})

test('a single scene exports as PNG', async ({ page }) => {
  await page.goto(studio('Give me a breakdown of Bukayo Saka'))
  await ready(page)
  await page.getByText('Download one slide as PNG').click()
  const [png] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^1\. / }).click()])
  expect(png.suggestedFilename()).toMatch(/-01\.png$/)
})

test('a question the engine can’t answer gets a clear message', async ({ page }) => {
  await page.goto(studio('What will the weather be tomorrow?'))
  await expect(page.getByText('Can’t build that')).toBeVisible({ timeout: 20000 })
  await expect(page.getByRole('link', { name: 'Start again' })).toBeVisible()
})

test('MP4 export renders a video of the right size', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'WebCodecs H.264 encoding')
  test.setTimeout(120000)
  await page.goto(studio('Compare Saka and Salah'))
  await ready(page)
  const supported = await page.evaluate(() => 'VideoEncoder' in window)
  test.skip(!supported, 'No WebCodecs in this browser build')
  const [mp4] = await Promise.all([page.waitForEvent('download', { timeout: 110000 }), page.getByRole('button', { name: /Download MP4 \(1080 × 1920\)/ }).click()])
  expect(mp4.suggestedFilename()).toMatch(/-reels\.mp4$/)
  const path = await mp4.path()
  const fs = await import('node:fs')
  const head = fs.readFileSync(path).subarray(0, 64).toString('latin1')
  expect(head).toContain('ftyp')
})
