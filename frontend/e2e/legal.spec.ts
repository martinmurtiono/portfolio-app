import { expect, test } from './mock-emulator-api'

test('the privacy notice is its own page, with the cookie table and a way back', async ({ page }) => {
  await page.goto('/privacy')
  await expect(page).toHaveTitle(/Privacy notice/)
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy notice' })).toBeFocused()
  const cookies = page.getByRole('table')
  for (const name of ['emulator_session', 'chat_visitor']) {
    await expect(cookies.getByRole('rowheader', { name })).toBeVisible()
  }
  // TODO(linkedin-sign-in): sign-in is switched off, so the notice doesn't mention it or its cookies
  // (linkedin_login, portfolio_user).
  await expect(page.locator('main').getByText(/linkedin_login|portfolio_user|sign in|signing in/i)).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Privacy', exact: true })).toHaveAttribute('aria-current', 'page')
  await page.getByRole('link', { name: /Martin Murtiono/ }).click()
  await expect(page).toHaveURL(/\/$/)
})

test('the accessibility statement is its own page', async ({ page }) => {
  await page.goto('/accessibility/')
  await expect(page).toHaveTitle(/Accessibility statement/)
  await expect(page.getByRole('heading', { level: 1, name: 'Accessibility statement' })).toBeVisible()
  await expect(page.getByText(/WCAG\) 2\.2 at level AA/)).toBeVisible()
})

test('the home page links to both documents once the intro is done', async ({ page }) => {
  await page.goto('/')
  const footer = page.locator('.hero .site-footer')
  const privacy = footer.getByRole('link', { name: 'Privacy' })
  await expect(page.locator('.hero.is-revealed')).toBeAttached({ timeout: 15_000 })
  await expect(privacy).toHaveAttribute('href', '/privacy')
  await expect(privacy).not.toHaveAttribute('tabindex', '-1')
  await expect(footer.getByRole('link', { name: 'Accessibility' })).toHaveAttribute('href', '/accessibility')
})

test('Pause animations stops the animations and is remembered', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.hero.is-revealed')).toBeAttached({ timeout: 15_000 })
  const html = page.locator('html')
  await page.locator('.hero').getByRole('button', { name: 'Pause animations' }).click()
  await expect(html).toHaveAttribute('data-motion-paused', '')
  await expect(page.locator('.tab__arrow').first()).toHaveCSS('animation-name', 'none')

  await page.reload()
  await expect(html).toHaveAttribute('data-motion-paused', '')
  // Reduced motion skips the intro: the page is ready at once.
  await expect(page.locator('.hero.is-revealed')).toBeAttached({ timeout: 5_000 })
  await page.locator('.hero').getByRole('button', { name: 'Play animations' }).click()
  await expect(html).not.toHaveAttribute('data-motion-paused')
  await expect(page.locator('.tab__arrow').first()).not.toHaveCSS('animation-name', 'none')
})

test('the Ask page says how questions are handled and links to the privacy notice', async ({ page }) => {
  await page.goto('/ask')
  await expect(page.locator('#ask .chat__privacy').getByRole('link', { name: 'Privacy notice' })).toHaveAttribute('href', '/privacy')
})
