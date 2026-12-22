/**
 * Micro-sounds with no audio files. Every sound is computed when it plays, from
 * the Amber Relay study: a clean electronic key on a five-note scale, so any run
 * of touches stays in tune.
 *
 *   const sound = createSound({ kind: 'game' })       // on until muted
 *   const sound = createSound({ kind: 'app' })        // silent until asked
 *   mountSoundToggle(button, sound)                   // one icon, no settings
 *   sound.play('tap', { i: 2 })
 */
import { createIcon } from './icons.mjs'

/** Press, come to rest, choice made, good news, and not that. */
export const MOMENTS = Object.freeze(['tap', 'settle', 'confirm', 'chime', 'error'])
const LEVEL = .65
const SCALE = [0, 2, 4, 7, 9]
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const semi = n => 2 ** (n / 12)
/** Semitones above the root for any step, so step 5 is an octave up from step 0. */
export const scaleStep = i => SCALE[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5)

function random(seed) { let s = seed; return () => { s = s * 16807 % 2147483647; return s / 1073741823.5 - 1 } }

/** One bench per output: a two-oscillator key, a click of noise and a small room. */
function createBench(ctx, out) {
  const length = Math.floor(ctx.sampleRate * .5), air = ctx.createBuffer(2, length, ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const data = air.getChannelData(c), next = random(11 + c * 97); let y = 0
    for (let i = 0; i < length; i++) { y += .35 * (next() - y); data[i] = y * (1 - i / length) ** 3.2 }
  }
  const room = ctx.createConvolver(), wet = ctx.createGain(); room.buffer = air; wet.gain.value = .5; room.connect(wet); wet.connect(out)
  const hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), grain = random(7)
  hiss.getChannelData(0).forEach((_, i, data) => { data[i] = grain() })

  function place(pan, send) {
    const gain = ctx.createGain(), side = ctx.createStereoPanner(); side.pan.value = clamp(pan, -.8, .8); gain.connect(side); side.connect(out)
    if (send) { const tap = ctx.createGain(); tap.gain.value = send; side.connect(tap); tap.connect(room) }
    return gain
  }
  const shape = (param, t, peak, attack, decay) => { param.setValueAtTime(.00001, t); param.linearRampToValueAtTime(peak, t + attack); param.exponentialRampToValueAtTime(.00001, t + attack + decay) }
  return {
    key(t, f, { ratio = 2, index = 1.4, bright = .05, decay = .07, v = 1, pan = 0, send = 0 }) {
      const carrier = ctx.createOscillator(), mod = ctx.createOscillator(), depth = ctx.createGain(), gain = ctx.createGain()
      carrier.frequency.value = f; mod.frequency.value = f * ratio
      depth.gain.setValueAtTime(f * index, t); depth.gain.exponentialRampToValueAtTime(.01, t + bright)
      mod.connect(depth); depth.connect(carrier.frequency); shape(gain.gain, t, v, .0015, decay); carrier.connect(gain); gain.connect(place(pan, send))
      for (const osc of [carrier, mod]) { osc.start(t); osc.stop(t + decay + .05) }
    },
    click(t, f, { decay = .003, v = 1, pan = 0 }) {
      const source = ctx.createBufferSource(), band = ctx.createBiquadFilter(), gain = ctx.createGain()
      source.buffer = hiss; source.loop = true; band.type = 'bandpass'; band.frequency.value = f; shape(gain.gain, t, v, .001, decay)
      source.connect(band); band.connect(gain); gain.connect(place(pan, 0)); source.start(t, t * 7.3 % .8); source.stop(t + decay + .06)
    },
  }
}

/* f = the product's own key, i = step on the scale, v = how hard, pan = where */
const PLAY = {
  tap(b, t, { f, i, v, pan }) { b.key(t, f * semi(scaleStep(i)), { bright: .02, index: 1.8, v: .95 * v, pan, send: .03 }); b.click(t, 5200, { v: .6 * v, pan }) },
  settle(b, t, { f, v, pan }) { b.key(t, f / 2, { decay: .09, bright: .03, ratio: 1, index: 1, v: .72 * v, pan, send: .03 }); b.key(t + .05, f / 4, { decay: .1, ratio: 1, index: .5, v: .6 * v, pan, send: .03 }) },
  confirm(b, t, { f, v, pan }) { for (const [at, n] of [[0, 0], [.075, 7], [.15, 12]]) b.key(t + at, f * semi(n), { decay: at === .15 ? .17 : .065, index: 1.1, v: .58 * v, pan, send: .06 }) },
  chime(b, t, { f, v, pan }) {
    [0, 4, 7, 11, 14].forEach((n, j) => b.key(t + j * .075, f * semi(n), { ratio: 3, index: .7, bright: .25, decay: .5, v: .42 * v, pan: pan + (j % 2 ? .25 : -.25), send: .25 }))
    ;[7, 14].forEach((n, j) => b.key(t + .52 + j * .15, f * semi(n), { ratio: 3, index: .4, bright: .1, decay: .3, v: .1 * v, pan: j ? -.5 : .5, send: .3 }))
  },
  error(b, t, { v, pan }) { b.key(t, 155.6, { ratio: 1, index: 2.4, bright: .1, decay: .1, v: .72 * v, pan }); b.key(t + .13, 146.8, { ratio: 1, index: 2.4, bright: .16, decay: .17, v: .72 * v, pan }) },
}
const perform = (bench, name, t, { semis = 0, i = 0, v = 1, pan = 0 } = {}) => PLAY[name](bench, t, { f: 523.3 * semi(semis), i, v: clamp(v, .05, 1.2), pan })

