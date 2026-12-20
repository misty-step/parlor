import { mountSegment } from './motion.mjs'

/** Existing interruptible segment spring with selection and keyboard management on. */
export function mountPillBar(bar, onSelect) {
  return mountSegment(bar, { manageSelection: true, onSelect })
}

/** Pair a trigger with a native modal dialog or auto popover. */
function mountLayer(trigger, panel, modal) {
  const controller = new AbortController()
  const { signal } = controller
  const open = () => modal ? panel.open : panel.matches(':popover-open')
  const sync = () => trigger.setAttribute('aria-expanded', String(open()))
  function close() {
    if (!open()) return
    if (modal) panel.close()
    else panel.hidePopover()
    sync()
  }
  if (!modal) panel.popover = 'auto'
  trigger.setAttribute('aria-controls', panel.id)
  let dismissing = false
  if (!modal) {
    // Pressing a visible trigger light-dismisses an auto popover before click fires;
    // remember it was open so the click toggles closed instead of reopening.
    trigger.addEventListener('pointerdown', () => { dismissing = open() }, { signal })
    trigger.addEventListener('keydown', () => { dismissing = false }, { signal })
  }
  trigger.addEventListener('click', () => {
    if (dismissing) { dismissing = false; return }
    if (open()) return close()
    if (modal) panel.showModal()
    else panel.showPopover({ source: trigger })
    sync()
    panel.querySelector('a[href],button:not(:disabled)')?.focus({ preventScroll: true })
  }, { signal })
  panel.addEventListener('toggle', sync, { signal })
  panel.addEventListener('close', sync, { signal })
  panel.addEventListener('click', event => {
    if (event.target.closest('a[href],[data-mb-close]')) close()
  }, { signal })
  panel.addEventListener('keydown', event => {
    if (!modal || event.key !== 'Tab') return
    // Keep tab order inside the navigation even at the browser chrome boundary.
    const stops = [...panel.querySelectorAll('a[href],button:enabled,[tabindex="0"]')]
      .filter(node => node.tabIndex >= 0 && node.getClientRects().length)
    const first = stops[0], last = stops.at(-1)
    if (event.target === (event.shiftKey ? first : last)) {
      event.preventDefault()
      ;(event.shiftKey ? last : first)?.focus()
    }
  }, { signal })
  sync()
  return { close, destroy() { close(); controller.abort() } }
}

export const mountDrawer = (trigger, dialog) => mountLayer(trigger, dialog, true)
export const mountCapsule = (trigger, popover) => mountLayer(trigger, popover, false)

/** Render an already chosen route. Never intercept links or write history. */
export function mountRouteShell(panel) {
  const media = matchMedia('(prefers-reduced-motion: reduce)')
  let pending, animation, revision = 0
  function stop() {
    pending?.skipTransition()
    animation?.cancel()
  }
  media.addEventListener('change', stop)
  function show(render, direction = 1) {
    const ticket = ++revision
    stop()
    if (media.matches) return render()
    if (!document.startViewTransition) {
      render()
      animation = panel.animate?.([{ opacity: .45, translate: direction < 0 ? '-24px' : '24px' }, { opacity: 1, translate: '0' }],
        { duration: 340, easing: 'linear(0, .55 22%, .91 45%, 1.025 72%, 1)' })
      return
    }
    panel.classList.add('mb-route')
    panel.classList.toggle('mb-route-back', direction < 0)
    const transition = document.startViewTransition(() => { if (ticket === revision) render() })
    // Skipping an interrupted snapshot rejects ready even when the update succeeds.
    transition.ready.catch(error => { if (error.name !== 'AbortError') throw error })
    pending = transition
    return transition.finished.finally(() => {
      if (pending !== transition) return
      pending = null
      panel.classList.remove('mb-route', 'mb-route-back')
    })
  }
  return { show, destroy() { revision++; stop(); media.removeEventListener('change', stop) } }
}

/**
 * Collapse a navigation rail to its icons and back. CSS owns every frame of
 * the width change; this only keeps data-collapsed, aria-expanded and the
 * reader's remembered choice in step, and marks data-rail-moving while the
 * width travels so labels clip and fade in place instead of reflowing.
 * Transitions start with the first change after mount, so a remembered
 * collapsed rail never animates on load. The toggle keeps one home in both
 * states (navigation.css anchors it as the rail's last row in the icon
 * column); an icon-only toggle is named "Collapse <name>" or "Expand <name>"
 * here so it is never an unlabeled button.
 */
export function mountRail(rail, toggle, { storageKey, collapsed, onChange, name = 'navigation' } = {}) {
  const controller = new AbortController()
  const { signal } = controller
  const remembered = () => { try { return storageKey ? localStorage.getItem(storageKey) : null } catch { return null } }
  const saved = remembered()
  let state = saved === 'true' || saved === 'false' ? saved === 'true'
    : collapsed ?? rail.getAttribute('data-collapsed') === 'true'
  // Settled once no size transition is left on the rail itself (browsers
  // report inline-size by its physical name). Reversing mid-flight cancels
  // one transition and starts the next, so the rail stays moving.
  const sizes = ['inline-size', 'width', 'block-size', 'height']
  const settle = event => {
    if (event && event.target !== rail) return
    if (!rail.getAnimations?.().some(a => sizes.includes(a.transitionProperty))) rail.removeAttribute('data-rail-moving')
  }
  // Only name a toggle that shows no words and was not named by its app.
  const naming = !toggle.textContent?.trim() && !toggle.getAttribute('aria-label')
  function set(next, initial = false) {
    state = !!next
    if (!initial) rail.setAttribute('data-rail-live', ''), rail.setAttribute('data-rail-moving', '')
    rail.setAttribute('data-collapsed', String(state))
    toggle.setAttribute('aria-expanded', String(!state))
    if (naming) toggle.setAttribute('aria-label', (state ? 'Expand ' : 'Collapse ') + name)
    if (initial) return
    settle()
    if (storageKey) try { localStorage.setItem(storageKey, String(state)) } catch {}
    onChange?.(state)
  }
  if (rail.id) toggle.setAttribute('aria-controls', rail.id)
  toggle.addEventListener('click', () => set(!state), { signal })
  rail.addEventListener('transitionend', settle, { signal })
  rail.addEventListener('transitioncancel', settle, { signal })
  set(state, true)
  return {
    collapse: () => set(true),
    expand: () => set(false),
    toggle: () => set(!state),
    isCollapsed: () => state,
    destroy() {
      controller.abort()
      rail.removeAttribute('data-rail-live')
      rail.removeAttribute('data-rail-moving')
      toggle.removeAttribute('aria-expanded')
      if (naming) toggle.removeAttribute('aria-label')
    },
  }
}
