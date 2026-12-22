import { createForces, createPlate } from './surfaces.mjs'

/** The host sets the CSS size and color. No image requests or theme controller required. */
export function mountPrint(canvas, { tone, process = 'am', pitch = 5, seed = 1, forces = {}, paused = false }) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const media = matchMedia('(prefers-reduced-motion: reduce)')
  const events = new AbortController()
  const { signal } = events
  let field = createForces(forces), plate, frame, last, width, height, visible = true
  const moving = () => !media.matches && !paused && visible && !document.hidden
  // Rasterize a whole plate in one upload. Thousands of overlapping arcs can
  // otherwise turn into a single expensive path or thousands of GPU commands.
  let image, scale, ink, color
  function mark(x, y, r, square) {
    x *= scale
    y *= scale
    r *= scale
    const { data, width: w, height: h } = image
    const left = Math.max(0, square ? Math.round(x) : Math.floor(x-r))
    const top = Math.max(0, square ? Math.round(y) : Math.floor(y-r))
    const right = Math.min(w, square ? Math.round(x+r) : Math.ceil(x+r))
    const bottom = Math.min(h, square ? Math.round(y+r) : Math.ceil(y+r))
    for (let j = top; j < bottom; j++) for (let i = left; i < right; i++) {
      const coverage = square ? 1 : Math.min(1, r+.5-Math.sqrt((i+.5-x)**2 + (j+.5-y)**2))
      const k = (j*w+i)*4
      if (coverage <= 0 || data[k+3] >= coverage*ink[3]) continue
      data[k] = ink[0]
      data[k+1] = ink[1]
      data[k+2] = ink[2]
      data[k+3] = coverage*ink[3]
    }
  }
  function paint(now) {
    const dt = last && now ? Math.min(.05, (now-last)/1000) : 0
    last = now
    if (!plate) return
    if (dt) field.step(dt)
    const next = getComputedStyle(canvas).color
    if (color !== next) {
      color = next
      ctx.clearRect(0,0,1,1)
      ctx.fillStyle = color
      ctx.fillRect(0,0,1,1)
      ink = ctx.getImageData(0,0,1,1).data
    }
    image.data.fill(0)
    plate.draw(mark, dt, media.matches ? undefined : field.sample)
    ctx.putImageData(image,0,0)
    if (moving()) frame = requestAnimationFrame(paint)
  }
  function refresh() {
    cancelAnimationFrame(frame)
    paint()
  }
  function resize() {
    width = canvas.clientWidth
    height = canvas.clientHeight
    scale = Math.min(2, devicePixelRatio)
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    image = width && height ? ctx.createImageData(canvas.width, canvas.height) : null
    plate = width && height ? createPlate({ width, height, tone, process, pitch, seed }) : null
    refresh()
  }
  function pointer(event) {
    if (!moving()) return
    const box = canvas.getBoundingClientRect()
    const x = (event.clientX-box.left) / box.width, y = (event.clientY-box.top) / box.height
    field.point(x,y)
    if (event.type === 'pointerdown') field.poke(x,y)
  }
  canvas.addEventListener('pointermove', pointer, { signal })
  canvas.addEventListener('pointerdown', pointer, { signal })
  canvas.addEventListener('pointerleave', () => field.point(null), { signal })
  document.addEventListener('visibilitychange', refresh, { signal })
  media.addEventListener('change', () => {
    field = createForces(forces)
    plate?.retarget(tone, true)
    refresh()
  }, { signal })
  const theme = new MutationObserver(refresh)
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mb-theme'] })
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', refresh, { signal })
  const size = new ResizeObserver(resize)
  size.observe(canvas)
  const view = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; refresh() })
  view.observe(canvas)
  resize()
  return {
    refresh,
    setProcess(next, spacing = pitch) { process = next; pitch = spacing; resize() },
    setTone(next) { tone = next; plate?.retarget(next, !moving()); refresh() },
    setForces(next) { forces = next; field = createForces(next); refresh() },
    poke(x = .5, y = .5) { if (moving()) field.poke(x,y) },
    pause(value = true) { paused = value; refresh() },
    destroy() {
      events.abort()
      theme.disconnect()
      size.disconnect()
      view.disconnect()
      cancelAnimationFrame(frame)
      plate = null
    },
  }
}
