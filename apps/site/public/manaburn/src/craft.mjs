/**
 * Craft checks for a running page. They press, hover, focus, mute and repaint
 * the real thing and measure what a person would notice, so a flat button or a
 * mute icon that lies is caught before anyone meets it.
 *
 *   const results = await checkCraft()                      // this page
 *   const results = await checkCraft(frame.contentWindow)   // a page in a frame
 *   results.filter(result => result.pass === false)
 *
 * Mark the main action with data-craft-primary; otherwise the first .mb-pill or
 * button is used. A sound toggle is found by data-mb-sound (mountSoundToggle
 * adds it), and pressing the main action must be able to make a sound. The page
 * is left as it was found.
 */
export const CRAFT_CHECKS = Object.freeze([
  ['press', 'Press', 'The main button moves the moment you touch it'],
  ['states', 'Hover and focus', 'Every control answers a pointer and the keyboard'],
  ['sound', 'Sound', 'The speaker icon tells the truth'],
  ['theme', 'Light and Dark', 'Both follow the device and stay readable'],
  ['layout', 'Layout', 'Nothing spills, hides or crowds'],
].map(([id, name, promise]) => Object.freeze({ id, name, promise })))

const CONTROLS = 'button,a[href],input:not([type=hidden]),select,textarea,summary,[role=slider],[role=switch]'
const LOOK = ['backgroundColor', 'color', 'borderTopColor', 'boxShadow', 'transform', 'translate', 'scale', 'rotate', 'opacity', 'filter', 'textDecorationLine', 'textDecorationColor', 'outlineStyle', 'outlineColor', 'outlineWidth']
const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`

/** WCAG contrast between two [r, g, b] colors. */
export function contrast(a, b) {
  const light = rgb => rgb.slice(0, 3).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0)
  const x = light(a), y = light(b)
  return (Math.max(x, y) + .05) / (Math.min(x, y) + .05)
}

/** Let a page be hovered, focused and pressed by script, using its own rules. */
function mirrorStates(win) {
  const { document: doc } = win, before = [...doc.adoptedStyleSheets], copies = []
  const read = rules => [...rules].map(rule => {
    if (rule instanceof win.CSSFontFaceRule) return ''
    if (rule instanceof win.CSSImportRule) { try { return `@media ${rule.media.mediaText || 'all'}{${read(rule.styleSheet.cssRules)}}` } catch { return '' } }
    return rule.cssText.replace(/(?<!\((?:any-)?hover):(hover|active|focus-visible)(?![\w-])/g, ':is(:$1,[data-craft-state~="$1"])')
  }).join('\n')
  for (const sheet of [...doc.styleSheets, ...before]) {
    try {
      const copy = new win.CSSStyleSheet({ baseURL: sheet.href ?? doc.baseURI, media: sheet.media?.mediaText })
      copy.replaceSync(read(sheet.cssRules)); copies.push(copy)
    } catch { /* a sheet from another origin cannot be read, so its states cannot be tried */ }
  }
  doc.adoptedStyleSheets = [...before, ...copies]
  const marked = new Set()
  return {
    force(node, ...states) { for (let at = node; at && at !== doc; at = at.parentElement) { at.dataset.craftState = states.join(' '); marked.add(at) } },
    clear() { for (const node of marked) delete node.dataset.craftState; marked.clear() },
    destroy() { this.clear(); doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter(sheet => !copies.includes(sheet)) },
  }
}

function tools(win) {
  const { document: doc } = win, chip = doc.createElement('canvas').getContext('2d', { willReadFrequently: true }), known = new Map()
  const rgba = color => {
    if (!known.has(color)) { chip.clearRect(0, 0, 1, 1); chip.fillStyle = color; chip.fillRect(0, 0, 1, 1); known.set(color, [...chip.getImageData(0, 0, 1, 1).data]) }
    return known.get(color)
  }
  const over = (top, under) => top.slice(0, 3).map((v, i) => v * top[3] / 255 + under[i] * (1 - top[3] / 255))
  const seen = node => { const box = node.getBoundingClientRect(); return box.width > 1 && box.height > 1 && node.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !node.closest('.mb-sr,[inert]') }
  return {
    frame: () => new Promise(done => win.requestAnimationFrame(done)),
    settle(node = doc) { for (const motion of node === doc ? doc.getAnimations() : node.getAnimations({ subtree: true })) if (motion instanceof win.CSSTransition) motion.finish() },
    controls: () => [...doc.querySelectorAll(CONTROLS)].filter(node => !node.disabled && node.getAttribute('aria-disabled') !== 'true' && seen(node)),
    look: node => [node, ...node.querySelectorAll('*')].slice(0, 12).map(part => [null, '::before', '::after'].map(piece => { const now = win.getComputedStyle(part, piece); return LOOK.map(key => now[key]).join() }).join('|')).join('/'),
    /** The solid color behind a node, looking through anything see-through. */
    behind(node) {
      const layers = []
      for (let at = node; at; at = at.parentElement) { const c = rgba(win.getComputedStyle(at).backgroundColor); if (c[3]) layers.push(c); if (c[3] === 255) break }
      return layers.reverse().reduce((under, top) => over(top, under), [255, 255, 255])
    },
    ink: (node, paper) => over(rgba(win.getComputedStyle(node).color), paper),
    rgba, over, seen,
  }
}

const name = node => (node.getAttribute('aria-label') || node.textContent || node.name || node.tagName).trim().slice(0, 28)
const list = nodes => nodes.slice(0, 2).map(node => `“${name(node)}”`).join(', ') + (nodes.length > 2 ? ` and ${nodes.length - 2} more` : '')
const pointer = (win, node, type) => { const r = node.getBoundingClientRect(); node.dispatchEvent(new win.PointerEvent(type, { bubbles: true, isPrimary: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 })) }

async function press({ win, on, kit, main }) {
  if (!main) return { pass: false, detail: 'There is no main button to press.' }
  const still = win.matchMedia('(prefers-reduced-motion: reduce)').matches
  kit.settle(); const rest = kit.look(main), from = win.performance.now(), shapes = new Set()
  let first = null, frames = 0
  on.force(main, 'hover', 'active'); pointer(win, main, 'pointerdown')
  for (const end = from + 420; win.performance.now() < end;) {
    await kit.frame(); frames++; const now = kit.look(main)
    if (now !== rest) { first ??= { ms: Math.round(win.performance.now() - from), frames }; shapes.add(now) }
  }
  on.clear(); pointer(win, main, 'pointerup')
  let back = false
  for (const end = win.performance.now() + 1600; !back && win.performance.now() < end;) { await kit.frame(); back = kit.look(main) === rest }
  if (!first) return { pass: false, detail: 'Nothing moves when you press it.' }
  const quick = first.ms <= 100 || first.frames <= 2, smooth = still || shapes.size >= 3
  return {
    pass: quick && smooth && back, measures: { ...first, steps: shapes.size, back },
    detail: !quick ? `It waits ${first.ms} ms before it answers.` : !back ? 'It does not come back to rest.' : !smooth ? 'It jumps instead of moving.' : still ? `Answers in ${first.ms} ms and holds still, as asked.` : `Answers in ${first.ms} ms, then springs back.`,
  }
}

async function states({ win, on, kit }) {
  const all = kit.controls(), hover = [], focus = [], before = win.document.activeElement
  for (const node of all) {
    kit.settle(); const rest = kit.look(node)
    if (!node.matches('input,select,textarea,[role=slider]')) { on.force(node, 'hover'); kit.settle(node); if (kit.look(node) === rest) hover.push(node); on.clear(); kit.settle(node) }
    node.focus({ preventScroll: true, focusVisible: true }); on.force(node, 'focus-visible'); kit.settle(node)
    const now = win.getComputedStyle(node), ring = now.outlineStyle !== 'none' && parseFloat(now.outlineWidth) >= 2
    const paper = kit.behind(node.parentElement ?? node), clear = ring && contrast(kit.over(kit.rgba(now.outlineColor), paper), paper) >= 3
    if (!clear && !(!ring && kit.look(node) !== rest)) focus.push(node)
    on.clear(); node.blur()
  }
  before?.focus?.({ preventScroll: true }); await kit.frame()
  return {
    pass: all.length > 0 && !hover.length && !focus.length, measures: { controls: all.length, hover: hover.length, focus: focus.length },
    detail: hover.length || focus.length ? [hover.length && `No hover on ${list(hover)}.`, focus.length && `No clear focus on ${list(focus)}.`].filter(Boolean).join(' ') : `All ${count(all.length, 'control')} answer.`,
  }
}

async function sound({ win, main, doc }) {
  const toggle = doc.querySelector('[data-mb-sound]')
  if (!toggle || !main) return { pass: null, detail: 'This page has no sound.' }
  if (!win.navigator.userActivation?.hasBeenActive) return { pass: null, detail: 'Tap the page once, then check again.' }
  // Count what really starts, whatever the icon says.
  let started = 0
  const undo = [win.AudioScheduledSourceNode, win.AudioBufferSourceNode].filter(type => Object.hasOwn(type.prototype, 'start')).map(({ prototype }) => {
    const { start } = prototype; prototype.start = function (...args) { started++; return start.apply(this, args) }; return () => { prototype.start = start }
  })
  const listen = async () => { started = 0; pointer(win, main, 'pointerdown'); pointer(win, main, 'pointerup'); await new Promise(done => win.setTimeout(done, 180)); return started }
  const says = () => toggle.getAttribute('aria-pressed') === 'true'
  toggle.dataset.craftTrial = ''
  try {
    const first = says(), a = await listen(), icon = toggle.querySelector('path:last-child')?.getAttribute('d')
    toggle.click(); await new Promise(done => win.setTimeout(done, 60)); const second = says(), swapped = icon !== (toggle.querySelector('path:last-child')?.getAttribute('d')), b = await listen(); toggle.click()
    const honest = first !== second && swapped && first === a > 0 && second === b > 0, [on, off] = first ? [a, b] : [b, a]
    const quiet = win.matchMedia('(prefers-reduced-motion: reduce)').matches, chosen = 'mbSoundChosen' in toggle.dataset, right = chosen || first === (toggle.dataset.mbSound === 'game' && !quiet)
    return { pass: honest && right, measures: { on, off, first }, detail: !honest ? `Says on: ${count(on, 'tone')}. Says off: ${count(off, 'tone')}.` : !right ? `Starts ${first ? 'loud' : 'silent'}, which is wrong here.` : `${chosen ? '' : `Starts ${first ? 'on' : 'silent'}. `}On plays, off is silent.` }
  } finally { undo.forEach(run => run()); delete toggle.dataset.craftTrial }
}

async function theme({ win, kit, doc }) {
  const root = doc.documentElement, kept = root.dataset.mbTheme, worst = {}, papers = {}
  try {
    delete root.dataset.mbTheme
    const follows = /light/.test(win.getComputedStyle(root).colorScheme) && /dark/.test(win.getComputedStyle(root).colorScheme)
    for (const scheme of ['light', 'dark']) {
      root.dataset.mbTheme = scheme; await kit.frame(); kit.settle(); papers[scheme] = kit.behind(doc.body)
      worst[scheme] = { ratio: 21 }
      for (const node of doc.querySelectorAll('body *')) {
        if (![...node.childNodes].some(child => child.nodeType === 3 && child.data.trim()) || !kit.seen(node) || node.closest(':disabled,[aria-hidden=true]')) continue
        const now = win.getComputedStyle(node), size = parseFloat(now.fontSize), need = size >= 24 || size >= 18.66 && now.fontWeight >= 700 ? 3 : 4.5
        const paper = kit.behind(node), ratio = contrast(kit.ink(node, paper), paper) * 4.5 / need
        if (ratio < worst[scheme].ratio) worst[scheme] = { ratio, node }
      }
      await new Promise(done => win.setTimeout(done, 280))
    }
    const differs = contrast(papers.light, [0, 0, 0]) > contrast(papers.dark, [0, 0, 0]), weak = Object.entries(worst).filter(([, { ratio }]) => ratio < 4.5)
    const say = scheme => worst[scheme].ratio.toFixed(1)
    return {
      pass: follows && differs && !weak.length, measures: { light: worst.light.ratio, dark: worst.dark.ratio, follows },
      detail: !follows ? 'It does not follow the device theme.' : !differs ? 'Light and Dark look the same.' : weak.length ? `Hard to read in ${weak.map(([scheme, { node, ratio }]) => `${scheme === 'light' ? 'Light' : 'Dark'}: ${list([node])} at ${ratio.toFixed(1)}`).join('; ')}.` : `Faintest text: ${say('light')} in Light, ${say('dark')} in Dark. 4.5 passes.`,
    }
  } finally { if (kept) root.dataset.mbTheme = kept; else delete root.dataset.mbTheme }
}

async function layout({ win, kit, main, doc }) {
  const all = kit.controls(), box = new Map(all.map(node => [node, node.getBoundingClientRect()]))
  const spill = doc.documentElement.scrollWidth - doc.documentElement.clientWidth
  const targets = all.filter(node => win.getComputedStyle(node).display !== 'inline'), small = targets.filter(node => Math.min(box.get(node).width, box.get(node).height) < 43.5)
  const cut = [...doc.querySelectorAll('body *')].filter(node => node.childElementCount === 0 && node.textContent.trim() && kit.seen(node) && win.getComputedStyle(node).overflowX !== 'visible' && node.scrollWidth > node.clientWidth + 1)
  const crowded = all.filter((a, i) => all.some((b, j) => { if (j <= i || a.contains(b) || b.contains(a)) return false; const p = box.get(a), q = box.get(b); return Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1 }))
  const hidden = main && box.get(main) && box.get(main).bottom + win.scrollY > win.innerHeight
  const faults = [spill > 0 && `Spills ${spill}px sideways.`, small.length && `Too small to tap: ${list(small)}.`, cut.length && `Cut off: ${list(cut)}.`, crowded.length && `Overlapping: ${list(crowded)}.`, hidden && 'The main button starts off screen.'].filter(Boolean)
  return { pass: all.length > 0 && !faults.length, measures: { spill, small: small.length, cut: cut.length, crowded: crowded.length }, detail: faults.join(' ') || `${count(targets.length, 'control')}, smallest ${Math.round(Math.min(...targets.map(node => Math.min(box.get(node).width, box.get(node).height))))}px. Nothing cut off.` }
}

const RUN = { press, states, sound, theme, layout }

/**
 * Run the checks in order. `only` picks some by id; `onResult` hears each as it
 * lands. Every result is { id, name, pass, detail, measures }, where pass is
 * null if the check does not apply.
 */
export async function checkCraft(win = globalThis, { only, onResult } = {}) {
  const doc = win.document, kit = tools(win), on = mirrorStates(win), results = []
  const main = () => [...doc.querySelectorAll('[data-craft-primary]'), ...doc.querySelectorAll('.mb-pill'), ...doc.querySelectorAll('button')].find(node => !node.disabled && kit.seen(node))
  try {
    for (const { id, name: label } of CRAFT_CHECKS) {
      if (only && !only.includes(id)) continue
      const result = { id, name: label, ...await RUN[id]({ win, doc, kit, on, main: main() }) }
      results.push(result); onResult?.(result)
    }
  } finally { on.destroy() }
  return results
}
