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
  trigger.addEventListener('click', () => {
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
