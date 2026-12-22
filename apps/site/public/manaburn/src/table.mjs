import { createIcon, SVG_NS } from './icons.mjs'
import { pinFrame } from './motion.mjs'
import { cancelSpringTask, runSprings, snapSpring, springFromRatio, stepSpring } from './springs.mjs'

/**
 * Manaburn table behaviors:
 * - Gliding sort: aria-sort state, rotating sort indicator, spring-calibrated
 *   FLIP row transitions (interruptible mid-flight, reduced-motion safe).
 * - Bounded column resize: full-height live vertical guide line, strict-CSP
 *   constructed stylesheet width locking, min/max clamping, keyboard resizing.
 * - Shift-range selection & gliding focus ring: click + Shift+Click range
 *   selection, Space/Shift+Arrow keyboard selection, roving tabindex, and a
 *   240 Hz spring-driven gliding focus ring without scroll jumps.
 * - Zero-jump row expand: smooth CSS-grid row detail expansion/collapse with
 *   fixed column tracks and zero header shift.
 */

export const TABLE_SPRING = Object.freeze({ k: 380, zeta: 0.92 })
export const FOCUS_SPRING = Object.freeze({ k: 540, zeta: 0.88 })
export const DEFAULT_COLUMN_BOUNDS = Object.freeze({ min: 72, max: 520 })

let tableSeq = 0

const reducedMotionQuery = () => (
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false, addEventListener() {}, removeEventListener() {} }
)

const collator = typeof Intl !== 'undefined' && Intl.Collator
  ? new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
  : null

/** Inline trend with an exact, accessible alternative and a marked last sample. */
export function createSparkline(values, { label, doc = document } = {}) {
  if (!values.length || !values.every(Number.isFinite)) {
    throw new TypeError('Expected one or more finite samples')
  }
  const svgNode = tag => doc.createElementNS(SVG_NS, tag)
  const svg = svgNode('svg')
  svg.setAttribute('class', 'mb-table-sparkline')
  svg.setAttribute('viewBox', '0 0 84 24')
  svg.setAttribute('role', 'img')
  svg.setAttribute('aria-label', label || values.join(', '))
  const low = Math.min(...values)
  const span = Math.max(...values) - low
  const points = Array.from(values, (v, i) => [
    values.length === 1 ? 42 : 3 + 78 * i / (values.length - 1),
    span === 0 ? 12 : 21 - 18 * (v - low) / span,
  ])
  const line = svgNode('polyline')
  line.setAttribute('points', points.join(' '))
  const dot = svgNode('circle')
  const [x, y] = points.at(-1)
  dot.setAttribute('cx', x)
  dot.setAttribute('cy', y)
  dot.setAttribute('r', 2.5)
  svg.append(line, dot)
  return svg
}

/** Parse a table cell value for numeric/currency/duration/date comparison. */
export function parseComparable(raw, type = 'auto') {
  const text = String(raw ?? '').trim()
  if (type === 'string' || type === 'text') return { kind: 'string', value: text }
  if (type === 'number' || type === 'currency' || type === 'percent' || type === 'duration') {
    const num = parseNumericToken(text)
    if (Number.isFinite(num)) return { kind: 'number', value: num }
  }
  if (type === 'date') {
    const ms = Date.parse(text)
    if (Number.isFinite(ms)) return { kind: 'number', value: ms }
  }
  if (type === 'auto') {
    const num = parseNumericToken(text)
    if (Number.isFinite(num)) return { kind: 'number', value: num }
    if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
      const ms = Date.parse(text)
      if (Number.isFinite(ms)) return { kind: 'number', value: ms }
    }
  }
  return { kind: 'string', value: text }
}

function parseNumericToken(text) {
  if (!text) return NaN
  // Durations like "14m", "120ms", "1.5s", "2h 10m"
  const hm = /^(-?\d+(?:\.\d+)?)\s*h(?:\s*(\d+(?:\.\d+)?)\s*m)?$/i.exec(text)
  if (hm) return Number(hm[1]) * 3600 + (hm[2] ? Number(hm[2]) * 60 : 0)
  const dur = /^(-?\d+(?:\.\d+)?)\s*(ms|s|m|min|hr|d)$/i.exec(text)
  if (dur) {
    const mult = { ms: 0.001, s: 1, m: 60, min: 60, hr: 3600, d: 86400 }[dur[2].toLowerCase()] ?? 1
    return Number(dur[1]) * mult
  }
  // Plain number, currency ($12.40, -$4.50), commas (1,240), or percentage (98.4%)
  const cleaned = text.replace(/[$€£¥,%\s]/g, '')
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(cleaned)) return Number(cleaned)
  return NaN
}

/** Deterministic comparator for two cell values. */
export function compareCellValues(a, b, type = 'auto') {
  const pa = parseComparable(a, type)
  const pb = parseComparable(b, type)
  if (pa.kind === 'number' && pb.kind === 'number') return pa.value - pb.value
  return collator ? collator.compare(String(a ?? ''), String(b ?? '')) : String(a ?? '').localeCompare(String(b ?? ''))
}

/**
 * Pure sort cycle transition:
 * - triState: true  → ascending → descending → none
 * - triState: false → ascending ↔ descending
 */
export function nextSortState(current = { key: null, dir: 'none' }, columnKey, { triState = true, defaultDir = 'asc' } = {}) {
  const first = defaultDir === 'desc' ? 'desc' : 'asc'
  const second = first === 'asc' ? 'desc' : 'asc'
  if (!columnKey) return { key: null, dir: 'none' }
  if (current?.key !== columnKey || current?.dir === 'none' || !current?.dir) {
    return { key: columnKey, dir: first }
  }
  if (current.dir === first) return { key: columnKey, dir: second }
  if (triState) return { key: null, dir: 'none' }
  return { key: columnKey, dir: first }
}

/** Pure bounded column width clamp. */
export function clampColumnWidth(width, bounds = DEFAULT_COLUMN_BOUNDS) {
  const rawMin = Number(bounds?.min)
  const rawMax = Number(bounds?.max)
  const min = Number.isFinite(rawMin) && rawMin > 0 ? Math.round(rawMin) : DEFAULT_COLUMN_BOUNDS.min
  const max = Number.isFinite(rawMax) && rawMax >= min ? Math.round(rawMax) : Math.max(min, DEFAULT_COLUMN_BOUNDS.max)
  const value = Number(width)
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, Math.round(value)))
}

/** Pure contiguous range selection in current visual row order. */
export function computeSelectionRange(rowIds, anchorId, targetId) {
  const ids = Array.isArray(rowIds) ? rowIds : []
  const end = ids.indexOf(targetId)
  if (end < 0) return []
  const start = ids.indexOf(anchorId)
  if (start < 0) return [ids[end]]
  const lo = Math.min(start, end)
  const hi = Math.max(start, end)
  return ids.slice(lo, hi + 1)
}

/**
 * Pure selection + focus reducer for table rows.
 * State shape: { selected: Set<string>, anchorId: string|null, focusedId: string|null }
 */
