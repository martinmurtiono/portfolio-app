import { expect, openProjects, test } from './mock-emulator-api'
import type { Page } from '@playwright/test'

// Scrolling a section that is taller than the screen: the gesture that scrolls it to its end must not run on into
// the next section. Only a new gesture, started at the end, moves on (usePageGestures.ts).

const page_ = (page: Page, n: number) => page.locator('.pages__page').nth(n)
const projectsArea = (page: Page) => page.locator('#projects [data-scroll]')
const scrollRoom = (page: Page) => projectsArea(page).evaluate((e) => e.scrollHeight - e.clientHeight)
const scrollTop = (page: Page) => projectsArea(page).evaluate((e) => e.scrollTop)

test('a wheel flick that scrolls a section to its end stays there; the next scroll moves on', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'mouse wheel')
  await page.setViewportSize({ width: 1280, height: 700 })
  await openProjects(page)
  const room = await scrollRoom(page)
  expect(room, 'Projects must be taller than the screen for this test').toBeGreaterThan(100)
  await expect(page.locator('#projects .section__more'), 'hint out of sight until the end').not.toBeInViewport()

  const box = (await projectsArea(page).boundingBox())!
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  await page.mouse.move(x, y)
  // One long flick, like a trackpad's momentum: events ~16 ms apart, with far more travel than the section has.
  // Sent straight to the browser without waiting for each one (page.mouse.wheel does), so a busy test machine
  // can't space them out into separate scrolls.
  const cdp = await page.context().newCDPSession(page)
  const sent: Promise<unknown>[] = []
  for (let i = 0; i < 60; i++) {
    sent.push(cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: 40 }))
    await page.waitForTimeout(16)
  }
  await Promise.all(sent)
  await cdp.detach()
  await page.waitForTimeout(1000)
  expect(await scrollTop(page)).toBeGreaterThanOrEqual(room - 1)
  await expect(page_(page, 1), 'still on Projects').not.toHaveAttribute('inert')
  await expect(page.locator('#projects .section__more')).toBeInViewport()
  await expect(page.locator('#projects .section__more')).toContainText('Experience')

  // After a pause, a new scroll moves on.
  await page.mouse.wheel(0, 100)
  await expect(page_(page, 2), 'moved on to Experience').not.toHaveAttribute('inert')
})

/** Wheel events as a trackpad sends them: one every ~16 ms, with these deltas, without waiting for each one. */
async function wheelStream(page: Page, x: number, y: number, deltas: number[]) {
  const cdp = await page.context().newCDPSession(page)
  const sent: Promise<unknown>[] = []
  for (const deltaY of deltas) {
    sent.push(cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY }))
    await page.waitForTimeout(16)
  }
  await Promise.all(sent)
  await cdp.detach()
}

/** A trackpad swipe: it speeds up while the fingers move, then its momentum slows down, with a little jitter. */
function swipeWithMomentum(peak: number, momentumEvents: number, endAt = 1) {
  const ramp = [0.1, 0.25, 0.5, 0.8, 1, 1].map((k) => Math.round(peak * k))
  const momentum = Array.from({ length: momentumEvents }, (_, i) => {
    const v = Math.max(endAt, Math.round(peak * Math.pow(0.95, i)))
    return i % 7 === 3 ? v + 1 : v // trackpads repeat or nudge a value now and then
  })
  return [...ramp, ...momentum]
}

test('on a trackpad, a new swipe during the last one\'s momentum moves on, without a pause', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'trackpad')
  await page.setViewportSize({ width: 1280, height: 700 })
  await openProjects(page)
  const room = await scrollRoom(page)
  expect(room).toBeGreaterThan(100)
  const box = (await projectsArea(page).boundingBox())!
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  await page.mouse.move(x, y)

  // A swipe that reaches the end of Projects while still speeding up, then over a second of momentum: it stays.
  await projectsArea(page).evaluate((e) => (e.scrollTop = e.scrollHeight - e.clientHeight - 30))
  await wheelStream(page, x, y, swipeWithMomentum(45, 70, 4))
  expect(await scrollTop(page)).toBeGreaterThanOrEqual(room - 1)
  await expect(page_(page, 1), 'momentum alone stays on Projects').not.toHaveAttribute('inert')

  // Swiping again straight away, while that momentum is still trickling in (no pause, no pointer move): moves on.
  await wheelStream(page, x, y, swipeWithMomentum(40, 10))
  await expect(page_(page, 2), 'moved on to Experience').not.toHaveAttribute('inert')
})

test('holding the down arrow scrolls a section to its end and stops; a new press moves on', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'keyboard')
  await page.setViewportSize({ width: 1280, height: 700 })
  await openProjects(page)
  const room = await scrollRoom(page)
  expect(room).toBeGreaterThan(100)
  await page.locator('#projects-title').focus()

  // Held down: the first press, then key repeats.
  for (let i = 0; i < 60; i++) {
    await page.keyboard.down('ArrowDown')
    await page.waitForTimeout(30)
  }
  await page.keyboard.up('ArrowDown')
  await page.waitForTimeout(800)
  expect(await scrollTop(page)).toBeGreaterThanOrEqual(room - 1)
  await expect(page_(page, 1), 'still on Projects').not.toHaveAttribute('inert')

  await page.keyboard.press('ArrowDown')
  await expect(page_(page, 2), 'moved on to Experience').not.toHaveAttribute('inert')
})

/** A real touch swipe (the browser scrolls natively), from one point to another. */
async function swipe(page: Page, x: number, fromY: number, toY: number) {
  const cdp = await page.context().newCDPSession(page)
  const steps = 12
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: fromY }] })
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: fromY + ((toY - fromY) * i) / steps }] })
    await page.waitForTimeout(16)
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
}

test('a swipe that scrolls a section to its end stays there; the next swipe moves on', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'touch')
  await openProjects(page)
  const room = await scrollRoom(page)
  expect(room).toBeGreaterThan(200)
  // Close to the end, so the swipe reaches it partway through.
  await projectsArea(page).evaluate((e) => (e.scrollTop = e.scrollHeight - e.clientHeight - 80))

  const box = (await projectsArea(page).boundingBox())!
  const x = box.x + box.width / 2
  await swipe(page, x, box.y + box.height * 0.8, box.y + box.height * 0.2)
  await page.waitForTimeout(1200)
  expect(await scrollTop(page)).toBeGreaterThanOrEqual(room - 1)
  await expect(page_(page, 1), 'still on Projects').not.toHaveAttribute('inert')
  await expect(page.locator('#projects .section__more')).toBeInViewport()

  await swipe(page, x, box.y + box.height * 0.8, box.y + box.height * 0.2)
  await expect(page_(page, 2), 'moved on to Experience').not.toHaveAttribute('inert')
})

test('a swipe in the middle of a section only scrolls it', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'touch')
  await openProjects(page)
  const box = (await projectsArea(page).boundingBox())!
  await swipe(page, box.x + box.width / 2, box.y + box.height * 0.7, box.y + box.height * 0.4)
  await page.waitForTimeout(800)
  expect(await scrollTop(page)).toBeGreaterThan(50)
  await expect(page_(page, 1)).not.toHaveAttribute('inert')
})
