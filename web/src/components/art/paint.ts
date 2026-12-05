// The Dusk painter: draws the seeded dusk landscape into canvases. Used by
// DuskArt (the still painting on every page) and by LivingDusk (the Home hero,
// which keeps some parts out of the bake so they can move).
//
// One random stream runs through the whole picture in a fixed order, which is
// what makes it the same picture every time. Anything added here must not
// change how many numbers are drawn from it, or every painting changes.

/** The Home hero painting: its height, where its horizon sits, and the seed that makes it that picture. */
export const HERO = { height: 1120, horizon: 562, seed: 20261113 } as const

/** Below this the painting is not squeezed: it is painted this wide and the middle is shown. */
export const MIN_PAINT_WIDTH = 1000

export function mulberry32(seed: number) {
  let a = seed | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function makeNoise(rand: () => number) {
  const g = Array.from({ length: 1024 }, () => rand())
  return (x: number) => {
    const i = Math.floor(x)
    const f = x - i
    const a = g[i & 1023]
    const b = g[(i + 1) & 1023]
    const u = f * f * (3 - 2 * f)
    return a + (b - a) * u
  }
}

// A blotchy grayscale field, sheared like strata: laid over a ridge in soft
// light it breaks the flat fill into patches of paint
function makeTexture(rand: () => number, w: number, h: number) {
  const P = 64
  const grid = new Float32Array(P * P)
  for (let i = 0; i < grid.length; i++) grid[i] = rand()
  const at = (a: number, b: number) => grid[(((b % P) + P) % P) * P + (((a % P) + P) % P)]
  const n2 = (x: number, y: number) => {
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    const xf = x - xi
    const yf = y - yi
    const u = xf * xf * (3 - 2 * xf)
    const v = yf * yf * (3 - 2 * yf)
    const top = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * u
    const bot = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * u
    return top + (bot - top) * v
  }
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  const img = g.createImageData(w, h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = 0
      let amp = 1
      let norm = 0
      let f = 1
      for (let o = 0; o < 4; o++) {
        v += amp * n2(((x + y * 0.35) * f) / 9, (y * f) / 17 + o * 9.1)
        norm += amp
        amp *= 0.55
        f *= 2.1
      }
      v = Math.min(1, Math.max(0, (v / norm - 0.5) * 2.6 + 0.5))
      const i = (y * w + x) * 4
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(v * 255)
      img.data[i + 3] = 255
    }
  }
  g.putImageData(img, 0, 0)
  return c
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

type Layer = {
  /** mean ridge line, px below the horizon */
  base: number
  amp: number
  /** extra height at the far left and right, so the middle stays open */
  lift: number
  /** px the ridge falls from the left edge to the right (negative rises) */
  tilt: number
  freq: number
  /** 0 rolling hills, 1 sharp peaks */
  ridged: number
  top: string
  bot: string
  rim: number
  strokes: number
  depth: number
  lit: number
}

export const LAYERS: Layer[] = [
  { base: 0, amp: 24, lift: 30, tilt: 0, freq: 1 / 170, ridged: 0.35, top: '#7c4b58', bot: '#9a5a50', rim: 0.6, strokes: 260, depth: 60, lit: 1 },
  { base: 24, amp: 78, lift: 240, tilt: -18, freq: 1 / 290, ridged: 0.85, top: '#3a2c4e', bot: '#5d3e57', rim: 0.5, strokes: 900, depth: 320, lit: 0.95 },
  { base: 104, amp: 84, lift: 128, tilt: 46, freq: 1 / 230, ridged: 0.6, top: '#1f1e3b', bot: '#38294b', rim: 0.28, strokes: 900, depth: 270, lit: 0.6 },
  { base: 208, amp: 78, lift: 58, tilt: -84, freq: 1 / 330, ridged: 0.32, top: '#12142b', bot: '#1f1c38', rim: 0.13, strokes: 760, depth: 240, lit: 0.34 },
  { base: 322, amp: 70, lift: 22, tilt: 96, freq: 1 / 440, ridged: 0.14, top: '#0a0c1a', bot: '#111225', rim: 0.06, strokes: 620, depth: 220, lit: 0.18 },
  { base: 432, amp: 46, lift: 10, tilt: -40, freq: 1 / 560, ridged: 0.05, top: '#06070e', bot: '#070910', rim: 0, strokes: 360, depth: 200, lit: 0.07 },
]

const SKY: [number, string][] = [
  [0, '#03050a'],
  [0.18, '#060b1a'],
  [0.38, '#0b1632'],
  [0.54, '#172149'],
  [0.67, '#352e59'],
  [0.78, '#70405b'],
  [0.87, '#bb5c49'],
  [0.94, '#ea8a40'],
  [1, '#fac173'],
]

export type PaintParams = {
  /** CSS px */
  W: number
  H: number
  HZ: number
  GX: number
  layers: number
  liftScale: number
  seed: number
  dim: number
  dpr: number
}

/** One soft mark of paint: a cloud streak or a wisp of mist. `blur` is what softEllipse is given for it. */
export type Mark = { x: number; y: number; rx: number; ry: number; rot: number; blur: number; colour: Rgba }
/** A star as the painter would have drawn it: `a` is its alpha; `big` is one of the nine soft bright ones. */
export type StarMark = { x: number; y: number; r: number; a: number; big: boolean }
/** Where one ridge sits, for cropping its canvas: its highest and lowest crest, the y where its fill goes flat, and that flat colour. */
export type RidgeInfo = {
  /** y of its highest and of its lowest crest point */
  peak: number
  sag: number
  canvas: 'far' | 'mid' | 'near'
  /** y below which its fill is one flat colour, `bot` */
  floor: number
  bot: string
  /** y where the haze painted in front of it (on the same canvas) begins, if it has any */
  hazeTop: number | null
}

/**
 * Passed by the living painting. The painter then leaves the stars and the
 * cloud streaks out of the sky and lists them here instead, puts the last
 * ridge of the far half on `mid`, leaves the sky's vignette off, and paints
 * `pad` px more of the picture past each edge. The random stream is read in
 * the same order either way, so it is the same painting.
 */
export type LiveParts = {
  pad: number
  mid: HTMLCanvasElement
  stars: StarMark[]
  low: Mark[]
  high: Mark[]
  ridges: RidgeInfo[]
}

export type Rgba = [number, number, number, number]
const css = ([r, g, b, a]: Rgba) => `rgba(${r},${g},${b},${a.toFixed(3)})`

/**
 * A soft-edged ellipse. Where the canvas can blur (`ctx.filter`) this is the
 * mock's own blurred fill; where it cannot (older Safari) a radial gradient
 * stands in, so the sky never shows hard-edged marks.
 */
export function softEllipse(ctx: CanvasRenderingContext2D, canBlur: boolean, x: number, y: number, rx: number, ry: number, rot: number, blur: number, colour: Rgba) {
  if (canBlur) {
    ctx.filter = `blur(${blur.toFixed(1)}px)`
    ctx.fillStyle = css(colour)
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  const [r, g, b, a] = colour
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rot)
  ctx.scale(rx + blur * 1.6, ry + blur * 1.6)
  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  grad.addColorStop(0, `rgba(${r},${g},${b},${a.toFixed(3)})`)
  grad.addColorStop(0.45, `rgba(${r},${g},${b},${(a * 0.8).toFixed(3)})`)
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`)
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.arc(0, 0, 1, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/**
 * Paints the three layers, yielding between the heavy parts so the page stays
 * responsive while it works. One random stream runs through the whole picture
 * in a fixed order, which is what makes it the same picture every time.
 */
export function* paint(sky: HTMLCanvasElement, far: HTMLCanvasElement, near: HTMLCanvasElement, p: PaintParams, live?: LiveParts): Generator<void, void, void> {
  const { W, H, HZ, GX, seed, dpr } = p
  const pad = live?.pad ?? 0
  const ctxOf = (c: HTMLCanvasElement) => {
    // With `pad`, the canvas carries that much more painting past each edge; x = 0 stays the picture's left edge
    c.width = Math.round((W + pad * 2) * dpr)
    c.height = Math.round(H * dpr)
    const g = c.getContext('2d')!
    g.scale(dpr, dpr)
    if (pad) g.translate(pad, 0)
    return g
  }
  const skyCtx = ctxOf(sky)
  const farCtx = ctxOf(far)
  const midCtx = live ? ctxOf(live.mid) : null
  const nearCtx = ctxOf(near)
  const canBlur = 'filter' in skyCtx
  const rand = mulberry32(seed)
  const noise = makeNoise(rand)

  // ----- Sky -----
  let ctx = skyCtx
  const grad = ctx.createLinearGradient(0, 0, 0, HZ)
  SKY.forEach(([t, c]) => grad.addColorStop(t, c))
  ctx.fillStyle = grad
  ctx.fillRect(-pad, 0, W + pad * 2, HZ + 2)
  ctx.fillStyle = '#1a1220'
  ctx.fillRect(-pad, HZ, W + pad * 2, H - HZ)

  // Broad, soft brush marks so the gradient is not a clean ramp
  for (let i = 0; i < 90; i++) {
    const y = rand() * HZ * 0.92
    const x = rand() * W
    const len = 260 + rand() * 700
    const th = 18 + rand() * 46
    const up = rand() < 0.5
    const blur = 14 + rand() * 14
    const rot = (rand() - 0.5) * 0.08
    softEllipse(ctx, canBlur, x, y, len / 2, th / 2, rot, blur, up ? [160, 170, 230, 0.035] : [2, 3, 8, 0.1])
  }
  if (canBlur) ctx.filter = 'none'

  // Stars, thinning out toward the light
  for (let i = 0; i < 340; i++) {
    const x = rand() * W
    const y = Math.pow(rand(), 1.35) * HZ * 0.74
    const fade = 1 - y / (HZ * 0.76)
    const a = (0.2 + rand() * 0.8) * fade
    const r = 0.35 + rand() * 0.75
    if (live) {
      live.stars.push({ x, y, r, a, big: false })
      continue
    }
    ctx.fillStyle = `rgba(226,232,255,${a.toFixed(3)})`
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  for (let i = 0; i < 9; i++) {
    const x = rand() * W
    const y = rand() * HZ * 0.42
    if (live) {
      live.stars.push({ x, y, r: 5, a: 1, big: true })
      continue
    }
    const g = ctx.createRadialGradient(x, y, 0, x, y, 5)
    g.addColorStop(0, 'rgba(240,244,255,0.9)')
    g.addColorStop(0.25, 'rgba(220,228,255,0.35)')
    g.addColorStop(1, 'rgba(220,228,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - 5, y - 5, 10, 10)
  }

  // Last light: a wide glow and a hot core sitting on the horizon
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  ctx.translate(GX, HZ)
  ctx.scale(1, 0.34)
  let glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 680)
  glow.addColorStop(0, 'rgba(255,170,90,0.78)')
  glow.addColorStop(0.35, 'rgba(240,120,72,0.34)')
  glow.addColorStop(1, 'rgba(180,70,90,0)')
  ctx.fillStyle = glow
  ctx.fillRect(-900, -900, 1800, 1800)
  ctx.restore()
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  ctx.translate(GX, HZ - 2)
  ctx.scale(1, 0.16)
  glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 230)
  glow.addColorStop(0, 'rgba(255,232,178,0.9)')
  glow.addColorStop(0.5, 'rgba(255,190,110,0.35)')
  glow.addColorStop(1, 'rgba(255,170,90,0)')
  ctx.fillStyle = glow
  ctx.fillRect(-300, -300, 600, 600)
  ctx.restore()

  // Cloud streaks: lit from below near the horizon, dark and cool higher up
  for (let i = 0; i < 190; i++) {
    const d = Math.pow(rand(), 1.75) * HZ * 0.6
    const nearness = 1 - d / (HZ * 0.6)
    const y = HZ - 16 - d
    const x = rand() * W * 1.2 - W * 0.1
    const len = (150 + rand() * 520) * (0.55 + (1 - nearness) * 0.9)
    const th = 2 + rand() * (3 + d * 0.05)
    const warm = rand() < 0.5 * nearness + 0.08
    const colour: Rgba = warm
      ? [255, 150 + Math.round(rand() * 50), 92 + Math.round(rand() * 40), 0.05 + 0.13 * nearness]
      : rand() < 0.6
        ? [34, 28, 62, 0.1 + 0.2 * nearness]
        : [120, 138, 200, 0.03 + 0.03 * (1 - nearness)]
    const rot = (rand() - 0.5) * 0.03
    // Living: kept for the two drifting strips, the low ones by the horizon and the high ones above
    if (live) (nearness >= 0.55 ? live.low : live.high).push({ x, y, rx: len / 2, ry: th / 2, rot, blur: 1.5 + th * 0.55, colour })
    else softEllipse(ctx, canBlur, x, y, len / 2, th / 2, rot, 1.5 + th * 0.55, colour)
  }
  if (canBlur) ctx.filter = 'none'
  yield

  // ----- Ridges, back to front: the first half on `far`, the rest on `near` -----
  const tex = makeTexture(rand, 480, 300)
  const layers = LAYERS.slice(0, p.layers)
  const split = Math.ceil(layers.length / 2)
  for (let li = 0; li < layers.length; li++) {
    const L = layers[li]
    // Living: the last ridge of the far half gets its own canvas, so mist can pass behind it
    ctx = midCtx && li === split - 1 ? midCtx : li < split ? farCtx : nearCtx
    const off = 31.7 * (li + 1) + seed * 0.013
    const ridgeY = (x: number) => {
      const u = x * L.freq + off
      let fb = 0
      let rg = 0
      let amp = 1
      let norm = 0
      let fr = 1
      for (let o = 0; o < 5; o++) {
        const n = noise(u * fr + o * 17.3)
        fb += amp * n
        const r = 1 - Math.abs(2 * n - 1)
        rg += amp * r * r
        norm += amp
        amp *= 0.5
        fr *= 2.07
      }
      fb /= norm
      rg /= norm
      const shape = fb * (1 - L.ridged) + rg * L.ridged
      const side = Math.pow(smooth(0.14, 1, Math.abs(x - GX) / (W * 0.56)), 1.2)
      const wander = 0.7 + 0.6 * noise(x / 640 + off * 3)
      return HZ + L.base - L.amp * shape - L.lift * p.liftScale * side * wander + L.tilt * (x / W - 0.5)
    }
    const slopeAt = (x: number) => Math.max(-1.3, Math.min(1.3, (ridgeY(x + 12) - ridgeY(x - 12)) / 24))

    const path = new Path2D()
    let top = Infinity
    let peak = Infinity
    let sag = -Infinity
    path.moveTo(-pad - 20, H + 20)
    for (let x = -pad - 20; x <= W + pad + 20; x += 2) {
      const y = ridgeY(x)
      // `top` is read over the picture's own span only, so the fill and the paint land where they always did
      if (y < top && x >= -20 && x <= W + 20) top = y
      if (y < peak) peak = y
      if (y > sag) sag = y
      path.lineTo(x, y)
    }
    path.lineTo(W + pad + 20, H + 20)
    path.closePath()
    if (live) live.ridges[li] = { peak, sag, canvas: ctx === farCtx ? 'far' : ctx === nearCtx ? 'near' : 'mid', floor: HZ + L.base + L.depth, bot: L.bot, hazeTop: null }

    const fill = ctx.createLinearGradient(0, top, 0, HZ + L.base + L.depth)
    fill.addColorStop(0, L.top)
    fill.addColorStop(1, L.bot)
    ctx.fillStyle = fill
    ctx.fill(path)

    // Paint, in three passes inside the ridge's own shape
    ctx.save()
    ctx.clip(path)

    // 1. patches of lighter and darker paint, kept quiet
    ctx.globalCompositeOperation = 'soft-light'
    ctx.globalAlpha = li <= 1 ? 0.34 : li === 2 ? 0.2 : 0.1
    ctx.drawImage(tex, -40 - li * 70, top - 20 - li * 30, W * 1.1, H * 0.5)
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'

    // 2. faces. A mountain is drawn by its spurs: from every peak a spur runs
    //    down toward the light, the face on the light's side is washed warm and
    //    the face behind it falls into shade.
    const pts: { x: number; y: number }[] = []
    for (let x = -40; x <= W + 40; x += 4) pts.push({ x, y: ridgeY(x) })
    const peaks: number[] = []
    for (let i = 6; i < pts.length - 6; i++) {
      let isPeak = true
      for (let k = -6; k <= 6; k++) if (pts[i + k].y < pts[i].y) isPeak = false
      if (isPeak && (peaks.length === 0 || i - peaks[peaks.length - 1] > 8)) peaks.push(i)
    }
    const valleyFrom = (i: number, dir: number) => {
      let j = i
      let steps = 0
      while (j + dir > 0 && j + dir < pts.length - 1 && steps < 70) {
        if (pts[j + dir].y < pts[j].y - 0.5 && steps > 5) break
        j += dir
        steps++
      }
      return j
    }
    for (const i of peaks) {
      const P = pts[i]
      const dir = P.x < GX ? 1 : -1
      const jr = valleyFrom(i, dir)
      const jl = valleyFrom(i, -dir)
      const drop = Math.max(pts[jr].y - P.y, pts[jl].y - P.y)
      if (drop < 8) continue
      const h = Math.min(L.depth, drop * 1.7 + 26)
      const span = Math.abs(pts[jr].x - P.x)
      const S = { x: P.x + dir * span * (0.3 + 0.25 * rand()), y: P.y + h }
      // the spur, a slightly broken line from the peak down to S
      const spur: { x: number; y: number }[] = [P]
      const segs = 4
      for (let k = 1; k < segs; k++) {
        const t = k / segs
        spur.push({ x: P.x + (S.x - P.x) * t + (rand() - 0.5) * span * 0.14, y: P.y + (S.y - P.y) * t })
      }
      spur.push(S)
      const nearLight = Math.exp(-Math.pow((P.x - GX) / (W * 0.55), 2))
      // lit face
      let g = ctx.createLinearGradient(0, P.y, 0, P.y + h)
      const la = Math.min(0.62, L.lit * (0.3 + 0.5 * nearLight))
      g.addColorStop(0, `rgba(240,156,120,${la.toFixed(3)})`)
      g.addColorStop(0.55, `rgba(216,128,122,${(la * 0.45).toFixed(3)})`)
      g.addColorStop(1, 'rgba(216,128,122,0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.moveTo(P.x, P.y)
      for (let j = i; j !== jr + dir; j += dir) ctx.lineTo(pts[j].x, pts[j].y)
      ctx.lineTo(pts[jr].x + dir * 10, pts[jr].y + h * 0.35)
      for (let k = spur.length - 1; k >= 0; k--) ctx.lineTo(spur[k].x, spur[k].y)
      ctx.closePath()
      ctx.fill()
      // shaded face
      g = ctx.createLinearGradient(0, P.y, 0, P.y + h)
      g.addColorStop(0, 'rgba(6,6,18,0.42)')
      g.addColorStop(0.6, 'rgba(6,6,18,0.2)')
      g.addColorStop(1, 'rgba(6,6,18,0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.moveTo(P.x, P.y)
      for (let j = i; j !== jl - dir; j -= dir) ctx.lineTo(pts[j].x, pts[j].y)
      ctx.lineTo(pts[jl].x - dir * 4, pts[jl].y + h * 0.18)
      for (let k = spur.length - 1; k >= 0; k--) ctx.lineTo(spur[k].x, spur[k].y)
      ctx.closePath()
      ctx.fill()
    }

    // 3. fine striations down the fall line, the drag of a dry brush
    ctx.lineCap = 'round'
    for (let i = 0; i < L.strokes; i++) {
      const x = rand() * (W + 40) - 20
      const yTop = ridgeY(x)
      const k = Math.pow(rand(), 1.5)
      const y = yTop + 3 + k * L.depth * 0.8
      const s = slopeAt(x)
      const dx = s * 0.8 + (rand() - 0.5) * 0.3
      const inv = 1 / Math.hypot(dx, 1)
      const len = (14 + rand() * 44) * (0.7 + (li + 1) * 0.1)
      const facing = Math.sign(GX - x) * s
      const high = 1 - k
      if (facing > 0.08) {
        const a = Math.min(0.2, facing * L.lit * (0.05 + 0.16 * high))
        ctx.strokeStyle = `rgba(255,${Math.round(170 + 40 * rand())},${Math.round(130 + 30 * rand())},${a.toFixed(3)})`
      } else {
        ctx.strokeStyle = `rgba(3,4,12,${(0.05 + 0.1 * high * Math.min(1, Math.abs(facing) + 0.3)).toFixed(3)})`
      }
      // The mock softened each stroke with a half-pixel blur. Thousands of blurred strokes cost seconds of
      // raster time at 2x; a slightly wider line reads the same and costs almost nothing.
      ctx.lineWidth = 1.1 + rand() * 1.8
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + dx * inv * len, y + inv * len)
      ctx.stroke()
    }
    ctx.restore()

    // The edge that still catches the light
    if (L.rim > 0) {
      const rim = ctx.createLinearGradient(GX - W * 0.62, 0, GX + W * 0.62, 0)
      rim.addColorStop(0, 'rgba(255,186,128,0)')
      rim.addColorStop(0.5, `rgba(255,196,138,${L.rim})`)
      rim.addColorStop(1, 'rgba(255,186,128,0)')
      ctx.strokeStyle = rim
      ctx.lineWidth = 1.3
      ctx.stroke(path)
    }

    // Haze pooling in front of this ridge, before the next one is painted
    const next = layers[li + 1]
    if (next) {
      const y0 = HZ + next.base - next.amp - 70
      const y1 = HZ + next.base + 40
      if (live) live.ridges[li].hazeTop = y0
      const cool = ctx.createLinearGradient(0, y0, 0, y1)
      cool.addColorStop(0, 'rgba(92,86,140,0)')
      cool.addColorStop(0.7, `rgba(92,86,140,${(0.16 - li * 0.022).toFixed(3)})`)
      cool.addColorStop(1, 'rgba(92,86,140,0)')
      ctx.fillStyle = cool
      ctx.fillRect(-pad, y0, W + pad * 2, y1 - y0)
      ctx.save()
      ctx.globalCompositeOperation = 'screen'
      ctx.translate(GX, HZ + next.base - next.amp * 0.4)
      ctx.scale(1, 0.13)
      const warm = ctx.createRadialGradient(0, 0, 0, 0, 0, 760)
      warm.addColorStop(0, `rgba(250,146,84,${(0.34 - li * 0.06).toFixed(3)})`)
      warm.addColorStop(1, 'rgba(250,146,84,0)')
      ctx.fillStyle = warm
      ctx.fillRect(-900, -900, 1800, 1800)
      ctx.restore()
    }
    yield
  }

  // ----- Canvas grain, the corners falling away, and the foot's darkening -----
  const G = 256
  const values = new Uint8ClampedArray(G * G)
  for (let i = 0; i < values.length; i++) values[i] = Math.round(rand() * 255)
  const tile = (build: (v: number, out: Uint8ClampedArray, i: number) => void) => {
    const c = document.createElement('canvas')
    c.width = G
    c.height = G
    const g = c.getContext('2d')!
    const img = g.createImageData(G, G)
    for (let i = 0; i < values.length; i++) build(values[i], img.data, i * 4)
    g.putImageData(img, 0, 0)
    return c
  }
  // The sky is opaque, so it takes the mock's own grain: grey noise in overlay
  const greyGrain = tile((v, out, i) => {
    out[i] = out[i + 1] = out[i + 2] = v
    out[i + 3] = 255
  })
  // The ridge layers are see-through above their ridges; overlay would lay a
  // grey veil there. They get the same noise as light and dark specks, painted
  // only where there is already paint.
  const speckGrain = tile((v, out, i) => {
    const light = v > 127
    out[i] = out[i + 1] = out[i + 2] = light ? 255 : 0
    out[i + 3] = Math.round((Math.abs(v - 127.5) / 127.5) * 255)
  })

  const finish = (g: CanvasRenderingContext2D, opaque: boolean) => {
    g.save()
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.globalCompositeOperation = opaque ? 'overlay' : 'source-atop'
    g.globalAlpha = opaque ? 0.085 : 0.05
    g.fillStyle = g.createPattern(opaque ? greyGrain : speckGrain, 'repeat')!
    // The grain starts at the picture's own left edge, with or without the padding
    const shift = Math.round(pad * dpr)
    g.translate(shift, 0)
    g.fillRect(-shift, 0, (W + pad * 2) * dpr, H * dpr)
    g.restore()

    // Living: the sky's vignette is a still overlay above the stars and clouds, so it is not baked in
    if (opaque && live) return
    g.save()
    g.globalCompositeOperation = opaque ? 'source-over' : 'source-atop'
    const vig = g.createRadialGradient(W / 2, HZ * 0.9, W * 0.3, W / 2, HZ * 0.9, W * 0.82)
    vig.addColorStop(0, 'rgba(3,4,8,0)')
    vig.addColorStop(1, 'rgba(3,4,8,0.5)')
    g.fillStyle = vig
    g.fillRect(-pad, 0, W + pad * 2, H)
    if (p.dim > 0) {
      g.fillStyle = `rgba(0,0,0,${p.dim})`
      g.fillRect(-pad, 0, W + pad * 2, H)
    }
    g.restore()
  }
  finish(skyCtx, true)
  finish(farCtx, false)
  if (midCtx) finish(midCtx, false)
  finish(nearCtx, false)
}
