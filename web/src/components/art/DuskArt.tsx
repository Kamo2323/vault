'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { HERO, LAYERS, MIN_PAINT_WIDTH, paint } from './paint'

// The Dusk painting: an original, procedural dusk landscape. Navy sky to an
// orange horizon, stars, underlit cloud streaks, ridges stacked back to front
// with haze pooled between them, and paint laid down each slope so it reads as
// a painting rather than flat vector shapes. Seeded, so the same size always
// gives the same picture.
//
// It is painted into three stacked canvases so the layers can move apart:
//   sky   the gradient, stars, the last light and the cloud streaks
//   far   the lit ridges near the horizon, with their haze
//   near  the dark ridges in front
// Each is painted once and afterwards only transformed. The painter itself is
// in paint.ts. On Home the hero is LivingDusk, the same painting with parts
// that move; this component is the still painting everywhere else.

export type DuskArtVariant = 'hero' | 'band' | 'foot' | 'auth'

export type DuskArtProps = {
  /**
   * hero: the Home sky (1120px tall, horizon at 562px), pinned to the top.
   * band: the short sky and far ridge behind a list page's header (400px, fading out from about 170px), pinned to the top.
   * foot: the second, darker painting that closes Home (960px), pinned to the bottom.
   * auth: fills its container (sign-in, not found).
   */
  variant?: DuskArtVariant
  /** Paint at this width in px instead of the container's width. */
  width?: number
  /** Height in px. Default: the variant's (auth: the container's height). */
  height?: number
  /** y of the horizon in px from the top. Default: the variant's. */
  horizon?: number
  /** x of the last light on the horizon, in px from the left edge. Default: the variant's. */
  glowX?: number
  /** How many ridge layers to paint, back to front (1 to 6). */
  layers?: number
  /** Scales how high the flanking peaks rise. */
  liftScale?: number
  seed?: number
  /** Called once the three layers are painted (and again after a repaint on resize). */
  onReady?: () => void
  className?: string
  style?: CSSProperties
}

/** The three canvases, back to front. Each carries `data-layer` and the class `dusk-art__<name>`. */
export const DUSK_LAYERS = ['sky', 'far', 'near'] as const
export type DuskLayer = (typeof DUSK_LAYERS)[number]

type Preset = {
  /** px, or 'fill' for the container's height */
  height: number | 'fill'
  /** px from the top, or a share of the height when below 1 */
  horizon: number
  /** share of the width */
  glow: number
  layers: number
  lift: number
  seed: number
  /** 0 to 1: how far the finished painting is darkened */
  dim: number
}

const PRESET: Record<DuskArtVariant, Preset> = {
  hero: { height: HERO.height, horizon: HERO.horizon, glow: 0.5, layers: 6, lift: 1, seed: HERO.seed, dim: 0 },
  band: { height: 400, horizon: 316, glow: 0.74, layers: 4, lift: 0.5, seed: 20261114, dim: 0 },
  foot: { height: 960, horizon: 640, glow: 0.5, layers: 4, lift: 0.78, seed: 20261209, dim: 0.2 },
  auth: { height: 'fill', horizon: 0.62, glow: 0.5, layers: 6, lift: 1, seed: HERO.seed, dim: 0 },
}

/**
 * The painting. Put it straight in a page and it pins itself across the top of
 * the page area, behind the top bar and behind the page's content (`foot` pins
 * to the bottom, `auth` fills). Inside a `position: relative` box it pins to
 * that box instead. It sizes itself to the width it is given and is hidden from
 * assistive tech. When its container narrows it keeps the same picture and
 * shows the middle; when the container outgrows the picture it repaints
 * (debounced).
 *
 *   <DuskArt variant="band" />
 *   <DuskArt variant="hero" onReady={() => setPainted(true)} />
 *
 * To animate it, target the canvases: `.dusk-art__sky`, `.dusk-art__far`,
 * `.dusk-art__near` (or `[data-layer="sky"]` ...). Move them with transforms
 * only. The wrapper gets `data-ready` once they are painted.
 */
