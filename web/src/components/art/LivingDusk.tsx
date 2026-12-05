'use client'

import { useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type Ref, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { HERO, LAYERS, MIN_PAINT_WIDTH, mulberry32, paint, softEllipse, type LiveParts, type Mark } from './paint'
import { bandOf, cropBands, mistMarks, newShot, shotAt, TAU, twinkle, withTwinkle, type Band, type Crops, type Shot, type Star } from './living'

// The Home hero painting, alive. It is DuskArt's `hero` painting (the same
// painter, the same seed, so at rest the same picture) with some parts kept out
// of the bake so they can move:
//
//   stars      a list, drawn on a small live canvas: they twinkle, and now and
//              then a shooting star crosses.
//   clouds     two strips (low and high) that wrap, and drift sideways.
//   ridges     three canvases, not two (far: ridges 1 and 2, mid: ridge 3,
//              near: ridges 4 to 6), so mist can slide between them.
//   last light an extra glow over it swells and settles.
//   lean       the layers shift a few px with the mouse.
//
// The drifts and the glow are Web Animations on transform and opacity, which
// the browser runs off the main thread. Only the stars and the lean use a
// script loop. Everything stops when the painting is out of view, and it holds
// still (today's painting, no mist) when the system asks for reduced motion.
// Home's own motion (HomeMotion) still moves `.dusk-art__sky`, `__far` and
// `__near`; here those are groups, and the lean is on a box inside each, so
// the two never write to the same element.
//
// Every canvas is cut down to the band it is seen in (see cropBands), which
// keeps the memory at or under what the three full canvases of DuskArt take.

export type LivingSettings = {
  /** The master switch. Off: the still painting. */
  on: boolean
  /** `speed`: 1 is 2.2 px a second for the low clouds and 4.6 for the high ones. */
  clouds: { on: boolean; speed: number }
  stars: { on: boolean; amount: number }
  /** `every`: about this many seconds between shooting stars. */
  shooting: { on: boolean; every: number }
  glow: { on: boolean; strength: number }
  mist: { on: boolean; strength: number; speed: number }
  lean: { on: boolean; strength: number }
  /** The dev dials only: play even when the system asks for reduced motion. */
  force?: boolean
}

/** The default look, taken from the preview dials on 2026-11-14. */
export const LIVING: LivingSettings = {
  on: true,
  clouds: { on: true, speed: 3 },
  stars: { on: true, amount: 1.5 },
  shooting: { on: true, every: 10 },
  glow: { on: true, strength: 1 },
  mist: { on: true, strength: 0.3, speed: 1 },
  lean: { on: true, strength: 1 },
}

export type LivingHandle = {
  /** Sends a shooting star now (only while the painting is playing). */
  shoot: () => void
}

/** Painted this much wider on each side than the picture, so a leaning layer never shows its edge. */
const PAD = 40
/** What a setting of 1 means, in px a second. */
const SPEED = { cloudLow: 2.2, cloudHigh: 4.6, mistBack: 5, mistFront: 8 } as const
/** How far each layer leans at a setting of 1 with the mouse at the screen's edge: x, y in px. `mid` is on top of `far`. */
const LEAN = { sky: [5, 2], far: [10, 4], mid: [5, 1], near: [24, 8] } as const
/** Canvas px per page px. The clouds are soft streaks and the mist softer still, so neither needs a 2x canvas. */
const CLOUD_SCALE = 1
const MIST_SCALE = 0.5
/** Below this width (a phone) there is no mist: it would drift behind the glass panel, which then re-blurs every frame. */
const PHONE = '(max-width: 767px)'

/**
 * What the star loop draws from. `x0` and `w` are the span of the picture the star canvas covers;
 * `view` is the span that is in view, where a shooting star may fly.
 */
type Live = { stars: Star[]; sprite: HTMLCanvasElement; W: number; h: number; dpr: number; HZ: number; x0: number; w: number; view: [number, number] }
type Geom = { W: number; P: number; crops: Crops; low: Band; high: Band; back: Band; front: Band; starH: number }
type Drift = 'low' | 'high' | 'back' | 'front'

/**
 * Paints `marks` on a strip that wraps: whatever leaves one end comes back in
 * at the other. `twin` gets a copy, to sit beside it, so the pair can slide one
 * strip's length and start again without a seam. `blurScale` turns a mark's
 * blur into px of this canvas.
 */
function paintStrip(canvas: HTMLCanvasElement, twin: HTMLCanvasElement, marks: Mark[], P: number, band: Band, scale: number, blurScale: number) {
  canvas.width = twin.width = Math.max(1, Math.round(P * scale))
  canvas.height = twin.height = Math.max(1, Math.round(band.h * scale))
  const g = canvas.getContext('2d')!
  g.setTransform(canvas.width / P, 0, 0, canvas.height / band.h, 0, 0)
  const canBlur = 'filter' in g
  for (const m of marks) {
    // Where the canvas cannot blur (older Safari), softEllipse stands in with a gradient sized in the
    // painting's own px, so there it gets the blur as it is
    const blur = canBlur ? m.blur * blurScale : m.blur
    const reach = m.rx + Math.max((blur * 3) / scale, m.blur * 1.6) + 12
    for (const k of [-1, 0, 1]) {
      const x = m.x + k * P
      if (x + reach < 0 || x - reach > P) continue
      softEllipse(g, canBlur, x, m.y - band.y0, m.rx, m.ry, m.rot, blur, m.colour)
    }
  }
  if (canBlur) g.filter = 'none'
  twin.getContext('2d')!.drawImage(canvas, 0, 0)
}

/** Empties a strip that is not used (the mist, on a phone), so it holds no memory. */
function clearStrip(canvas: HTMLCanvasElement, twin: HTMLCanvasElement) {
  canvas.width = canvas.height = twin.width = twin.height = 1
}

/** Copies one band of a finished full-height layer into the canvas that is shown. */
function handOver(target: HTMLCanvasElement, work: HTMLCanvasElement, band: Band, dpr: number) {
  const sy = Math.min(work.height - 1, Math.round(band.y0 * dpr))
  const sh = Math.max(1, Math.min(work.height - sy, Math.round(band.h * dpr)))
  target.width = work.width
  target.height = sh
  target.getContext('2d')!.drawImage(work, 0, sy, work.width, sh, 0, 0, work.width, sh)
}

/** The nine bright stars are a small soft disc; this is that disc, drawn once. */
function starSprite(dpr: number) {
  const c = document.createElement('canvas')
  c.width = c.height = Math.round(10 * dpr)
  const g = c.getContext('2d')!
  g.scale(dpr, dpr)
  const grad = g.createRadialGradient(5, 5, 0, 5, 5, 5)
  grad.addColorStop(0, 'rgba(240,244,255,0.9)')
  grad.addColorStop(0.25, 'rgba(220,228,255,0.35)')
  grad.addColorStop(1, 'rgba(220,228,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 10, 10)
  return c
}

/** One frame of the star canvas. `amount` 0 is the still sky, exactly as DuskArt paints it. */
function drawStars(g: CanvasRenderingContext2D, L: Live, t: number, amount: number, shot: Shot | null, now: number) {
  // Drawn in the picture's own px; the canvas starts at x0
  g.setTransform(L.dpr, 0, 0, L.dpr, -L.x0 * L.dpr, 0)
  g.clearRect(L.x0, 0, L.w, L.h)
  g.fillStyle = 'rgb(226,232,255)'
  for (const s of L.stars) {
    if (s.x < L.x0 - 6 || s.x > L.x0 + L.w + 6) continue
    const tw = twinkle(s, t, amount)
    if (s.big) {
      g.globalAlpha = Math.min(1, tw)
      g.drawImage(L.sprite, s.x - 5, s.y - 5, 10, 10)
    } else {
      g.globalAlpha = Math.min(1, s.a * tw)
      g.beginPath()
      g.arc(s.x, s.y, s.r, 0, TAU)
      g.fill()
    }
  }
  g.globalAlpha = 1
  const at = shot && shotAt(shot, now)
  if (!at) return
  const grad = g.createLinearGradient(at.hx, at.hy, at.tx, at.ty)
  grad.addColorStop(0, `rgba(255,250,240,${(0.95 * at.a).toFixed(3)})`)
  grad.addColorStop(0.3, `rgba(226,232,255,${(0.4 * at.a).toFixed(3)})`)
  grad.addColorStop(1, 'rgba(226,232,255,0)')
  g.strokeStyle = grad
  g.lineWidth = 1.3
  g.lineCap = 'round'
  g.beginPath()
  g.moveTo(at.hx, at.hy)
  g.lineTo(at.tx, at.ty)
  g.stroke()
  g.globalAlpha = at.a
  g.drawImage(L.sprite, at.hx - 4, at.hy - 4, 8, 8)
  g.globalAlpha = 1
}

const NONE: Band = { y0: 0, h: 0 }
const place = (b: Band | undefined): CSSProperties => ({ top: (b ?? NONE).y0, height: (b ?? NONE).h })

/** Two copies of a strip side by side, in a box that slides. */
function Strip({ box, a, b, P, left, band }: { box: RefObject<HTMLDivElement | null>; a: RefObject<HTMLCanvasElement | null>; b: RefObject<HTMLCanvasElement | null>; P: number; left: number; band: Band }) {
  const size: CSSProperties = { width: P, height: band.h }
  return (
    <div ref={box} className="dusk-live__strip" style={{ left, top: band.y0, width: P * 2, height: band.h }}>
      <canvas ref={a} style={{ ...size, left: 0 }} />
      <canvas ref={b} style={{ ...size, left: P }} />
    </div>
  )
}

/**
 * The living Home painting. Put it where `<DuskArt variant="hero" />` would go:
 * it pins itself the same way and carries the same classes.
 *
 *   <LivingDusk onReady={() => setPainted(true)} />
 *
 * `settings` and `handle` are for the dev dials (components/lab); the site
 * itself uses the defaults, `LIVING`.
 */
export function LivingDusk({ settings = LIVING, onReady, handle }: { settings?: LivingSettings; onReady?: () => void; handle?: Ref<LivingHandle> }) {
  const root = useRef<HTMLDivElement>(null)
  const sky = useRef<HTMLCanvasElement>(null)
  const starsEl = useRef<HTMLCanvasElement>(null)
  const far = useRef<HTMLCanvasElement>(null)
  const mid = useRef<HTMLCanvasElement>(null)
  const near = useRef<HTMLCanvasElement>(null)
  const skyBox = useRef<HTMLDivElement>(null)
  const farBox = useRef<HTMLDivElement>(null)
  const midBox = useRef<HTMLDivElement>(null)
  const nearBox = useRef<HTMLDivElement>(null)
  const glowA = useRef<HTMLDivElement>(null)
  const glowB = useRef<HTMLDivElement>(null)
  const lowBox = useRef<HTMLDivElement>(null)
  const lowA = useRef<HTMLCanvasElement>(null)
  const lowB = useRef<HTMLCanvasElement>(null)
  const highBox = useRef<HTMLDivElement>(null)
  const highA = useRef<HTMLCanvasElement>(null)
  const highB = useRef<HTMLCanvasElement>(null)
  const backBox = useRef<HTMLDivElement>(null)
  const backA = useRef<HTMLCanvasElement>(null)
  const backB = useRef<HTMLCanvasElement>(null)
  const frontBox = useRef<HTMLDivElement>(null)
  const frontA = useRef<HTMLCanvasElement>(null)
  const frontB = useRef<HTMLCanvasElement>(null)

  const ready = useRef(onReady)
  ready.current = onReady
  const dials = useRef(settings)
  dials.current = settings
  const playingNow = useRef(false)
  const live = useRef<Live | null>(null)
  const shoot = useRef<(() => void) | null>(null)
  // Where the lean is and where it is heading (-1 to 1 each way). Kept across pauses, so it carries on from where it was
  const leaning = useRef({ x: 0, y: 0, tx: 0, ty: 0 })
  useImperativeHandle(handle, () => ({ shoot: () => shoot.current?.() }), [])

  // What is seen now, and what is painted. The painting only ever grows, as in DuskArt:
  // when the page narrows (the chat docks) the same picture stays and its middle shows
  const [seen, setSeen] = useState(0)
  const [W, setW] = useState(0)
  const grown = useRef(0)
  const [geom, setGeom] = useState<Geom | null>(null)
  const [painted, setPainted] = useState(false)
  // Goes up each time a painting lands, so the motion is set up again for the new size
  const [version, setVersion] = useState(0)
  const [visible, setVisible] = useState(true)
  const [reduced, setReduced] = useState(false)
  const [phone, setPhone] = useState(false)

  useEffect(() => {
    const el = root.current
    if (!el) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const read = () => {
      const w = Math.round(el.clientWidth)
      if (w <= 0) return
      setSeen(w)
      const need = Math.max(w, MIN_PAINT_WIDTH, grown.current)
      if (timer) clearTimeout(timer)
      timer = null
      const grow = () => {
        grown.current = need
        setW(need)
      }
      if (!grown.current) grow()
      // Bigger than the picture: repaint, once the resizing has settled
      else if (need > grown.current) timer = setTimeout(grow, 180)
    }
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    io.observe(el)
    const still = window.matchMedia('(prefers-reduced-motion: reduce)')
    const small = window.matchMedia(PHONE)
    const onMedia = () => {
      setReduced(still.matches)
      setPhone(small.matches)
    }
    onMedia()
    still.addEventListener('change', onMedia)
    small.addEventListener('change', onMedia)
    return () => {
      ro.disconnect()
      io.disconnect()
      still.removeEventListener('change', onMedia)
      small.removeEventListener('change', onMedia)
      if (timer) clearTimeout(timer)
    }
  }, [])

  const H = HERO.height
  const HZ = HERO.horizon
  const GX = W * 0.5

  // The star canvas covers only the part of the picture that is in view, plus the lean's margin. A phone
  // shows the middle 390px of a painting 1000px wide: there is no call to redraw the rest 22 times a second
  const inView = useRef(0)
  inView.current = seen
  const fitStars = (amount: number) => {
    const L = live.current
    const sc = starsEl.current
    if (!L || !sc) return
    const shown = Math.min(L.W, inView.current || L.W)
    const x0 = Math.max(0, Math.floor((L.W - shown) / 2) - PAD)
    const w = Math.min(L.W - x0, shown + PAD * 2)
    if (x0 === L.x0 && w === L.w) return
    L.x0 = x0
    L.w = w
    L.view = [(L.W - shown) / 2, (L.W + shown) / 2]
    sc.width = Math.round(w * L.dpr)
    sc.height = Math.round(L.h * L.dpr)
    // Placed here, with the bitmap, so the two can never be a frame apart
    sc.style.left = `${PAD + x0}px`
    sc.style.width = `${w}px`
    sc.style.height = `${L.h}px`
    // Sizing a canvas empties it: draw at once, as they are now (the loop takes over on its next turn)
    drawStars(sc.getContext('2d')!, L, performance.now() / 1000, playingNow.current ? amount : 0, null, 0)
  }

  // Paint off screen at full height, then hand each layer's band over in one go
  useEffect(() => {
    if (W <= 0) return
    const targets = [sky.current, far.current, mid.current, near.current]
    if (targets.some((c) => !c)) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const work = { sky: document.createElement('canvas'), far: document.createElement('canvas'), mid: document.createElement('canvas'), near: document.createElement('canvas') }
    const parts: LiveParts = { pad: PAD, mid: work.mid, stars: [], low: [], high: [], ridges: [] }
    const steps = paint(work.sky, work.far, work.near, { W, H, HZ, GX, layers: LAYERS.length, liftScale: 1, seed: HERO.seed, dim: 0, dpr }, parts)
    let timer: ReturnType<typeof setTimeout> | null = null
    let cancelled = false
    const run = () => {
      timer = null
      if (cancelled) return
      if (!steps.next().done) {
        timer = setTimeout(run, 0)
        return
      }
      const crops = cropBands(parts.ridges, H)
      handOver(sky.current!, work.sky, crops.sky, dpr)
      handOver(far.current!, work.far, crops.far, dpr)
      handOver(mid.current!, work.mid, crops.mid, dpr)
      handOver(near.current!, work.near, crops.near, dpr)
      for (const c of Object.values(work)) c.width = 0

      // Clouds: the strip is as long as the stretch the painter scatters them over (a tenth past each edge).
      // Their blur was set for a canvas at `dpr`; the strip's canvas is coarser, so the blur shrinks with it
      const P = W * 1.2
      const shift = (marks: Mark[]) => marks.map((m) => ({ ...m, x: m.x + W * 0.1 }))
      const cloudScale = Math.min(dpr, CLOUD_SCALE)
      const low = bandOf(parts.low, [HZ - 180, HZ])
      const high = bandOf(parts.high, [HZ - 360, HZ - 160])
      paintStrip(lowA.current!, lowB.current!, shift(parts.low), P, low, cloudScale, cloudScale / dpr)
      paintStrip(highA.current!, highB.current!, shift(parts.high), P, high, cloudScale, cloudScale / dpr)

      // Stars: the live canvas covers only the part of the sky that has any
      const starH = Math.ceil(HZ * 0.76)
      live.current = { stars: withTwinkle(parts.stars, mulberry32(HERO.seed ^ 0x2545f491)), sprite: starSprite(dpr), W, h: starH, dpr, HZ, x0: 0, w: 0, view: [0, W] }
      fitStars(0)

      // Committed at once, not on React's own time: the bitmaps above are already in the canvases, and a
      // frame painted before their new places arrive would show them in the old ones
      flushSync(() => {
        setGeom({ W, P, crops, low, high, back: { y0: HZ - 150, h: 320 }, front: { y0: HZ + 40, h: 320 }, starH })
        setPainted(true)
        setVersion((v) => v + 1)
      })
      ready.current?.()
    }
    timer = setTimeout(run, 0)
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
      // A paint that is dropped half way must not leave its four full-height canvases to the garbage collector
      for (const c of Object.values(work)) c.width = 0
    }
    // fitStars reads refs only
  }, [W, H, HZ, GX])

  // Mist: its own random stream, so the painting's is untouched. A phone has none, so none is painted there;
  // crossing to or from a phone's width repaints only this
  useEffect(() => {
    if (!geom) return
    const [bA, bB, fA, fB] = [backA.current, backB.current, frontA.current, frontB.current]
    if (!bA || !bB || !fA || !fB) return
    if (phone) {
      clearStrip(bA, bB)
      clearStrip(fA, fB)
      return
    }
    const rand = mulberry32(HERO.seed ^ 0x5bd1e995)
    paintStrip(bA, bB, mistMarks(rand, geom.P, HZ - 74, HZ + 96, 30, false), geom.P, geom.back, MIST_SCALE, MIST_SCALE)
    paintStrip(fA, fB, mistMarks(rand, geom.P, HZ + 120, HZ + 280, 26, true), geom.P, geom.front, MIST_SCALE, MIST_SCALE)
  }, [geom, phone, HZ])

  // When the page narrows or widens without a repaint, the star canvas follows what is in view
  useEffect(() => {
    const s = dials.current
    fitStars(s.on && s.stars.on ? s.stars.amount : 0)
  }, [seen])

  const still = reduced && !settings.force
  const playing = settings.on && visible && !still
  playingNow.current = playing

  // The drifts and the breathing light: animations the browser runs off the main thread
  const anims = useRef<(Record<Drift, Animation> & { glowA: Animation; glowB: Animation }) | null>(null)
  // How far along each drift was (0 to 1) when a repaint replaced it, so the clouds carry on from where they were
  const reached = useRef<Record<Drift, number>>({ low: 0, high: 0, back: 0, front: 0 })
  const cloudSpeed = settings.clouds.speed
  const mistSpeed = settings.mist.speed
  useEffect(() => {
    if (!geom) return
    // The speed setting goes into the duration and the playback rate stays 1: WebKit (every iPhone browser)
    // only runs an animation off the main thread at a rate of 1
    const slide = (el: HTMLElement | null, base: number, speed: number, from: number) => {
      const duration = (geom.P / (base * (speed > 0 ? speed : 1))) * 1000
      const a = el!.animate([{ transform: 'translate3d(0,0,0)' }, { transform: `translate3d(${-geom.P}px,0,0)` }], { duration, iterations: Infinity, easing: 'linear' })
      a.pause()
      a.currentTime = from * duration
      return a
    }
    const breathe = (el: HTMLElement | null, ms: number, grow: number) => {
      const a = el!.animate(
        [
          { opacity: 0, transform: 'scale(1)' },
          { opacity: 1, transform: `scale(${grow})` },
        ],
        { duration: ms, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' },
      )
      a.pause()
      return a
    }
    const was = reached.current
    const made = {
      low: slide(lowBox.current, SPEED.cloudLow, cloudSpeed, was.low),
      high: slide(highBox.current, SPEED.cloudHigh, cloudSpeed, was.high),
      back: slide(backBox.current, SPEED.mistBack, mistSpeed, was.back),
      front: slide(frontBox.current, SPEED.mistFront, mistSpeed, was.front),
      glowA: breathe(glowA.current, 7300, 1.05),
      glowB: breathe(glowB.current, 4700, 1.12),
    }
    anims.current = made
    return () => {
      for (const key of ['low', 'high', 'back', 'front'] as const) {
        const a = made[key]
        const duration = Number(a.effect?.getComputedTiming().duration) || 1
        was[key] = ((Number(a.currentTime) || 0) % duration) / duration
      }
      Object.values(made).forEach((a) => a.cancel())
      anims.current = null
    }
  }, [geom, version, cloudSpeed, mistSpeed])

  useEffect(() => {
    const a = anims.current
    if (!a) return
    // Off or still: back to the painting as it is at rest. Out of sight: held where it is
    const set = (anim: Animation, on: boolean, rate: number) => {
      if (!settings.on || !on || still) {
        anim.pause()
        anim.currentTime = 0
      } else if (!playing || rate <= 0) {
        anim.pause()
      } else {
        anim.play()
      }
    }
    set(a.low, settings.clouds.on, settings.clouds.speed)
    set(a.high, settings.clouds.on, settings.clouds.speed)
    set(a.back, settings.mist.on && !phone, settings.mist.speed)
    set(a.front, settings.mist.on && !phone, settings.mist.speed)
    set(a.glowA, settings.glow.on, 1)
    set(a.glowB, settings.glow.on, 1)
  }, [settings, playing, still, phone, version])

  // The stars and the lean: one small loop, only while the painting is in view
  useEffect(() => {
    const L = live.current
    const sc = starsEl.current
    if (!L || !sc) return
    const g = sc.getContext('2d')!
    const boxes: [HTMLElement | null, readonly [number, number]][] = [
      [skyBox.current, LEAN.sky],
      [farBox.current, LEAN.far],
      [midBox.current, LEAN.mid],
      [nearBox.current, LEAN.near],
    ]
    const put = (x: number, y: number) => {
      for (const [el, [ax, ay]] of boxes) if (el) el.style.transform = x === 0 && y === 0 ? '' : `translate3d(${(-x * ax).toFixed(2)}px, ${(-y * ay).toFixed(2)}px, 0)`
    }
    if (!playing) {
      // Out of sight the stars simply stop; still or off, they go back to the painting's own
      if (still || !settings.on) {
        drawStars(g, L, 0, 0, null, 0)
        put(0, 0)
        leaning.current = { x: 0, y: 0, tx: 0, ty: 0 }
      }
      return
    }
    const lean = leaning.current
    // What the boxes were last given
    let px = lean.x
    let py = lean.y
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      lean.tx = (e.clientX / window.innerWidth - 0.5) * 2
      lean.ty = (e.clientY / window.innerHeight - 0.5) * 2
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    const gap = () => Math.max(1, dials.current.shooting.every) * 1000 * (0.5 + Math.random())
    let shot: Shot | null = null
    let nextShot = performance.now() + gap()
    shoot.current = () => {
      shot = newShot(performance.now(), L.view[0], L.view[1], L.HZ)
    }
    let raf = 0
    let last = 0
    let prev = performance.now()
    let atRest = false
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const s = dials.current
      const k = s.lean.on ? s.lean.strength : 0
      // Eased by time, not by frame, so it feels the same on a 60 Hz and a 240 Hz screen
      const ease = 1 - Math.exp(-Math.min(64, now - prev) / 260)
      prev = now
      lean.x += (lean.tx * k - lean.x) * ease
      lean.y += (lean.ty * k - lean.y) * ease
      if (Math.abs(lean.x - px) > 0.0005 || Math.abs(lean.y - py) > 0.0005) {
        px = lean.x
        py = lean.y
        put(px, py)
      }
      // The stars are redrawn about 22 times a second: they are slow, and it keeps the cost down
      if (now - last < 45) return
      last = now
      if (shot && now > shot.t0 + shot.dur) {
        shot = null
        nextShot = now + gap()
      }
      if (s.shooting.on && !shot && now >= nextShot) shot = newShot(now, L.view[0], L.view[1], L.HZ)
      const amount = s.stars.on ? s.stars.amount : 0
      if (amount <= 0 && !shot) {
        if (!atRest) drawStars(g, L, 0, 0, null, 0)
        atRest = true
        return
      }
      atRest = false
      drawStars(g, L, now / 1000, amount, shot, now)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove)
      shoot.current = null
    }
  }, [playing, still, settings.on, version])

  const glowOn = settings.on && settings.glow.on && !still
  const mistOn = settings.on && settings.mist.on && !still && !phone
  // On a phone the mist is taken out altogether, so its mask and its sliding layers cost nothing
  const mistStyle: CSSProperties = { opacity: mistOn ? Math.min(1, settings.mist.strength / 2) : 0, display: phone ? 'none' : undefined }
  const P = geom?.P ?? 0
  const crops = geom?.crops
  const stripLeft = PAD - W * 0.1
  // The same vignette the painter bakes into the ridges, as a still overlay
  const vignette = (top: number) =>
    `radial-gradient(circle ${(W * 0.82).toFixed(1)}px at ${(PAD + W / 2).toFixed(1)}px ${(HZ * 0.9 - top).toFixed(1)}px, rgba(3,4,8,0) ${((0.3 / 0.82) * 100).toFixed(2)}%, rgba(3,4,8,0.5) 100%)`
  const skirtTop = crops ? crops.mid.y0 + crops.mid.h : H

  return (
    <div ref={root} className="dusk-art dusk-live" data-variant="hero" data-ready={painted || undefined} data-playing={playing || undefined} aria-hidden style={{ height: H }}>
      {/* Centred on the page area. If the page outgrows the picture, the whole stack stretches as one until the repaint lands */}
      <div
        className="dusk-art__stack"
        style={W ? { left: Math.min(0, (seen - W) / 2) - PAD, width: W + PAD * 2, height: H, transformOrigin: '0 0', transform: seen > W ? `scaleX(${((seen + PAD * 2) / (W + PAD * 2)).toFixed(5)})` : undefined } : undefined}
      >
        <div className="dusk-art__layer dusk-art__sky" data-layer="sky">
          <div ref={skyBox} className="dusk-live__box">
            <canvas ref={sky} className="dusk-live__canvas" style={place(crops?.sky)} />
            {/* Its place and size are set with its bitmap, in fitStars */}
            <canvas ref={starsEl} className="dusk-live__stars" />
            <div className="dusk-live__glow" style={{ left: GX + PAD, top: HZ, opacity: glowOn ? Math.min(1, settings.glow.strength * 0.5) : 0 }}>
              <div ref={glowA} className="dusk-live__glow-wide" />
              <div ref={glowB} className="dusk-live__glow-core" />
            </div>
            <Strip box={highBox} a={highA} b={highB} P={P} left={stripLeft} band={geom?.high ?? NONE} />
            <Strip box={lowBox} a={lowA} b={lowB} P={P} left={stripLeft} band={geom?.low ?? NONE} />
            <div className="dusk-live__vignette" style={{ height: crops?.sky.h ?? 0, background: vignette(0) }} />
          </div>
        </div>
        <div className="dusk-art__layer dusk-art__far" data-layer="far">
          <div ref={farBox} className="dusk-live__box">
            <canvas ref={far} className="dusk-live__canvas" style={place(crops?.far)} />
            <div className="dusk-live__mist" style={mistStyle}>
              <Strip box={backBox} a={backA} b={backB} P={P} left={stripLeft} band={geom?.back ?? NONE} />
            </div>
            <div ref={midBox} className="dusk-live__box">
              <canvas ref={mid} className="dusk-live__canvas" style={place(crops?.mid)} />
              {/* Below its band the mid ridge is one flat colour: a plain box carries it on, at no memory */}
              <div className="dusk-live__skirt" style={crops ? { top: skirtTop, background: `${vignette(skirtTop)}, ${crops.skirt}` } : undefined} />
            </div>
          </div>
        </div>
        <div className="dusk-art__layer dusk-art__near" data-layer="near">
          <div ref={nearBox} className="dusk-live__box">
            <div className="dusk-live__mist" style={mistStyle}>
              <Strip box={frontBox} a={frontA} b={frontB} P={P} left={stripLeft} band={geom?.front ?? NONE} />
            </div>
            <canvas ref={near} className="dusk-live__canvas" style={place(crops?.near)} />
          </div>
        </div>
      </div>
    </div>
  )
}
