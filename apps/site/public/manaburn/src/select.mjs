import { createIcon } from './icons.mjs'
import { pinFrame } from './motion.mjs'
import { mountPopover } from './popover.mjs'

/**
 * Manaburn select: enhance a native <select class="mb-select"> into a
 * select-only combobox with a listbox that grows from the field.
 *
 * The native select stays in the document as the single source of value: it
 * submits with its form, resets with it, keeps its id for labels and fires
 * the usual input and change events when a choice is made. Assigning
 * select.value in script is picked up on the next change event or sync().
 *
 * Keys follow the WAI-ARIA select-only combobox: ArrowDown, ArrowUp, Enter,
 * Space or Alt+ArrowDown open; Arrow keys, Home, End, PageUp and PageDown
 * move; Enter, Space or Alt+ArrowUp choose; Escape closes without a change;
 * Tab chooses and moves on; typing jumps to the next matching label. Focus
 * never leaves the field: aria-activedescendant names the active option.
 */

let ids = 0
const TYPEAHEAD_MS = 500

/**
 * Pure typeahead: the index of the next enabled label starting with query,
 * searching after `from`. A run of one repeated letter cycles through the
 * labels starting with it. Returns -1 when nothing matches.
 */
export function typeahead(labels, query, from = -1, disabled = () => false) {
  const q = query.toLowerCase()
  const same = q.length > 1 && [...q].every(ch => ch === q[0])
  const needle = same ? q[0] : q
  const start = same || q.length === 1 ? from + 1 : Math.max(from, 0)
  for (let step = 0; step < labels.length; step++) {
    const i = (start + step) % labels.length
    if (!disabled(i) && labels[i].trim().toLowerCase().startsWith(needle)) return i
  }
  return -1
}

/** Next enabled index from `from` moving by `delta`, stopping at the ends. */
export function stepIndex(count, from, delta, disabled = () => false) {
  if (!count) return -1
  let i = Math.min(Math.max(from + delta, 0), count - 1)
  const dir = delta < 0 ? -1 : 1
  while (i >= 0 && i < count && disabled(i)) i += dir
  if (i < 0 || i >= count) return from
  return i
}

function labelFor(select) {
  if (select.getAttribute('aria-label')) return { label: select.getAttribute('aria-label') }
  if (select.getAttribute('aria-labelledby')) return { labelledby: select.getAttribute('aria-labelledby') }
  // A detached field has no labels yet; its wrapping label still names it.
  const label = select.labels?.[0] ?? select.closest('label')
  if (!label) return {}
  // The label's own words, without the field it wraps.
  const words = [...label.childNodes]
    .filter(node => !(node.nodeType === 1 && (node === select || node.matches?.('.mb-select-trigger, select, input, button, output, [aria-hidden=true]'))))
    .map(node => node.textContent).join(' ').replace(/\s+/g, ' ').trim()
  return { label: words, element: label }
}

/**
 * MultiSelect retains the native multiple field, including repeated form
 * entries. Click, Space and Enter toggle one row; Tab / Escape simply leave.
 * Typing locates a row without changing the selection.
 */
export function mountMultiSelect(select, options) {
  if (!select.multiple) throw new TypeError('MultiSelect requires a <select multiple>')
  return mountSelect(select, options)
}

/**
 * mountSelect(select, { placement, onChange }) → { sync, open, close, destroy }
 */
