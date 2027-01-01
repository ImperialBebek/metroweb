import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { prefersReducedMotion } from '../motion.ts'
import { motionMs } from '../motionSpeed.ts'

export interface PanoramaSection {
  key: string
  header: string
  content: ReactNode
}

// Each section is narrower than the screen so the next one's header peeks in.
const SECTION_WIDTH = 432
const SCREEN_WIDTH = 480
const LOCK_DISTANCE = 14
const COMMIT_FRACTION = 0.2
const FLICK_VELOCITY = 0.45 // px per ms
const SNAP_MS = 450
// Estimated from WP81 WVGA People. The title follows the finger gently,
// then travels through the screen edge when the sections wrap.
const TITLE_DRAG = 0.075
const TITLE_STEP = 47
const TITLE_WRAP_MS = 850
const BACKGROUND_TRAVEL = 160 // px
// Panorama*IntroSlideInXOffset, fitted to WP8 Games hub footage: the title
// travels ~1.33x the sections and the background ~0.85x.
const INTRO_OFFSET = { background: 1040, title: 1640 }

const mod = (n: number, m: number) => ((n % m) + m) % m

// Controls that use the arrow keys themselves.
const ownsArrows = (t: EventTarget) =>
  t instanceof HTMLInputElement ||
  t instanceof HTMLTextAreaElement ||
  (t instanceof HTMLElement && (t.isContentEditable || /^(slider|spinbutton|listbox|tab)$/.test(t.getAttribute('role') ?? '')))
const expoOut = (t: number) => 1 - (Math.exp(6 * (1 - t)) - 1) / (Math.exp(6) - 1)

interface Drag {
  pointerId: number
  startX: number
  startY: number
  startOffset: number
  startTitle: number
  scale: number
  axis: 'none' | 'x' | 'y'
  lastX: number
  lastT: number
  velocity: number
}