export function reduceSelection(state, action, rowIds = []) {
  const ids = Array.isArray(rowIds) ? rowIds : []
  const valid = new Set(ids)
  const prevSelected = new Set([...(state?.selected ?? [])].filter((id) => valid.has(id)))
  const anchorId = state?.anchorId && valid.has(state.anchorId) ? state.anchorId : null
  const focusedId = state?.focusedId && valid.has(state.focusedId) ? state.focusedId : (ids[0] ?? null)

  switch (action?.type) {
    case 'click': {
      const id = action.id
      if (!valid.has(id)) return { selected: prevSelected, anchorId, focusedId }
      return { selected: new Set([id]), anchorId: id, focusedId: id }
    }
    case 'toggle': {
      const id = action.id
      if (!valid.has(id)) return { selected: prevSelected, anchorId, focusedId }
      const next = new Set(prevSelected)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return { selected: next, anchorId: id, focusedId: id }
    }
    case 'range': {
      const id = action.id
      if (!valid.has(id)) return { selected: prevSelected, anchorId, focusedId }
      const effectiveAnchor = anchorId ?? focusedId ?? id
      const slice = computeSelectionRange(ids, effectiveAnchor, id)
      const next = action.additive ? new Set([...prevSelected, ...slice]) : new Set(slice)
      return { selected: next, anchorId: effectiveAnchor, focusedId: id }
    }
    case 'all': {
      return { selected: new Set(ids), anchorId: anchorId ?? ids[0] ?? null, focusedId }
    }
    case 'clear': {
      return { selected: new Set(), anchorId: null, focusedId }
    }
    case 'focus': {
      const id = action.id
      if (!valid.has(id)) return { selected: prevSelected, anchorId, focusedId }
      return { selected: prevSelected, anchorId, focusedId: id }
    }
    case 'keyboardMove': {
      if (!ids.length) return { selected: prevSelected, anchorId: null, focusedId: null }
      const cur = Math.max(0, ids.indexOf(focusedId))
      const nextIdx = action.edge === 'start' ? 0
        : action.edge === 'end' ? ids.length - 1
        : Math.min(ids.length - 1, Math.max(0, cur + (Number(action.delta) || 0)))
      const nextId = ids[nextIdx]
      if (!action.shift) return { selected: prevSelected, anchorId, focusedId: nextId }
      const effectiveAnchor = anchorId ?? focusedId ?? nextId
      const slice = computeSelectionRange(ids, effectiveAnchor, nextId)
      return { selected: new Set(slice), anchorId: effectiveAnchor, focusedId: nextId }
    }
    default:
      return { selected: prevSelected, anchorId, focusedId }
  }
}

/**
 * Sample a damped harmonic spring (from src/springs.mjs) into compositor-ready
 * WAAPI translate3d keyframes for calm, spring-calibrated FLIP gliding.
 */
export function sampleSpringFrames(fromY, toY = 0, { k = TABLE_SPRING.k, zeta = TABLE_SPRING.zeta, fps = 60, maxMs = 440 } = {}) {
  const start = Number(fromY) || 0
  const end = Number(toY) || 0
  if (Math.abs(start - end) < 0.5) return { frames: [{ transform: 'translate3d(0, 0, 0)' }], duration: 0 }
  const s = springFromRatio(k, zeta, start)
  s.t = end
  const dt = 1 / Math.max(30, fps)
  const maxSteps = Math.max(4, Math.round((maxMs / 1000) / dt))
  const points = [start]
  for (let i = 0; i < maxSteps; i++) {
    const settled = stepSpring(s, dt)
    points.push(settled ? end : s.x)
    if (settled) break
  }
  if (points.at(-1) !== end) points.push(end)
  const duration = Math.max(120, Math.round(((points.length - 1) * dt) * 1000))
  const frames = points.map((y) => ({
    transform: y === 0 ? 'translate3d(0, 0, 0)' : `translate3d(0, ${y.toFixed(2)}px, 0)`,
  }))
  return { frames, duration }
}

/** Generate strict-CSP constructed stylesheet rules locking column widths. */
export function columnWidthRules(tableId, widths, totalWidth) {
  const safeId = String(tableId).replace(/[^a-zA-Z0-9_-]/g, '')
  const lines = []
  if (Number.isFinite(totalWidth) && totalWidth > 0) {
    lines.push(`table[data-mb-table-id="${safeId}"] { inline-size: ${Math.round(totalWidth)}px; }`)
  }
  widths.forEach((w, i) => {
    if (Number.isFinite(w) && w > 0) {
      lines.push(`table[data-mb-table-id="${safeId}"] col[data-mb-col="${i}"] { inline-size: ${Math.round(w)}px; }`)
    }
  })
  return lines.join('\n')
}

function offsetWithin(node, ancestor) {
  let left = 0
  let top = 0
  let cur = node
  while (cur && cur !== ancestor) {
    left += cur.offsetLeft || 0
    top += cur.offsetTop || 0
    cur = cur.offsetParent
  }
  if (cur === ancestor) return { left, top, width: node.offsetWidth, height: node.offsetHeight }
  const aRect = ancestor.getBoundingClientRect()
  const nRect = node.getBoundingClientRect()
  return {
    left: nRect.left - aRect.left + ancestor.scrollLeft,
    top: nRect.top - aRect.top + ancestor.scrollTop,
    width: nRect.width,
    height: nRect.height,
  }
}

function createSheet(doc) {
  const Ctor = doc?.defaultView?.CSSStyleSheet ?? (typeof CSSStyleSheet === 'function' ? CSSStyleSheet : null)
  if (!Ctor) return null
  try {
    const sheet = new Ctor()
    if (typeof sheet.replaceSync === 'function') return sheet
  } catch {}
  return null
}

/**
 * Enhance a semantic HTML `<table>` with Manaburn table behaviors:
 * gliding sort, bounded live-guide column resize, shift-range selection,
 * gliding focus ring, and zero-jump row expand.
 *
 * Strict-CSP safe: zero inline CSS attributes, zero markup injection.
 */