export function mountSelect(select, { placement = 'bottom-start', onChange, placeholder = 'Choose options' } = {}) {
  const multiple = select.multiple
  const doc = select.ownerDocument
  const life = new AbortController()
  const on = (target, type, fn, options = {}) => target.addEventListener(type, fn, { ...options, signal: life.signal })
  const id = select.id || 'mb-select-' + ++ids

  const trigger = doc.createElement('button')
  trigger.type = 'button'
  trigger.className = 'mb-select-trigger'
  trigger.setAttribute('role', 'combobox')
  trigger.setAttribute('aria-haspopup', 'listbox')
  trigger.id = id + '-field'
  const value = doc.createElement('span')
  value.className = 'mb-select-value'
  const chevron = createIcon('chevron')
  chevron.classList.add('mb-select-chevron')
  trigger.append(value, chevron)

  const list = doc.createElement('div')
  list.className = 'mb-listbox'
  list.id = id + '-list'
  list.setAttribute('role', 'listbox')
  // Focus stays on the field: a scrolling list must not become a Tab stop of its own.
  list.tabIndex = -1

  const named = labelFor(select)
  if (named.labelledby) {
    trigger.setAttribute('aria-labelledby', named.labelledby)
    list.setAttribute('aria-labelledby', named.labelledby)
  } else if (named.label) {
    trigger.setAttribute('aria-label', named.label)
    list.setAttribute('aria-label', named.label)
  }
  for (const attr of ['aria-describedby', 'aria-required']) {
    if (select.hasAttribute(attr)) trigger.setAttribute(attr, select.getAttribute(attr))
  }
  if (multiple) {
    list.setAttribute('aria-multiselectable', 'true')
    value.id = id + '-value'
    trigger.setAttribute('aria-describedby', [trigger.getAttribute('aria-describedby'), value.id].filter(Boolean).join(' '))
  }
  if (select.required) trigger.setAttribute('aria-required', 'true')

  select.classList.add('mb-select-native')
  select.hidden = true
  select.tabIndex = -1
  select.after(trigger)
  // Keep the listbox outside a wrapping label when the label is placed;
  // a detached label carries it inside until it is in the document.
  const wraps = named.element?.contains(select)
  ;(wraps && named.element.parentNode ? named.element : trigger).after(list)

  let options = [], active = -1, buffer = '', bufferTimer
  const disabled = i => !options[i] || options[i].matches(':disabled')
  const firstActive = () => !disabled(select.selectedIndex) ? select.selectedIndex : stepIndex(options.length, -1, 1, disabled)
  const labels = () => options.map(o => o.label)

  function render() {
    options = [...select.options]
    const rows = []
    let group
    options.forEach((option, i) => {
      const row = doc.createElement('div')
      row.className = 'mb-listbox-option'
      row.id = list.id + '-' + i
      row.setAttribute('role', 'option')
      row.dataset.index = i
      const text = doc.createElement('span')
      text.textContent = option.label
      const check = createIcon('check')
      check.classList.add('mb-listbox-check')
      row.append(text, check)
      if (disabled(i)) row.setAttribute('aria-disabled', 'true')
      const parent = option.parentElement?.tagName === 'OPTGROUP' ? option.parentElement : null
      if (parent && parent !== group?.source) {
        const box = doc.createElement('div')
        box.setAttribute('role', 'group')
        box.className = 'mb-listbox-group'
        const head = doc.createElement('div')
        head.className = 'mb-listbox-label'
        head.id = list.id + '-g' + rows.length
        head.textContent = parent.label
        box.setAttribute('aria-labelledby', head.id)
        box.append(head)
        group = { source: parent, box }
        rows.push(box)
      } else if (!parent) group = null
      if (group) group.box.append(row)
      else rows.push(row)
    })
    list.replaceChildren(...rows)
    if (layer.isOpen() && disabled(active)) active = firstActive()
    paint()
  }

  function paint() {
    const chosen = select.selectedIndex
    const option = options[chosen]
    if (multiple) {
      const selected = [...select.selectedOptions]
      value.textContent = selected.length > 1 ? selected.length + ' selected' : selected[0]?.label ?? placeholder
      trigger.classList.toggle('mb-select-placeholder', !selected.length)
    } else {
      value.textContent = option ? option.label : ''
      trigger.classList.toggle('mb-select-placeholder', !!option && option.value === '' && option.disabled)
    }
    trigger.disabled = select.disabled
    // Validation set on the native select shows on the field.
    if (select.matches(':user-invalid')) trigger.setAttribute('aria-invalid', 'true')
    else if (select.hasAttribute('aria-invalid')) trigger.setAttribute('aria-invalid', select.getAttribute('aria-invalid'))
    else trigger.removeAttribute('aria-invalid')
    if (select.disabled && layer.isOpen()) layer.close({ instant: true })
    for (const row of list.querySelectorAll('[role=option]')) {
      const i = Number(row.dataset.index)
      row.setAttribute('aria-selected', String(options[i].selected))
      row.toggleAttribute('data-active', i === active)
    }
    if (layer.isOpen() && options[active]) trigger.setAttribute('aria-activedescendant', list.id + '-' + active)
    else trigger.removeAttribute('aria-activedescendant')
  }

  function reveal() {
    const row = list.querySelector(`[data-index="${active}"]`)
    if (!row) return
    const top = row.offsetTop, bottom = top + row.offsetHeight
    if (top < list.scrollTop) list.scrollTop = top - 4
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight + 4
  }

  function move(index) {
    if (index < 0) return
    active = index
    paint()
    reveal()
  }

  function choose(index) {
    if (index < 0 || disabled(index)) return
    const changed = multiple || select.selectedIndex !== index
    if (multiple) options[index].selected = !options[index].selected
    else select.selectedIndex = index
    active = index
    paint()
    if (!changed) return
    select.dispatchEvent(new Event('input', { bubbles: true }))
    select.dispatchEvent(new Event('change', { bubbles: true }))
    onChange?.(multiple ? [...select.selectedOptions].map(item => item.value) : select.value, index)
  }

  const width = pinFrame(list)
  const layer = mountPopover(trigger, list, {
    placement,
    offset: 6,
    keys: false,
    // The listbox is at least as wide as its field.
    prepare: () => width.set({ minInlineSize: Math.min(trigger.offsetWidth, document.documentElement.clientWidth - 16) + 'px' }),
    onToggle(open) {
      trigger.classList.toggle('mb-select-open', open)
      if (open) {
        active = firstActive()
        paint()
        reveal()
      } else paint()
    },
  })

  function openAt(index) {
    if (trigger.disabled) return
    layer.open()
    if (index !== undefined && !disabled(index)) move(index)
  }
  function type(key) {
    clearTimeout(bufferTimer)
    buffer += key
    bufferTimer = setTimeout(() => { buffer = '' }, TYPEAHEAD_MS)
    const from = layer.isOpen() ? active : select.selectedIndex
    const next = typeahead(labels(), buffer, from, disabled)
    if (next < 0) return
    if (multiple) openAt(next)
    else if (layer.isOpen()) move(next)
    else choose(next)
  }

  on(trigger, 'keydown', event => {
    const open = layer.isOpen()
    const { key, altKey } = event
    if (key.length === 1 && key !== ' ' && !event.ctrlKey && !event.metaKey && !altKey) {
      event.preventDefault()
      return type(key)
    }
    if (key === ' ' && buffer && !multiple) {
      event.preventDefault()
      return type(' ')
    }
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(key)) {
        event.preventDefault()
        if (key === 'ArrowUp' && !altKey) return openAt(active >= 0 ? active : select.selectedIndex)
        return openAt()
      }
      if (key === 'Home' || key === 'End') {
        event.preventDefault()
        return openAt(key === 'Home' ? stepIndex(options.length, -1, 1, disabled) : stepIndex(options.length, options.length, -1, disabled))
      }
      return
    }
    const to = {
      ArrowDown: () => stepIndex(options.length, active, 1, disabled),
      ArrowUp: () => stepIndex(options.length, active, -1, disabled),
      Home: () => stepIndex(options.length, -1, 1, disabled),
      End: () => stepIndex(options.length, options.length, -1, disabled),
      PageDown: () => stepIndex(options.length, active, 10, disabled),
      PageUp: () => stepIndex(options.length, active, -10, disabled),
    }[key]
    if (multiple && (key === 'Enter' || key === ' ')) {
      event.preventDefault()
      buffer = ''
      if (!event.repeat) choose(active)
      return
    }
    if (key === 'ArrowUp' && altKey || key === 'Enter' || key === ' ') {
      event.preventDefault()
      if (!multiple) choose(active)
      return layer.close()
    }
    if (key === 'Tab') {
      if (!multiple) choose(active)
      return layer.close()
    }
    if (to) {
      event.preventDefault()
      move(to())
    }
  })
  // Space activates a button on keyup in some engines; the keydown already acted.
  on(trigger, 'keyup', event => { if (event.key === ' ') event.preventDefault() })
  on(list, 'pointermove', event => {
    const row = event.target.closest?.('[role=option]')
    if (!row || row.getAttribute('aria-disabled') === 'true') return
    const i = Number(row.dataset.index)
    if (i !== active) { active = i; paint() }
  })
  // Keep focus on the field when pressing inside the list.
  on(list, 'pointerdown', event => event.preventDefault())
  on(list, 'mousedown', event => event.preventDefault())
  on(list, 'click', event => {
    const row = event.target.closest?.('[role=option]')
    if (!row || row.getAttribute('aria-disabled') === 'true') return
    choose(Number(row.dataset.index))
    if (!multiple) layer.close()
    trigger.focus({ preventScroll: true })
  })
  // The label focuses the field; a click inside the list is the list's own.
  if (named.element) on(named.element, 'click', event => {
    if (trigger.contains(event.target)) return
    event.preventDefault()
    if (!list.contains(event.target)) trigger.focus()
  })
  on(select, 'invalid', event => {
    event.preventDefault()
    trigger.setAttribute('aria-invalid', 'true')
    trigger.focus()
  })
  on(select, 'change', paint)
  on(select, 'input', paint)
  // A click can checkpoint microtasks before the reset's default action.
  let resetTimer
  if (select.form) on(select.form, 'reset', () => {
    clearTimeout(resetTimer)
    resetTimer = setTimeout(paint, 0)
  })
  const watch = typeof MutationObserver === 'function' ? new MutationObserver(() => render()) : null
  watch?.observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'label', 'selected', 'aria-invalid'] })
  render()

  return {
    trigger,
    list,
    sync: render,
    open: () => openAt(),
    close: () => layer.close(),
    isOpen: () => layer.isOpen(),
    destroy() {
      clearTimeout(bufferTimer)
      clearTimeout(resetTimer)
      watch?.disconnect()
      layer.destroy()
      width.clear()
      life.abort()
      trigger.remove()
      list.remove()
      select.hidden = false
      select.removeAttribute('tabindex')
      select.classList.remove('mb-select-native')
    },
  }
}
