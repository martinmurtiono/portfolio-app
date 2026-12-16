import { expect, openProjects, test } from './mock-emulator-api'

test('home page loads with name and section tabs', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle(/Martin Murtiono/)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Martin')
  const tabs = page.locator('.pages__page').first().locator('a.tab')
  await expect(tabs).toHaveText([/projects/i, /experience/i, /skills/i, /ask/i])
})

test('projects page lists GorillaLifts with a Try it out button', async ({ page }) => {
  await openProjects(page)
  const card = page.locator('#projects .card', { hasText: 'GorillaLifts' })
  await expect(card.getByRole('link', { name: 'GorillaLifts' })).toHaveAttribute('href', 'https://github.com/martinmurtiono/GorillaLifts')
  await expect(card.getByRole('button', { name: 'Try it out' })).toBeVisible()
  // Only projects flagged `interactive` get the button.
  await expect(page.locator('#projects .card__try')).toHaveCount(1)
})

test('section tabs move between pages', async ({ page }) => {
  await openProjects(page)
  await page.locator('.pages__page').nth(1).getByRole('link', { name: /experience/i }).click()
  await expect(page.locator('.pages__page').nth(2)).not.toHaveAttribute('inert')
  await expect(page.getByRole('heading', { name: /experience/i })).toBeInViewport()
})

test('an unknown /try/ link shows the normal site', async ({ page }) => {
  await page.goto('/try/not-a-project')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Martin')
  await expect(page.locator('.demo')).toHaveCount(0)
})
