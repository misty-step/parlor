/** Tone is ink coverage in [0,1]. Positions and displacements use unit coordinates. */
export const processes = Object.freeze(['am', 'fm', 'bayer', 'atkinson', 'particles'])
const clamp = value => Math.max(0, Math.min(1, value))
const still = () => [0, 0]

function randomSequence(seed) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
}

/** Bridson sampling in screen units. Each point has a stable activation threshold. */
export function stipple(width, height, distance, seed = 1) {
  if (!(distance > 0 && width > 0 && height > 0)) throw new RangeError('Positive stipple dimensions required')
  const random = randomSequence(seed)
  const cell = distance / Math.SQRT2
  const cols = Math.ceil(width / cell)
  const grid = new Array(cols * Math.ceil(height / cell))
  const points = [], active = []
  function insert(x, y) {
    if (x < 0 || x >= width || y < 0 || y >= height) return false
    const i = Math.floor(x / cell), j = Math.floor(y / cell)
    for (let row = Math.max(0, j - 2); row <= j + 2; row++) {
      for (let col = Math.max(0, i - 2); col <= Math.min(cols - 1, i + 2); col++) {
        const p = grid[row * cols + col]
        if (p && (p.x - x) ** 2 + (p.y - y) ** 2 < distance ** 2) return false
      }
    }
    const point = { x, y, threshold: random() }
    grid[j * cols + i] = point
    active.push(point)
    points.push(point)
    return true
  }
  insert(random() * width, random() * height)
  while (active.length) {
    const index = Math.floor(random() * active.length)
    const p = active[index]
    let placed = false
    for (let k = 0; k < 24 && !placed; k++) {
      const a = random() * Math.PI * 2, r = distance * Math.sqrt(1 + 3 * random())
      placed = insert(p.x + r * Math.cos(a), p.y + r * Math.sin(a))
    }
    if (!placed) {
      active[index] = active.at(-1)
      active.pop()
    }
  }
  return points
}

const bayer = [0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5]
const neighbors = [[1,0],[2,0],[-1,1],[0,1],[1,1],[0,2]]

/** Binary screen. Atkinson distributes six eighths of the signed error. */
export function dither(tones, width, method = 'bayer') {
  if (!Number.isInteger(width) || width < 1 || tones.length % width) throw new RangeError('Incomplete scanline')
  if (!['bayer', 'atkinson'].includes(method)) throw new RangeError('Unknown dither')
  const out = new Uint8Array(tones.length)
  const work = method === 'atkinson' && Float32Array.from(tones)
  for (let i = 0; i < out.length; i++) {
    const x = i % width, y = Math.floor(i / width)
    if (!work) out[i] = tones[i] >= (bayer[(y % 4) * 4 + x % 4] + .5) / 16
    else {
      out[i] = work[i] >= .5
      const error = (work[i] - out[i]) / 8
      for (const [dx, dy] of neighbors) {
        const next = i + dy * width + dx
        if (x + dx >= 0 && x + dx < width && next < work.length) work[next] += error
      }
    }
  }
  return out
}

/** Damped wave equation on a fixed grid, plus analytic curl and a local lens. */
export function createForces({ ripple = 1, curl = 0, lens = 0, reach = .22 } = {}) {
  const n = 64
  let previous = new Float32Array(n * n), current = previous.slice()
  let time = 0, remainder = 0, pointer = null
  function poke(x, y) {
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
      const r2 = (i - x * (n-1)) ** 2 + (j - y * (n-1)) ** 2
      current[j*n+i] += Math.exp(-r2 / 6)
    }
  }
  function step(dt) {
    time += dt
    remainder += dt
    while (remainder >= 1/120) {
      remainder -= 1/120
      for (let y = 1; y < n-1; y++) for (let i = y*n+1; i < (y+1)*n-1; i++) {
        const laplace = current[i-1] + current[i+1] + current[i-n] + current[i+n] - 4*current[i]
        previous[i] = current[i] + .976 * (current[i] - previous[i]) + .24 * laplace
      }
      ;[current, previous] = [previous, current]
    }
  }
  function sample(x, y) {
    // Perpendicular gradient of sin(u) sin(v).
    const u = x * 9 + time, v = y * 9 - time * .7
    let dx = curl * .032 * Math.sin(u) * Math.cos(v)
    let dy = -curl * .032 * Math.cos(u) * Math.sin(v)
    if (pointer) {
      const a = x - pointer[0], b = y - pointer[1]
      const weight = lens * Math.max(0, 1 - Math.hypot(a, b) / reach) ** 2
      dx += a * weight
      dy += b * weight
    }
    const i = 1 + Math.round(clamp(x) * (n-3)) + n * (1 + Math.round(clamp(y) * (n-3)))
    return [dx + ripple * .045 * (current[i+1] - current[i-1]),
      dy + ripple * .045 * (current[i+n] - current[i-n])]
  }
  return { sample, step, poke, point(x, y) { pointer = x == null ? null : [x, y] } }
}

