// Canvas engine for the ASCII drip hero.
//
// Timeline:
//   1. Black screen for START_DELAY ms.
//   2. Every column drips down at the same speed but from its own start time, so
//      columns are different lengths. Characters don't slide: each new one appears below the
//      previous one, and every visible character keeps scrambling. The whole tail
//      stays lit, with no gaps, until that column's drip reaches the bottom of the screen.
//   3. Then the top of the column falls too, so the whole column slides off the
//      bottom. The only characters left behind are the ones directly over the
//      letters of the name; they slow down until they stop.
//   4. Once every cell over the name has stopped, they fill in solid (a blocky
//      silhouette of the name). The real (HTML) name is shown underneath, and the
//      blocks dissolve to reveal it.
//
// A few characters in each drip are orange. Orange belongs to a position in the
// moving drip (its leading character, or a droplet a fixed distance behind it),
// not to a cell, so orange always falls with the rain and never stays behind.

type Options = {
  canvas: HTMLCanvasElement
  /** The name heading; each child element is one line of text. */
  nameEl: HTMLElement
  instant: boolean
  /** Box is solid: safe to show the name beneath it. */
  onNameShow: () => void
  /** Box has dissolved: show the rest of the hero. */
  onDone: () => void
}

const MONO = '"JetBrains Mono", ui-monospace, monospace'
const SCRAMBLE = '!"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~'
const DENSE = '#@%&$8BWM'
const INK = '#f1eee8'
const ACCENT_FALLBACK = '#ff0000' // overridden by the --accent CSS variable

// The whole intro plays this many times faster than the ms values below (1.2 = 20% faster): the engine runs on
// its own clock, real time × PLAYBACK, so every phase, scramble and fall speeds up together.
const PLAYBACK = 1.2
const START_DELAY = 600
const DRIP_DELAY_MAX = 650 // columns start falling at different times, so they're different lengths
const FALL_MS = 580 // all rain (heads and tails) falls at one speed: this long to cross the screen
const ORANGE_HEAD = 0.22 // chance a column's leading character is orange
const ORANGE_DROP = 0.4 // chance a column carries an orange droplet behind its head
const NAME_COVER = 0.004 // a cell stays if any meaningful part of it overlaps the name
const BRIGHTNESS = 0.8 // every character shares one brightness (no gradient)
const SETTLE_START = 35 // ms between changes when a cell starts settling
const SETTLE_STOP = 230 // once the interval grows past this, the cell stops
const SOLID_MS = 380 // time for the stopped name cells to fill in solid
const HOLD_MS = 220 // solid name sits still before dissolving
const DISSOLVE_MS = 800
const LEVELS = 12 // brightness steps baked into the glyph atlas
const SOLID = 1 << 20
// A cell's picture is packed into one number: glyph code * 64 + (orange ? 32 : 0) + brightness level.
const ORANGE_BIT = 32

// cell states
const UNREACHED = 0
const DRIP = 1
const SETTLE = 2
const LOCKED = 3
const OFF = 4

const CHARS: string[] = Array.from({ length: 128 }, (_, i) => String.fromCharCode(i))
const pick = (s: string) => s.charCodeAt(Math.floor(Math.random() * s.length))
const randomCode = () => pick(SCRAMBLE)

type Phase = 'drip' | 'solid' | 'dissolve' | 'done'

export class AsciiEngine {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private opts: Options

  private w = 0
  private h = 0
  private cols = 0
  private rows = 0
  private cellW = 0
  private cellH = 0
  private fontPx = 0
  private ox = 0
  private nameTotal = 0
  private lockedCount = 0

  private state = new Uint8Array(0)
  private onName = new Uint8Array(0)
  private ch = new Uint8Array(0)
  private alpha = new Float32Array(0)
  private next = new Float64Array(0)
  private interval = new Float32Array(0)
  private mult = new Float32Array(0)
  private colDelay = new Float32Array(0)
  private speed = 0 // rows per ms, shared by every column's head and tail
  private colDrain = new Float64Array(0) // when the drip hit the bottom (0 = not yet)
  private colHead = new Int32Array(0) // current head row of each drip
  private colOrangeA = new Int16Array(0) // distance behind the head of orange characters (-1 = none)
  private colOrangeB = new Int16Array(0)
  private nameAt = new Float32Array(0) // per name cell: 0..1 stagger for solid / dissolve

  private phase: Phase = 'drip'
  private phaseStart = 0
  private nameShown = false
  private startTime = 0
  private raf = 0
  private destroyed = false
  private resizeTimer = 0
  // Pre-rendered glyphs: drawImage from an atlas is much cheaper than fillText per cell.
  private atlas: HTMLCanvasElement | null = null
  private atlasCellW = 0
  private atlasCellH = 0
  private dpr = 1
  private colX = new Float64Array(0) // device-pixel-snapped column edges
  private rowY = new Float64Array(0) // device-pixel-snapped row edges
  private drawn = new Int32Array(0) // what each cell currently shows on the canvas

