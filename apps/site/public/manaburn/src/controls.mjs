/** Compose the native controls with primitives.css, navigation.css and controls.css. */
import { mountSegment } from './motion.mjs'
import { createIcon } from './icons.mjs'
export { mountSelect, mountMultiSelect } from './select.mjs'
export { mountDrawer, mountRail } from './navigation.mjs'
export { mountTable } from './table.mjs'

let ids = 0

/** A labelled .mb-segment. Each button's aria-controls names its panel. */
export function mountSegmentedTabs(container, { onSelect, spring } = {}) {
  const tabs = [...container.querySelectorAll(':scope > button')]
  const panels = tabs.map(tab => container.ownerDocument.getElementById(tab.getAttribute('aria-controls')))
  if (!tabs.length || panels.some(panel => !panel) || new Set(panels).size !== tabs.length) {
    throw new TypeError('Give each tab a distinct panel via aria-controls')
  }
  container.setAttribute('role', 'tablist')
  const initial = Math.max(0, tabs.findIndex(tab => tab.getAttribute('aria-selected') === 'true'))
  tabs.forEach((tab, i) => {
    tab.type = 'button'
    if (!tab.id) tab.id = 'mb-tab-' + ++ids
    tab.setAttribute('role', 'tab')
    tab.setAttribute('aria-selected', String(i === initial))
    tab.tabIndex = i === initial ? 0 : -1
    const panel = panels[i]
    panel.setAttribute('role', 'tabpanel')
    panel.setAttribute('aria-labelledby', tab.id)
    if (!panel.hasAttribute('tabindex')) panel.tabIndex = 0
    panel.hidden = i !== initial
  })
  return mountSegment(container, {
    spring,
    manageSelection: true,
    onSelect(index, detail) {
      panels.forEach((panel, i) => { panel.hidden = i !== index })
      onSelect?.(index, detail)
    },
  })
}

/** A named native dialog. Use autofocus for initial focus, data-mb-close to dismiss. */
export function mountDialog(trigger, dialog) {
  const life = new AbortController()
  const { signal } = life
  if (!dialog.id) dialog.id = 'mb-modal-' + ++ids
  trigger.setAttribute('aria-controls', dialog.id)
  trigger.setAttribute('aria-haspopup', 'dialog')
  const open = () => {
    if (dialog.open) return
    dialog.showModal()
    const body = dialog.querySelector('.mb-modal-body')
    if (body && !body.contains(dialog.ownerDocument.activeElement)) body.scrollTop = 0
  }
  const close = () => dialog.close()
  trigger.addEventListener('click', open, { signal })
  dialog.addEventListener('click', event => {
    if (event.target.closest('[data-mb-close]')) close()
  }, { signal })
  // Loop at the ends too: native modality blocks the rest of the document,
  // but Tab can otherwise move into the browser chrome.
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Tab' || event.defaultPrevented) return
    const stops = [...dialog.querySelectorAll('a[href],button,input,textarea,select,summary,[tabindex]')]
      .filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert]') && el.getClientRects().length)
    if (!stops.length) return
    if (event.target !== (event.shiftKey ? stops[0] : stops.at(-1))) return
    event.preventDefault()
    const target = event.shiftKey ? stops.at(-1) : stops[0]
    target.focus()
  }, { signal })
  return {
    open, close,
    destroy() {
      close()
      life.abort()
      trigger.removeAttribute('aria-controls')
      trigger.removeAttribute('aria-haspopup')
    },
  }
}

/** Mount once into an empty container. A new status replaces the previous
 * message without taking focus. duration: 0 requires explicit dismissal. */
export function mountToast(host, { duration = 5000, dismissLabel = 'Dismiss' } = {}) {
  const life = new AbortController()
  const { signal } = life
  const status = host.ownerDocument.createElement('span')
  status.setAttribute('role', 'status')
  status.setAttribute('aria-atomic', 'true')
  const dismiss = host.ownerDocument.createElement('button')
  dismiss.type = 'button'
  dismiss.className = 'mb-icon'
  dismiss.setAttribute('aria-label', dismissLabel)
  dismiss.append(createIcon('x', { doc: host.ownerDocument }))
  dismiss.hidden = true
  host.classList.add('mb-toast')
  host.append(status, dismiss)
  let timer, previous
  const pause = () => clearTimeout(timer)
  function close() {
    pause()
    if (dismiss === host.ownerDocument.activeElement) previous?.focus({ preventScroll: true })
    host.removeAttribute('data-visible')
    dismiss.hidden = true
    status.textContent = ''
  }
  function resume() {
    pause()
    if (duration > 0 && !dismiss.hidden && !host.matches(':hover, :focus-within')) timer = setTimeout(close, duration)
  }
  dismiss.addEventListener('click', close, { signal })
  host.addEventListener('pointerenter', pause, { signal })
  host.addEventListener('pointerleave', resume, { signal })
  host.addEventListener('focusin', pause, { signal })
  host.addEventListener('focusout', resume, { signal })
  return {
    show(message) {
      if (dismiss !== host.ownerDocument.activeElement) previous = host.ownerDocument.activeElement
      host.setAttribute('data-visible', '')
      dismiss.hidden = false
      status.textContent = message
      resume()
    },
    close,
    destroy() {
      life.abort()
      close()
      host.classList.remove('mb-toast')
      status.remove()
      dismiss.remove()
    },
  }
}
