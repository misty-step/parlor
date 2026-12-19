// Small, joyful answers to a touch for apps and games: a pop for a win, a
// shake for a miss, a staggered arrival for a new hand of cards and a burst
// of phosphor sparks for a moment worth celebrating. Each is one Web
// Animations call (strict-CSP safe, no style attributes), each interrupts
// the previous one on the same element instead of stacking, and reduced
// motion keeps only what carries meaning (arrivals fade; pops, shakes and
// sparks are skipped, so pair them with text). Press squash is CSS:
// add `.mb-squish` to any button.

const quiet = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const playing = new WeakMap()
function play(node, keyframes, timing) {
  playing.get(node)?.cancel()
  const animation = node.animate(keyframes, timing)
  playing.set(node, animation)
  animation.finished?.then(() => { if (playing.get(node) === animation) playing.delete(node) }, () => {})
  return animation
}

/** A springy swell and settle: a point scored, a card chosen, a toggle that landed. */
export function pop(node, { scale = 1.14, duration = 460 } = {}) {
  if (quiet()) return null
  return play(node, [
    { scale: '1' },
    { scale: '.94', offset: .12 },
    { scale: String(scale), offset: .38 },
    { scale: String(1 - (scale - 1) * .18), offset: .66 },
    { scale: '1' },
  ], { duration, easing: 'ease-out' })
}

/** A short, damped side-to-side no: a wrong answer, a locked door. */
export function shake(node, { distance = 7, duration = 420 } = {}) {
  if (quiet()) return null
  const d = distance
  return play(node, [0, -d, d * .8, -d * .55, d * .3, -d * .12, 0].map(x => ({ translate: x + 'px 0' })),
    { duration, easing: 'ease-out' })
}

/** Bring a group in one after another, rising a little. Reduced motion fades them together. */
export function stagger(nodes, { gap = 45, distance = 12, duration = 420 } = {}) {
  const still = quiet()
  return [...nodes].map((node, i) => play(node, still
    ? [{ opacity: 0 }, { opacity: 1 }]
    : [{ opacity: 0, translate: `0 ${distance}px` }, { opacity: 1, translate: '0 0' }], {
    duration: still ? 160 : duration,
    delay: still ? 0 : i * gap,
    easing: 'linear(0, .45 12%, .86 26%, 1.04 42%, 1.02 60%, 1)',
    fill: 'backwards',
  }))
}

/** Scatter a ring of phosphor sparks from the middle of node, then clean up. */
export function spark(node, { count = 12, spread = 44, duration = 620 } = {}) {
  if (quiet()) return null
  const layer = document.createElement('span')
  layer.className = 'mb-sparks'
  layer.setAttribute('aria-hidden', 'true')
  if (getComputedStyle(node).position === 'static') node.classList.add('mb-spark-host')
  node.append(layer)
  const jitter = (i, salt) => ((Math.sin((i + 1) * 12.9898 + salt * 78.233) * 43758.5453) % 1 + 1) % 1
  const runs = Array.from({ length: count }, (_, i) => {
    const dot = document.createElement('span')
    dot.className = 'mb-spark'
    layer.append(dot)
    const angle = (i / count) * Math.PI * 2 + (jitter(i, 1) - .5) * .5
    const reach = spread * (.6 + .4 * jitter(i, 2))
    return dot.animate([
      { translate: '0 0', scale: '1', opacity: 1 },
      { translate: `${(Math.cos(angle) * reach).toFixed(1)}px ${(Math.sin(angle) * reach).toFixed(1)}px`, scale: '.2', opacity: 0 },
    ], { duration: duration * (.8 + .4 * jitter(i, 3)), easing: 'cubic-bezier(.2, .8, .3, 1)', fill: 'forwards' }).finished
  })
  const done = Promise.allSettled(runs).then(() => {
    layer.remove()
    if (!node.querySelector(':scope > .mb-sparks')) node.classList.remove('mb-spark-host')
  })
  return done
}
