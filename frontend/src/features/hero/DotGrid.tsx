import { useEffect, useRef } from 'react'
import { onMotionChange, prefersReducedMotion } from '../../lib/motion'

// Background grid of small gray dots that react to the pointer: dots grow and
// whiten as the pointer gets closer, breathing gently, and fade back slowly.
// Climbing shapes are switched off: their code is commented out below, in the blocks marked
// "Climbing shapes (off)"; uncomment them all to bring the shapes back. Every so often a random dot
// in the bottom half of the grid would turn into a random accent-coloured (red) shape (triangle,
// square, heart, spade, ...) that climbs the grid, hopping one dot up-left or up-right (50/50) at
// each step until it reaches the top row, where it shrinks and fades away.
//
// Every dot also floats gently on its own path, and every few seconds a soft wave
// of brighter, swollen dots sweeps diagonally from the top-left to the bottom-right.

const SPACING = 28 // px between dots
const RADIUS = 1.1 // resting dot radius
const GROW = 3.2 // extra radius at full proximity
const REACH = 150 // px: how far the pointer's influence extends
const EASE_IN = 0.25 // per-frame easing toward a stronger state
const EASE_OUT = 0.035 // per-frame easing back to rest (lower = lingers longer)
const BREATH_AMP = 0.9 // px the nearby dots grow and shrink by while breathing
const BREATH_MS = 1700 // one breath
// Climbing shapes (off):
// const SHAPE_SIZE = 8 // px half-size of a shape
// const SHAPE_EDGE = 2 // shapes skip this many outer rings of dots (SHAPE_EDGE_NARROW on phones)
// const SHAPE_EDGE_NARROW = 1
// const NARROW = 640 // px: below this width counts as a phone
// const SHAPE_GAP = 2 // at least this many plain dots between any two shapes (diagonals included)
// const SHAPE_EVERY = 1500 // ms between new shapes
// const SHAPE_IN = 1000 // ms for a shape to pop in
// const SHAPE_STEP = 100 // ms on each dot before hopping up-left or up-right
// const SHAPE_OUT = 1000 // ms to fade and shrink back into a dot
const FLOAT_AMP = 2.2 // px each dot drifts from its grid point
const FLOAT_MS_MIN = 3500 // each dot's drift cycle takes 3.5-7s
const FLOAT_MS_MAX = 7000
const WAVE_EVERY_MIN = 6000 // a new wave starts every 6-10s
const WAVE_EVERY_MAX = 10000
const WAVE_MS = 2200 // time for a wave to cross from the top-left to the bottom-right
const WAVE_WIDTH = 0.07 // thickness of the wave band, as a fraction of the diagonal
const WAVE_LIFT = 0.55 // how bright/big the wave makes dots (0..1, like pointer proximity)
const WAVE_PUSH = 3 // px the wave nudges dots along its direction of travel
const BASE = [62, 61, 58] // resting gray
const HOT = [241, 238, 232] // near-pointer white

// Climbing shapes (off):
// // Shapes in unit space (roughly -1..1), filled with the nonzero rule.
// const SHAPES: Path2D[] = (() => {
//   const triangle = new Path2D('M0 -0.95 L0.95 0.75 L-0.95 0.75 Z')
//   const square = new Path2D('M-0.75 -0.75 H0.75 V0.75 H-0.75 Z')
//   const diamond = new Path2D('M0 -1 L0.75 0 L0 1 L-0.75 0 Z')
//   const heart = new Path2D('M0 0.9 C-1.25 0.05 -0.9 -1 0 -0.35 C0.9 -1 1.25 0.05 0 0.9 Z')
//   const spade = new Path2D('M0 -0.95 C1.25 -0.1 0.85 0.85 0 0.3 C-0.85 0.85 -1.25 -0.1 0 -0.95 Z M0 0.15 L0.38 0.95 L-0.38 0.95 Z')
//   const club = new Path2D()
//   for (const [cx, cy] of [[0, -0.48], [-0.48, 0.12], [0.48, 0.12]]) {
//     club.moveTo(cx + 0.42, cy)
//     club.arc(cx, cy, 0.42, 0, Math.PI * 2)
//   }
//   club.addPath(new Path2D('M0 0 L0.35 0.95 L-0.35 0.95 Z'))
//   const star = new Path2D()
//   for (let k = 0; k < 10; k++) {
//     const a = -Math.PI / 2 + (k * Math.PI) / 5
//     const r = k % 2 ? 0.45 : 1
//     if (k) star.lineTo(Math.cos(a) * r, Math.sin(a) * r)
//     else star.moveTo(Math.cos(a) * r, Math.sin(a) * r)
//   }
//   star.closePath()
//   return [triangle, square, diamond, heart, spade, club, star]
// })()

