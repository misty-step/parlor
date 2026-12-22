import { SVG_NS } from './icons.mjs'

/** DOM-free on import. Products supply labels, relationships and events. */
const element = (tag, className, text) => {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text != null) node.textContent = text
  return node
}
function svg(tag, attributes) {
  const node = document.createElementNS(SVG_NS, tag)
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value)
  return node
}
function range(label, min, max, value) {
  const input = element('input')
  Object.assign(input, { type: 'range', min, max, value })
  input.setAttribute('aria-label', label)
  return input
}

const symbols = {
  code: 'M7 6 1 12l6 6M17 6l6 6-6 6M14 3l-4 18',
  model: 'M10 3Q10 12 1 13Q10 14 10 23Q11 14 19 13Q11 12 10 3ZM19 1v7m-3.5-3.5h7',
  owner: 'M16.5 7a4.5 4.5 0 1 1-9 0 4.5 4.5 0 1 1 9 0ZM3 21a9 7 0 0 1 18 0Z',
}
const roles = { code: 'Code', model: 'Model', owner: 'Owner' }

/** Lay out a fork or join from directed edges; predecessors can appear in any order. */
export function workflowColumns(nodes, edges) {
  const remaining = new Set(nodes.map(n => n.id))
  if (!nodes.length || remaining.size !== nodes.length || nodes.some(n => n.id == null || !Object.hasOwn(symbols,n.kind)))
    throw new TypeError('Provide unique nodes with code, model or owner glyphs')
  if (edges.some(([a,b]) => !remaining.has(a) || !remaining.has(b)))
    throw new RangeError('Unknown edge endpoint')
  const columns = []
  while (remaining.size) {
    const column = nodes.filter(({ id }) => remaining.has(id) && !edges.some(([a,b]) => id === b && remaining.has(a)))
    if (!column.length) throw new RangeError('Workflow must be acyclic')
    columns.push(column)
    column.forEach(n => remaining.delete(n.id))
  }
  return columns
}

export function mountWorkflow(root, { nodes, edges, onInspect, label = 'Workflow', initial = nodes[0]?.id }) {
  const columns = workflowColumns(nodes, edges)
  const buttons = new Map()
  const box = element('div', 'mb-flow')
  const map = element('div', 'mb-map')
  map.setAttribute('role', 'group')
  map.setAttribute('aria-label', label)
  const lines = svg('svg', { 'aria-hidden': true })
  map.append(lines)
  const info = element('div', 'mb-inspection')
  info.setAttribute('aria-live', 'polite')
  const title = element('strong')
  const detail = element('span')
  info.append(title, detail)
  box.append(map, info)
  const paths = edges.map(() => {
    const pair = ['wire', 'pulse'].map(name => svg('path', { class: name }))
    lines.append(...pair)
    return pair
  })
  function inspect(id, message) {
    const selected = nodes.find(n => n.id === id)
    if (!selected) throw new RangeError('Unknown node')
    for (const [key, button] of buttons) button.setAttribute('aria-pressed', String(key === id))
    edges.forEach((edge, i) => paths[i].forEach(path => path.classList.toggle('active', edge.includes(id))))
    title.textContent = selected.label
    detail.textContent = message ?? selected.detail ?? ''
    onInspect?.(selected)
  }
  for (const column of columns) {
    const group = element('div', 'mb-stage')
    for (const node of column) {
      const button = element('button', 'mb-node')
      button.type = 'button'
      button.dataset.kind = node.kind
      const icon = svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': true })
      icon.append(svg('path', { d: symbols[node.kind] }))
      button.append(icon, element('small', '', roles[node.kind]), element('span', '', node.label))
      button.onclick = () => inspect(node.id)
      buttons.set(node.id, button)
      group.append(button)
    }
    map.append(group)
  }
  root.replaceChildren(box)
  // Trace the edges between actual control bounds, even after a font or axis change.
  function draw() {
    const bounds = map.getBoundingClientRect()
    const vertical = getComputedStyle(map).flexDirection === 'column'
    edges.forEach(([a,b], i) => {
      const start = buttons.get(a).getBoundingClientRect()
      const end = buttons.get(b).getBoundingClientRect()
      const point = (rect, exit) => vertical
        ? [rect.left + rect.width/2 - bounds.left, (exit ? rect.bottom : rect.top) - bounds.top]
        : [(exit ? rect.right : rect.left) - bounds.left, rect.top + rect.height/2 - bounds.top]
      const [x,y] = point(start, true), [u,v] = point(end, false)
      const mid = vertical ? (y+v)/2 : (x+u)/2
      const bend = vertical ? [x+6,mid,u-6,mid] : [mid,y-6,mid,v+6]
      const arrow = vertical ? 'm-5 -9 5 9 5 -10' : 'm-9 -5 9 5 -10 5'
      const d = 'M' + [x,y] + 'C' + [...bend,u,v]
      paths[i][0].setAttribute('d', d + arrow)
      paths[i][1].setAttribute('d', d)
    })
  }
  const observer = new ResizeObserver(draw)
  observer.observe(map)
  buttons.forEach(b => observer.observe(b))
  inspect(initial)
  return { inspect, destroy() { observer.disconnect(); box.remove() } }
}