export function DuskArt({ variant = 'hero', width, height, horizon, glowX, layers, liftScale, seed, onReady, className, style }: DuskArtProps) {
  const preset = PRESET[variant]
  const root = useRef<HTMLDivElement>(null)
  const sky = useRef<HTMLCanvasElement>(null)
  const far = useRef<HTMLCanvasElement>(null)
  const near = useRef<HTMLCanvasElement>(null)
  const ready = useRef(onReady)
  ready.current = onReady
  // What is seen now: follows the container on every resize, and only moves the picture
  const [box, setBox] = useState<{ w: number; h: number } | null>(null)
  // What is painted. It only ever grows: when the container narrows (the chat
  // docks, the window shrinks) the same picture stays and its middle shows,
  // so nothing repaints and nothing jumps. `seen` is the container width it was painted for.
  const [canvas, setCanvas] = useState<{ w: number; h: number; seen: number } | null>(null)
  const grown = useRef<{ w: number; h: number } | null>(null)
  const [painted, setPainted] = useState(false)

  const fill = height === undefined && preset.height === 'fill'
  const fixedHeight = height ?? (preset.height === 'fill' ? undefined : preset.height)

  useEffect(() => {
    const el = root.current
    if (!el) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const read = () => {
      const w = Math.round(el.clientWidth)
      const h = Math.round(el.clientHeight)
      if (w <= 0 || h <= 0) return
      setBox((b) => (b && b.w === w && b.h === h ? b : { w, h }))
      const have = grown.current
      const need = { w: Math.max(w, MIN_PAINT_WIDTH, have?.w ?? 0), h: Math.max(h, have?.h ?? 0) }
      if (timer) clearTimeout(timer)
      timer = null
      const grow = () => {
        grown.current = need
        setCanvas({ ...need, seen: w })
      }
      if (!have) grow()
      // Bigger than the picture: repaint, once the resizing has settled
      else if (need.w > have.w || need.h > have.h) timer = setTimeout(grow, 180)
    }
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => {
      ro.disconnect()
      if (timer) clearTimeout(timer)
    }
  }, [])

  const seen = width ?? box?.w ?? 0
  const W = width ?? canvas?.w ?? 0
  const H = fixedHeight ?? canvas?.h ?? 0
  const HZ = horizon ?? (preset.horizon < 1 ? Math.round(H * preset.horizon) : preset.horizon)
  // Painted wider than the container: the middle shows, so the light keeps its place
  const GX = glowX !== undefined ? glowX + Math.max(0, (W - (width ?? canvas?.seen ?? W)) / 2) : W * preset.glow
  const count = Math.min(LAYERS.length, Math.max(1, layers ?? preset.layers))
  const lift = liftScale ?? preset.lift
  const seedValue = seed ?? preset.seed
  const dim = preset.dim

  const measured = canvas !== null
  useEffect(() => {
    if (!measured || W <= 0 || H <= 0) return
    const targets = [sky.current, far.current, near.current]
    if (targets.some((c) => !c)) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    // Paint off screen, then hand the finished layers over in one go, so a
    // repaint never shows a half-made picture
    const work = [0, 1, 2].map(() => document.createElement('canvas'))
    const steps = paint(work[0], work[1], work[2], { W, H, HZ, GX, layers: count, liftScale: lift, seed: seedValue, dim, dpr })
    let timer: ReturnType<typeof setTimeout> | null = null
    let cancelled = false
    const run = () => {
      timer = null
      if (cancelled) return
      if (!steps.next().done) {
        timer = setTimeout(run, 0)
        return
      }
      targets.forEach((c, i) => {
        c!.width = work[i].width
        c!.height = work[i].height
        c!.getContext('2d')!.drawImage(work[i], 0, 0)
        work[i].width = 0
      })
      setPainted(true)
      ready.current?.()
    }
    timer = setTimeout(run, 0)
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [measured, W, H, HZ, GX, count, lift, seedValue, dim])

  return (
    <div
      ref={root}
      className={className ? `dusk-art ${className}` : 'dusk-art'}
      data-variant={variant}
      data-ready={painted || undefined}
      aria-hidden
      style={{ ...(fill ? null : { height: fixedHeight }), ...style }}
    >
      {/* Centred on the container. If the container outgrows the picture, it stretches until the repaint lands */}
      <div className="dusk-art__stack" style={measured ? { left: Math.min(0, (seen - W) / 2), width: Math.max(W, seen), height: H } : undefined}>
        {DUSK_LAYERS.map((name) => (
          <canvas key={name} ref={name === 'sky' ? sky : name === 'far' ? far : near} className={`dusk-art__layer dusk-art__${name}`} data-layer={name} />
        ))}
      </div>
    </div>
  )
}