  constructor(opts: Options) {
    this.opts = opts
    this.canvas = opts.canvas
    this.ctx = opts.canvas.getContext('2d')!
  }

  async start() {
    await Promise.all([document.fonts.load(`400 12px ${MONO}`), document.fonts.ready]).catch(() => {})
    if (this.destroyed) return

    this.layout()
    window.addEventListener('resize', this.onResize)

    if (this.opts.instant) {
      this.finish()
      return
    }
    this.startTime = this.clock(performance.now()) + START_DELAY
    this.raf = requestAnimationFrame(this.frame)
  }

  /** Jump straight to the end. */
  skip() {
    if (this.phase !== 'done' && this.cols) this.finish()
  }

  destroy() {
    this.destroyed = true
    cancelAnimationFrame(this.raf)
    clearTimeout(this.resizeTimer)
    window.removeEventListener('resize', this.onResize)
  }

  // ---------------------------------------------------------------- layout

  private onResize = () => {
    clearTimeout(this.resizeTimer)
    this.resizeTimer = window.setTimeout(() => {
      const rect = this.canvas.getBoundingClientRect()
      if (Math.round(rect.width) === this.w && Math.round(rect.height) === this.h) return
      // Re-running the intro on every resize would be annoying; just finish.
      this.layout()
      this.finish()
    }, 120)
  }

  private layout() {
    const rect = this.canvas.getBoundingClientRect()
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    this.w = Math.round(rect.width)
    this.h = Math.round(rect.height)
    this.canvas.width = Math.round(this.w * dpr)
    this.canvas.height = Math.round(this.h * dpr)
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    this.fontPx = Math.max(14, Math.min(24, this.w / 58))
    this.ctx.font = `400 ${this.fontPx}px ${MONO}`
    this.cellW = this.ctx.measureText('M').width
    this.cellH = Math.round(this.fontPx * 1.2)
    this.cols = Math.floor(this.w / this.cellW)
    this.rows = Math.ceil(this.h / this.cellH)
    this.ox = (this.w - this.cols * this.cellW) / 2
    this.dpr = dpr
    this.buildAtlas()

    const { cols, rows } = this
    const n = cols * rows
    this.state = new Uint8Array(n)
    this.onName = new Uint8Array(n)
    this.ch = new Uint8Array(n)
    this.alpha = new Float32Array(n)
    this.next = new Float64Array(n)
    this.interval = new Float32Array(n)
    this.mult = new Float32Array(n)
    this.nameAt = new Float32Array(n)

    this.colDelay = new Float32Array(cols)
    this.speed = rows / FALL_MS
    this.colDrain = new Float64Array(cols)
    this.colHead = new Int32Array(cols).fill(-1)
    this.colOrangeA = new Int16Array(cols)
    this.colOrangeB = new Int16Array(cols)
    for (let c = 0; c < cols; c++) {
      this.colOrangeA[c] = Math.random() < ORANGE_HEAD ? 0 : -1
      this.colOrangeB[c] = Math.random() < ORANGE_DROP ? 3 + Math.floor(Math.random() * 16) : -1
      // Squaring biases toward early starts so the screen fills quickly, with a few late drips.
      this.colDelay[c] = Math.random() ** 2 * DRIP_DELAY_MAX
    }

    this.buildNameMask()
  }

