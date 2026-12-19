import { EASE_OUT, pinFrame } from './motion.mjs'

/**
 * Forgiving popovers: menus, submenus and small panels that open from their
 * trigger, forgive a diagonal path toward them and chain between siblings.
 *
 * - Motion grows from the trigger: scale(0.95) and transparent at the edge
 *   nearest the trigger, settling in 180 ms on a strong ease-out. Leaving is
 *   quicker. A second interaction reverses from the current frame. Nothing
 *   ever starts from a zero scale. Reduced motion (read live) opens and closes
 *   at once and settles any motion already running.
 * - Hover intent: leaving a trigger toward its open panel draws a safe
 *   triangle from the pointer to the panel's near edge. While the pointer
 *   keeps moving inside it, the panel stays open and siblings it crosses wait.
 *   The apex follows the pointer, so the corridor narrows as it travels.
 * - Chaining: in a group, once one popover is open (or just closed), the next
 *   sibling opens with zero delay and the switch is immediate.
 *
 * Native focus, Escape and outside dismissal stay intact. Positions and
 * motion go through the Web Animations API, so strict CSP needs no styles.
 */

export const POPOVER_MOTION = Object.freeze({ enter: 180, exit: 130, scale: 0.95, easing: EASE_OUT })

const SIDES = ['bottom', 'top', 'right', 'left']
const OPPOSITE = { bottom: 'top', top: 'bottom', right: 'left', left: 'right' }
const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max))

/**
 * Pure placement. Rects are { left, top, width, height } in viewport pixels.
 * Prefers the requested side while it fits or leaves `least` pixels to
 * scroll in, flips when the other side has more room and
 * clamps inside the viewport margin. Returns the panel's corner, the side it
 * landed on, the room left on that side and the transform origin pointing
 * back at the trigger, in panel pixels.
 */
export function placePanel(anchor, panel, viewport, { placement = 'bottom-start', offset = 6, margin = 8, least = 200, around } = {}) {
  const [want, align = 'start'] = placement.split('-')
  const room = {
    bottom: viewport.height - (anchor.top + anchor.height) - offset - margin,
    top: anchor.top - offset - margin,
    right: viewport.width - (anchor.left + anchor.width) - offset - margin,
    left: anchor.left - offset - margin,
  }
  const vertical = want === 'bottom' || want === 'top'
  // A side panel with no room on either side stacks below (or above) the
  // panel it came from, `around`, indented under its row, so every command in
  // that panel stays readable and reachable on a phone.
  if (!vertical && room.right < panel.width && room.left < panel.width) {
    const indent = Math.min(16, anchor.width / 4)
    const span = around ?? anchor
    return placePanel({ left: anchor.left + indent, top: span.top, width: anchor.width - indent, height: span.height }, panel, viewport,
      { placement: 'bottom-start', offset: 4, margin, least })
  }
  const need = vertical ? panel.height : panel.width
  // Stay on the requested side while it fits, or scrolls with a usable height.
  const side = room[want] >= Math.min(need, least) || room[want] >= room[OPPOSITE[want]] ? want : OPPOSITE[want]
  let x, y
  if (vertical) {
    y = side === 'bottom' ? anchor.top + anchor.height + offset : anchor.top - offset - Math.min(panel.height, room.top)
    x = align === 'end' ? anchor.left + anchor.width - panel.width
      : align === 'center' ? anchor.left + (anchor.width - panel.width) / 2 : anchor.left
    x = clamp(x, margin, viewport.width - margin - panel.width)
  } else {
    x = side === 'right' ? anchor.left + anchor.width + offset : anchor.left - offset - panel.width
    y = align === 'end' ? anchor.top + anchor.height - panel.height
      : align === 'center' ? anchor.top + (anchor.height - panel.height) / 2 : anchor.top
    // Align the first item with the trigger row, less the panel's own padding.
    if (align === 'start') y -= offset
    y = clamp(y, margin, viewport.height - margin - panel.height)
    x = clamp(x, margin, viewport.width - margin - panel.width)
  }
  const height = vertical ? Math.min(panel.height, Math.max(0, room[side])) : panel.height
  const origin = vertical
    ? { x: clamp(anchor.left + anchor.width / 2 - x, 0, panel.width), y: side === 'bottom' ? 0 : height }
    : { x: side === 'right' ? 0 : panel.width, y: clamp(anchor.top + anchor.height / 2 - y, 0, panel.height) }
  return { x: Math.round(x), y: Math.round(y), side, room: Math.max(0, room[side]), origin }
}

