// The wall's layout, worked out from numbers alone so the server can render it
// and nothing moves when the images load.
//
// Every tile is placed absolutely. A tile's height is its column's width over
// its aspect ratio, plus a fixed caption. So the distance from the top of the
// wall to a tile is `a * columnWidth + b`: `a` is the sum of 1 / ratio of the
// tiles above it, `b` the fixed pixels above it. The stylesheet knows the
// column width (from the wall's own width), so one pair of numbers per tile
// holds at any width. Which column a tile goes in depends on the number of
// columns, so each tile carries one placement per column count (4, 3, 2, 1)
// and the stylesheet picks the one that is showing.

/** Pixels that do not scale with the column: keep in step with images.css. */
export const WALL = {
  /** Between columns and between tiles. `--iw-gap` in images.css. */
  gap: 24,
  /** Under the image: 12px space, a 20px title line, 3px, an 18px meta line. */
  caption: 53,
  /** The stacked edge above a set's image. */
  stack: 8,
} as const

/** Column counts, and the column width each is packed for (a typical one: it only decides which column is shortest). */
export const LAYOUTS = [
  { cols: 4, nominal: 318 },
  { cols: 3, nominal: 300 },
  { cols: 2, nominal: 240 },
  { cols: 1, nominal: 350 },
] as const

export type Shape = {
  /** Width over height of the image. */
  ratio: number
  /** Extra fixed pixels above the image (the stacked edge of a set). */
  extra: number
}

export type Slot = {
  /** Column, from 0. */
  c: number
  /** Sum of 1 / ratio of the tiles above this one in its column. */
  a: number
  /** Fixed pixels above this one in its column (captions, gaps, stacked edges). */
  b: number
}

export type Packed = {
  slots: Slot[]
  /** Each used column's full height as the same pair: `a * columnWidth + b`. */
  columns: { a: number; b: number }[]
}

/** Width over height of an item's image, from its saved size. 5:4 when the size was never recorded. */
export function ratioOf(meta: { width?: number; height?: number }): number {
  const { width, height } = meta
  if (width && height && width > 0 && height > 0) return Math.min(Math.max(width / height, 0.4), 3)
  return 1.25
}

/** Places tiles in reading order, each into the column that is shortest so far, so the feet stay close. */
export function pack(shapes: Shape[], cols: number, nominal: number): Packed {
  const a = new Array<number>(cols).fill(0)
  const b = new Array<number>(cols).fill(0)
  const used = new Array<boolean>(cols).fill(false)
  const slots: Slot[] = []
  for (const shape of shapes) {
    let c = 0
    let least = Infinity
    for (let i = 0; i < cols; i++) {
      const h = a[i] * nominal + b[i]
      // The 0.5px margin keeps a tie on the left, so a first row reads left to right
      if (h < least - 0.5) {
        least = h
        c = i
      }
    }
    slots.push({ c, a: a[c], b: b[c] })
    a[c] += 1 / shape.ratio
    b[c] += shape.extra + WALL.caption + WALL.gap
    used[c] = true
  }
  const columns: Packed['columns'] = []
  for (let i = 0; i < cols; i++) if (used[i]) columns.push({ a: a[i], b: b[i] - WALL.gap })
  return { slots, columns }
}

const n = (x: number) => String(Math.round(x * 100000) / 100000)

/** The custom properties one tile carries: its placement for every column count. */
export function slotVars(packs: Packed[], index: number): Record<string, string> {
  const vars: Record<string, string> = {}
  LAYOUTS.forEach((layout, i) => {
    const slot = packs[i].slots[index]
    vars[`--c${layout.cols}`] = String(slot.c)
    vars[`--a${layout.cols}`] = n(slot.a)
    vars[`--b${layout.cols}`] = n(slot.b)
  })
  return vars
}

/** The wall's own custom properties: its height for every column count (the tallest column at the current width). */
export function wallVars(packs: Packed[]): Record<string, string> {
  const vars: Record<string, string> = {}
  LAYOUTS.forEach((layout, i) => {
    const heights = packs[i].columns.map((col) => `calc(${n(col.a)} * var(--iw-col) + ${n(col.b)}px)`)
    vars[`--h${layout.cols}`] = heights.length === 0 ? '0px' : heights.length === 1 ? heights[0] : `max(${heights.join(', ')})`
  })
  return vars
}

export function packAll(shapes: Shape[]): Packed[] {
  return LAYOUTS.map((layout) => pack(shapes, layout.cols, layout.nominal))
}
