// The living painting's arithmetic, kept apart from the canvas and React code
// in LivingDusk.tsx so it can be tested on its own (tests/living.test.ts).

import type { Mark, Rgba, RidgeInfo, StarMark } from './paint'

export const TAU = Math.PI * 2

/** A horizontal band of the painting, in px from its top. */
export type Band = { y0: number; h: number }

export type Crops = {
  sky: Band
  far: Band
  mid: Band
  near: Band
  /** The flat colour the mid ridge's fill has reached where its band ends; a plain box carries it on to the foot. */
  skirt: string
}

/**
 * How far Home's own motion can shift one layer against the one in front of it,
 * with room to spare: the entrance lifts the far ridges 1% and the near ones
 * 4.5% of the painting's height, and the lean moves each layer by a few px.
 */
const SLACK = { sky: 40, far: 24, mid: 72 }

/** Bands start and end on a multiple of this, so they land on whole device px at 1.25x, 1.5x and 1.75x too. */
const SNAP = 4

/**
 * The band each canvas really needs. A layer is only ever seen above the crest
 * of the opaque ridge in front of it, so everything below that is memory spent
 * on paint nobody sees. `H` is the painting's height.
 */
export function cropBands(ridges: RidgeInfo[], H: number): Crops {
  const on = (c: RidgeInfo['canvas']) => ridges.filter((r) => r.canvas === c)
  const far = on('far')
  const mid = on('mid')
  const near = on('near')
  if (!far.length || !mid.length || !near.length) throw new Error('cropBands needs ridges on all three canvases')
  const top = (rs: RidgeInfo[]) => Math.min(...rs.map((r) => Math.min(r.peak - 6, r.hazeTop ?? Infinity)))
  const sag = (rs: RidgeInfo[]) => Math.max(...rs.map((r) => r.sag))
  const band = (from: number, to: number): Band => {
    const y0 = Math.min(H - SNAP, Math.max(0, Math.floor(from / SNAP) * SNAP))
    const y1 = Math.min(H, Math.max(y0 + SNAP, Math.ceil(to / SNAP) * SNAP))
    return { y0, h: y1 - y0 }
  }
  return {
    // The sky shows only above the first ridge
    sky: band(0, sag([far[0]]) + SLACK.sky),
    // The far ridges show only above the mid ridge
    far: band(top(far), sag(mid) + SLACK.far),
    // The mid ridge shows above the near ones, and through them while they fade in. It is kept down to
    // where its fill goes flat; from there a plain box in that colour (`skirt`) is the same thing
    mid: band(top(mid), Math.max(sag([near[0]]) + SLACK.mid, ...mid.map((r) => r.floor)) + 4),
    near: band(top(near), H),
    skirt: mid[mid.length - 1].bot,
  }
}

/** The band a set of marks covers, with room for their soft edges. */
export function bandOf(marks: Mark[], fallback: [number, number]): Band {
  let y0 = Infinity
  let y1 = -Infinity
  for (const m of marks) {
    y0 = Math.min(y0, m.y - m.ry)
    y1 = Math.max(y1, m.y + m.ry)
  }
  if (!Number.isFinite(y0)) [y0, y1] = fallback
  y0 = Math.max(0, Math.floor((y0 - 48) / SNAP) * SNAP)
  return { y0, h: Math.ceil((y1 + 48 - y0) / SNAP) * SNAP }
}

/**
 * Wisps of mist for one valley, between `y0` and `y1`, scattered along a strip
 * `P` px long. Painted at twice the strength a setting of 1 shows, so the
 * setting can go up to 2. Their blur is in px of the page.
 */
export function mistMarks(rand: () => number, P: number, y0: number, y1: number, n: number, front: boolean): Mark[] {
  const marks: Mark[] = []
  for (let i = 0; i < n; i++) {
    const k = Math.pow(rand(), 0.75)
    const warm = rand() < 0.32
    const a = (front ? 0.07 + rand() * 0.09 : 0.06 + rand() * 0.08) * 2
    const colour: Rgba = front ? (warm ? [150, 118, 160, a] : [98, 94, 152, a]) : warm ? [238, 172, 150, a * 0.9] : [166, 152, 206, a]
    marks.push({
      x: rand() * P,
      y: y0 + (y1 - y0) * k,
      rx: 160 + rand() * 380,
      ry: 7 + rand() * 19,
      rot: (rand() - 0.5) * 0.05,
      blur: 12 + rand() * 16,
      colour,
    })
  }
  return marks
}

/** A star with its own slow rhythm. */
export type Star = StarMark & { depth: number; w1: number; p1: number; w2: number; p2: number }

/** Gives every star a rhythm. About a third twinkle clearly (and all nine bright ones); the rest barely. */
export function withTwinkle(stars: StarMark[], rand: () => number): Star[] {
  return stars.map((s) => {
    const lively = s.big || rand() < 0.3
    return {
      ...s,
      depth: lively ? 0.55 + rand() * 0.45 : 0.08 + rand() * 0.2,
      w1: 0.5 + rand() * 1.7,
      p1: rand() * TAU,
      w2: 2.4 + rand() * 3.6,
      p2: rand() * TAU,
    }
  })
}

/**
 * What a star's brightness is multiplied by at time `t` (seconds). 1 when
 * `amount` is 0; otherwise it dips by up to three quarters of
 * `amount x depth` and lifts by up to one quarter of it. Never below 0.
 */
export function twinkle(s: Star, t: number, amount: number): number {
  if (amount <= 0) return 1
  const u = (0.5 + 0.5 * Math.sin(t * s.w1 + s.p1)) * (0.6 + 0.4 * Math.sin(t * s.w2 + s.p2))
  return Math.max(0, 1 + amount * s.depth * (0.25 - u))
}

export type Shot = { t0: number; dur: number; x: number; y: number; dx: number; dy: number; len: number }

/**
 * A shooting star in the open sky above the greeting, falling at a shallow
 * angle to either side. `x0` to `x1` is the span of the painting that is in
 * view: it starts inside that, and on a narrow screen its flight is shorter.
 */
export function newShot(now: number, x0: number, x1: number, HZ: number, rand: () => number = Math.random): Shot {
  const angle = ((12 + rand() * 20) * Math.PI) / 180
  const side = rand() < 0.5 ? -1 : 1
  const span = Math.max(1, x1 - x0)
  return {
    t0: now,
    dur: 700 + rand() * 350,
    x: x0 + span * (0.14 + rand() * 0.72),
    y: 72 + rand() * Math.max(0, HZ * 0.3 - 72),
    dx: Math.cos(angle) * side,
    dy: Math.sin(angle),
    len: Math.min(240 + rand() * 200, span * 0.7),
  }
}

/** Where a shooting star is at `now`: its head, the end of its tail and how bright it is. Null before and after its flight. */
export function shotAt(shot: Shot, now: number): { hx: number; hy: number; tx: number; ty: number; a: number } | null {
  const p = (now - shot.t0) / shot.dur
  if (p < 0 || p > 1) return null
  const eased = 1 - Math.pow(1 - p, 2)
  const a = Math.sin(Math.PI * p)
  const hx = shot.x + shot.dx * shot.len * eased
  const hy = shot.y + shot.dy * shot.len * eased
  const tail = 30 + 150 * a
  return { hx, hy, tx: hx - shot.dx * tail, ty: hy - shot.dy * tail, a }
}