/** A replay is an ordered list of observations, not a workflow executor. */
export function mountSystemGraph(root, { frames, interval = 1600, ...options }) {
  if (!frames?.length || frames.some(f => !options.nodes.some(n => n.id === f.id)))
    throw new RangeError('Connect each frame to an existing node')
  const bar = element('div', 'mb-transport')
  const play = element('button', 'mb-pill', 'Play')
  play.type = 'button'
  const slider = range('Timeline', 0, frames.length - 1, 0)
  const time = element('output')
  const media = matchMedia('(prefers-reduced-motion: reduce)')
  let timer
  function pause() {
    clearInterval(timer)
    timer = null
    play.textContent = 'Play'
  }
  function display(index) {
    const frame = frames[index]
    slider.value = index
    time.textContent = frame.time
    slider.setAttribute('aria-valuetext', frame.time)
    if (index === frames.length - 1) pause()
    options.onFrame?.(frame, index)
  }
  let seeking = true
  const graph = mountWorkflow(root, { ...options, initial: frames[0].id, onInspect(node) {
    if (seeking) return
    pause()
    const index = frames.findIndex(f => f.id === node.id)
    if (index >= 0) display(index)
    options.onInspect?.(node)
  } })
  function seek(index) {
    if (!Number.isInteger(index) || !frames[index]) throw new RangeError('Unknown frame')
    const frame = frames[index]
    seeking = true
    graph.inspect(frame.id, frame.detail)
    seeking = false
    display(index)
  }
  seek(0)
  slider.oninput = () => { pause(); seek(slider.valueAsNumber) }
  play.onclick = () => {
    if (timer) return pause()
    if (slider.valueAsNumber === frames.length - 1) seek(0)
    if (frames.length < 2) return
    play.textContent = 'Pause'
    timer = setInterval(() => seek(slider.valueAsNumber + 1), interval)
  }
  bar.append(play, slider, time)
  root.firstElementChild.append(bar)
  media.addEventListener('change', pause)
  document.addEventListener('visibilitychange', pause)
  return { seek(index) { pause(); seek(index) }, pause, destroy() {
    pause()
    media.removeEventListener('change', pause)
    document.removeEventListener('visibilitychange', pause)
    graph.destroy()
  } }
}

export function eventsInWindow(events, start, end) {
  return events.filter(event => event.time >= start && event.time <= end)
}