/**
 * The safe triangle from the pointer to the near edge of a panel, padded so
 * a path that grazes a corner still counts. Points are [x, y], in order.
 */
export function graceArea([x, y], rect, side, bleed = 4) {
  const left = rect.left, top = rect.top, right = rect.left + rect.width, bottom = rect.top + rect.height
  const r = n => Math.round(n * 10) / 10
  const polygon = {
    right: [[x - bleed, y - bleed], [left, top - bleed], [left, bottom + bleed], [x - bleed, y + bleed]],
    left: [[x + bleed, y - bleed], [right, top - bleed], [right, bottom + bleed], [x + bleed, y + bleed]],
    bottom: [[x - bleed, y - bleed], [left - bleed, top], [right + bleed, top], [x + bleed, y - bleed]],
    top: [[x - bleed, y + bleed], [left - bleed, bottom], [right + bleed, bottom], [x + bleed, y + bleed]],
  }[side]
  return polygon.map(([px, py]) => [r(px), r(py)])
}

/** Even-odd point in polygon. */
export function insidePolygon([x, y], polygon) {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j]
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

const within = ([x, y], r) => !!r && x >= r.left && x <= r.left + r.width && y >= r.top && y <= r.top + r.height

/**
 * Siblings that share one open slot. The first open waits for intent; while
 * one is open, or for `window` ms after it closes, the next opens at once.
 */
export function createPopoverGroup({ window: chain = 400 } = {}) {
  let active = null, closedAt = -Infinity
  return {
    get active() { return active },
    warm: () => !!active || performance.now() - closedAt < chain,
    claim(popover) {
      if (active && active !== popover) active.close({ instant: true, focus: false })
      active = popover
    },
    release(popover) {
      if (active !== popover) return
      active = null
      closedAt = performance.now()
    },
    // A sibling waits while the pointer travels through the open panel's corridor.
    guarded: (point, popover) => !!active && active !== popover && active.guards(point),
  }
}

// Shared document state: the last pointer position and the open stack.
const stack = []
let pointer = [-1, -1]
let listening = false
// While keys drive a menu, a pointer resting over a newly opened panel is not
// intent; it counts again once it really moves or presses.
let keyboard = false
function track(event) {
  if (event.type === 'pointerdown' || event.clientX !== pointer[0] || event.clientY !== pointer[1]) keyboard = false
  pointer = [event.clientX, event.clientY]
}
function listen() {
  if (listening || typeof document === 'undefined') return
  listening = true
  document.addEventListener('pointermove', track, { capture: true, passive: true })
  document.addEventListener('pointerdown', event => {
    track(event)
    for (const popover of [...stack].reverse()) if (!popover.holds(event.target)) popover.close({ focus: false })
  }, true)
  document.addEventListener('keydown', event => {
    keyboard = true
    if (event.key !== 'Escape' || !stack.length || event.defaultPrevented) return
    event.preventDefault()
    event.stopPropagation()
    stack.at(-1).close({ focus: true })
  }, true)
}

const reducedQuery = () => typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: false, addEventListener() {}, removeEventListener() {} }

/**
 * Animate a floating panel in or out from a transform origin. Reversing reads
 * the live frame so a second interaction turns around where it is.
 */