/** Render one sound to samples, to draw its shape or measure it. */
export async function renderSound(name, options = {}, seconds = 1.4) {
  const ctx = new OfflineAudioContext(2, seconds * 44100, 44100), gain = ctx.createGain()
  gain.gain.value = LEVEL; gain.connect(ctx.destination); perform(createBench(ctx, gain), name, .001, options)
  return ctx.startRendering()
}

/**
 * One speaker for a page. A game starts on and an app starts silent. Someone who
 * asked their device for reduced motion starts silent in both. Their own choice
 * always wins and is remembered under `key` (pass null to forget it).
 */
export function createSound({ kind = 'app', key = kind, semis = 0 } = {}, env = globalThis) {
  if (kind !== 'game' && kind !== 'app') throw new RangeError('A Manaburn sound is for a game or an app')
  const reduced = env.matchMedia?.('(prefers-reduced-motion: reduce)'), listeners = new Set(), life = new AbortController(), slot = key && `manaburn.sound.${key}`
  let ctx, master, meter, bench, choice = null, lastTick = 0, waiting = null
  try { choice = { on: true, off: false }[slot && env.localStorage.getItem(slot)] ?? null } catch { /* this visit only */ }
  const active = () => choice ?? (kind === 'game' && !reduced?.matches)
  const tell = () => listeners.forEach(listener => listener(active()))
  function wake() {
    if (!ctx) {
      const Context = env.AudioContext ?? env.webkitAudioContext
      // Browsers hold sound back until a person touches the page.
      if (!Context || env.navigator?.userActivation?.hasBeenActive === false) return false
      ctx = new Context({ latencyHint: 'interactive' }); master = ctx.createGain(); meter = ctx.createAnalyser(); meter.fftSize = 512
      const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -5; limit.ratio.value = 8; limit.attack.value = .002; limit.release.value = .12
      master.gain.value = LEVEL; master.connect(limit); limit.connect(meter); meter.connect(ctx.destination); bench = createBench(ctx, master)
    }
    return true
  }
  reduced?.addEventListener?.('change', () => { if (choice === null) { hush(); tell() } }, { signal: life.signal })
  function hush() {
    if (!ctx) return
    if (!active()) waiting = null
    // A sleeping clock can't ramp, so set the level outright.
    if (ctx.state !== 'running') { master.gain.cancelScheduledValues(0); master.gain.value = active() ? LEVEL : 0; return }
    const now = ctx.currentTime; master.gain.cancelScheduledValues(now); master.gain.setTargetAtTime(active() ? LEVEL : 0, now, .012)
  }
  return {
    get kind() { return kind },
    /** For a page that shows a game and an app in turn. A person's own choice still wins. */
    set kind(next) {
      if (next !== 'game' && next !== 'app') throw new RangeError('A Manaburn sound is for a game or an app')
      if (next !== kind) { kind = next; hush(); tell() }
    },
    get on() { return active() },
    get chosen() { return choice !== null },
    /** `null` returns to the default for this kind of page. `remember: false` keeps the change to this visit. */
    set(next, { remember = true } = {}) {
      choice = next === null ? null : Boolean(next)
      try { if (slot && remember) choice === null ? env.localStorage.removeItem(slot) : env.localStorage.setItem(slot, choice ? 'on' : 'off') } catch { /* this visit only */ }
      hush(); tell()
    },
    /** `i` scale step, `v` strength, `pan` -1 to 1, `tick` limits a fast drag to one sound per 32 ms. */
    play(name, options = {}) {
      if (!PLAY[name]) throw new RangeError(`Unknown Manaburn sound: ${name}`)
      if (!active() || env.document?.hidden) return false
      if (options.tick) { const now = env.performance.now(); if (now - lastTick < 32) return false; lastTick = now }
      if (!wake()) return false
      const sing = () => perform(bench, name, ctx.currentTime + .002, { semis, ...options })
      if (ctx.state === 'running') sing()
      else {
        // The speaker can take a moment to wake. Keep only the newest note, so a
        // quick run of touches doesn't pile up and burst out all at once.
        const asked = env.performance.now(), mine = waiting = {}
        ctx.resume().then(() => { if (waiting === mine && ctx && active() && env.performance.now() - asked < 400) sing(); if (waiting === mine) waiting = null }, () => {})
      }
      return true
    },
    /** Peak output right now, 0 when silent: for a live meter. */
    level() {
      if (!meter) return 0
      const wave = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(wave)
      return wave.reduce((top, v) => Math.max(top, Math.abs(v)), 0)
    },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
    destroy() { life.abort(); listeners.clear(); ctx?.close(); ctx = undefined },
  }
}

/** Turn an empty button into the whole sound setting: one speaker icon. */
export function mountSoundToggle(button, sound) {
  const life = new AbortController()
  let before // what a craft check has to put back
  function draw() {
    button.setAttribute('aria-pressed', String(sound.on)); button.title = sound.on ? 'Sound is on' : 'Sound is off'
    button.toggleAttribute('data-mb-sound-chosen', sound.chosen)
    button.replaceChildren(createIcon(sound.on ? 'sound-on' : 'sound-off', { size: 20, doc: button.ownerDocument }))
  }
  button.type = 'button'; button.dataset.mbSound = sound.kind; button.setAttribute('aria-label', 'Sound')
  button.addEventListener('click', () => {
    if (!('craftTrial' in button.dataset)) sound.set(!sound.on)
    else if (before === undefined) { before = sound.chosen ? sound.on : null; sound.set(!sound.on, { remember: false }) }
    else { sound.set(before, { remember: false }); before = undefined }
    sound.play('confirm', { v: .8 })
  }, { signal: life.signal })
  const stop = sound.subscribe(draw); draw()
  return { destroy() { life.abort(); stop() } }
}