// function parseColor(css: string, fallback: number[]) {
//   const hex = css.trim().match(/^#([0-9a-f]{6})$/i)
//   if (!hex) return fallback
//   const n = parseInt(hex[1], 16)
//   return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
// }

const ease = (cur: number, target: number, reduced: boolean) =>
  reduced ? target : cur + (target - cur) * (target > cur ? EASE_IN : EASE_OUT)

export function DotGrid({ visible }: { visible: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // The grid only animates once it's visible, so it doesn't compete with the intro.
  const visibleRef = useRef(visible)
  const startRef = useRef<() => void>(() => {})

  useEffect(() => {
    visibleRef.current = visible
    if (visible) startRef.current()
  }, [visible])

  useEffect(() => {
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')!
    // Climbing shapes (off):
    // const accent = parseColor(getComputedStyle(document.documentElement).getPropertyValue('--accent'), [255, 0, 0])
    let reduced = prefersReducedMotion() // follows the system setting and the site's Pause animations button

    let w = 0
    let h = 0
    let cols = 0
    let rows = 0
    let ox = 0
    let oy = 0
    let level = new Float32Array(0) // eased proximity to the pointer, 0..1
    // Climbing shapes (off):
    // // Climbing shapes: the dot (c, r) they're on, when they last hopped, and when they reached the top row.
    // type Shape = { born: number; id: number; c: number; r: number; stepAt: number; topAt: number }
    // let shapes: Shape[] = []
    // let nextShape = 0 // when the next random shape appears
    let floatPhase = new Float32Array(0) // per-dot drift: phase and angular speed on each axis
    let floatSpeedX = new Float32Array(0)
    let floatSpeedY = new Float32Array(0)
    let waveStart = -Infinity // when the current wave began
    let nextWave = 0 // when the next wave begins (0 = not scheduled yet)
    let pointer: { x: number; y: number } | null = null
    let raf = 0

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = rect.width
      h = rect.height
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      cols = Math.floor(w / SPACING) + 1
      rows = Math.floor(h / SPACING) + 1
      // Centre the grid so the margins are even.
      ox = (w - (cols - 1) * SPACING) / 2
      oy = (h - (rows - 1) * SPACING) / 2
      const n = cols * rows
      level = new Float32Array(n)
      // shapes = [] // Climbing shapes (off)
      floatPhase = new Float32Array(n)
      floatSpeedX = new Float32Array(n)
      floatSpeedY = new Float32Array(n)
      const tau = Math.PI * 2
      const speed = () => tau / (FLOAT_MS_MIN + Math.random() * (FLOAT_MS_MAX - FLOAT_MS_MIN))
      for (let i = 0; i < n; i++) {
        floatPhase[i] = Math.random() * tau
        floatSpeedX[i] = speed()
        floatSpeedY[i] = speed()
      }
      schedule()
    }

    // Climbing shapes (off):
    // const shapeEdge = () => (w < NARROW ? SHAPE_EDGE_NARROW : SHAPE_EDGE)

    // /** True if (c, r) keeps SHAPE_GAP plain dots between it and every other shape. */
    // const shapeClear = (c: number, r: number, skip?: Shape) =>
    //   shapes.every((o) => o === skip || Math.max(Math.abs(c - o.c), Math.abs(r - o.r)) > SHAPE_GAP)

    // /** Hop one dot up-left or up-right with even odds, avoiding the side edges and other shapes. */
    // const hop = (sh: Shape) => {
    //   const edge = shapeEdge()
    //   const r = sh.r - 1
    //   const first = Math.random() < 0.5 ? -1 : 1
    //   const options = [first, -first].map((dc) => sh.c + dc).filter((c) => c >= edge && c <= cols - 1 - edge)
    //   sh.c = options.find((c) => shapeClear(c, r, sh)) ?? options[0] ?? sh.c
    //   sh.r = r
    // }

    const schedule = () => {
      if (!raf && visibleRef.current) raf = requestAnimationFrame(frame)
    }
    startRef.current = schedule

    const frame = (now: number) => {
      raf = 0
      const dpr = canvas.width / (w || 1)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      const breath = (now / BREATH_MS) * Math.PI * 2
      const animate = !reduced

      // Diagonal wave: front runs along u = (x + y) / (w + h) from just before 0 to just after 1.
      if (animate) {
        if (!nextWave) nextWave = now + 1200 // first wave shortly after the grid appears
        if (now >= nextWave) {
          waveStart = now
          nextWave = now + WAVE_EVERY_MIN + Math.random() * (WAVE_EVERY_MAX - WAVE_EVERY_MIN)
        }
      }
      const waveT = (now - waveStart) / WAVE_MS
      const waveOn = waveT >= 0 && waveT <= 1
      const front = -WAVE_WIDTH * 3 + waveT * (1 + WAVE_WIDTH * 6)
      const diag = w + h || 1

      // Climbing shapes (off):
      // // Every SHAPE_EVERY ms, a random dot in the bottom half becomes a shape that climbs to the top.
      // shapes = shapes.filter((sh) => !sh.topAt || now - sh.topAt < SHAPE_OUT)
      // if (animate && cols * rows) {
      //   if (!nextShape) nextShape = now + SHAPE_EVERY
      //   if (now >= nextShape) {
      //     nextShape = now + SHAPE_EVERY
      //     const edge = shapeEdge()
      //     const top = Math.max(edge, Math.ceil((rows - 1) / 2)) // bottom half only
      //     const spanC = cols - edge * 2
      //     const spanR = rows - edge - top
      //     // Try a handful of random spots; if they're all too close to another shape, skip this beat.
      //     for (let tries = 0; spanC > 0 && spanR > 0 && tries < 40; tries++) {
      //       const c = edge + Math.floor(Math.random() * spanC)
      //       const r = top + Math.floor(Math.random() * spanR)
      //       if (!shapeClear(c, r)) continue
      //       shapes.push({ born: now, id: Math.floor(Math.random() * SHAPES.length), c, r, stepAt: now + SHAPE_IN, topAt: 0 })
      //       break
      //     }
      //   }
      //   for (const sh of shapes) {
      //     while (!sh.topAt && now - sh.stepAt >= SHAPE_STEP) {
      //       sh.stepAt += SHAPE_STEP
      //       hop(sh)
      //       if (sh.r <= 0) sh.topAt = sh.stepAt
      //     }
      //   }
      // }

      let moving = false
      for (let r = 0; r < rows; r++) {
        const gy = oy + r * SPACING
        for (let c = 0; c < cols; c++) {
          const gx = ox + c * SPACING
          const i = r * cols + c

          // Float: each dot drifts gently around its grid point.
          let x = gx
          let y = gy
          let wave = 0
          if (animate) {
            x += FLOAT_AMP * Math.sin(now * floatSpeedX[i] + floatPhase[i])
            y += FLOAT_AMP * Math.cos(now * floatSpeedY[i] + floatPhase[i] * 1.7)
            if (waveOn) {
              const off = ((gx + gy) / diag - front) / WAVE_WIDTH
              if (off > -3 && off < 3) {
                wave = Math.exp(-off * off)
                // Nudge along the direction of travel (down-right).
                x += WAVE_PUSH * wave * 0.7071
                y += WAVE_PUSH * wave * 0.7071
              }
            }
          }

          let tLevel = 0
          let d = REACH
          if (pointer) {
            d = Math.hypot(x - pointer.x, y - pointer.y)
            if (d < REACH) {
              const k = 1 - d / REACH
              tLevel = k * k * (3 - 2 * k) // smoothstep
            }
          }
          level[i] = ease(level[i], tLevel, reduced)
          if (Math.abs(tLevel - level[i]) > 0.003) moving = true
          const lv = level[i]

          // gray -> white with proximity (or the passing wave, whichever is stronger)
          const lift = Math.max(lv, wave * WAVE_LIFT)
          let cr = BASE[0] + (HOT[0] - BASE[0]) * lift
          let cg = BASE[1] + (HOT[1] - BASE[1]) * lift
          let cb = BASE[2] + (HOT[2] - BASE[2]) * lift
          let rad = RADIUS + GROW * lift
          if (lv > 0.01 && !reduced) {
            // Breathing: nearby dots swell and shrink, rippling outward from the pointer.
            rad += BREATH_AMP * lv * Math.sin(breath - (d / REACH) * Math.PI)
            moving = true // keep animating while anything is breathing
          }

          ctx.fillStyle = `rgb(${cr | 0},${cg | 0},${cb | 0})`
          ctx.beginPath()
          ctx.arc(x, y, Math.max(0.3, rad), 0, Math.PI * 2)
          ctx.fill()
        }
      }

      // Climbing shapes (off):
      // // Climbing shapes, drawn over the dot they're on (following that dot's float).
      // for (const sh of shapes) {
      //   const age = now - sh.born
      //   const fadingOut = sh.topAt > 0 && now >= sh.topAt
      //   const p = fadingOut ? 1 - (now - sh.topAt) / SHAPE_OUT : Math.min(1, age / SHAPE_IN)
      //   if (p <= 0.02) continue
      //   const k = p * p * (3 - 2 * p)
      //   const i = sh.r * cols + sh.c
      //   const x = ox + sh.c * SPACING + FLOAT_AMP * Math.sin(now * floatSpeedX[i] + floatPhase[i])
      //   const y = oy + sh.r * SPACING + FLOAT_AMP * Math.cos(now * floatSpeedY[i] + floatPhase[i] * 1.7)
      //   // Grows out of its dot (gray -> orange); at the top it shrinks and fades away.
      //   const cr = BASE[0] + (accent[0] - BASE[0]) * k
      //   const cg = BASE[1] + (accent[1] - BASE[1]) * k
      //   const cb = BASE[2] + (accent[2] - BASE[2]) * k
      //   const size = RADIUS + (SHAPE_SIZE - RADIUS) * k
      //   ctx.globalAlpha = fadingOut ? k : 1
      //   ctx.fillStyle = `rgb(${cr | 0},${cg | 0},${cb | 0})`
      //   ctx.setTransform(dpr * size, 0, 0, dpr * size, dpr * x, dpr * y)
      //   ctx.fill(SHAPES[sh.id])
      // }
      // ctx.globalAlpha = 1
      // ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      if (moving || animate) schedule()
    }

    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      pointer = { x: e.clientX - rect.left, y: e.clientY - rect.top }
      schedule()
    }
    const onLeave = () => {
      pointer = null
      schedule()
    }

    const offMotion = onMotionChange(() => {
      reduced = prefersReducedMotion()
      schedule() // paused: one last frame settles every dot; resumed: the loop starts again
    })
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    window.addEventListener('pointermove', onMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', onLeave)
    window.addEventListener('blur', onLeave)
    return () => {
      cancelAnimationFrame(raf)
      offMotion()
      ro.disconnect()
      window.removeEventListener('pointermove', onMove)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('blur', onLeave)
    }
  }, [])

  return <canvas ref={canvasRef} className={`dot-grid${visible ? ' is-visible' : ''}`} aria-hidden="true" />
}
