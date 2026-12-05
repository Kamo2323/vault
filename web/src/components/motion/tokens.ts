// Every motion number on the site. The CSS side of the same values is in
// styles/tokens.css (--t-fast, --t, --t-slow, --ease-out, --ease-io); keep the
// two in step. Durations here are in seconds, the unit Motion and GSAP take.

/** Durations in seconds. */
export const DUR = {
  /** Feedback: hover, press, a copy tick. */
  fast: 0.14,
  /** A state change: a menu, a filter, a toggle. */
  base: 0.22,
  /** Layout or an overlay: the chat panel, the image viewer. */
  slow: 0.36,
  /** The most one element may take inside the Home entrance. */
  focal: 0.8,
  /** The fade of the page content on a route change. */
  page: 0.16,
  /** What an opacity fade is cut to under reduced motion. */
  reduced: 0.12,
} as const

/** The same durations in milliseconds, for the Web Animations API and timers. */
export const MS = {
  fast: 140,
  base: 220,
  slow: 360,
  focal: 800,
  page: 160,
  reduced: 120,
  /** How long a copy button shows its tick. */
  copied: 1600,
  /** Hover-intent on the nav menus: the wait before opening, and the grace before closing. */
  hoverOpen: 90,
  hoverClose: 180,
} as const

/** Cubic-bezier points, the form Motion takes. `out` is the default everywhere. */
export const EASE = {
  out: [0.16, 1, 0.3, 1],
  io: [0.45, 0, 0.1, 1],
} as const satisfies Record<string, readonly [number, number, number, number]>

/** The same curves as CSS strings, for the Web Animations API. */
export const EASE_CSS = {
  out: 'cubic-bezier(0.16, 1, 0.3, 1)',
  io: 'cubic-bezier(0.45, 0, 0.1, 1)',
} as const

/** The same curves under the names registerGsap() gives them. */
export const EASE_GSAP = {
  out: 'dusk.out',
  io: 'dusk.io',
} as const

/** Ready-made Motion transitions. Exits are faster than entrances. */
export const T = {
  fast: { duration: DUR.fast, ease: EASE.out },
  base: { duration: DUR.base, ease: EASE.out },
  slow: { duration: DUR.slow, ease: EASE.out },
  /** Leaving: a menu closing, a panel going away. */
  exit: { duration: DUR.fast, ease: EASE.io },
  /** A large surface leaving (the chat panel, the viewer). */
  exitSlow: { duration: DUR.base, ease: EASE.io },
} as const

/**
 * The only spring: the shared image transition (a thumbnail growing into the
 * viewer and back). No visible bounce.
 */
export const SPRING = { type: 'spring', bounce: 0, visualDuration: DUR.slow } as const

export const REDUCED_QUERY = '(prefers-reduced-motion: reduce)'

/** True when the person has asked the system to reduce motion. Client only. */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia(REDUCED_QUERY).matches
}
