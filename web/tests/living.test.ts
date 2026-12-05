import { describe, expect, it } from 'vitest'
import { bandOf, cropBands, mistMarks, newShot, shotAt, twinkle, withTwinkle, type Star } from '@/components/art/living'
import { mulberry32, type RidgeInfo, type StarMark } from '@/components/art/paint'

// The hero painting's six ridges, roughly as the painter reports them at 1440px (horizon at 562)
const RIDGES: RidgeInfo[] = [
  { peak: 520, sag: 562, canvas: 'far', floor: 622, bot: '#9a5a50', hazeTop: 438 },
  { peak: 196, sag: 590, canvas: 'far', floor: 906, bot: '#5d3e57', hazeTop: 512 },
  { peak: 392, sag: 689, canvas: 'mid', floor: 936, bot: '#38294b', hazeTop: 622 },
  { peak: 574, sag: 812, canvas: 'near', floor: 1010, bot: '#1f1c38', hazeTop: 744 },
  { peak: 760, sag: 932, canvas: 'near', floor: 1104, bot: '#111225', hazeTop: 878 },
  { peak: 930, sag: 1014, canvas: 'near', floor: 1194, bot: '#070910', hazeTop: null },
]
const H = 1120

describe('cropBands', () => {
  const c = cropBands(RIDGES, H)

  it('keeps every band inside the painting, on multiples of 4', () => {
    for (const b of [c.sky, c.far, c.mid, c.near]) {
      expect(b.y0).toBeGreaterThanOrEqual(0)
      expect(b.h).toBeGreaterThan(0)
      expect(b.y0 + b.h).toBeLessThanOrEqual(H)
      expect(b.y0 % 4).toBe(0)
      expect(b.h % 4).toBe(0)
    }
  })

  it('cuts the sky off just under the first ridge', () => {
    expect(c.sky.y0).toBe(0)
    expect(c.sky.h).toBeGreaterThanOrEqual(562 + 11)
    expect(c.sky.h).toBeLessThan(700)
  })

  it('starts each ridge canvas above its highest peak and its haze', () => {
    expect(c.far.y0).toBeLessThanOrEqual(196 - 6)
    expect(c.mid.y0).toBeLessThanOrEqual(392 - 6)
    expect(c.near.y0).toBeLessThanOrEqual(574 - 6)
  })

  it('keeps the far ridges down to the lowest point of the mid ridge crest', () => {
    expect(c.far.y0 + c.far.h).toBeGreaterThanOrEqual(689 + 20)
  })

  it('keeps the mid ridge down to where its fill goes flat, and names that colour for the skirt', () => {
    expect(c.mid.y0 + c.mid.h).toBeGreaterThanOrEqual(936)
    expect(c.mid.y0 + c.mid.h).toBeGreaterThanOrEqual(812 + 50)
    expect(c.skirt).toBe('#38294b')
  })

  it('runs the near ridges to the foot', () => {
    expect(c.near.y0 + c.near.h).toBe(H)
  })

  it('takes less than the four full canvases', () => {
    expect(c.sky.h + c.far.h + c.mid.h + c.near.h).toBeLessThan(H * 2.5)
  })

  it('refuses a painting without ridges on all three canvases', () => {
    expect(() => cropBands(RIDGES.slice(0, 2), H)).toThrow()
  })
})

describe('bandOf', () => {
  it('covers the marks with room for their soft edges', () => {
    const b = bandOf([{ x: 0, y: 300, rx: 100, ry: 10, rot: 0, blur: 4, colour: [0, 0, 0, 1] }, { x: 0, y: 500, rx: 100, ry: 6, rot: 0, blur: 4, colour: [0, 0, 0, 1] }], [0, 10])
    expect(b.y0).toBeLessThanOrEqual(290 - 40)
    expect(b.y0 + b.h).toBeGreaterThanOrEqual(506 + 40)
    expect(b.y0 % 4).toBe(0)
    expect(b.h % 4).toBe(0)
  })

  it('falls back when there are no marks', () => {
    const b = bandOf([], [200, 400])
    expect(b.y0).toBeLessThanOrEqual(200)
    expect(b.y0 + b.h).toBeGreaterThanOrEqual(400)
  })
})

