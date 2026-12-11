import { expect, expectErrors, expectPhoneShowing, framesDrawn, openProjects, SCREEN, SESSION_ID, test, touchFields, view } from './mock-orchestrator'

test.describe('opening and closing', () => {
  test('Try it out opens the demo at /try/gorillalifts and shows the phone', async ({ page, orchestrator }) => {
    await orchestrator.fakeEmulator()
    await openProjects(page)
    await page.getByRole('button', { name: 'Try it out' }).click()
    await expect(page).toHaveURL(/\/try\/gorillalifts$/)
    await expect(page.getByRole('dialog', { name: 'GorillaLifts' })).toBeVisible()
    await expectPhoneShowing(page)
    await expect(page.locator('.demo__timer')).toHaveText(/\d+:\d\d left/)
    await expect(page.getByRole('button', { name: 'Back' })).toBeEnabled()
  })

  test('"cd ~/projects" closes the demo, frees the emulator and returns focus', async ({ page, orchestrator }) => {
    await orchestrator.fakeEmulator()
    await openProjects(page)
    await page.getByRole('button', { name: 'Try it out' }).click()
    await expectPhoneShowing(page)
    await page.getByRole('button', { name: 'cd ~/projects' }).click()
    await expect(page.locator('.demo')).toHaveCount(0)
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('button', { name: 'Try it out' })).toBeFocused()
    await expect.poll(() => orchestrator.ended).toBe(true)
  })

  test('Escape and the browser Back button close the demo', async ({ page, orchestrator }) => {
    orchestrator.script(view.queued(3))
    await openProjects(page)
    await page.getByRole('button', { name: 'Try it out' }).click()
    await expect(page.locator('.demo')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.demo')).toHaveCount(0)

    await page.getByRole('button', { name: 'Try it out' }).click()
    await expect(page.locator('.demo')).toBeVisible()
    await page.goBack()
    await expect(page.locator('.demo')).toHaveCount(0)
    await expect(page).toHaveURL(/\/$/)
  })

  test('a direct link opens the demo straight away', async ({ page, orchestrator }) => {
    await orchestrator.fakeEmulator()
    await page.goto('/try/gorillalifts')
    await expectPhoneShowing(page)
  })

  test('scrolling and paging keys do not move the site while the demo is open', async ({ page, orchestrator }) => {
    orchestrator.script(view.queued(1))
    await openProjects(page)
    await page.getByRole('button', { name: 'Try it out' }).click()
    await expect(page.locator('.demo')).toBeVisible()
    const track = page.locator('.pages__track')
    const before = await track.getAttribute('style')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('PageDown')
    await page.mouse.wheel(0, 800)
    await page.waitForTimeout(1200)
    await expect(track).toHaveAttribute('style', before!)
  })
})

test.describe('session states', () => {
  test('queued → starting → ready', async ({ page, orchestrator }) => {
    await orchestrator.fakeEmulator()
    orchestrator.script(view.queued(2, 75), view.starting(20), view.ready())
    await page.goto('/try/gorillalifts')
    const status = page.locator('.phone__status')
    await expect(status).toContainText("You're #2 in line, about 1:15")
    await expect(status).toContainText('Booting your phone')
    await expectPhoneShowing(page)
  })

  test('busy: the service is full', async ({ page, orchestrator, pageErrors }) => {
    orchestrator.script({ status: 503, body: { error: 'busy', message: 'All phones are in use. Try again in a few minutes.' } })
    await page.goto('/try/gorillalifts')
    await expect(page.locator('.phone__status')).toHaveText('All phones are in use. Try again in a few minutes.')
    await expect(page.getByRole('button', { name: 'Back' })).toBeDisabled()
    expectErrors(pageErrors, /503/)
  })

  test('error: the service is down, and Try again asks again', async ({ page, orchestrator, pageErrors }) => {
    await orchestrator.fakeEmulator()
    orchestrator.script({ status: 502 }, view.ready())
    await page.goto('/try/gorillalifts')
    await expect(page.locator('.phone__status')).toContainText('Could not reach the emulator service (HTTP 502)')
    orchestrator.script(view.ready())
    await page.getByRole('button', { name: 'Try again' }).click()
    await expectPhoneShowing(page)
    expect(orchestrator.calls.filter((c) => c === 'POST /api/sessions')).toHaveLength(2)
    expectErrors(pageErrors, /502/)
  })

  test('video that never arrives is reported, with Try again', async ({ page, orchestrator }) => {
    await page.clock.install()
    await orchestrator.fakeEmulator({ silent: true })
    await page.goto('/try/gorillalifts')
    await expect(page.locator('.phone__status')).toHaveText(/Connecting video/)
    await page.clock.fastForward(16_000)
    await expect(page.locator('.phone__status')).toContainText("its video isn't reaching your browser")
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
  })

  test('the session expiring ends the demo', async ({ page, orchestrator, pageErrors }) => {
    await page.clock.install()
    await orchestrator.fakeEmulator({ silent: true })
    orchestrator.script(view.ready(), { status: 404 })
    await page.goto('/try/gorillalifts')
    await expect(page.locator('.phone__status')).toHaveText(/Connecting video/)
    await page.clock.fastForward(16_000) // past the 15 s heartbeat
    await expect(page.locator('.phone__status')).toContainText("Time's up.")
    await expect(page.getByRole('button', { name: 'Start a new session' })).toBeVisible()
    expectErrors(pageErrors, /404/) // the heartbeat that found the session gone
  })

  test('a phone that failed to boot says so', async ({ page, orchestrator }) => {
    orchestrator.script(view.ended('boot_failed'))
    await page.goto('/try/gorillalifts')
    await expect(page.locator('.phone__status')).toContainText("The phone didn't start.")
  })
})

