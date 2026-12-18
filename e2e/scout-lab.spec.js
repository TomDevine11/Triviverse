import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const SAKA = '45126714', KANE = '7269793:2022-23-PL', SALAH = '4016958:2017-18-PL'
const ranked = page => page.locator('section[aria-label="Ranked matches"] ol b.block')
const names = async page => (await ranked(page).allInnerTexts()).map(t => t.replace(/\s*[▲▼].*$/s, '').trim())
const pageSearch = page => page.locator('main').getByRole('combobox', { name: 'Search for a player' })

const CITY = '3039', CITY18 = '3039:2017-18-PL', ARSENAL = '9145', BURNLEY = '6573', NAPOLI = '02943'
for (const path of ['/scout-lab', '/scout-lab/similar', `/scout-lab/players/${SAKA}`, '/scout-lab/types', `/scout-lab/types?season=2024-25-LL`, '/scout-lab/explore',
  '/scout-lab/teams', `/scout-lab/teams?team=${encodeURIComponent(CITY18)}`, '/scout-lab/teams?q=relegated&color=finish',
  `/scout-lab/teams/${ARSENAL}`, `/scout-lab/teams/${CITY}?season=2014-15-PL`, `/scout-lab/teams/${NAPOLI}?season=2022-23-SA`, '/scout-lab/teams/compare',
  `/scout-lab/teams/compare?a=${encodeURIComponent(CITY18)}&b=${encodeURIComponent('6573:2021-22-PL')}`]) {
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
  await expect(page).toHaveURL(new RegExp(`/scout-lab/players/([a-z0-9-]+-)?${SAKA}`))
})

