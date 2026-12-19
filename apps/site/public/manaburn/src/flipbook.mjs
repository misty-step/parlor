import { createIcon } from './icons.mjs'
import { createSwapper, mountSegment, pinFrame } from './motion.mjs'
import { mountDrawer } from './navigation.mjs'

/**
 * Full-bleed flipbook for any sequence of spreads: chapter pills (the
 * segment spring), Previous and Next, ArrowLeft and ArrowRight, and an
 * optional drawer that shows the written source as plain text. It knows
 * nothing about brands, manifests or Markdown; the app turns its own data
 * into spread nodes and source text.
 *
 *   mountFlipbook(root, {
 *     label: 'Brand book',
 *     spreads: [{ label: 'Palette', icon: createIcon('brush'), render: () => node }],
 *     source: () => designMarkdown, // plain text, loaded by the app
 *   })
 */
let books = 0
const make = (tag, className, ...children) => {
  const node = document.createElement(tag)
  if (className) node.className = className
  node.append(...children)
  return node
}
const typing = target => target.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"]), dialog')

export function mountFlipbook(root, {
  spreads = [],
  label = 'Spreads',
  start = 0,
  source,
  sourceLabel = 'View source',
  sourceTitle = 'Source',
  onChange,
} = {}) {
  const controller = new AbortController()
  const { signal } = controller
  const count = spreads.length
  const id = 'mb-flipbook-' + ++books
  root.classList.add('mb-flipbook')

  const chapters = make('div', 'mb-segment mb-flipbook-chapters')
  chapters.setAttribute('role', 'tablist')
  chapters.setAttribute('aria-label', label)
  const stage = make('div', 'mb-flipbook-stage')
  stage.id = id + '-spread'
  stage.setAttribute('role', 'tabpanel')
  stage.tabIndex = 0
  const tabs = spreads.map((spread, i) => {
    const icon = spread.icon?.cloneNode(true)
    icon?.setAttribute('aria-hidden', 'true')
    const tab = make('button', '', ...(icon ? [icon] : []), make('span', 'mb-flipbook-tab', String(spread.label)))
    tab.type = 'button'
    tab.id = id + '-tab-' + i
    tab.setAttribute('role', 'tab')
    tab.setAttribute('aria-controls', stage.id)
    return tab
  })
  chapters.append(...tabs)

  const turn = (name, step) => {
    const button = make('button', 'mb-flipbook-turn', createIcon('back'))
    button.type = 'button'
    button.setAttribute('aria-label', name)
    button.addEventListener('click', () => go(index + step, step), { signal })
    return button
  }
  const previous = turn('Previous spread', -1)
  const next = turn('Next spread', 1)
  const folio = make('p', 'mb-flipbook-folio')
  folio.setAttribute('aria-live', 'polite')
  // Page turns sit under the chapters, so a turn never moves them out of reach.
  const turns = make('div', 'mb-flipbook-turns', previous, folio, next)

  let drawer
  if (source != null) {
    const toggle = make('button', 'mb-pill mb-pill-secondary mb-flipbook-source-toggle', sourceLabel)
    toggle.type = 'button'
    const heading = make('h2', 'mb-flipbook-source-title', sourceTitle)
    heading.id = id + '-source-title'
    const close = make('button', 'mb-pill mb-pill-secondary', 'Close')
    close.type = 'button'
    close.setAttribute('data-mb-close', '')
    const text = make('pre', 'mb-flipbook-source-text', 'Loading…')
    const dialog = make('dialog', 'mb-drawer mb-flipbook-source', make('header', '', heading, close), text)
    dialog.id = id + '-source'
    dialog.setAttribute('aria-labelledby', heading.id)
    // Read the source only when someone asks for it, always as plain text.
    let loading
    toggle.addEventListener('click', () => {
      loading ??= Promise.resolve(typeof source === 'function' ? source() : source)
        .then(value => { text.textContent = String(value ?? '') },
          () => { text.textContent = 'The source could not be loaded. Close and try again.'; loading = null })
    }, { signal })
    drawer = mountDrawer(toggle, dialog)
    turns.append(toggle, dialog)
  }

  root.replaceChildren(make('div', 'mb-flipbook-bar', chapters), turns, stage)

  const swapper = createSwapper(stage)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let index = Math.min(count - 1, Math.max(0, Math.trunc(start) || 0))
  tabs.forEach((tab, i) => {
    tab.setAttribute('aria-selected', String(i === index))
    tab.tabIndex = i === index ? 0 : -1
  })
  const pill = mountSegment(chapters, { manageSelection: true, onSelect: i => go(i) })

  function render(i, direction, animate) {
    index = i
    stage.setAttribute('aria-labelledby', tabs[i].id)
    folio.textContent = String(i + 1).padStart(2, '0') + ' / ' + String(count).padStart(2, '0') + '  ' + spreads[i].label
    swapper.reveal(spreads[i].render(), { direction, duration: animate ? 360 : 0 })
  }

  function go(target, direction) {
    if (!count) return
    const i = ((Math.trunc(target) % count) + count) % count
    if (i === index) return
    const dir = direction ?? Math.sign(i - index)
    if (pill.getIndex() !== i) pill.select(i, { silent: true })
    render(i, dir, true)
    // A new spread starts at its top edge, even after a long one was scrolled.
    if (root.getBoundingClientRect().top < 0) root.scrollIntoView({ block: 'start', behavior: reduced.matches ? 'auto' : 'smooth' })
    onChange?.(i, spreads[i])
  }

  root.addEventListener('keydown', event => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (!step || event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return
    if (chapters.contains(event.target) || typing(event.target)) return
    event.preventDefault()
    go(index + step, step)
  }, { signal })

  if (count) render(index, 0, false)
  return {
    go: i => go(i),
    next: () => go(index + 1, 1),
    previous: () => go(index - 1, -1),
    getIndex: () => index,
    destroy() {
      controller.abort()
      swapper.cancel()
      pill.destroy()
      drawer?.destroy()
    },
  }
}

/** A color chip with its name and value. Only valid CSS colors are painted. */
export function createSwatch({ name = '', value = '', note = '' } = {}) {
  const color = String(value)
  const chip = make('span', 'mb-swatch-chip')
  chip.setAttribute('aria-hidden', 'true')
  const valid = typeof CSS !== 'undefined' && CSS.supports?.('color', color)
  if (valid) pinFrame(chip).set({ backgroundColor: color })
  const caption = make('figcaption', '', make('span', 'mb-swatch-name', String(name)), make('code', 'mb-swatch-value', color))
  if (note) caption.append(make('span', 'mb-swatch-note', String(note)))
  return make('figure', 'mb-swatch', chip, caption)
}