export function mountTable(table, {
  sortable = true,
  triStateSort = true,
  resizable = true,
  selectable = true,
  cellFocus = false,
  expandable = true,
  minColumnWidth = DEFAULT_COLUMN_BOUNDS.min,
  maxColumnWidth = DEFAULT_COLUMN_BOUNDS.max,
  columns = {},
  sortSpring = TABLE_SPRING,
  focusSpring = FOCUS_SPRING,
  sortComparator,
  renderDetail,
  onSort,
  onResize,
  onSelect,
  onExpand,
} = {}) {
  if (!table || table.tagName !== 'TABLE') {
    throw new TypeError('mountTable requires a <table> element')
  }
  const doc = table.ownerDocument
  const win = doc.defaultView ?? globalThis
  const life = new AbortController()
  const { signal } = life
  const on = (target, type, fn, opts = {}) => target.addEventListener(type, fn, { ...opts, signal })
  const motion = reducedMotionQuery()

  const tableId = 'mbt-' + (++tableSeq)
  table.classList.add('mb-table')
  table.dataset.mbTableId = tableId

  // Reuse an existing .mb-table-wrap > .mb-table-scroll shell or create one.
  let scroll = table.parentElement?.classList.contains('mb-table-scroll') ? table.parentElement : null
  let wrap = scroll?.parentElement?.classList.contains('mb-table-wrap') ? scroll.parentElement : null
  let createdWrap = false
  let createdScroll = false
  if (!scroll) {
    scroll = doc.createElement('div')
    scroll.className = 'mb-table-scroll'
    table.before(scroll)
    scroll.append(table)
    createdScroll = true
  }
  if (!wrap) {
    wrap = doc.createElement('div')
    wrap.className = 'mb-table-wrap'
    scroll.before(wrap)
    wrap.append(scroll)
    createdWrap = true
  }

  // Adopted constructed stylesheet for strict-CSP column width locking.
  const rootNode = typeof table.getRootNode === 'function' ? table.getRootNode() : doc
  const sheetHost = rootNode && Array.isArray(rootNode.adoptedStyleSheets) ? rootNode : doc
  const sheet = createSheet(doc)
  if (sheet && Array.isArray(sheetHost.adoptedStyleSheets)) {
    sheetHost.adoptedStyleSheets = [...sheetHost.adoptedStyleSheets, sheet]
  }

  // Live polite status announcer for screen readers.
  const live = doc.createElement('p')
  live.className = 'mb-sr'
  live.setAttribute('role', 'status')
  live.setAttribute('aria-live', 'polite')
  wrap.append(live)
  const announce = (msg) => { live.textContent = msg }

  // Full-height resize guide line (pinned via WAAPI, zero inline styles).
  const guide = doc.createElement('div')
  guide.className = 'mb-table-guide'
  guide.setAttribute('aria-hidden', 'true')
  guide.hidden = true
  wrap.append(guide)
  const guidePin = pinFrame(guide)

  // Gliding focus ring (240 Hz spring follower, pinned via WAAPI).
  const ring = doc.createElement('div')
  ring.className = 'mb-table-focus-ring'
  ring.setAttribute('aria-hidden', 'true')
  scroll.append(ring)
  const ringPin = pinFrame(ring)

  const thead = table.tHead ?? table.querySelector('thead')
  const tbody = table.tBodies[0] ?? table.querySelector('tbody')
  const headerRow = thead?.rows?.[0] ?? thead?.querySelector('tr')
  const headers = headerRow ? [...headerRow.cells] : []

  // Ensure <colgroup> matches header columns.
  let colgroup = table.querySelector(':scope > colgroup')
  let createdColgroup = false
  if (!colgroup) {
    colgroup = doc.createElement('colgroup')
    table.prepend(colgroup)
    createdColgroup = true
  }
  const cols = headers.map((_, i) => {
    let col = colgroup.children[i]
    if (!col) {
      col = doc.createElement('col')
      colgroup.append(col)
    }
    col.dataset.mbCol = String(i)
    return col
  })

  // Column metadata and bounds.
  const colSpecs = headers.map((th, index) => {
    const key = th.dataset.sortKey ?? th.dataset.colKey ?? `col-${index}`
    const cfg = columns[key] ?? columns[index] ?? {}
    const isUtility = th.dataset.resizable === 'false' || cfg.resizable === false
      || th.classList.contains('mb-table-col-check') || th.classList.contains('mb-table-col-expand')
    const min = Number(th.dataset.minWidth ?? cfg.minWidth ?? (isUtility ? 44 : minColumnWidth))
    const max = Number(th.dataset.maxWidth ?? cfg.maxWidth ?? (isUtility ? 56 : maxColumnWidth))
    const explicit = Number(th.dataset.width ?? cfg.width)
    const label = (th.dataset.label ?? th.textContent ?? `Column ${index + 1}`).replace(/\s+/g, ' ').trim()
    return {
      index,
      key,
      th,
      label,
      isUtility,
      resizable: resizable && !isUtility,
      sortable: sortable && (th.hasAttribute('data-sort-key') || th.hasAttribute('data-sort') || cfg.sortable === true),
      sortType: th.dataset.sortType ?? cfg.sortType ?? 'auto',
      defaultDir: th.dataset.sortDir ?? cfg.defaultDir ?? 'asc',
      bounds: { min, max },
      explicitWidth: Number.isFinite(explicit) && explicit > 0 ? clampColumnWidth(explicit, { min, max }) : null,
    }
  })

  // Track initial and live widths.
  let initialWidths = []
  let widths = []
  let userResized = false

  function measureInitialWidths() {
    delete table.dataset.mbColumnsLocked
    if (sheet) sheet.replaceSync('')
    const measured = colSpecs.map((spec) => {
      if (spec.explicitWidth) return spec.explicitWidth
      const rectW = Math.round(spec.th.getBoundingClientRect().width || spec.th.offsetWidth || spec.bounds.min)
      return clampColumnWidth(rectW, spec.bounds)
    })
    const avail = Math.floor(scroll.clientWidth || 0)
    const sum = measured.reduce((acc, w) => acc + w, 0)
    if (avail > sum && sum > 0) {
      const flexIndices = colSpecs.filter((c) => !c.isUtility && c.bounds.max > measured[c.index]).map((c) => c.index)
      let spare = avail - sum
      while (spare > 0 && flexIndices.length) {
        const share = Math.max(1, Math.floor(spare / flexIndices.length))
        let progressed = false
        for (let i = flexIndices.length - 1; i >= 0 && spare > 0; i--) {
          const idx = flexIndices[i]
          const room = colSpecs[idx].bounds.max - measured[idx]
          if (room <= 0) { flexIndices.splice(i, 1); continue }
          const add = Math.min(room, share, spare)
          measured[idx] += add
          spare -= add
          progressed = true
          if (colSpecs[idx].bounds.max - measured[idx] <= 0) flexIndices.splice(i, 1)
        }
        if (!progressed) break
      }
    }
    return measured
  }

  function applyWidths() {
    if (!widths.length) return
    const total = widths.reduce((acc, w) => acc + w, 0)
    if (sheet) sheet.replaceSync(columnWidthRules(tableId, widths, total))
    colSpecs.forEach((spec, i) => {
      const handle = resizerHandles[i]
      if (handle) handle.setAttribute('aria-valuenow', String(widths[i]))
    })
    table.dataset.mbColumnsLocked = 'true'
  }

  // Scroll shadows/hairlines (sticky header & horizontal edge cue).
  function syncScrollFlags() {
    wrap.toggleAttribute('data-scrolled-y', scroll.scrollTop > 1)
    wrap.toggleAttribute('data-scrolled-x', scroll.scrollLeft > 1)
    wrap.toggleAttribute('data-scrolled-end', scroll.scrollLeft + scroll.clientWidth < scroll.scrollWidth - 1)
  }
  on(scroll, 'scroll', syncScrollFlags, { passive: true })

  // ---- Row indexing & detail pairing ---------------------------------------
  let origOrder = new Map()
  const detailTimers = new Map()
  const detailGen = new Map()
  const activeFlipAnims = new Set()

  function dataRows() {
    if (!tbody) return []
    return [...tbody.children].filter((tr) => tr.tagName === 'TR' && !tr.classList.contains('mb-table-detail-row') && !tr.hidden)
  }

  function allDataRows() {
    if (!tbody) return []
    return [...tbody.children].filter((tr) => tr.tagName === 'TR' && !tr.classList.contains('mb-table-detail-row'))
  }

  function detailRowFor(rowId) {
    if (!tbody || !rowId) return null
    return tbody.querySelector(`:scope > tr.mb-table-detail-row[data-detail-for="${CSS.escape(rowId)}"]`)
  }

  function ensureRowIds() {
    allDataRows().forEach((tr, idx) => {
      if (!tr.dataset.rowId) tr.dataset.rowId = `row-${idx + 1}`
      tr.classList.add('mb-table-row')
      if (!origOrder.has(tr.dataset.rowId)) origOrder.set(tr.dataset.rowId, origOrder.size)
    })
  }
  ensureRowIds()

  // ---- Gliding Sort --------------------------------------------------------
  let sortState = { key: null, dir: 'none' }
  const createdSortButtons = []

  // Read any initial aria-sort already declared in markup.
  for (const spec of colSpecs) {
    if (!spec.sortable) continue
    const initial = spec.th.getAttribute('aria-sort')
    if (initial === 'ascending' || initial === 'descending') {
      sortState = { key: spec.key, dir: initial === 'ascending' ? 'asc' : 'desc' }
    }
    let btn = spec.th.querySelector(':scope > button.mb-table-sort, :scope > button:not(.mb-table-resizer)')
    if (!btn) {
      btn = doc.createElement('button')
      btn.type = 'button'
      btn.className = 'mb-table-sort'
      const textSpan = doc.createElement('span')
      textSpan.className = 'mb-table-sort-label'
      const moving = [...spec.th.childNodes].filter((n) => !(n.nodeType === 1 && n.classList?.contains('mb-table-resizer')))
      textSpan.append(...moving)
      const iconWrap = doc.createElement('span')
      iconWrap.className = 'mb-table-sort-icon'
      iconWrap.setAttribute('aria-hidden', 'true')
      iconWrap.append(createIcon('chevron', { size: 14, doc }))
      btn.append(textSpan, iconWrap)
      spec.th.prepend(btn)
      createdSortButtons.push({ th: spec.th, btn, textSpan })
    } else {
      btn.classList.add('mb-table-sort')
      if (!btn.querySelector('.mb-table-sort-icon')) {
        const iconWrap = doc.createElement('span')
        iconWrap.className = 'mb-table-sort-icon'
        iconWrap.setAttribute('aria-hidden', 'true')
        iconWrap.append(createIcon('chevron', { size: 14, doc }))
        btn.append(iconWrap)
      }
    }
    on(btn, 'click', () => {
      if (dragging) return
      const next = nextSortState(sortState, spec.key, { triState: triStateSort, defaultDir: spec.defaultDir })
      applySort(next.key, next.dir, { user: true })
    })
  }

  function syncSortAria() {
    for (const spec of colSpecs) {
      if (!spec.sortable) continue
      if (sortState.key === spec.key && sortState.dir !== 'none') {
        spec.th.setAttribute('aria-sort', sortState.dir === 'asc' ? 'ascending' : 'descending')
      } else {
        spec.th.setAttribute('aria-sort', 'none')
      }
    }
  }
  syncSortAria()

  function cellValue(row, colIndex) {
    const td = row.cells[colIndex]
    if (!td) return ''
    return td.dataset.sortValue ?? td.textContent ?? ''
  }

  function cancelFlipAnimations() {
    for (const anim of activeFlipAnims) anim.cancel()
    activeFlipAnims.clear()
  }

  function captureRowPositions() {
    const map = new Map()
    if (!tbody) return map
    for (const tr of tbody.children) {
      if (tr.hidden) continue
      map.set(tr, tr.getBoundingClientRect().top)
    }
    return map
  }

  function animateRowPositions(beforeMap) {
    cancelFlipAnimations()
    if (motion.matches || !tbody || !beforeMap?.size) return
    for (const tr of tbody.children) {
      if (tr.hidden) continue
      const prevTop = beforeMap.get(tr)
      if (prevTop === undefined) continue
      const nextTop = tr.getBoundingClientRect().top
      const deltaY = prevTop - nextTop
      if (Math.abs(deltaY) < 0.75 || typeof tr.animate !== 'function') continue
      const { frames, duration } = sampleSpringFrames(deltaY, 0, sortSpring)
      if (!duration) continue
      const anim = tr.animate(frames, { duration, easing: 'linear' })
      activeFlipAnims.add(anim)
      const done = () => activeFlipAnims.delete(anim)
      anim.onfinish = done
      anim.oncancel = done
    }
  }

  function applySort(key, dir, { animate = true, user = false } = {}) {
    if (!tbody) return
    ensureRowIds()
    const spec = key ? colSpecs.find((c) => c.key === key) : null
    sortState = spec && dir && dir !== 'none' ? { key: spec.key, dir: dir === 'desc' ? 'desc' : 'asc' } : { key: null, dir: 'none' }
    syncSortAria()

    // Measure live visual positions BEFORE canceling animations (supports smooth interruption).
    const before = animate ? captureRowPositions() : null
    cancelFlipAnimations()

    const rows = allDataRows()
    const details = new Map(rows.map((r) => [r.dataset.rowId, detailRowFor(r.dataset.rowId)]))

    const sorted = [...rows].sort((a, b) => {
      if (!spec || sortState.dir === 'none') {
        return (origOrder.get(a.dataset.rowId) ?? 0) - (origOrder.get(b.dataset.rowId) ?? 0)
      }
      const sign = sortState.dir === 'asc' ? 1 : -1
      const cmp = typeof sortComparator === 'function'
        ? sortComparator(a, b, spec)
        : compareCellValues(cellValue(a, spec.index), cellValue(b, spec.index), spec.sortType)
      return sign * cmp || ((origOrder.get(a.dataset.rowId) ?? 0) - (origOrder.get(b.dataset.rowId) ?? 0))
    })

    const frag = doc.createDocumentFragment()
    for (const r of sorted) {
      frag.append(r)
      const detail = details.get(r.dataset.rowId)
      if (detail) frag.append(detail)
    }
    tbody.append(frag)

    if (animate && before) animateRowPositions(before)
    syncFocusRing(true)

    if (user) {
      announce(spec && sortState.dir !== 'none'
        ? `Sorted by ${spec.label}, ${sortState.dir === 'asc' ? 'ascending' : 'descending'}.`
        : 'Sort cleared, restored original order.')
    }
    onSort?.({ key: sortState.key, dir: sortState.dir })
  }

  // ---- Bounded Column Resize with Live Guide -------------------------------
  let dragging = false
  let guideTimer = 0
  const resizerHandles = new Array(colSpecs.length).fill(null)

  function showGuideAt(colIndex, clampedState = '') {
    const th = colSpecs[colIndex]?.th
    if (!th) return
    const wrapRect = wrap.getBoundingClientRect()
    const thRect = th.getBoundingClientRect()
    const x = Math.round(thRect.right - wrapRect.left - 1)
    guide.hidden = false
    if (clampedState) guide.dataset.clamped = clampedState
    else delete guide.dataset.clamped
    guidePin.set({ transform: `translate3d(${x}px, 0, 0)`, opacity: '1' })
  }

  function hideGuide() {
    clearTimeout(guideTimer)
    guide.hidden = true
    delete guide.dataset.clamped
    guidePin.clear()
  }

  function resizeColumnTo(colIndex, requestedWidth, { showGuide = false, announceChange = false } = {}) {
    const spec = colSpecs[colIndex]
    if (!spec || !spec.resizable) return widths[colIndex]
    const clamped = clampColumnWidth(requestedWidth, spec.bounds)
    const clampState = requestedWidth < spec.bounds.min ? 'min' : requestedWidth > spec.bounds.max ? 'max' : ''
    widths[colIndex] = clamped
    userResized = true
    applyWidths()
    syncScrollFlags()
    syncFocusRing(true)
    if (showGuide) {
      showGuideAt(colIndex, clampState)
      clearTimeout(guideTimer)
      if (!dragging) guideTimer = setTimeout(hideGuide, 550)
    }
    if (announceChange) {
      const boundNote = clampState === 'min' ? ' (minimum)' : clampState === 'max' ? ' (maximum)' : ''
      announce(`${spec.label} column width ${clamped} pixels${boundNote}.`)
    }
    onResize?.({ index: colIndex, key: spec.key, label: spec.label, width: clamped, widths: [...widths], clamped: clampState || null })
    return clamped
  }

  if (resizable) {
    colSpecs.forEach((spec, idx) => {
      if (!spec.resizable) return
      const handle = doc.createElement('button')
      handle.type = 'button'
      handle.className = 'mb-table-resizer'
      handle.setAttribute('role', 'separator')
      handle.setAttribute('aria-orientation', 'vertical')
      handle.setAttribute('aria-label', `Resize ${spec.label} column`)
      handle.setAttribute('aria-valuemin', String(spec.bounds.min))
      handle.setAttribute('aria-valuemax', String(spec.bounds.max))
      handle.dataset.colIndex = String(idx)
      spec.th.append(handle)
      resizerHandles[idx] = handle

      on(handle, 'click', (event) => { event.stopPropagation() })
      on(handle, 'dblclick', (event) => {
        event.stopPropagation()
        if (initialWidths[idx]) {
          resizeColumnTo(idx, initialWidths[idx], { showGuide: true, announceChange: true })
        }
      })
      on(handle, 'keydown', (event) => {
        const step = event.shiftKey ? 32 : 12
        if (event.key === 'ArrowRight') {
          event.preventDefault()
          resizeColumnTo(idx, widths[idx] + step, { showGuide: true, announceChange: true })
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault()
          resizeColumnTo(idx, widths[idx] - step, { showGuide: true, announceChange: true })
        } else if (event.key === 'Home') {
          event.preventDefault()
          resizeColumnTo(idx, spec.bounds.min, { showGuide: true, announceChange: true })
        } else if (event.key === 'End') {
          event.preventDefault()
          resizeColumnTo(idx, spec.bounds.max, { showGuide: true, announceChange: true })
        } else if (event.key === '0' || event.key === 'Enter') {
          event.preventDefault()
          if (initialWidths[idx]) resizeColumnTo(idx, initialWidths[idx], { showGuide: true, announceChange: true })
        }
      })

      on(handle, 'pointerdown', (event) => {
        if (event.button !== 0 && event.pointerType === 'mouse') return
        event.preventDefault()
        event.stopPropagation()
        dragging = true
        const startX = event.clientX
        const startW = widths[idx] ?? Math.round(spec.th.getBoundingClientRect().width)
        wrap.dataset.resizing = 'true'
        spec.th.dataset.resizingCol = 'true'
        if (typeof handle.setPointerCapture === 'function') {
          try { handle.setPointerCapture(event.pointerId) } catch {}
        }
        showGuideAt(idx, '')

        const onMove = (moveEvent) => {
          const raw = startW + (moveEvent.clientX - startX)
          resizeColumnTo(idx, raw, { showGuide: true, announceChange: false })
        }
        const finish = () => {
          win.removeEventListener('pointermove', onMove)
          win.removeEventListener('pointerup', finish)
          win.removeEventListener('pointercancel', finish)
          delete wrap.dataset.resizing
          delete spec.th.dataset.resizingCol
          hideGuide()
          // Defer clearing dragging by one microtask so an immediate synthetic click never sorts.
          setTimeout(() => { dragging = false }, 0)
          announce(`${spec.label} column width ${widths[idx]} pixels.`)
        }
        win.addEventListener('pointermove', onMove)
        win.addEventListener('pointerup', finish)
        win.addEventListener('pointercancel', finish)
      })
    })
  }

  // ---- Selection, Roving Tabindex & Gliding Focus Ring ---------------------
  let selection = { selected: new Set(), anchorId: null, focusedId: dataRows()[0]?.dataset.rowId ?? null }
  let ringVisible = false
  let keyboardActive = false

  const ringTop = springFromRatio(focusSpring.k, focusSpring.zeta, 0)
  const ringHeight = springFromRatio(focusSpring.k, focusSpring.zeta, 44)
  const ringLeft = springFromRatio(focusSpring.k, focusSpring.zeta, 0)
  const ringWidth = springFromRatio(focusSpring.k, focusSpring.zeta, 0)
  const axes = [ringTop, ringHeight, ringLeft, ringWidth]
  let column = Math.max(0, colSpecs.findIndex(spec => !spec.isUtility))
  const originalTabs = new WeakMap()

  function focusTarget(row) {
    return cellFocus ? row.cells[Math.min(column, row.cells.length - 1)] ?? row : row
  }

  function paintRing() {
    if (!ringVisible) {
      ring.removeAttribute('data-visible')
      wrap.removeAttribute('data-focus-ring-active')
      ringPin.clear()
      return
    }
    ring.setAttribute('data-visible', '')
    wrap.setAttribute('data-focus-ring-active', '')
    ringPin.set({
      transform: `translate3d(${ringLeft.x.toFixed(2)}px, ${ringTop.x.toFixed(2)}px, 0)`,
      inlineSize: `${ringWidth.x.toFixed(2)}px`,
      blockSize: `${Math.max(24, ringHeight.x).toFixed(2)}px`,
      opacity: '1',
    })
  }

  // A missed frame must not leave the indicator several cells behind the
  // keyboard. Integrate elapsed time in the same fixed 240 Hz spring steps,
  // bounded after suspension rather than spending seconds catching up.
  let lastRingPaint
  const tickRing = () => {
    const now = performance.now()
    const dt = Math.min(.3, (now - lastRingPaint) / 1000)
    lastRingPaint = now
    let settled = true
    for (const axis of axes) if (!stepSpring(axis, dt)) settled = false
    if (settled) for (const axis of axes) snapSpring(axis, axis.t)
    paintRing()
    return settled
  }

  function syncFocusRing(snap = false) {
    const rows = dataRows()
    const row = rows.find((r) => r.dataset.rowId === selection.focusedId)
    if (!ringVisible || !row || !row.isConnected || row.hidden) {
      cancelSpringTask(tickRing)
      paintRing()
      return
    }
    const box = offsetWithin(focusTarget(row), scroll)
    ringLeft.t = box.left
    ringWidth.t = box.width
    ringTop.t = box.top
    ringHeight.t = box.height
    if (snap || motion.matches || !ring.hasAttribute('data-visible')) {
      for (const axis of axes) snapSpring(axis, axis.t)
      cancelSpringTask(tickRing)
      paintRing()
      return
    }
    lastRingPaint = performance.now()
    paintRing()
    runSprings(tickRing)
  }

  function revealRow(row) {
    if (!row) return
    const headHeight = thead?.getBoundingClientRect().height ?? 0
    const sRect = scroll.getBoundingClientRect()
    const rRect = row.getBoundingClientRect()
    if (cellFocus) {
      const cell = focusTarget(row).getBoundingClientRect()
      const left = sRect.left + scroll.clientLeft
      const right = left + scroll.clientWidth
      if (cell.left < left) scroll.scrollLeft += cell.left - left
      else if (cell.right > right) scroll.scrollLeft += cell.right - right
    }
    // Adjust inner scrollport only when the row actually leaves the visible strip below sticky thead.
    if (scroll.scrollHeight > scroll.clientHeight + 1) {
      const visTop = sRect.top + headHeight
      if (rRect.top < visTop) {
        scroll.scrollTop -= (visTop - rRect.top) + 4
      } else if (rRect.bottom > sRect.bottom) {
        scroll.scrollTop += (rRect.bottom - sRect.bottom) + 4
      }
    }
    // Never jump the page unless the row is genuinely outside the viewport.
    const updated = row.getBoundingClientRect()
    const marginTop = 72
    const marginBottom = 24
    if (updated.top < marginTop) {
      win.scrollBy({ top: updated.top - marginTop, behavior: 'instant' })
    } else if (updated.bottom > win.innerHeight - marginBottom) {
      win.scrollBy({ top: updated.bottom - (win.innerHeight - marginBottom), behavior: 'instant' })
    }
  }

  const checkAll = thead?.querySelector('input[type="checkbox"].mb-table-check-all, input[type="checkbox"]') ?? null

  function syncSelectionDom() {
    const rows = dataRows()
    const ids = rows.map((r) => r.dataset.rowId)
    if (!selection.focusedId || !ids.includes(selection.focusedId)) {
      selection = { ...selection, focusedId: ids[0] ?? null }
    }
    for (const row of rows) {
      const id = row.dataset.rowId
      const isSelected = selection.selected.has(id)
      const isFocused = id === selection.focusedId
      if (cellFocus) {
        const target = focusTarget(row)
        for (const cell of row.cells) {
          if (!originalTabs.has(cell)) originalTabs.set(cell, cell.getAttribute('tabindex'))
          const tab = isFocused && cell === target ? 0 : -1
          if (!cell.hasAttribute('tabindex') || cell.tabIndex !== tab) cell.tabIndex = tab
        }
      } else row.tabIndex = isFocused ? 0 : -1
      if (selectable) {
        row.setAttribute('aria-selected', String(isSelected))
        row.toggleAttribute('data-selected', isSelected)
        const box = row.querySelector('input[type="checkbox"].mb-table-check, input[type="checkbox"]')
        if (box) {
          box.checked = isSelected
          box.tabIndex = -1
        }
      }
      const expandBtn = row.querySelector('button.mb-table-expand')
      if (expandBtn) expandBtn.tabIndex = isFocused ? 0 : -1
    }
    if (checkAll && selectable) {
      const visibleSelected = ids.filter((id) => selection.selected.has(id)).length
      checkAll.checked = ids.length > 0 && visibleSelected === ids.length
      checkAll.indeterminate = visibleSelected > 0 && visibleSelected < ids.length
    }
  }

  function dispatchSelection(action, { focus = false, showRing = false, announceCount = false } = {}) {
    const rows = dataRows()
    const ids = rows.map((r) => r.dataset.rowId)
    const prevCount = selection.selected.size
    selection = reduceSelection(selection, action, ids)
    syncSelectionDom()
    const activeRow = rows.find((r) => r.dataset.rowId === selection.focusedId)
    if (focus && activeRow) {
      focusTarget(activeRow).focus({ preventScroll: true })
      revealRow(activeRow)
    }
    if (showRing) {
      ringVisible = !!activeRow
      syncFocusRing(false)
    }
    if (announceCount && selection.selected.size !== prevCount) {
      announce(selection.selected.size === 0 ? 'Selection cleared.' : `${selection.selected.size} ${selection.selected.size === 1 ? 'row' : 'rows'} selected.`)
    }
    onSelect?.({
      selected: [...selection.selected],
      anchorId: selection.anchorId,
      focusedId: selection.focusedId,
    })
  }

  if (checkAll && selectable) {
    on(checkAll, 'change', () => {
      dispatchSelection({ type: checkAll.checked ? 'all' : 'clear' }, { announceCount: true })
    })
  }

  // ---- Zero-Jump Row Expand ------------------------------------------------
  const expandedIds = new Set()

  function ensureDetailRow(row) {
    const id = row.dataset.rowId
    let detail = detailRowFor(id)
    if (!detail && typeof renderDetail === 'function') {
      detail = doc.createElement('tr')
      detail.className = 'mb-table-detail-row'
      detail.dataset.detailFor = id
      detail.id = `${tableId}-detail-${id}`
      detail.hidden = true
      detail.setAttribute('inert', '')
      detail.setAttribute('aria-hidden', 'true')
      const td = doc.createElement('td')
      td.className = 'mb-table-detail-cell'
      td.colSpan = headers.length || 1
      const clip = doc.createElement('div')
      clip.className = 'mb-table-detail-clip'
      const inner = doc.createElement('div')
      inner.className = 'mb-table-detail-inner'
      const content = renderDetail(id, row)
      if (content) inner.append(content)
      clip.append(inner)
      td.append(clip)
      detail.append(td)
      row.after(detail)
    }
    return detail
  }

  function initExpandables() {
    if (!expandable) return
    for (const row of allDataRows()) {
      const id = row.dataset.rowId
      const btn = row.querySelector('button.mb-table-expand')
      const detail = detailRowFor(id)
      if (detail) {
        if (!detail.id) detail.id = `${tableId}-detail-${id}`
        const open = detail.dataset.expanded === 'true' || (!detail.hidden && row.dataset.expanded === 'true')
        if (open) expandedIds.add(id)
        detail.dataset.expanded = String(open)
        detail.hidden = !open
        detail.toggleAttribute('inert', !open)
        detail.setAttribute('aria-hidden', String(!open))
        row.dataset.expanded = String(open)
        if (btn) {
          btn.setAttribute('aria-expanded', String(open))
          btn.setAttribute('aria-controls', detail.id)
        }
      } else if (btn) {
        btn.setAttribute('aria-expanded', String(expandedIds.has(id)))
      }
    }
  }
  initExpandables()

  function setExpanded(rowId, open, { user = false } = {}) {
    if (!expandable) return false
    const row = allDataRows().find((r) => r.dataset.rowId === rowId)
    if (!row) return false
    const detail = ensureDetailRow(row)
    if (!detail) return false
    const btn = row.querySelector('button.mb-table-expand')
    if (btn && !btn.getAttribute('aria-controls')) btn.setAttribute('aria-controls', detail.id)

    const gen = (detailGen.get(rowId) ?? 0) + 1
    detailGen.set(rowId, gen)
    clearTimeout(detailTimers.get(rowId))

    if (open) {
      expandedIds.add(rowId)
      row.dataset.expanded = 'true'
      btn?.setAttribute('aria-expanded', 'true')
      detail.hidden = false
      detail.removeAttribute('inert')
      detail.setAttribute('aria-hidden', 'false')
      if (motion.matches) {
        detail.dataset.expanded = 'true'
        syncFocusRing(true)
      } else {
        // Commit 0fr before switching to 1fr so the CSS grid track glides open smoothly.
        detail.dataset.expanded = 'false'
        void detail.offsetHeight
        detail.dataset.expanded = 'true'
        syncFocusRing(false)
      }
      if (user) announce('Row details expanded.')
    } else {
      expandedIds.delete(rowId)
      row.dataset.expanded = 'false'
      btn?.setAttribute('aria-expanded', 'false')
      detail.dataset.expanded = 'false'
      detail.setAttribute('inert', '')
      detail.setAttribute('aria-hidden', 'true')
      const finishHide = () => {
        if (detailGen.get(rowId) !== gen) return
        detail.hidden = true
        syncFocusRing(true)
      }
      if (motion.matches) {
        finishHide()
      } else {
        const clip = detail.querySelector('.mb-table-detail-clip')
        if (clip) {
          const onEnd = (ev) => {
            if (ev.target !== clip || ev.propertyName !== 'grid-template-rows') return
            clip.removeEventListener('transitionend', onEnd)
            finishHide()
          }
          clip.addEventListener('transitionend', onEnd)
          detailTimers.set(rowId, setTimeout(() => {
            clip.removeEventListener('transitionend', onEnd)
            finishHide()
          }, 280))
        } else {
          finishHide()
        }
      }
      if (user) announce('Row details collapsed.')
    }
    onExpand?.({ rowId, expanded: open, expandedIds: [...expandedIds] })
    return open
  }

  // ---- Tbody Pointer & Keyboard Interactions -------------------------------
  if (tbody) {
    // Prevent native text selection drag highlight during Shift+Click range selection.
    on(tbody, 'mousedown', (event) => {
      if (!selectable || !event.shiftKey) return
      const row = event.target.closest?.('tr.mb-table-row')
      if (!row || event.target.closest?.('tr.mb-table-detail-row')) return
      event.preventDefault()
    })

    on(tbody, 'click', (event) => {
      const expandBtn = event.target.closest?.('button.mb-table-expand')
      if (expandBtn && expandable) {
        event.stopPropagation()
        const row = expandBtn.closest('tr.mb-table-row')
        if (row) {
          const id = row.dataset.rowId
          setExpanded(id, !expandedIds.has(id), { user: true })
        }
        return
      }
      if (!selectable && !cellFocus) return
      const row = event.target.closest?.('tr.mb-table-row')
      if (!row || event.target.closest?.('tr.mb-table-detail-row')) return
      const id = row.dataset.rowId
      const checkbox = event.target.closest?.('input[type="checkbox"].mb-table-check, input[type="checkbox"]')
      if (checkbox && selectable) {
        keyboardActive = false
        ringVisible = false
        if (event.shiftKey) {
          dispatchSelection({ type: 'range', id, additive: true }, { announceCount: true })
        } else {
          dispatchSelection({ type: 'toggle', id }, { announceCount: true })
        }
        syncFocusRing(true)
        return
      }
      // Ignore clicks on other interactive controls inside cells (links, action buttons, inputs).
      if (event.target.closest?.('a[href], button, input, select, textarea, label')) return
      keyboardActive = false
      if (cellFocus) {
        const cell = event.target.closest('td, th')
        if (!cell || cell.parentElement !== row) return
        column = cell.cellIndex
      } else ringVisible = false
      const type = !selectable ? 'focus' : event.shiftKey ? 'range' : event.metaKey || event.ctrlKey ? 'toggle' : 'click'
      dispatchSelection({ type, id }, { focus: cellFocus, showRing: cellFocus, announceCount: true })
      if (!cellFocus) syncFocusRing(true)
    })

    on(tbody, 'keydown', (event) => {
      const row = event.target.closest?.('tr.mb-table-row')
      if (!row || event.target.closest?.('tr.mb-table-detail-row')) return
      // Let text inputs or other interactive fields inside a row handle their own keys.
      if (event.target !== row && event.target.matches?.('input:not([type="checkbox"]), textarea, select')) return

      const id = row.dataset.rowId
      keyboardActive = true

      if (cellFocus && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
        event.preventDefault()
        const delta = event.key === 'ArrowRight' ? 1 : -1
        const from = event.target.closest('td, th')?.cellIndex ?? column
        column = Math.max(0, Math.min(row.cells.length - 1, from + delta))
        dispatchSelection({ type: 'focus', id }, { focus: true, showRing: true })
        return
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        const delta = event.key === 'ArrowDown' ? 1 : -1
        dispatchSelection(
          { type: 'keyboardMove', delta, shift: selectable && event.shiftKey },
          { focus: true, showRing: true, announceCount: selectable && event.shiftKey },
        )
        return
      }
      if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault()
        dispatchSelection(
          { type: 'keyboardMove', edge: event.key === 'Home' ? 'start' : 'end', shift: selectable && event.shiftKey },
          { focus: true, showRing: true, announceCount: selectable && event.shiftKey },
        )
        return
      }
      if (event.key === ' ' && selectable) {
        if (event.target.matches?.('button, a[href]')) return
        event.preventDefault()
        if (event.shiftKey) {
          dispatchSelection({ type: 'range', id }, { showRing: true, announceCount: true })
        } else {
          dispatchSelection({ type: 'toggle', id }, { showRing: true, announceCount: true })
        }
        return
      }
      if (event.key === 'Enter' && expandable) {
        if (event.target.matches?.('a[href], button:not(.mb-table-expand)')) return
        event.preventDefault()
        setExpanded(id, !expandedIds.has(id), { user: true })
        return
      }
      if (event.key === 'ArrowRight' && expandable && !expandedIds.has(id)) {
        event.preventDefault()
        setExpanded(id, true, { user: true })
        return
      }
      if (event.key === 'ArrowLeft' && expandable && expandedIds.has(id)) {
        event.preventDefault()
        setExpanded(id, false, { user: true })
        return
      }
      if (event.key === 'Escape' && selectable && selection.selected.size > 0) {
        event.preventDefault()
        dispatchSelection({ type: 'clear' }, { showRing: ringVisible, announceCount: true })
        return
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a' && selectable) {
        event.preventDefault()
        dispatchSelection({ type: 'all' }, { showRing: ringVisible, announceCount: true })
      }
    })

    on(tbody, 'focusin', (event) => {
      const row = event.target.closest?.('tr.mb-table-row')
      if (!row || event.target.closest?.('tr.mb-table-detail-row')) return
      const id = row.dataset.rowId
      const cell = cellFocus && event.target.closest('td, th')
      const moved = cell === event.target && cell.parentElement === row && cell.cellIndex !== column
      if (moved) column = cell.cellIndex
      if (id && (moved || id !== selection.focusedId)) {
        selection = { ...selection, focusedId: id }
        syncSelectionDom()
      }
      if (cellFocus) {
        // Embedded controls keep their own native focus indication.
        ringVisible = cell === event.target
        syncFocusRing()
        return
      }
      const visibleFocus = keyboardActive || row.matches?.(':focus-visible') || event.target.matches?.(':focus-visible')
      if (visibleFocus) {
        ringVisible = true
        syncFocusRing(!ring.hasAttribute('data-visible'))
      }
    })

    on(tbody, 'focusout', (event) => {
      const next = event.relatedTarget
      if (!next || !tbody.contains(next)) {
        ringVisible = false
        cancelSpringTask(tickRing)
        paintRing()
      }
    })
  }

  on(doc, 'keydown', (event) => {
    if (event.key === 'Tab' || event.key.startsWith('Arrow')) keyboardActive = true
  }, { capture: true })
  on(doc, 'pointerdown', () => { keyboardActive = false }, { capture: true })

  // Live reduced-motion response: settle any active transitions immediately.
  const onMotionChange = () => {
    if (motion.matches) {
      cancelFlipAnimations()
      syncFocusRing(true)
    }
  }
  motion.addEventListener('change', onMotionChange)

  // Lock column widths after initial measurement and watch container width changes only.
  initialWidths = measureInitialWidths()
  widths = [...initialWidths]
  applyWidths()
  syncSelectionDom()
  syncScrollFlags()

  let lastScrollWidth = Math.round(scroll.clientWidth)
  const ro = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => {
      const nextWidth = Math.round(scroll.clientWidth)
      if (!userResized && !dragging && nextWidth !== lastScrollWidth) {
        lastScrollWidth = nextWidth
        initialWidths = measureInitialWidths()
        widths = [...initialWidths]
        applyWidths()
      }
      syncScrollFlags()
      syncFocusRing(true)
    })
    : null
  ro?.observe(wrap)
  ro?.observe(scroll)

  return {
    wrap,
    scroll,
    sort(key, dir, opts) {
      applySort(key, dir, opts)
    },
    clearSort(opts) {
      applySort(null, 'none', opts)
    },
    resizeColumn(colIndex, width) {
      return resizeColumnTo(colIndex, width, { showGuide: false, announceChange: false })
    },
    resetWidths() {
      userResized = false
      initialWidths = measureInitialWidths()
      widths = [...initialWidths]
      applyWidths()
      syncScrollFlags()
      syncFocusRing(true)
      announce('Column widths reset to default.')
      onResize?.({ index: -1, key: null, label: null, width: null, widths: [...widths], clamped: null })
    },
    select(rowIds = []) {
      const valid = new Set(dataRows().map((r) => r.dataset.rowId))
      const clean = [...rowIds].filter((id) => valid.has(id))
      selection = {
        selected: new Set(clean),
        anchorId: clean[0] ?? null,
        focusedId: clean.at(-1) ?? selection.focusedId,
      }
      syncSelectionDom()
      onSelect?.({ selected: [...selection.selected], anchorId: selection.anchorId, focusedId: selection.focusedId })
    },
    selectAll() {
      dispatchSelection({ type: 'all' }, { announceCount: true })
    },
    clearSelection() {
      dispatchSelection({ type: 'clear' }, { announceCount: true })
    },
    toggleExpand(rowId, force) {
      const next = force === undefined ? !expandedIds.has(rowId) : Boolean(force)
      return setExpanded(rowId, next)
    },
    expandAll() {
      for (const row of dataRows()) setExpanded(row.dataset.rowId, true)
    },
    collapseAll() {
      for (const id of [...expandedIds]) setExpanded(id, false)
    },
    focusRow(rowId, { showRing = true } = {}) {
      keyboardActive = showRing
      dispatchSelection({ type: 'focus', id: rowId }, { focus: true, showRing })
    },
    capturePositions: captureRowPositions,
    animatePositions: animateRowPositions,
    sync() {
      ensureRowIds()
      initExpandables()
      syncSelectionDom()
      syncScrollFlags()
      syncFocusRing(true)
    },
    getState() {
      return {
        sort: { ...sortState },
        widths: [...widths],
        selected: [...selection.selected],
        anchorId: selection.anchorId,
        focusedId: selection.focusedId,
        expanded: [...expandedIds],
      }
    },
    destroy() {
      life.abort()
      motion.removeEventListener('change', onMotionChange)
      ro?.disconnect()
      cancelSpringTask(tickRing)
      cancelFlipAnimations()
      clearTimeout(guideTimer)
      for (const t of detailTimers.values()) clearTimeout(t)
      detailTimers.clear()
      guidePin.clear()
      ringPin.clear()
      guide.remove()
      ring.remove()
      wrap.removeAttribute('data-focus-ring-active')
      if (cellFocus) {
        for (const row of allDataRows()) for (const cell of row.cells) {
          if (!originalTabs.has(cell)) continue
          const tab = originalTabs.get(cell)
          if (tab === null) cell.removeAttribute('tabindex')
          else cell.setAttribute('tabindex', tab)
        }
      }
      live.remove()
      for (const h of resizerHandles) h?.remove()
      for (const { th, btn, textSpan } of createdSortButtons) {
        th.prepend(...textSpan.childNodes)
        btn.remove()
      }
      if (createdColgroup) colgroup.remove()
      if (sheet && Array.isArray(sheetHost.adoptedStyleSheets)) {
        sheetHost.adoptedStyleSheets = sheetHost.adoptedStyleSheets.filter((s) => s !== sheet)
      }
      delete table.dataset.mbTableId
      delete table.dataset.mbColumnsLocked
      if (createdScroll && createdWrap) {
        wrap.replaceWith(table)
      } else if (createdScroll) {
        scroll.replaceWith(table)
      } else if (createdWrap) {
        wrap.replaceWith(scroll)
      }
    },
  }
}