describe('twinkle', () => {
  const stars = withTwinkle(
    Array.from({ length: 200 }, (_, i): StarMark => ({ x: i, y: i, r: 1, a: 0.5, big: i < 9 })),
    mulberry32(7),
  )

  it('gives the same rhythms for the same seed', () => {
    const again = withTwinkle(
      stars.map(({ x, y, r, a, big }) => ({ x, y, r, a, big })),
      mulberry32(7),
    )
    expect(again).toEqual(stars)
  })

  it('makes all the bright stars lively and about a third of the rest', () => {
    const lively = (s: Star) => s.depth >= 0.55
    expect(stars.filter((s) => s.big).every(lively)).toBe(true)
    const share = stars.filter((s) => !s.big && lively(s)).length / stars.filter((s) => !s.big).length
    expect(share).toBeGreaterThan(0.15)
    expect(share).toBeLessThan(0.45)
  })

  it('is exactly 1 when the amount is 0', () => {
    for (const s of stars) expect(twinkle(s, 12.3, 0)).toBe(1)
  })

  it('stays within its dip and lift, and never goes below 0', () => {
    for (const amount of [0.8, 1.5]) {
      for (const s of stars) {
        for (let t = 0; t < 60; t += 0.37) {
          const v = twinkle(s, t, amount)
          expect(v).toBeGreaterThanOrEqual(0)
          expect(v).toBeGreaterThanOrEqual(1 - 0.75 * amount * s.depth - 1e-9)
          expect(v).toBeLessThanOrEqual(1 + 0.25 * amount * s.depth + 1e-9)
        }
      }
    }
  })
})

describe('shooting stars', () => {
  const rand = mulberry32(3)

  it('start in the open sky and fall at a shallow angle', () => {
    for (let i = 0; i < 200; i++) {
      const s = newShot(1000, 0, 1440, 562, rand)
      expect(s.x).toBeGreaterThanOrEqual(1440 * 0.14)
      expect(s.x).toBeLessThanOrEqual(1440 * 0.86)
      expect(s.len).toBeGreaterThanOrEqual(240)
      expect(s.len).toBeLessThanOrEqual(440)
      expect(s.y).toBeGreaterThanOrEqual(72)
      expect(s.y).toBeLessThanOrEqual(562 * 0.3)
      expect(Math.hypot(s.dx, s.dy)).toBeCloseTo(1, 6)
      expect(s.dy).toBeGreaterThan(0)
      expect(Math.abs(s.dy / s.dx)).toBeLessThan(Math.tan((33 * Math.PI) / 180))
      expect(s.dur).toBeGreaterThanOrEqual(700)
      expect(s.dur).toBeLessThanOrEqual(1050)
    }
  })

  it('start inside what a phone shows of the painting, with a shorter flight', () => {
    // A 390px phone shows the middle of a painting 1000px wide
    for (let i = 0; i < 200; i++) {
      const s = newShot(1000, 305, 695, 562, rand)
      expect(s.x).toBeGreaterThanOrEqual(305 + 390 * 0.14)
      expect(s.x).toBeLessThanOrEqual(305 + 390 * 0.86)
      expect(s.len).toBeLessThanOrEqual(390 * 0.7)
    }
  })

  it('are only there during their flight, brightest in the middle', () => {
    const s = newShot(1000, 0, 1440, 562, rand)
    expect(shotAt(s, 999)).toBeNull()
    expect(shotAt(s, 1000 + s.dur + 1)).toBeNull()
    const start = shotAt(s, 1000)!
    const middle = shotAt(s, 1000 + s.dur / 2)!
    const end = shotAt(s, 1000 + s.dur)!
    expect(start.a).toBeCloseTo(0, 6)
    expect(end.a).toBeCloseTo(0, 6)
    expect(middle.a).toBeCloseTo(1, 6)
    expect(start.hx).toBeCloseTo(s.x, 6)
    expect(end.hx).toBeCloseTo(s.x + s.dx * s.len, 6)
    expect(end.hy).toBeCloseTo(s.y + s.dy * s.len, 6)
  })
})

describe('mistMarks', () => {
  it('scatters the asked number of wisps inside the valley and along the strip', () => {
    const marks = mistMarks(mulberry32(11), 1728, 488, 658, 30, false)
    expect(marks).toHaveLength(30)
    for (const m of marks) {
      expect(m.x).toBeGreaterThanOrEqual(0)
      expect(m.x).toBeLessThan(1728)
      expect(m.y).toBeGreaterThanOrEqual(488)
      expect(m.y).toBeLessThanOrEqual(658)
      expect(m.colour[3]).toBeGreaterThan(0)
      expect(m.colour[3]).toBeLessThan(0.4)
    }
  })

  it('is the same mist for the same seed', () => {
    expect(mistMarks(mulberry32(11), 1728, 488, 658, 30, true)).toEqual(mistMarks(mulberry32(11), 1728, 488, 658, 30, true))
  })
})