test('player types: league-season, groups, players and the K-Means replay respond', async ({ page }) => {
  await page.goto('/scout-lab/types?season=2025-26-PL')
  await expect(page.getByRole('heading', { name: /The \d groups/ })).toBeVisible()
  await page.getByRole('group', { name: 'Number of groups' }).getByRole('button', { name: '4' }).click()
  await expect(page.getByRole('heading', { name: 'The 4 groups' })).toBeVisible()
  await page.getByRole('button', { name: 'Watch it sort them' }).click()
  await expect(page.getByText(/Round \d+ of/)).toBeVisible({ timeout: 15000 })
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

// ── Team Lab ────────────────────────────────────────────────────────────────

test('navigation: Players holds the player tools at their old addresses, Teams is its own section', async ({ page }) => {
  await page.goto('/scout-lab/types')
  const nav = page.getByRole('navigation', { name: 'Scout Lab' })
  await expect(nav.getByRole('link', { name: 'Players' })).toHaveAttribute('aria-current', 'true')
  const tools = page.getByRole('navigation', { name: 'Player tools' })
  await tools.getByRole('link', { name: 'Stat explorer' }).click()
  await expect(page).toHaveURL(/\/scout-lab\/explore$/)
  await nav.getByRole('link', { name: 'Teams' }).click()
  await expect(page).toHaveURL(/\/scout-lab\/teams$/)
  await expect(page.getByRole('navigation', { name: 'Player tools' })).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/every team-season/i)
})

test('global search finds clubs and opens the team profile', async ({ page }) => {
  await page.goto('/scout-lab')
  const box = page.getByRole('combobox', { name: 'Search for a player or club' })
  await box.fill('arsenal')
  await page.getByRole('option', { name: /Arsenal.*Club/ }).click()
  await expect(page).toHaveURL(new RegExp(`/scout-lab/teams/([a-z0-9-]+-)?${ARSENAL}\\?season=`))
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Arsenal')
})

test('style map: a question lights up teams, a team opens its panel, the panel leads on', async ({ page }) => {
  await page.goto('/scout-lab/teams')
  await page.getByRole('button', { name: /bottom-three sides played like a top-four team/ }).click()
  await expect(page).toHaveURL(/q=relegated/)
  const answers = page.getByRole('complementary', { name: /bottom-three sides/ })
  await expect(answers.getByRole('listitem')).toHaveCount(10)
  await answers.getByRole('listitem').first().getByRole('button').click()
  await expect(page).toHaveURL(/team=/)
  const panel = page.getByRole('complementary').first()
  await expect(panel.getByRole('heading', { name: 'Closest team-seasons' })).toBeVisible()
  await expect(panel.getByRole('list').last().getByRole('listitem')).toHaveCount(5)
  await panel.getByRole('link', { name: 'Open profile' }).click()
  await expect(page).toHaveURL(/\/scout-lab\/teams\/([a-z0-9-]+-)?\d+\?season=/)
  await expect(page.getByRole('heading', { name: 'League position, match by match' })).toBeVisible()
})

test('style map: colour, filters, the unusual and a club trail all respond', async ({ page }) => {
  await page.goto('/scout-lab/teams')
  await page.getByRole('group', { name: 'Colour by' }).getByRole('button', { name: 'Finish' }).click()
  await expect(page).toHaveURL(/color=finish/)
  await expect(page.getByText('Bottom three', { exact: true }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Filters' }).click()
  await page.getByRole('group', { name: 'Leagues' }).getByRole('button', { name: 'Premier League' }).click()
  await expect(page.getByRole('button', { name: /Filters/ })).toContainText('/778')
  await page.getByRole('button', { name: 'Show the unusual' }).click()
  await expect(page.getByRole('button', { name: 'Show the unusual' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByLabel('Follow a club').selectOption(BURNLEY)
  await expect(page).toHaveURL(new RegExp(`club=${BURNLEY}`))
  await expect(page.locator('svg polyline')).toHaveCount(1)
})

test('team profile: seasons switch, partial seasons explain themselves, the squad sorts and links', async ({ page }) => {
  await page.goto(`/scout-lab/teams/${CITY}?season=2023-24-PL`)
  await expect(page.getByText(/1st of 20/).first()).toBeVisible()
  await page.getByRole('group', { name: 'Season' }).getByRole('button', { name: /2014\/15/ }).click()
  await expect(page).toHaveURL(/season=2014-15-PL/)
  await expect(page.getByText(/too few of this season’s matches to profile its style/)).toBeVisible()
  await expect(page.getByText(/too few of 2014\/15’s matches to split the team’s output/)).toBeVisible()
  await page.getByRole('group', { name: 'Season' }).getByRole('button', { name: /2023\/24/ }).click()
  await page.getByRole('group', { name: 'Match on' }).getByRole('button', { name: 'Style and strength' }).click()
  await expect(page.getByText(/dominated their league about as much/)).toBeVisible()
  const table = page.getByRole('table', { name: /squad, sortable/ })
  await table.getByRole('button', { name: /^Goals/ }).click()
  await expect(table.getByRole('row').nth(1)).toContainText('Erling Haaland')
  await table.getByRole('link', { name: 'Erling Haaland' }).click()
  await expect(page).toHaveURL(/\/scout-lab\/players\/\w+\?season=2023-24-PL/)
  await page.getByRole('link', { name: /Manchester City in 2023\/24: the team’s profile/ }).click()
  await expect(page).toHaveURL(new RegExp(`/scout-lab/teams/([a-z0-9-]+-)?${CITY}\\?season=2023-24-PL`))
})

test('team profile: shots for and against, with xG only from 2022/23', async ({ page }) => {
  await page.goto(`/scout-lab/teams/${NAPOLI}?season=2022-23-SA`)
  await expect(page.getByText(/xG · bigger dot = better chance/).first()).toBeVisible({ timeout: 15000 })
  await page.goto(`/scout-lab/teams/${NAPOLI}?season=2020-21-SA`)
  await expect(page.getByText(/No xG for this season/).first()).toBeVisible({ timeout: 15000 })
  await expect(page.getByText(/No expected goals for 2020\/21/)).toBeVisible()
})

test('team comparison: pickers, the level strip and style or strength', async ({ page }) => {
  await page.goto(`/scout-lab/teams/compare?a=${encodeURIComponent(CITY18)}`)
  await expect(page.getByRole('group', { name: 'How good each team was' })).toBeVisible()
  await expect(page.getByText('style match', { exact: true })).toBeVisible()
  await page.getByLabel('Second team: club').selectOption(BURNLEY)
  await expect(page).toHaveURL(new RegExp(`b=${BURNLEY}`))
  await expect(page.getByText(/^(Different styles|Related styles|Same style)/)).toBeVisible()
  await page.getByRole('group', { name: 'Match on' }).getByRole('button', { name: 'Style and strength' }).click()
  await expect(page.getByText('style and strength', { exact: true })).toBeVisible()
})

test('the home page has a working team demo', async ({ page }) => {
  await page.goto('/scout-lab')
  const chips = page.getByRole('group', { name: 'Example teams' }).getByRole('button')
  await chips.nth(2).click()
  await expect(chips.nth(2)).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('link', { name: /compare them in full/ }).click()
  await expect(page).toHaveURL(/\/scout-lab\/teams\/compare\?a=/)
})

test('an unknown team says so', async ({ page }) => {
  await page.goto('/scout-lab/teams/999999999')
  await expect(page.getByText('We don’t have that team.')).toBeVisible()
})
