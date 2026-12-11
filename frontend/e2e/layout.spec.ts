import { expect, test, view } from './mock-orchestrator'

// The demo screen at different sizes: header, phone and controls must not overlap or run off screen,
// and the phone screen keeps the emulator's 9:20 shape. Uses a queued session, so no video is needed.
const sizes = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'short laptop', width: 1366, height: 650 },
  { name: 'tablet', width: 820, height: 1180 },
  { name: 'phone', width: 412, height: 839 },
  { name: 'small phone', width: 360, height: 640 },
  { name: 'phone landscape', width: 844, height: 390 },
]

for (const size of sizes) {
  test(`demo layout fits: ${size.name} ${size.width}x${size.height}`, async ({ page, orchestrator }, info) => {
    test.skip(info.project.name !== 'desktop', 'one pass over all sizes is enough')
    orchestrator.script(view.queued(1))
    await page.setViewportSize({ width: size.width, height: size.height })
    await page.goto('/try/gorillalifts')
    await expect(page.locator('.phone__status')).toContainText('in line')

    const box = async (sel: string) => (await page.locator(sel).boundingBox())!
    const [bar, phone, screen, controls, close] = await Promise.all(['.demo__bar', '.phone', '.phone__screen', '.demo__controls', '.demo__close'].map(box))
    const overlaps = (a: typeof bar, b: typeof bar) =>
      a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5

    expect(phone.y, 'phone starts below the header').toBeGreaterThanOrEqual(bar.y + bar.height - 0.5)
    expect(overlaps(controls, phone), 'controls overlap the phone').toBe(false)
    expect(controls.y + controls.height, 'controls fit vertically').toBeLessThanOrEqual(size.height + 0.5)
    expect(controls.x + controls.width, 'controls fit horizontally').toBeLessThanOrEqual(size.width + 0.5)
    expect(phone.x, 'phone fits horizontally').toBeGreaterThanOrEqual(-0.5)
    expect(phone.x + phone.width).toBeLessThanOrEqual(size.width + 0.5)
    expect(screen.width / screen.height).toBeCloseTo(9 / 20, 2)
    expect(close.height, '"cd ~/projects" stays on one line').toBeLessThan(50)
  })
}
