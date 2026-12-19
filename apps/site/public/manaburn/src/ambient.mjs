// Ambient phosphor dot field: a quiet grid of ink dots on one 2D canvas behind
// an app or game. Dots now and then catch a little light and fade like
// phosphor; the pointer lights the dots it passes and nudges them aside on a
// spring, and a press sends one soft ring outward. Reduced motion paints one
// still frame and never animates. Off screen or in a hidden tab it rests.
//
// Colours come from CSS, so themes and registers repaint it: the canvas's
// `color` is the resting ink and its `outline-color` is the glow (see
// `.mb-ambient` in primitives.css; override with --mb-ambient-ink and
// --mb-ambient-glow).

export const AMBIENT_DEFAULTS = Object.freeze({
  pitch: 22, // px between dots
  size: 1.1, // resting dot radius in px
  rest: .16, // resting dot opacity
  glow: .7, // extra opacity at full light
  reach: 130, // px around the pointer that feel it
  push: 7, // px a dot leans away from the pointer at most
  twinkle: .35, // how often idle dots catch light (0 stops it)
  decay: 1.6, // how fast light fades, per second
  seed: 7,
})

const random = seed => { let s = (seed >>> 0) || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) }

/** Lay out a deterministic, slightly jittered offset grid covering width × height. */
export function createDotField({ width, height, pitch = AMBIENT_DEFAULTS.pitch, seed = AMBIENT_DEFAULTS.seed } = {}) {
  const rand = random(seed)
  const cols = Math.max(1, Math.ceil(width / pitch) + 1), rows = Math.max(1, Math.ceil(height / pitch) + 1)
  const count = cols * rows
  const field = { width, height, pitch, count, rand, ripples: [],
    hx: new Float32Array(count), hy: new Float32Array(count), ox: new Float32Array(count), oy: new Float32Array(count),
    vx: new Float32Array(count), vy: new Float32Array(count), light: new Float32Array(count) }
  for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) {
    field.hx[i] = (c + (r % 2) * .5) * pitch + (rand() - .5) * pitch * .36
    field.hy[i] = r * pitch + (rand() - .5) * pitch * .36
  }
  return field
}

/** Start a soft ring of light at x, y (field px). */
export function pokeDotField(field, x, y) {
  field.ripples.push({ x, y, r: 0, life: 1 })
  if (field.ripples.length > 4) field.ripples.shift()
}

/**
 * Advance the field by dt seconds. pointer is { x, y } in field px or null.
 * Returns how much is still moving or lit, so a caller can tell it has settled.
 */
export function stepDotField(field, dt, pointer = null, options = {}) {
  const { reach, push, twinkle, decay } = { ...AMBIENT_DEFAULTS, ...options }
  const h = Math.min(Math.max(dt, 0), .05)
  const { hx, hy, ox, oy, vx, vy, light, count, rand, pitch } = field
  const k = 90, c = 2 * Math.sqrt(k) * .92
  const fade = Math.exp(-h * decay)
  // Idle shimmer: a few dots per second catch light at random.
  for (let n = twinkle * count * h / 30; n > 0; n--) {
    if (n < 1 && rand() > n) break
    const i = Math.floor(rand() * count)
    light[i] = Math.max(light[i], .45 + .4 * rand())
  }
  for (const ring of field.ripples) {
    ring.r += 300 * h
    ring.life *= Math.exp(-h * 1.4)
  }
  field.ripples = field.ripples.filter(ring => ring.life > .04 && ring.r < Math.hypot(field.width, field.height))
  let energy = 0
  for (let i = 0; i < count; i++) {
    const x = hx[i] + ox[i], y = hy[i] + oy[i]
    let tx = 0, ty = 0
    if (pointer) {
      const dx = x - pointer.x, dy = y - pointer.y, d = Math.hypot(dx, dy)
      if (d < reach && d > .01) {
        const near = 1 - d / reach, f = near * near
        tx = dx / d * push * f
        ty = dy / d * push * f
        if (near * .85 > light[i]) light[i] = near * .85
      }
    }
    for (const ring of field.ripples) {
      const off = Math.abs(Math.hypot(hx[i] - ring.x, hy[i] - ring.y) - ring.r)
      if (off < pitch && ring.life * (1 - off / pitch) > light[i]) light[i] = ring.life * (1 - off / pitch)
    }
    vx[i] += (-k * (ox[i] - tx) - c * vx[i]) * h
    vy[i] += (-k * (oy[i] - ty) - c * vy[i]) * h
    ox[i] += vx[i] * h
    oy[i] += vy[i] * h
    light[i] *= fade
    energy += Math.abs(vx[i]) + Math.abs(vy[i]) + light[i]
  }
  return energy
}