  /**
   * Mark the cells that sit directly over the letters of the name. The heading is
   * redrawn on an offscreen canvas with the same font and position as the DOM text,
   * then each cell's overlap with the letters is measured.
   */
  private buildNameMask() {
    const { cols, rows, cellH, w, h } = this
    const mask = document.createElement('canvas')
    mask.width = w
    mask.height = h
    const m = mask.getContext('2d', { willReadFrequently: true })!
    const origin = this.canvas.getBoundingClientRect()
    const lines = this.opts.nameEl.children.length ? [...this.opts.nameEl.children] : [this.opts.nameEl]
    for (const line of lines) {
      const cs = getComputedStyle(line)
      const box = line.getBoundingClientRect()
      const text = cs.textTransform === 'uppercase' ? line.textContent!.toUpperCase() : line.textContent!
      m.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
      m.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing
      m.fillStyle = '#fff'
      m.textBaseline = 'alphabetic'
      // CSS centres the font's ascent+descent inside the line box (half-leading).
      const fm = m.measureText(text)
      const lineH = parseFloat(cs.lineHeight) || box.height
      const baseline = box.top - origin.top + (lineH - (fm.fontBoundingBoxAscent + fm.fontBoundingBoxDescent)) / 2 + fm.fontBoundingBoxAscent
      m.fillText(text, box.left - origin.left, baseline)
    }
    const img = m.getImageData(0, 0, w, h).data

    this.nameTotal = 0
    this.lockedCount = 0
    let c0 = cols
    let c1 = 0
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x0 = Math.max(0, Math.floor(this.colX[c]))
        const x1 = Math.min(w, Math.ceil(this.colX[c + 1]))
        const y0 = r * cellH
        const y1 = Math.min(h, y0 + cellH)
        let sum = 0
        let cnt = 0
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            sum += img[(y * w + x) * 4 + 3]
            cnt++
          }
        }
        if (cnt && sum / cnt / 255 >= NAME_COVER) {
          this.onName[r * cols + c] = 1
          this.nameTotal++
          c0 = Math.min(c0, c)
          c1 = Math.max(c1, c)
        }
      }
    }
    // Solid fill and dissolve sweep roughly left to right, with plenty of noise.
    const span = Math.max(1, c1 - c0)
    for (let i = 0; i < cols * rows; i++) {
      if (this.onName[i]) this.nameAt[i] = 0.55 * ((i % cols) - c0) / span + 0.45 * Math.random()
    }
  }

  /** Pre-render every glyph at every brightness level, snapped to device pixels. */
  private buildAtlas() {
    const { dpr, cellW, cellH, cols } = this
    this.colX = new Float64Array(cols + 1)
    for (let c = 0; c <= cols; c++) this.colX[c] = Math.round((this.ox + c * cellW) * dpr) / dpr
    // Rows too: with a fractional devicePixelRatio (125%, 150%, …) an unsnapped edge falls inside a device pixel,
    // and clearing one cell then only half-clears that pixel, leaving a faint line along the row.
    this.rowY = new Float64Array(this.rows + 1)
    for (let r = 0; r <= this.rows; r++) this.rowY[r] = Math.round(r * cellH * dpr) / dpr
    this.drawn = new Int32Array(cols * this.rows)

    const aw = Math.ceil(cellW * dpr) + 1
    const ah = Math.round(cellH * dpr)
    const atlas = document.createElement('canvas')
    atlas.width = aw * 128
    atlas.height = ah * LEVELS * 2
    const a = atlas.getContext('2d')!
    a.scale(dpr, dpr)
    a.font = `400 ${this.fontPx}px ${MONO}`
    a.textBaseline = 'middle'
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || ACCENT_FALLBACK
    // Rows 0..LEVELS-1 are ink, the next LEVELS rows are orange.
    for (let band = 0; band < 2; band++) {
      a.fillStyle = band ? accent : INK
      for (let level = 1; level <= LEVELS; level++) {
        a.globalAlpha = level / LEVELS
        const row = band * LEVELS + level - 1
        for (let code = 33; code < 127; code++) {
          a.fillText(CHARS[code], (code * aw) / dpr, (row * ah) / dpr + cellH / 2)
        }
      }
    }
    this.atlas = atlas
    this.atlasCellW = aw
    this.atlasCellH = ah
  }

  // ---------------------------------------------------------------- animation

  /** The intro's own time: real time sped up by PLAYBACK. Every time the engine stores or compares is on this clock. */
  private clock(now: number) {
    return now * PLAYBACK
  }

  private frame = (now: number) => {
    if (this.destroyed) return
    this.raf = requestAnimationFrame(this.frame)
    const t = this.clock(now)

    const elapsed = t - this.startTime
    if (elapsed < 0) return

    const active = this.step(t, elapsed)

    if (this.phase === 'drip' && this.lockedCount >= this.nameTotal) this.enter('solid', t)
    if (this.phase === 'solid') {
      const p = t - this.phaseStart
      if (p >= SOLID_MS && !this.nameShown) {
        this.nameShown = true
        this.opts.onNameShow()
      }
      if (p >= SOLID_MS + HOLD_MS) this.enter('dissolve', t)
    }
    if (this.phase === 'dissolve' && t - this.phaseStart >= DISSOLVE_MS + 100) {
      this.phase = 'done'
      this.opts.onDone()
    }

    this.draw(t)
    if (this.phase === 'done' && active === 0) {
      cancelAnimationFrame(this.raf)
      // Nothing is left to show: wipe the canvas in one go, so no edge pixel of any cell can stay behind.
      this.ctx.clearRect(0, 0, this.w, this.h)
      this.drawn.fill(0)
    }
  }

  private enter(phase: Phase, t: number) {
    this.phase = phase
    this.phaseStart = t
  }

  /** Advance every cell. Returns how many cells are still animating. */
  private step(t: number, elapsed: number) {
    const { cols, rows, state, onName, ch, alpha, next, interval, mult } = this
    let active = 0

    for (let c = 0; c < cols; c++) {
      const head = Math.floor((elapsed - this.colDelay[c]) * this.speed)
      this.colHead[c] = head
      if (head >= rows && !this.colDrain[c]) this.colDrain[c] = t
      const drain = this.colDrain[c]
      // Once the head is off the bottom, the column's top end falls too: rows above `tail` are cleared.
      const tail = drain ? Math.floor((t - drain) * this.speed) : 0
      if (tail < rows) active++

      for (let r = 0; r < rows; r++) {
        const i = r * cols + c
        let st = state[i]

        if (st === UNREACHED) {
          if (r > head) break // everything below is unreached too
          st = state[i] = DRIP
          ch[i] = randomCode()
          next[i] = t + 25 + Math.random() * 60
        }

        if (st === DRIP) {
          if (r < tail) {
            if (onName[i]) {
              st = state[i] = SETTLE
              interval[i] = SETTLE_START * (0.7 + Math.random() * 0.6)
              mult[i] = 1.22 + Math.random() * 0.16
              next[i] = t + interval[i]
            } else {
              state[i] = OFF
              alpha[i] = 0
              continue
            }
          } else {
            if (t >= next[i]) {
              ch[i] = randomCode()
              next[i] = t + 30 + Math.random() * 70
            }
            alpha[i] = BRIGHTNESS
            continue
          }
        }

        if (st === SETTLE) {
          active++
          alpha[i] = BRIGHTNESS
          if (t >= next[i]) {
            if (interval[i] > SETTLE_STOP) {
              state[i] = LOCKED
              ch[i] = pick(DENSE)
              this.lockedCount++
            } else {
              ch[i] = randomCode()
              interval[i] *= mult[i]
              next[i] = t + interval[i]
            }
          }
        }
      }
    }
    return active
  }

  private finish() {
    cancelAnimationFrame(this.raf)
    this.state.fill(OFF)
    this.alpha.fill(0)
    this.phase = 'done'
    this.ctx.clearRect(0, 0, this.w, this.h)
    this.drawn.fill(0)
    if (!this.nameShown) {
      this.nameShown = true
      this.opts.onNameShow()
    }
    this.opts.onDone()
  }

  // ---------------------------------------------------------------- drawing

  /** Which picture a cell should show right now: 0 = empty, SOLID, or a packed glyph (see ORANGE_BIT). */
  private cellKey(i: number, p: number) {
    const st = this.state[i]
    if (st === UNREACHED || st === OFF) return 0
    if (this.onName[i] && st === LOCKED && this.phase !== 'drip') {
      if (this.phase === 'done') return 0
      if (this.phase === 'dissolve') {
        const gone = p - this.nameAt[i] * DISSOLVE_MS
        if (gone >= 90) return 0
        // Brief flicker back to a character as the cell disappears.
        if (gone >= 0) return randomCode() * 64 + LEVELS - 2
        return SOLID
      }
      // Solid phase: cells fill in, in a random-ish order.
      if (p >= this.nameAt[i] * SOLID_MS) return SOLID
    }
    if (st === DRIP) {
      // Orange rides with the drip: it's tied to a distance behind the moving head.
      const c = i % this.cols
      const d = this.colHead[c] - (i - c) / this.cols
      if (d === this.colOrangeA[c] || d === this.colOrangeB[c]) return this.ch[i] * 64 + ORANGE_BIT + LEVELS
    }
    const level = Math.round(this.alpha[i] * LEVELS)
    return level > 0 ? this.ch[i] * 64 + Math.min(level, LEVELS) : 0
  }

  /** Repaint only the cells whose picture changed since the last frame. */
  private draw(t: number) {
    const { ctx, cols, rows, drawn, colX, rowY, atlas, atlasCellW, atlasCellH, dpr } = this
    const p = t - this.phaseStart
    ctx.fillStyle = INK
    for (let r = 0; r < rows; r++) {
      const y = rowY[r]
      const h = rowY[r + 1] - y
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c
        const key = this.cellKey(i, p)
        if (key === drawn[i]) continue
        drawn[i] = key
        const x = colX[c]
        const w = colX[c + 1] - x
        ctx.clearRect(x, y, w, h)
        if (key === SOLID) ctx.fillRect(x, y, w, h)
        else if (key) {
          const code = key >> 6
          const row = (key & ORANGE_BIT ? LEVELS : 0) + (key & 31) - 1
          ctx.drawImage(atlas!, code * atlasCellW, row * atlasCellH, w * dpr, atlasCellH, x, y, w, h)
        }
      }
    }
  }
}