export function createLayerMotion(panel, { motion = POPOVER_MOTION, pace = () => 1 } = {}) {
  const reduce = reducedQuery()
  let running
  const settle = () => running?.finish()
  reduce.addEventListener('change', settle)
  function play(opening, origin, { instant = false } = {}) {
    let from = opening ? { opacity: 0, scale: motion.scale } : { opacity: 1, scale: 1 }
    if (running?.playState === 'running') {
      const style = getComputedStyle(panel)
      const matrix = style.transform === 'none' ? 1 : Number(style.transform.match(/matrix\(([^,]+)/)?.[1] ?? 1)
      from = { opacity: Number(style.opacity), scale: matrix }
    }
    running?.cancel()
    running = undefined
    if (instant || reduce.matches || typeof panel.animate !== 'function') return Promise.resolve()
    const to = opening ? { opacity: 1, scale: 1 } : { opacity: 0, scale: Math.max(motion.scale, 0.97) }
    const transformOrigin = `${Math.round(origin.x)}px ${Math.round(origin.y)}px`
    // Shorten a reversal in proportion to what is left of the journey.
    const left = opening ? 1 - from.opacity : from.opacity
    const duration = (opening ? motion.enter : motion.exit) * Math.max(0.35, left) * pace()
    const animation = panel.animate([
      { opacity: from.opacity, transform: `scale(${from.scale})`, transformOrigin },
      { opacity: to.opacity, transform: `scale(${to.scale})`, transformOrigin },
    ], { duration, easing: motion.easing, fill: opening ? 'none' : 'forwards' })
    // Keep the handle: a finished exit still fills until clear().
    running = animation
    return animation.finished.then(() => {}, () => {})
  }
  return {
    play,
    settle,
    get running() { return running?.playState === 'running' },
    clear() { running?.cancel(); running = undefined },
    destroy() { running?.cancel(); reduce.removeEventListener('change', settle) },
  }
}

let ids = 0
const focusables = panel => [...panel.querySelectorAll('[role^=menuitem]:not([aria-disabled=true]), a[href], button:enabled, input:enabled, select:enabled, textarea:enabled, [tabindex]:not([tabindex="-1"])')]
  .filter(node => node.getClientRects().length && !node.closest('[inert]'))

/**
 * Pair a trigger with a floating panel. Click (or Enter and Space) toggles it;
 * with `hover` it also opens on pointer intent. Returns open, close, toggle,
 * isOpen, reposition and destroy.
 *
 * Options: placement ('bottom-start', 'right-start', 'top-end' …), offset,
 * hover, openDelay, closeDelay, group (createPopoverGroup), safeArea
 * (false to close as soon as the pointer leaves), keys (false when the
 * trigger handles its own arrows), pace() to slow the motion for study,
 * prepare() before each measure, onToggle(open) and onGrace(polygon | null).
 */
export function mountPopover(trigger, panel, {
  placement = 'bottom-start', offset = 6, hover = false, openDelay = 140, closeDelay = 160, idle = 450,
  group, safeArea = true, keys = true, pace, prepare, onToggle, onGrace,
} = {}) {
  listen()
  const life = new AbortController()
  const on = (target, type, fn, options = {}) => target.addEventListener(type, fn, { ...options, signal: life.signal })
  const native = typeof panel.showPopover === 'function'
  if (!panel.id) panel.id = 'mb-popover-' + ++ids
  if (native) panel.popover = 'manual'
  else panel.hidden = true
  panel.classList.add('mb-floating')
  trigger.setAttribute('aria-controls', panel.id)
  trigger.setAttribute('aria-expanded', 'false')
  const menu = panel.getAttribute('role') === 'menu'
  if (menu) trigger.setAttribute('aria-haspopup', 'menu')
  const frame = pinFrame(panel)
  const motion = createLayerMotion(panel, { pace })
  let open = false, side = placement.split('-')[0], origin = { x: 0, y: 0 }
  let openTimer = 0, closeTimer, idleTimer, grace, raf, revision = 0

  const parent = () => stack.find(p => p !== api && p.panel.contains(trigger))
  const children = () => stack.filter(p => p !== api && panel.contains(p.trigger))

  function reposition() {
    if (!open) return
    // Measuring lifts the height cap; keep the reader's place in the list.
    const kept = panel.scrollTop
    prepare?.()
    frame.set({ left: '0px', top: '0px', maxBlockSize: 'none' })
    // The trigger's layout box about its centre, ignoring a press scale.
    const r = trigger.getBoundingClientRect()
    const w = trigger.offsetWidth || r.width, h = trigger.offsetHeight || r.height
    const box = { left: r.left + (r.width - w) / 2, top: r.top + (r.height - h) / 2, width: w, height: h }
    // Layout size, not the scaled frame mid-animation.
    const size = { width: panel.offsetWidth, height: panel.offsetHeight }
    const viewport = { width: document.documentElement.clientWidth, height: innerHeight }
    // A submenu that cannot sit beside its menu stacks clear of the whole menu.
    const from = parent()?.panel, fr = from?.getBoundingClientRect()
    const around = fr && { top: fr.top + (fr.height - from.offsetHeight) / 2, height: from.offsetHeight }
    const at = placePanel(box, { width: size.width, height: size.height }, viewport, { placement, offset, around })
    side = at.side
    origin = at.origin
    const fits = side === 'bottom' || side === 'top' ? Math.floor(at.room) + 'px' : 'none'
    frame.set({ left: at.x + 'px', top: at.y + 'px', maxBlockSize: size.height > at.room && fits !== 'none' ? fits : 'none' })
    panel.scrollTop = kept
  }
  const follow = event => {
    // The panel's own scrolling never moves it.
    if (event?.type === 'scroll' && event.target instanceof Node && panel.contains(event.target)) return
    cancelAnimationFrame(raf)
    raf = requestAnimationFrame(reposition)
  }

  function show({ instant = false, focus = false } = {}) {
    cancelOpen()
    clearTimeout(closeTimer)
    if (open) {
      if (focus) focusables(panel)[0]?.focus({ preventScroll: true })
      return
    }
    group?.claim(api)
    open = true
    revision++
    if (!panel.isConnected) trigger.after(panel)
    if (native) { if (!panel.matches(':popover-open')) panel.showPopover() }
    else panel.hidden = false
    reposition()
    stack.push(api)
    trigger.setAttribute('aria-expanded', 'true')
    panel.dataset.side = side
    on(window, 'resize', follow)
    on(window, 'scroll', follow, { capture: true, passive: true })
    motion.play(true, origin, { instant })
    if (focus) focusables(panel)[0]?.focus({ preventScroll: true })
    onToggle?.(true)
  }

  function hide({ instant = false, focus = false } = {}) {
    cancelOpen()
    clearTimeout(closeTimer)
    clearTimeout(idleTimer)
    setGrace(null)
    if (!open) return
    for (const child of children()) child.close({ instant: true, focus: false })
    open = false
    const index = stack.indexOf(api)
    if (index >= 0) stack.splice(index, 1)
    group?.release(api)
    trigger.setAttribute('aria-expanded', 'false')
    const hadFocus = panel.contains(document.activeElement)
    if ((focus || hadFocus) && trigger.isConnected) trigger.focus({ preventScroll: true })
    onToggle?.(false)
    const ticket = ++revision
    motion.play(false, origin, { instant }).then(() => {
      if (open || ticket !== revision) return
      motion.clear()
      if (native) { if (panel.matches(':popover-open')) panel.hidePopover() }
      else panel.hidden = true
    })
  }

  function setGrace(area) {
    grace = area
    onGrace?.(area)
  }
  function startGrace() {
    if (!open || !safeArea) return setGrace(null)
    setGrace(graceArea(pointer, panel.getBoundingClientRect(), side))
    clearTimeout(idleTimer)
    idleTimer = setTimeout(() => { if (grace) dismissByPointer() }, idle)
  }
  // Ask the browser what is under the pointer: a rectangle test misses a
  // pointer resting on an edge pixel after it has already left.
  const hovering = () => trigger.matches(':hover') || panel.matches(':hover') || children().some(child => child.hovering())
  function dismissByPointer() {
    setGrace(null)
    if (!hovering()) hide()
  }

  // Pointer intent. Touch keeps to clicks.
  const mouse = event => !event || event.pointerType !== 'touch'
  const cancelOpen = () => { clearTimeout(openTimer); openTimer = 0 }
  function intend(event) {
    if (!mouse(event) || keyboard || trigger.disabled || open || openTimer) return
    if (!hover && !group?.active) return
    if (group?.guarded(pointer, api)) {
      // Another panel's corridor runs over this trigger: wait until it is clear.
      openTimer = setTimeout(() => {
        openTimer = 0
        if (within(pointer, trigger.getBoundingClientRect())) intend()
      }, 90)
      return
    }
    if (group?.warm() || !hover) return show({ instant: !!group?.active })
    openTimer = setTimeout(() => { openTimer = 0; show() }, openDelay)
  }
  on(trigger, 'pointerenter', event => {
    if (!mouse(event)) return
    clearTimeout(closeTimer)
    clearTimeout(idleTimer)
    setGrace(null)
    intend(event)
  })
  on(trigger, 'pointermove', intend)
  on(trigger, 'pointerleave', event => {
    if (!mouse(event)) return
    cancelOpen()
    if (!open || !hover) return
    if (safeArea) startGrace()
    else closeTimer = setTimeout(dismissByPointer, 0)
  })
  on(panel, 'pointerenter', () => {
    clearTimeout(closeTimer)
    clearTimeout(idleTimer)
    setGrace(null)
  })
  on(panel, 'pointerleave', event => {
    if (!mouse(event) || !hover || !open) return
    clearTimeout(closeTimer)
    closeTimer = setTimeout(dismissByPointer, safeArea ? closeDelay : 0)
  })
  on(document, 'pointermove', () => {
    if (!grace) return
    const rect = panel.getBoundingClientRect()
    if (within(pointer, rect) || within(pointer, trigger.getBoundingClientRect())) return setGrace(null)
    clearTimeout(idleTimer)
    if (insidePolygon(pointer, grace)) {
      // Follow the pointer: the corridor narrows as it nears the panel.
      setGrace(graceArea(pointer, rect, side))
      idleTimer = setTimeout(dismissByPointer, idle)
    } else {
      setGrace(null)
      clearTimeout(closeTimer)
      closeTimer = setTimeout(dismissByPointer, closeDelay)
    }
  }, { passive: true })

  // Clicks and keys. A mouse click never shuts a panel that hover just opened.
  on(trigger, 'click', event => {
    cancelOpen()
    if (open && hover && event.detail > 0) return
    if (open) hide({ focus: event.detail === 0 })
    else show({ focus: event.detail === 0 })
  })
  if (keys) on(trigger, 'keydown', event => {
    const into = { bottom: 'ArrowDown', top: 'ArrowUp', right: 'ArrowRight', left: 'ArrowLeft' }[placement.split('-')[0]]
    if (event.key === into || (menu && (event.key === 'ArrowDown' || event.key === 'ArrowUp') && placement.startsWith('bottom'))) {
      event.preventDefault()
      show({ focus: true })
      if (event.key === 'ArrowUp') focusables(panel).at(-1)?.focus({ preventScroll: true })
    }
  })
  on(panel, 'keydown', event => {
    const back = { right: 'ArrowLeft', left: 'ArrowRight' }[placement.split('-')[0]]
    if (back && event.key === back && parent()) {
      event.preventDefault()
      event.stopPropagation()
      return hide({ focus: true })
    }
    // Keys inside a nested submenu belong to that submenu, not to this menu.
    if (!menu || event.target.closest?.('.mb-floating') !== panel) return
    const items = focusables(panel).filter(node => node.closest('.mb-floating') === panel)
    const at = items.indexOf(document.activeElement)
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[event.key]
    if (to === undefined || !items.length) return
    event.preventDefault()
    items[(to + items.length) % items.length].focus({ preventScroll: true })
  })
  on(panel, 'click', event => {
    if (event.target.closest('[data-mb-close], [role^=menuitem]:not([aria-haspopup]), a[href]')) {
      // Choosing an item closes the whole chain.
      let top = api
      for (let p = parent(); p; p = p.parent()) top = p
      top.close({ focus: event.detail === 0 })
    }
  })
  on(panel, 'focusout', event => {
    const next = event.relatedTarget
    if (next && !api.holds(next) && !trigger.contains(next)) hide()
  })

  const api = {
    trigger,
    panel,
    open: options => show(options),
    close: options => hide(options),
    toggle: () => (open ? hide() : show()),
    isOpen: () => open,
    reposition,
    parent,
    guards: point => !!grace && insidePolygon(point, grace),
    holds: node => !!node && (trigger.contains(node) || panel.contains(node) || children().some(child => child.holds(node))),
    hovering: () => hovering(),
    destroy() {
      hide({ instant: true })
      cancelAnimationFrame(raf)
      life.abort()
      motion.destroy()
      frame.clear()
      panel.classList.remove('mb-floating')
      trigger.removeAttribute('aria-expanded')
    },
  }
  return api
}