const BANDS = [.05, .3, .55, .8, 1.01]
/** Paint the field. Resting dots share one path; lit dots are drawn in four bands. */
export function drawDotField(ctx, field, { size, rest, glow, ink, accent, scale = 1 }) {
  const { hx, hy, ox, oy, light, count } = field
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  ctx.clearRect(0, 0, field.width, field.height)
  for (let band = -1; band < BANDS.length - 1; band++) {
    const lo = band < 0 ? -1 : BANDS[band], hi = band < 0 ? BANDS[0] : BANDS[band + 1]
    const mid = band < 0 ? 0 : (lo + hi) / 2
    const radius = size * (1 + .8 * mid)
    ctx.beginPath()
    let any = false
    for (let i = 0; i < count; i++) {
      if (light[i] < lo || light[i] >= hi) continue
      const x = hx[i] + ox[i], y = hy[i] + oy[i]
      ctx.moveTo(x + radius, y)
      ctx.arc(x, y, radius, 0, Math.PI * 2)
      any = true
    }
    if (!any) continue
    ctx.fillStyle = band < 0 ? ink : accent
    ctx.globalAlpha = Math.min(1, rest + glow * mid)
    ctx.fill()
    // The brightest bands bloom a little, like phosphor.
    if (mid > .5) {
      ctx.globalAlpha = .12 * mid
      ctx.beginPath()
      for (let i = 0; i < count; i++) {
        if (light[i] < lo || light[i] >= hi) continue
        const x = hx[i] + ox[i], y = hy[i] + oy[i]
        ctx.moveTo(x + radius * 3, y)
        ctx.arc(x, y, radius * 3, 0, Math.PI * 2)
      }
      ctx.fill()
    }
  }
  ctx.globalAlpha = 1
}

/**
 * Run the field on a canvas (normally `<canvas class="mb-ambient" aria-hidden="true">`
 * as the first child of a positioned container). The pointer is read from the
 * window, so the canvas never blocks clicks. Returns { poke, set, destroy }.
 */
export function mountAmbient(canvas, options = {}) {
  let opts = { ...AMBIENT_DEFAULTS, ...options }
  const ctx = canvas.getContext('2d')
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const scheme = matchMedia('(prefers-color-scheme: dark)')
  const controller = new AbortController()
  const { signal } = controller
  let field, box, scale = 1, colors, raf = 0, last = 0, pointer = null, visible = true

  const read = () => {
    const style = getComputedStyle(canvas)
    colors = { ink: style.color, accent: style.outlineColor }
  }
  const paint = () => field && drawDotField(ctx, field, { ...opts, ...colors, scale })
  const live = () => visible && !document.hidden && !motion.matches
  function still() {
    // One quiet frame: a deterministic sprinkle of lit dots and nothing moving.
    if (!field) return
    const rand = random(opts.seed + 1)
    field.light.fill(0)
    for (let i = 0; i < field.count; i++) if (rand() < opts.twinkle * .04) field.light[i] = .35 + .3 * rand()
    paint()
  }
  function resize() {
    box = canvas.getBoundingClientRect()
    const width = Math.max(1, Math.round(box.width)), height = Math.max(1, Math.round(box.height))
    scale = Math.min(globalThis.devicePixelRatio || 1, 2)
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    field = createDotField({ width, height, pitch: opts.pitch, seed: opts.seed })
    read()
    if (live()) paint()
    else still()
  }
  function tick(now) {
    raf = 0
    if (!live()) return
    const dt = last ? (now - last) / 1000 : 1 / 60
    last = now
    stepDotField(field, dt, pointer, opts)
    paint()
    raf = requestAnimationFrame(tick)
  }
  function wake() {
    if (raf) cancelAnimationFrame(raf)
    raf = 0
    last = 0
    if (live()) raf = requestAnimationFrame(tick)
    else still()
  }
  const local = event => {
    box = canvas.getBoundingClientRect()
    const x = event.clientX - box.left, y = event.clientY - box.top
    const margin = opts.reach
    return x < -margin || y < -margin || x > box.width + margin || y > box.height + margin ? null : { x, y }
  }
  addEventListener('pointermove', event => { pointer = local(event) }, { signal, passive: true })
  addEventListener('pointerdown', event => {
    const at = local(event)
    if (at && field && live()) pokeDotField(field, at.x, at.y)
  }, { signal, passive: true })
  document.documentElement.addEventListener('pointerleave', () => { pointer = null }, { signal })
  document.addEventListener('visibilitychange', wake, { signal })
  motion.addEventListener('change', wake, { signal })
  scheme.addEventListener('change', () => { read(); live() ? paint() : still() }, { signal })
  const resizer = new ResizeObserver(resize)
  resizer.observe(canvas)
  const seen = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake() })
  seen.observe(canvas)
  // Theme and register switches repaint the ink without a reload.
  const themer = new MutationObserver(() => { read(); if (!live()) still() })
  themer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-register', 'data-mb-theme', 'class'] })
  resize()
  wake()
  return {
    poke(x, y) { if (field && live()) pokeDotField(field, x, y) },
    set(next = {}) {
      const regrid = 'pitch' in next || 'seed' in next
      opts = { ...opts, ...next }
      if (regrid) resize()
      else if (!live()) still()
    },
    destroy() {
      controller.abort()
      resizer.disconnect()
      seen.disconnect()
      themer.disconnect()
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
    },
  }
}