test.describe('the stream', () => {
  test('comes over one WebSocket through the site itself, with no WebRTC and no <video>', async ({ page, orchestrator }) => {
    // Regression test: WebRTC video went straight from the emulator to the browser over UDP, which failed for
    // visitors on other networks (no TURN relay) and behind the reverse proxy. Now it all goes through /emulator.
    const emu = await orchestrator.fakeEmulator()
    await page.goto('/try/gorillalifts')
    await expectPhoneShowing(page)
    expect(emu.urls).toEqual([expect.stringMatching(new RegExp(`^ws://127\\.0\\.0\\.1:\\d+/emulator/e/${SESSION_ID}/api/v1/emulator/scrcpy$`))])
    expect(await page.evaluate(() => (window as any).__peers)).toBe(0)
    await expect(page.locator('.phone__screen video')).toHaveCount(0)
    // The canvas has the phone's own resolution, and keeps its shape on screen.
    const canvas = page.locator('canvas.phone__display')
    expect(await canvas.evaluate((c: HTMLCanvasElement) => [c.width, c.height])).toEqual([SCREEN.width, SCREEN.height])
  })

  test('the screen keeps updating', async ({ page, orchestrator }) => {
    await orchestrator.fakeEmulator()
    await page.goto('/try/gorillalifts')
    await expectPhoneShowing(page)
    const first = await framesDrawn(page)
    await expect.poll(() => framesDrawn(page)).toBeGreaterThan(first + 20)
  })

  test('the Back button presses Back on the phone', async ({ page, orchestrator }) => {
    const emu = await orchestrator.fakeEmulator()
    await page.goto('/try/gorillalifts')
    await expectPhoneShowing(page)
    await page.getByRole('button', { name: 'Back' }).click()
    await expect.poll(() => emu.messages(4)).toEqual([[4, 0], [4, 1]]) // BACK_OR_SCREEN_ON down, up
  })

  test('clicking the phone taps it where the mouse is', async ({ page, orchestrator, isMobile }) => {
    test.skip(isMobile, 'mouse input is a desktop thing')
    const emu = await orchestrator.fakeEmulator()
    await page.goto('/try/gorillalifts')
    await expectPhoneShowing(page)
    const box = (await page.locator('canvas.phone__display').boundingBox())!
    await page.mouse.click(box.x + box.width / 4, box.y + box.height * 0.75)
    await expect.poll(() => emu.messages(2).length).toBe(2)
    const [down, up] = emu.messages(2).map(touchFields)
    expect(down).toMatchObject({ action: 0, pointerId: -2n, width: SCREEN.width, height: SCREEN.height, pressure: 0xffff })
    expect(down.x).toBeCloseTo(SCREEN.width / 4, -1)
    expect(down.y).toBeCloseTo(SCREEN.height * 0.75, -1)
    expect(up).toMatchObject({ action: 1, pressure: 0 })
  })

  test('dragging on the phone swipes', async ({ page, orchestrator, isMobile }) => {
    test.skip(isMobile, 'mouse input is a desktop thing')
    const emu = await orchestrator.fakeEmulator()
    await page.goto('/try/gorillalifts')
    await expectPhoneShowing(page)
    const box = (await page.locator('canvas.phone__display').boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.8)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.2, { steps: 8 })
    await page.mouse.up()
    await expect.poll(() => emu.messages(2).at(-1)?.[1]).toBe(1)
    const events = emu.messages(2).map(touchFields)
    expect(events[0].action).toBe(0)
    expect(events.filter((e) => e.action === 2).length).toBeGreaterThanOrEqual(5)
    expect(events.at(-1)!.y).toBeLessThan(events[0].y - SCREEN.height / 2)
  })

  test('the mouse wheel scrolls the phone, not the site', async ({ page, orchestrator, isMobile }) => {
    test.skip(isMobile, 'mouse input is a desktop thing')
    const emu = await orchestrator.fakeEmulator()
    await page.goto('/try/gorillalifts')
    await expectPhoneShowing(page)
    const box = (await page.locator('canvas.phone__display').boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, 100)
    await expect.poll(() => emu.messages(3).length).toBeGreaterThan(0)
    const m = emu.messages(3)[0]
    const vscroll = new DataView(new Uint8Array(m).buffer).getInt16(15)
    expect(vscroll, 'scrolling down the page drags the content up').toBeLessThan(0)
  })

  test('typing goes to the phone once it has been clicked, and Escape still closes', async ({ page, orchestrator, isMobile }) => {
    test.skip(isMobile, 'needs a keyboard')
    const emu = await orchestrator.fakeEmulator()
    await page.goto('/try/gorillalifts')
    await expectPhoneShowing(page)
    await page.locator('canvas.phone__display').click()
    await page.keyboard.type('Squat 5x5')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Enter')
    await expect.poll(() => emu.messages(1).map((m) => new TextDecoder().decode(new Uint8Array(m.slice(5)))).join('')).toBe('Squat 5x5')
    await expect.poll(() => emu.messages(0).map((m) => [m[1], new DataView(new Uint8Array(m).buffer).getInt32(2)])).toEqual([
      [0, 67], [1, 67], // Backspace down, up
      [0, 66], [1, 66], // Enter
    ])
    await page.keyboard.press('Escape')
    await expect(page.locator('.demo')).toHaveCount(0)
  })

  test('tapping the phone sends one touch, pressed', async ({ page, orchestrator, isMobile }) => {
    test.skip(!isMobile, 'needs a touch screen')
    // Regression tests: a tap reached the phone twice (as a touch and as the browser's follow-up mouse click), and
    // on iPhones, which give touches no force, Android got pressure 0 and ignored taps.
    await page.addInitScript(() => {
      for (const key of ['force', 'radiusX', 'radiusY']) Object.defineProperty(Touch.prototype, key, { configurable: true, get: () => undefined })
    })
    const emu = await orchestrator.fakeEmulator()
    await page.goto('/try/gorillalifts')
    await expectPhoneShowing(page)
    const box = (await page.locator('canvas.phone__display').boundingBox())!
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
    await expect.poll(() => emu.messages(2).length).toBeGreaterThanOrEqual(2)
    await page.waitForTimeout(500)
    const events = emu.messages(2).map(touchFields)
    expect(events.map((e) => e.action)).toEqual([0, 1])
    expect(events[0].pressure, 'touch down presses').toBe(0xffff)
    expect(events[0].pointerId).not.toBe(-2n)
    expect(events[0].x).toBeCloseTo(SCREEN.width / 2, -1)
  })

  test('a dropped connection reconnects by itself', async ({ page, orchestrator }) => {
    const emu = await orchestrator.fakeEmulator({ closeFirst: { code: 1011 } })
    await page.goto('/try/gorillalifts')
    await expect.poll(() => emu.urls.length, { timeout: 10_000 }).toBe(2)
    await expectPhoneShowing(page)
    const n = await framesDrawn(page)
    await expect.poll(() => framesDrawn(page)).toBeGreaterThan(n + 10)
  })

  test('a stream taken over by another tab says so, with Try again', async ({ page, orchestrator }) => {
    await orchestrator.fakeEmulator({ closeFirst: { code: 4002 } })
    await page.goto('/try/gorillalifts')
    await expect(page.locator('.phone__status')).toContainText('opened in another tab')
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
  })
})