// A wrapping panorama: sections slide by under a big title and a background
// picture that both lag behind; swiping on from the last section wraps to the first.
export function Panorama({
  title,
  background,
  sections,
}: {
  title: string
  background?: string
  sections: PanoramaSection[]
}) {
  const count = sections.length
  const total = count * SECTION_WIDTH
  const [offset, setOffset] = useState(0)
  const [selected, setSelected] = useState(0)
  const [titleOffset, setTitleOffset] = useState(0)
  const titleOffsetRef = useRef(0)
  const offsetRef = useRef(0)
  const frame = useRef(0)
  const drag = useRef<Drag | null>(null)
  const titleRef = useRef<HTMLDivElement>(null)
  const [titleBox, setTitleBox] = useState({ width: 0, left: 0 })
  const headers = useRef<(HTMLHeadingElement | null)[]>([])
  const focusHeader = useRef(false)

  useLayoutEffect(() => {
    if (!focusHeader.current) return
    focusHeader.current = false
    headers.current[selected]?.focus({ preventScroll: true })
  }, [selected])

  useLayoutEffect(() => {
    const measure = () => {
      const el = titleRef.current
      if (el) setTitleBox({ width: el.offsetWidth, left: el.offsetLeft })
    }
    measure()
    document.fonts?.ready.then(measure)
  }, [title])

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  // Keep both positions unwrapped until the snap finishes. A drag can
  // interrupt either layer without losing which side of the seam it is on.
  const cycle = SCREEN_WIDTH + titleBox.width
  const titleTravel = titleBox.width > SCREEN_WIDTH
    ? titleBox.width / 2
    : Math.min(titleBox.width / 2, TITLE_STEP * (count - 1))
  const titleAt = (index: number) =>
    Math.floor(index / count) * cycle + mod(index, count) * titleTravel / Math.max(1, count - 1)

  const move = (value: number, titleValue: number) => {
    offsetRef.current = value
    setOffset(value)
    titleOffsetRef.current = titleValue
    setTitleOffset(titleValue)
  }

  const snapTo = (target: number) => {
    cancelAnimationFrame(frame.current)
    const index = Math.round(target / SECTION_WIDTH)
    const next = mod(index, count)
    setSelected(next)
    const from = offsetRef.current
    const titleFrom = titleOffsetRef.current
    const titleTo = titleAt(index)
    const finish = () => {
      frame.current = 0
      move(next * SECTION_WIDTH, titleAt(next))
    }
    if (prefersReducedMotion() || (from === target && titleFrom === titleTo)) {
      finish()
      return
    }
    const start = performance.now()
    const duration = motionMs(SNAP_MS)
    const titleDuration = Math.abs(titleTo - titleFrom) > cycle / 2 ? motionMs(TITLE_WRAP_MS) : duration
    const step = (now: number) => {
      const elapsed = Math.max(0, now - start)
      if (elapsed < titleDuration) {
        move(
          from + (target - from) * expoOut(Math.min(1, elapsed / duration)),
          titleFrom + (titleTo - titleFrom) * expoOut(elapsed / titleDuration),
        )
        frame.current = requestAnimationFrame(step)
      } else {
        finish()
      }
    }
    frame.current = requestAnimationFrame(step)
  }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (count < 2 || e.button !== 0) return
    if (frame.current) {
      // Catch a settling panorama where it is.
      cancelAnimationFrame(frame.current)
      frame.current = 0
    }
    const el = e.currentTarget
    drag.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startOffset: offsetRef.current,
      startTitle: titleOffsetRef.current,
      scale: el.getBoundingClientRect().width / el.offsetWidth || 1,
      axis: 'none',
      lastX: e.clientX,
      lastT: e.timeStamp,
      velocity: 0,
    }
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    const mx = (e.clientX - d.startX) / d.scale
    const my = (e.clientY - d.startY) / d.scale
    if (d.axis === 'none') {
      if (Math.abs(mx) > LOCK_DISTANCE && Math.abs(mx) > Math.abs(my)) {
        d.axis = 'x'
        e.currentTarget.setPointerCapture(e.pointerId)
      } else if (Math.abs(my) > LOCK_DISTANCE) {
        d.axis = 'y'
      }
    }
    if (d.axis !== 'x') return
    const dt = e.timeStamp - d.lastT
    if (dt > 0) d.velocity = (e.clientX - d.lastX) / d.scale / dt
    d.lastX = e.clientX
    d.lastT = e.timeStamp
    const dx = Math.max(-SECTION_WIDTH, Math.min(SECTION_WIDTH, mx))
    move(d.startOffset - dx, d.startTitle - dx * TITLE_DRAG)
  }

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    drag.current = null
    if (d.axis !== 'x') {
      snapTo(Math.round(offsetRef.current / SECTION_WIDTH) * SECTION_WIDTH)
      return
    }
    const moved = d.startOffset - offsetRef.current
    const base = Math.round(d.startOffset / SECTION_WIDTH)
    let direction = 0
    if (moved < -SECTION_WIDTH * COMMIT_FRACTION || d.velocity < -FLICK_VELOCITY) direction = 1
    else if (moved > SECTION_WIDTH * COMMIT_FRACTION || d.velocity > FLICK_VELOCITY) direction = -1
    snapTo((base + direction) * SECTION_WIDTH)
  }

  // Not on the phone: arrow keys move a section at a time, and focus follows
  // to the new section's header.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step || count < 2 || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || ownsArrows(e.target)) return
    e.preventDefault()
    if (drag.current) return
    focusHeader.current = true
    snapTo((Math.round(offsetRef.current / SECTION_WIDTH) + step) * SECTION_WIDTH)
  }

  // Reposition the single title only when it has completely left the frame.
  const rightEdge = SCREEN_WIDTH - titleBox.left
  const titleX = rightEdge - mod(rightEdge + titleOffset, cycle)
  const lastStart = (count - 1) * SECTION_WIDTH
  const phase = mod(offset, total)
  const progress = phase > lastStart ? (total - phase) / SECTION_WIDTH : phase / (lastStart || 1)

  return (
    <div
      className="pano"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
    >
      {background && (
        <div
          className="pano-bg"
          data-intro={INTRO_OFFSET.background}
          style={{
            width: SCREEN_WIDTH + BACKGROUND_TRAVEL,
            backgroundImage: `url(${background})`,
            transform: `translateX(${-progress * BACKGROUND_TRAVEL}px)`,
          }}
        >
          <div className="pano-dim" />
        </div>
      )}
      <div
        className="pano-title"
        ref={titleRef}
        data-intro={INTRO_OFFSET.title}
        style={{ transform: `translateX(${titleX}px)` }}
      >
        {/* The layer carries the parallax transform; the text inside feathers. */}
        <span data-feather>{title}</span>
      </div>
      {sections.map((section, i) => {
        const left = mod(i * SECTION_WIDTH - offset + SECTION_WIDTH, total) - SECTION_WIDTH
        // The section just off the left edge shows during the hub intro.
        const near = left >= -SECTION_WIDTH && left < SCREEN_WIDTH
        return (
          <section
            key={section.key}
            className="pano-section"
            data-intro="content"
            style={{ transform: `translateX(${left}px)`, visibility: near ? undefined : 'hidden' }}
            inert={i !== selected}
            aria-hidden={i !== selected}
          >
            <h2
              className="pano-header"
              data-feather
              ref={(el) => {
                headers.current[i] = el
              }}
              tabIndex={count > 1 ? (i === selected ? 0 : -1) : undefined}
              aria-keyshortcuts={count > 1 ? 'ArrowLeft ArrowRight' : undefined}
            >
              {section.header}
            </h2>
            <div className="pano-content">{section.content}</div>
          </section>
        )
      })}
    </div>
  )
}
