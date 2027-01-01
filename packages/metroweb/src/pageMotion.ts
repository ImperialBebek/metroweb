import {
  EXPO_OUT_2,
  EXPO_OUT_5,
  continuum,
  dropOut,
  featherDelay,
  hubSwing,
  nativePageTurn,
  panoramaIntro,
  prefersReducedMotion,
  slideSheet,
  turnstileFeather,
  type TurnstileMode,
} from './motion.ts'
import { getNativeMotionVersion } from './nativeMotionVersion.ts'

// Fitted to the WVGA Phone and Messaging bars, independent of the row turns.
export function movePageBar(page: HTMLElement, outgoing: boolean, delay = 0): Animation[] {
  const slot = page.querySelector<HTMLElement>('.appbar-slot')
  if (!slot || getNativeMotionVersion() !== '8.1' || prefersReducedMotion()) return []
  const up = { transform: 'translateY(0)' }
  const down = { transform: 'translateY(100%)' }
  return [slot.animate(outgoing ? [up, down] : [down, up], {
    duration: outgoing ? 130 : 170,
    delay,
    easing: outgoing ? EXPO_OUT_2 : EXPO_OUT_5,
    fill: 'both',
  })]
}

const SCREEN_WIDTH = 480
// Panorama content layer, fitted to the Games hub intro.
const CONTENT_INTRO_OFFSET = 1240
const SOURCE_EXTRA_DELAY = 140
const FADE_MS = 140
let hubIntroCount = 0

export interface FeatherOptions {
  // The tapped [data-feather] element: it leaves last.
  source?: HTMLElement | null
  // A [data-continuum] label. Going forward it drops out of `source`; coming
  // back it flies back into place.
  label?: HTMLElement | null
  // Whether the page's [data-continuum-target] (its title) takes part.
  continuumTarget?: boolean
}

interface Target {
  el: HTMLElement
  x: number
  y: number
  delay: number
}

// The outermost visible [data-feather] elements on screen, each with its
// top-left corner in screen px and its feather delay.
function featherTargets(page: HTMLElement, frame: DOMRect, height: number): Target[] {
  const scale = frame.width / SCREEN_WIDTH || 1
  const targets: Target[] = []
  page.querySelectorAll<HTMLElement>('[data-feather]').forEach((el) => {
    if (el.parentElement?.closest('[data-feather]')) return
    if (!el.checkVisibility({ visibilityProperty: true })) return
    const r = el.getBoundingClientRect()
    const x = (r.left - frame.left) / scale
    const y = (r.top - frame.top) / scale
    const w = r.width / scale
    const h = r.height / scale
    if (!w || !h || y + h <= 0 || y >= height || x + w <= 0 || x >= SCREEN_WIDTH) return
    targets.push({ el, x, y, delay: featherDelay(y) })
  })
  return targets
}

// Fades everything in `source` except the branch holding `label`.
function fadeAround(label: HTMLElement, source: HTMLElement, delay: number): Animation[] {
  const animations: Animation[] = []
  for (let node: HTMLElement | null = label; node && node !== source; node = node.parentElement) {
    for (const sibling of node.parentElement?.children ?? []) {
      if (sibling !== node && sibling instanceof HTMLElement) {
        animations.push(sibling.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, delay, fill: 'forwards' }))
      }
    }
  }
  return animations
}