/** Integer ticks; drag either boundary or translate the window as a unit. */
export function mountScrubber(root, { events, min = 0, max, start = min, end = max,
  format = String, noun = 'events', onChange }) {
  if (![min, start, end, max].every(Number.isSafeInteger) || !(min <= start && start < end && end <= max))
    throw new RangeError('Expected min ≤ start < end ≤ max in integer ticks')
  const box = element('div', 'mb-scrub')
  const readout = element('output')
  const count = element('strong'), duration = element('span')
  readout.append(count, duration)
  const plot = element('div', 'mb-plot')
  const low = range('Window start', min, max, start)
  const high = range('Window end', min, max, end)
  const chart = svg('svg', { 'aria-hidden': true })
  const windowRect = svg('rect', { height: '100%' })
  const handles = [low, high].map(() => svg('path', {}))
  const dots = events.map(() => svg('circle', { r: 3 }))
  chart.append(windowRect, ...dots, ...handles)
  plot.append(chart, low, high)
  const axis = element('div', 'mb-axis')
  axis.append(element('span', '', format(min)), element('span', '', format(max)))
  box.append(readout, plot, axis)
  root.replaceChildren(box)
  function draw() {
    const width = chart.clientWidth, height = chart.clientHeight
    const x = t => width * (t-min)/(max-min)
    windowRect.setAttribute('x', x(start))
    windowRect.setAttribute('width', x(end) - x(start))
    const stacks = new Map()
    events.forEach(({ time }, i) => {
      const row = stacks.get(time) || 0
      stacks.set(time, row + 1)
      dots[i].setAttribute('cx', x(time))
      dots[i].classList.toggle('active', time >= start && time <= end)
    })
    const step = Math.min(13, (height-16)/Math.max(1,...stacks.values()))
    events.forEach(({time}, i) => {
      stacks.set(time, stacks.get(time)-1)
      dots[i].setAttribute('cy', height - 10 - step * stacks.get(time))
      dots[i].setAttribute('r', Math.min(4, step*.4, width/(max-min)*.39))
    })
    handles.forEach((path,i) => {
      const pos = x(i ? end : start)
      path.setAttribute('d', 'M'+pos+' 0V'+height+'M'+pos+' '+height/2+'v-16h6v32h-12v-32h6Z')
    })
  }
  function update() {
    low.max = end-1
    high.min = start+1
    low.value = start
    high.value = end
    low.setAttribute('aria-valuetext', format(start))
    high.setAttribute('aria-valuetext', format(end))
    const selected = eventsInWindow(events, start, end)
    count.textContent = selected.length + ' ' + noun
    duration.textContent = format(start) + ' – ' + format(end)
    draw()
    onChange?.(selected, { start, end })
  }
  low.oninput = () => { start = low.valueAsNumber; update() }
  high.oninput = () => { end = high.valueAsNumber; update() }
  let drag
  function position(e) {
    const bounds = chart.getBoundingClientRect()
    return min + (e.clientX - bounds.left)/bounds.width * (max-min)
  }
  plot.onpointerdown = e => {
    if (e.button || drag) return
    const t = position(e)
    const margin = Math.min((end-start)/3, 18*(max-min)/chart.clientWidth)
    drag = { id: e.pointerId, t, start, end, move: t > start+margin && t < end-margin, left: t < (start+end)/2 }
    plot.setPointerCapture(e.pointerId)
    plot.onpointermove(e)
  }
  plot.onpointermove = e => {
    if (drag?.id !== e.pointerId) return
    const t = position(e)
    if (drag.move) {
      const delta = Math.min(max-drag.end, Math.max(min-drag.start, Math.round(t-drag.t)))
      start = drag.start+delta
      end = drag.end+delta
    } else if (drag.left) start = Math.max(min, Math.min(end-1, Math.round(t)))
    else end = Math.min(max, Math.max(start+1, Math.round(t)))
    update()
  }
  plot.onlostpointercapture = () => { drag = null }
  const observer = new ResizeObserver(draw)
  observer.observe(chart)
  update()
  return { destroy() { observer.disconnect(); box.remove() } }
}
