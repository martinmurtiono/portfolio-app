import { ANSWER } from './mock-chat-api'
import { expect, expectErrors, openAsk, test } from './mock-emulator-api'

// The "Ask" page: the chatbot that answers questions about Martin. The API is mocked (e2e/mock-chat-api.ts).

const input = (page: import('@playwright/test').Page) => page.getByRole('textbox', { name: 'Your question about Martin' })

test('the floating button opens the Ask page, and hides there', async ({ page }) => {
  await openAsk(page)
  await expect(page.getByRole('heading', { name: /ask/i })).toBeInViewport()
  await expect(page.getByRole('button', { name: 'Ask about me' })).toHaveCount(0)
  await expect(page.getByText('5 of 5 questions left today')).toBeVisible()
  // TODO(linkedin-sign-in): sign-in is switched off, so the Ask page doesn't mention it. When it's back:
  // await expect(page.getByRole('link', { name: /sign in with linkedin for 20 a day/i })).toHaveAttribute('href', '/api/auth/linkedin')
  await expect(page.locator('#ask').getByText(/linkedin|sign in|sign out/i)).toHaveCount(0)
})

test('asking a question streams the answer and counts it', async ({ page, chat }) => {
  await openAsk(page)
  await input(page).fill('What does Martin do?')
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
  await expect(page.locator('.chat__exchange')).toHaveCount(1)
  await expect(page.locator('.chat__q')).toContainText('What does Martin do?')
  await expect(page.locator('.chat__a')).toHaveText(ANSWER)
  await expect(page.getByText('4 of 5 questions left today')).toBeVisible()
  expect(chat.questions).toEqual(['What does Martin do?'])
  // Ready for the next one.
  await expect(input(page)).toBeFocused()
  await expect(input(page)).toHaveValue('')
})

test('suggested questions ask themselves, and disappear once the conversation starts', async ({ page, chat }) => {
  await openAsk(page)
  const suggestions = page.getByRole('list', { name: 'Suggested questions' }).getByRole('button')
  await expect(suggestions.first()).toBeVisible()
  const first = await suggestions.first().textContent()
  await suggestions.first().click()
  await expect(page.locator('.chat__a')).toHaveText(ANSWER)
  expect(chat.questions).toEqual([first])
  await expect(page.getByRole('list', { name: 'Suggested questions' })).toHaveCount(0)

  // "New conversation" clears it (and tells the backend).
  await page.getByRole('button', { name: 'New conversation' }).click()
  await expect(page.locator('.chat__exchange')).toHaveCount(0)
  expect(chat.calls).toContain('POST /api/chat/reset')
})

test('shows that it is thinking, and the queue, until the answer comes', async ({ page, chat }) => {
  chat.delayMs = 1500
  chat.events = [{ type: 'queued', ahead: 2 }, ...chat.events]
  await openAsk(page)
  await input(page).fill('What has he built?')
  await input(page).press('Enter')
  await expect(page.locator('.chat__pending')).toContainText('Thinking')
  await expect(page.getByRole('button', { name: 'Ask', exact: true })).toBeDisabled()
  await expect(page.locator('.chat__a')).toHaveText(ANSWER, { timeout: 5000 })
})

test('typing a space in the question box types a space (it does not change page)', async ({ page }) => {
  await openAsk(page)
  await input(page).click()
  await page.keyboard.type('his hobbies')
  await expect(input(page)).toHaveValue('his hobbies')
  await page.waitForTimeout(500)
  await expect(page.locator('#ask')).toBeInViewport()
})

test('when the questions are used up, the box is disabled', async ({ page, chat }) => {
  chat.status.remaining = 0
  await openAsk(page)
  await expect(page.getByText(/You've used today's 5 questions\. More at/)).toBeVisible()
  await expect(input(page)).toBeDisabled()
  // TODO(linkedin-sign-in): "… and LinkedIn is offered":
  // await expect(page.getByRole('link', { name: /sign in with linkedin/i })).toBeVisible()
  await expect(page.getByRole('link', { name: /sign in with linkedin/i })).toHaveCount(0)
})

test('a 429 from the server is shown and the count drops to zero', async ({ page, chat, pageErrors }) => {
  chat.httpError = { status: 429, body: { error: 'limit', limit: 5, remaining: 0, resetsAt: chat.status.resetsAt } }
  await openAsk(page)
  await input(page).fill('What does Martin do?')
  await input(page).press('Enter')
  await expect(page.locator('.chat__error')).toHaveText("You've used today's questions.")
  await expect(page.getByText(/You've used today's 5 questions/)).toBeVisible()
  expectErrors(pageErrors, /429/)
})

test('a busy LLM says so', async ({ page, chat }) => {
  chat.events = [{ type: 'error', error: 'busy', message: 'Lots of people are asking right now. Try again in a minute.' }]
  await openAsk(page)
  await input(page).fill('What does Martin do?')
  await input(page).press('Enter')
  await expect(page.locator('.chat__error')).toHaveText('Lots of people are asking right now. Try again in a minute.')
  await expect(input(page)).toBeEnabled()
})

test('unlimited (CHAT_UNLIMITED, for QA): no count, never runs out', async ({ page, chat }) => {
  chat.status = { ...chat.status, unlimited: true }
  await openAsk(page)
  await expect(page.getByText('Unlimited questions (testing mode)')).toBeVisible()
  for (let i = 0; i < 6; i++) {
    await input(page).fill(`Question ${i}`)
    await page.getByRole('button', { name: 'Ask', exact: true }).click()
    await expect(page.locator('.chat__a').nth(i)).toHaveText(ANSWER)
  }
  await expect(input(page)).toBeEnabled()
  await expect(page.getByText('Unlimited questions (testing mode)')).toBeVisible()
})

test('when the assistant is offline it says so', async ({ page, chat }) => {
  chat.status.available = false
  await openAsk(page)
  await expect(page.getByText('The assistant is offline right now.', { exact: false })).toBeVisible()
  await expect(input(page)).toBeDisabled()
})

// TODO(linkedin-sign-in): switched off for now; turn these two back into `test(` with it.
test.skip('signed in with LinkedIn: 20 a day, and signing out', async ({ page, chat }) => {
  chat.status = { ...chat.status, signedIn: true, name: 'Ada Recruiter', limit: 20, remaining: 18 }
  await openAsk(page)
  await expect(page.getByText('Signed in as Ada Recruiter')).toBeVisible()
  await expect(page.getByText('18 of 20 questions left today')).toBeVisible()
  await expect(page.getByRole('link', { name: /sign in with linkedin/i })).toHaveCount(0)
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByText('5 of 5 questions left today')).toBeVisible()
  expect(chat.calls).toContain('POST /api/auth/logout')
})

test.skip('coming back from LinkedIn lands on the Ask page with a notice', async ({ page, chat }) => {
  chat.status = { ...chat.status, signedIn: true, name: 'Ada Recruiter', limit: 20, remaining: 20 }
  await page.goto('/ask?signin=ok')
  await expect(page.locator('#ask')).toBeInViewport({ timeout: 15_000 })
  await expect(page.getByRole('status').filter({ hasText: 'Signed in with LinkedIn.' })).toBeVisible()
  await expect(page).toHaveURL(/\/$/)
})