/** Retarget particles in place. Preserve momentum across interruptions. */
export function createParticles(targets) {
  const points = targets.map(([x,y]) => ({ x, y, vx: 0, vy: 0, age: 0 }))
  function retarget(next, snap = false) {
    if (next.length !== points.length) throw new RangeError('Keep particle count stable')
    targets = next
    if (snap) points.forEach((p,i) => Object.assign(p, { x: next[i][0], y: next[i][1], vx: 0, vy: 0 }))
  }
  function step(dt, force = still) {
    const steps = Math.ceil(dt * 120), h = dt / steps
    for (let j = 0; j < steps; j++) points.forEach((p, i) => {
      const [dx,dy] = force(p.x, p.y)
      p.vx += ((targets[i][0] - p.x + dx) * 72 - p.vx * 13) * h
      p.vy += ((targets[i][1] - p.y + dy) * 72 - p.vy * 13) * h
      p.x += p.vx * h
      p.y += p.vy * h
      p.age += h
    })
  }
  return { points, retarget, step }
}

// Systematic resampling keeps particle count and reading order stable between images.
function destinations(tone, count, seed) {
  const random = randomSequence(seed)
  const mass = new Float64Array(count * 5)
  let total = 0
  for (let i = 0; i < mass.length; i++) {
    mass[i] = total += clamp(tone(random(), i / mass.length))
  }
  const replay = randomSequence(seed)
  const targets = []
  for (let i = 0; i < mass.length; i++) {
    const x = replay()
    while (targets.length < count && mass[i] > (targets.length + .5) * total / count) {
      targets.push([x, i / mass.length])
    }
  }
  return targets
}

/** A canvas-independent plate. Emit circles or square cells in CSS pixels. */
export function createPlate({ width, height, tone, process = 'am', pitch = 5, seed = 1 }) {
  if (!processes.includes(process)) throw new RangeError('Unknown print process')
  if (![width, height, pitch].every(v => Number.isFinite(v) && v > 0)) throw new RangeError('Invalid plate dimensions')
  const cols = Math.ceil(width / pitch), rows = Math.ceil(height / pitch)
  const dots = process === 'fm' && stipple(width, height, pitch * .65, seed)
  const count = Math.ceil(cols * rows * .64)
  const particles = process === 'particles' && createParticles(destinations(tone, count, seed))
  function retarget(next, snap = false) {
    tone = next
    if (!particles) return
    const targets = destinations(tone, count, seed)
    if (particles.points.length === targets.length) particles.retarget(targets, snap)
    else Object.assign(particles, createParticles(targets))
  }
  function draw(mark, dt = 0, force = still) {
    if (particles) {
      particles.step(dt, force)
      for (const p of particles.points) mark(p.x * width, p.y * height, pitch * .38)
      return
    }
    const sample = (x,y) => {
      const u = x / width, v = y / height
      const [dx,dy] = force(u,v)
      return clamp(tone(clamp(u-dx), clamp(v-dy)))
    }
    if (dots) {
      for (const p of dots) if (sample(p.x,p.y) > p.threshold) mark(p.x,p.y,pitch * .34)
      return
    }
    const values = process !== 'am' && new Float32Array(cols * rows)
    for (let i = 0; i < cols * rows; i++) {
      const x = (i % cols + .5) * pitch, y = (Math.floor(i / cols) + .5) * pitch
      const t = sample(x,y)
      if (values) values[i] = t
      else if (t) mark(x,y,Math.sqrt(t) * pitch * .56)
    }
    if (values) dither(values, cols, process).forEach((on, i) => {
      if (on) mark(i % cols * pitch, Math.floor(i / cols) * pitch, pitch, true)
    })
  }
  return { draw, retarget }
}