// The page transitions native apps use: a page's [data-feather] elements turn
// in or out one after another from the top (TurnstileFeather*), a tapped
// [data-continuum] label carries over to the next page's title (Continuum*),
// a page with [data-intro] layers opens with the 3D hub swing and layer slide,
// and a [data-drop-out] page drops its content away when going back. A page
// with nothing to feather turns as a whole.
export function featherPage(
  page: HTMLElement,
  frame: HTMLElement,
  mode: TurnstileMode,
  options: FeatherOptions = {},
): Animation[] {
  const { source, label, continuumTarget } = options
  page.getAnimations({ subtree: true }).forEach((a) => a.cancel())
  const outgoing = mode.endsWith('Out')

  const sheet = page.querySelector<HTMLElement>('[data-sheet]')
  if (sheet && (mode === 'forwardIn' || mode === 'backwardOut')) {
    return [slideSheet(sheet, mode === 'forwardIn' ? 'in' : 'out')]
  }

  const intro = mode === 'forwardIn' ? page.querySelectorAll<HTMLElement>('[data-intro]') : []
  if (intro.length) {
    // Layers slide in rigidly (rows don't feather), and nothing is clipped to
    // the page while it swings: on the phone the layers, the background's left
    // edge and the wrapped-around last section all show on the tilted plane.
    const token = String(++hubIntroCount)
    page.dataset.hubIntro = token
    const hub = page.querySelector<HTMLElement>('[data-native-leave] > .pano')
    const animations = [
      ...hubSwing(hub ?? page, hub?.parentElement ?? frame),
      ...[...intro].map((el) => {
        const offset = el.dataset.intro === 'content' ? CONTENT_INTRO_OFFSET : Number(el.dataset.intro)
        return panoramaIntro(el, offset)
      }),
      ...(hub ? movePageBar(page, false) : []),
    ]
    Promise.all(animations.map((a) => a.finished.catch(() => {}))).then(() => {
      if (page.dataset.hubIntro === token) delete page.dataset.hubIntro
    })
    return animations
  }

  // A hub entrance can still be followed by a single native turn on exit.
  if (page.querySelector('[data-page-turn]')) return nativePageTurn(page, frame, mode)

  const title = continuumTarget ? page.querySelector<HTMLElement>('[data-continuum-target]') : null

  if (getNativeMotionVersion() === '8.1') {
    // The People hub fades around the chosen name. Only leaving the app
    // turns the entire hub. navigate() supplies a source even if it is null.
    const hub = page.querySelector<HTMLElement>('[data-native-leave]')
    if (hub && mode !== 'forwardIn') {
      const bars = movePageBar(page, outgoing)
      if (mode === 'backwardIn') {
        const fade = hub.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, fill: 'both' })
        return [fade, ...bars, ...(label?.isConnected ? [continuum(label, 'backwardShow')] : [])]
      }
      if (mode === 'forwardOut' && 'source' in options) {
        if (label && hub.contains(label)) {
          return [...fadeAround(label, hub, 0), continuum(label, 'forwardHide'), ...bars]
        }
        return [hub.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: 'forwards' }), ...bars]
      }
      return [...nativePageTurn(page, frame, mode), ...bars]
    }

    // Estimated from the 8.1 contact card. Its title settles from above
    // while the profile is already facing the viewer.
    const card = page.querySelector<HTMLElement>('[data-card-motion]')
    if (card && mode === 'forwardIn') {
      const delay = 150
      const gap = card.animate([{ opacity: 0 }, { opacity: 0 }], { duration: delay })
      const name = card.querySelector<HTMLElement>('[data-continuum-target]')
      const arrival = name?.animate([{ translate: '0 -40px', opacity: 0 }, { translate: '0 0', opacity: 1 }], {
        delay, duration: 250, easing: EXPO_OUT_5, fill: 'both',
      })
      return [gap, ...(arrival ? [arrival] : []), ...movePageBar(page, false, delay)]
    }
    if (card && mode === 'backwardOut') {
      const body = card.querySelector<HTMLElement>('.pivot') ?? card
      return [...dropOut(body), ...movePageBar(page, true)]
    }
    if (mode === 'backwardOut' && page.querySelector('[data-turn-back]')) {
      return [...nativePageTurn(page, frame, mode), ...movePageBar(page, true)]
    }
  }

  const drop = mode === 'backwardOut' ? page.querySelector<HTMLElement>('[data-drop-out]') : null
  if (drop) {
    const animations = title ? [continuum(title, 'backwardHide')] : []
    for (const child of drop.children) {
      if (child instanceof HTMLElement && !(title && child.contains(title))) animations.push(...dropOut(child))
    }
    return animations
  }

  const rect = frame.getBoundingClientRect()
  const screen = { width: SCREEN_WIDTH, height: rect.height / (rect.width / SCREEN_WIDTH || 1) }
  let targets = featherTargets(page, rect, screen.height)
  if (!targets.length) {
    const animations = nativePageTurn(page, frame, mode)
    if (title) animations.push(continuum(title, outgoing ? 'backwardHide' : 'forwardShow'))
    if (!outgoing && label?.isConnected) animations.push(continuum(label, 'backwardShow'))
    return animations
  }

  const animations = movePageBar(page, outgoing)
  if (title) {
    targets = targets.filter((t) => !t.el.contains(title) && !title.contains(t.el))
    animations.push(continuum(title, outgoing ? 'backwardHide' : 'forwardShow'))
  }

  if (outgoing && source) {
    const last = Math.max(0, ...targets.filter((t) => t.el !== source).map((t) => t.delay)) + SOURCE_EXTRA_DELAY
    if (label && source.contains(label)) {
      targets = targets.filter((t) => t.el !== source)
      animations.push(...fadeAround(label, source, last), continuum(label, 'forwardHide', last))
    } else {
      for (const t of targets) if (t.el === source) t.delay = last
    }
  }

  if (!outgoing && label?.isConnected) {
    const row = targets.find((t) => t.el.contains(label))
    animations.push(continuum(label, 'backwardShow', row?.delay ?? 0))
  }

  animations.push(...targets.map((t) => turnstileFeather(t.el, mode, { x: t.x, y: t.y, screen }, t.delay)))
  return animations
}
