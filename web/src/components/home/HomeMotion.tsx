'use client'

import { useCallback, useRef, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import { DuskArt } from '@/components/art/DuskArt'
import { LivingDusk } from '@/components/art/LivingDusk'
import { DUR, EASE_GSAP } from '@/components/motion/tokens'
import { registerGsap, gsap, ScrollTrigger, useGSAP } from '@/components/motion/gsap'

registerGsap()

// Home is the one cinematic page (design spec, section 7). This component owns
// both paintings and all of Home's motion:
//
//   The focal entrance, once per browser session: the sky fades up from black,
//   the far and near ridges rise into place at different speeds, the greeting
//   comes up line by line from behind a mask, the pill, composer and hint
//   follow, the glass panel rises, its counts roll up and the newest saves
//   arrive left to right. Later visits in the session get a plain fade.
//
//   Scroll: the three layers of the sky drift at different rates, the hero text
//   eases up and dims, the second painting rises as "Mine" comes into view, and
//   the stats roll up once when they scroll in.
//
// Content is visible by default. Before this runs, home.css holds the hero and
// the panel at opacity 0 (only where scripting is on, and with its own way out
// if this never loads), so the first painted frame is already the entrance's
// start state and nothing flashes. Only transforms and opacity are animated.

const SEEN_KEY = 'vault:home-entered'

/** Home's choreography: seconds, px and percent. Per-element time never exceeds DUR.focal. */
const M = {
  /** The plain fade of a later visit in the same session. */
  fade: 0.2,
  /** The longest the entrance waits for the painting before starting without it. */
  artWait: 0.35,
  sky: { at: 0, dur: DUR.focal },
  /** The ridges rise into place at different speeds. `from` is percent of the painting's height; the far
      ridge moves least, so the flat ground under the horizon never shows above it. */
  far: { at: 0, dur: 0.7, from: 1 },
  near: { at: 0.12, dur: DUR.focal, fade: 0.45, from: 4.5 },
  lines: { at: 0.3, dur: 0.75, each: 0.12 },
  /** Pill, composer and hint, in that order. */
  kit: { at: 0.6, dur: 0.5, each: 0.08, from: 10 },
  panel: { at: 0.7, dur: 0.7, from: 32 },
  counts: { at: 0.85, dur: DUR.focal },
  thumbs: { at: 1, dur: 0.5, each: 0.06, from: 14 },
  /** How far each layer of the sky lags over the first `range` px of scroll, and what the hero text does over the first half of it. */
  drift: { range: 1000, sky: 110, far: 64, near: 26, text: -36, dim: 0.62, scrub: 0.5 },
  /** How far below its place each layer of the second painting starts. */
  foot: { sky: 20, far: 44, near: 72 },
  stats: { dur: DUR.focal, each: 0.1 },
} as const

type Roll = { el: HTMLElement; to: number; text: string }
const numberFormat = new Intl.NumberFormat('en-GB')

function rollsIn(box: Element | null): Roll[] {
  if (!box) return []
  return Array.from(box.querySelectorAll<HTMLElement>('[data-roll]'))
    .map((el) => ({ el, to: Number(el.dataset.roll) || 0, text: el.textContent ?? '' }))
    .filter((r) => r.to > 0)
}

/** Puts each number back to 0 without letting its neighbours move: its box keeps the final width. */
function zero(rolls: Roll[]) {
  const widths = rolls.map((r) => r.el.offsetWidth)
  rolls.forEach((r, i) => {
    r.el.style.minWidth = `${widths[i]}px`
    r.el.textContent = '0'
  })
}

function settle(rolls: Roll[]) {
  for (const r of rolls) {
    r.el.textContent = r.text
    r.el.style.minWidth = ''
  }
}

function rollUp(tl: gsap.core.Timeline, rolls: Roll[], at: number, dur: number, each = 0) {
  rolls.forEach((r, i) => {
    const state = { v: 0 }
    let shown = 0
    tl.to(
      state,
      {
        v: r.to,
        duration: dur,
        ease: EASE_GSAP.out,
        onUpdate: () => {
          const v = Math.round(state.v)
          if (v === shown) return
          shown = v
          r.el.textContent = numberFormat.format(v)
        },
        onComplete: () => settle([r]),
      },
      at + i * each,
    )
  })
}

function seenThisSession(): boolean {
  try {
    return window.sessionStorage.getItem(SEEN_KEY) === '1'
  } catch {
    return false
  }
}

function markSeen() {
  try {
    window.sessionStorage.setItem(SEEN_KEY, '1')
  } catch {
    // Private mode without storage: the entrance simply plays again next time
  }
}

// The dials for tuning the living painting: a local tool, loaded only when asked for
const LivingDials = dynamic(() => import('@/components/lab/LivingLab').then((m) => m.LivingHero))

/** `dials`: show the living painting with its tuning dials (components/lab). Only ever passed on a local dev server. */
export function HomeMotion({ children, dials = false }: { children: ReactNode; dials?: boolean }) {
  const scope = useRef<HTMLDivElement>(null)
  const artReady = useRef(false)
  const whenArt = useRef<(() => void) | null>(null)
  const onArt = useCallback(() => {
    artReady.current = true
    whenArt.current?.()
    whenArt.current = null
  }, [])

  useGSAP(
    () => {
      const root = scope.current
      if (!root) return
      const q = gsap.utils.selector(root)
      const layer = (variant: 'hero' | 'foot', name: 'sky' | 'far' | 'near') => q(`.dusk-art[data-variant="${variant}"] .dusk-art__${name}`)
      const sky = layer('hero', 'sky')
      const far = layer('hero', 'far')
      const near = layer('hero', 'near')
      const heroRolls = rollsIn(root.querySelector('.home-tiles'))
      const statRolls = rollsIn(root.querySelector('.home-stats'))

      // Still held by the stylesheet? Then nothing has been shown yet and the
      // entrance can start from there. If the hold has already let go (this
      // script was slow, or the browser has no scripting media query), the
      // content is on screen: leave it alone.
      const hold = root.querySelector('.home-hold')
      let entrance = !!hold && Number(getComputedStyle(hold).opacity) < 0.01
      let statsRolled = false

      /** Runs `tl` once the painting is in, or after a short wait without it. */
      const startWithArt = (tl: gsap.core.Timeline) => {
        let started = false
        const go = () => {
          if (started) return
          started = true
          tl.play()
        }
        if (artReady.current) go()
        else {
          whenArt.current = go
          gsap.delayedCall(M.artWait, go)
        }
      }

      const enter = (mode: 'focal' | 'fades' | 'fade' | 'reduced') => {
        const wrap = q('.home-hero__enter')
        const panel = q('.home-panel')

        if (mode === 'fade' || mode === 'reduced') {
          // set() writes at once; a from-tween would wait for the next tick, a frame too late
          gsap.set([...wrap, ...panel], { opacity: 0 })
          gsap.to([...wrap, ...panel], { opacity: 1, duration: mode === 'fade' ? M.fade : DUR.reduced, ease: 'none', clearProps: 'opacity' })
          return
        }

        const pill = q('.home-pill')
        const title = q('.home-hero__title')
        const composer = q('.home-composer')
        const hint = q('.home-hero__hint')

        if (mode === 'fades') {
          // A phone: the same order, opacity only, and shorter
          const kit = [...pill, ...title, ...composer, ...hint]
          gsap.set([...sky, ...kit, ...panel], { opacity: 0 })
          const tl = gsap.timeline({ paused: true, onStart: markSeen })
          tl.to(sky, { opacity: 1, duration: 0.6, ease: 'power2.out' }, 0)
            .to(kit, { opacity: 1, duration: 0.4, ease: 'none', stagger: 0.06, clearProps: 'opacity' }, 0.1)
            .to(panel, { opacity: 1, duration: 0.4, ease: 'none', clearProps: 'opacity' }, 0.35)
          startWithArt(tl)
          return
        }

        const lines = q('.home-line__in')
        const kit = [...pill, ...composer, ...hint]
        const thumbs = q('.home-recent__item')
        const ui = [...lines, ...kit, ...panel, ...thumbs]
        const all = [...sky, ...far, ...near, ...ui]

        // The start state, set before the stylesheet's hold is released below
        gsap.set(sky, { opacity: 0 })
        // The far ridge stays opaque (it arrives with the painting's own fade): seen through, it would show the sky's flat ground as a hard line
        gsap.set(far, { yPercent: M.far.from })
        gsap.set(near, { opacity: 0, yPercent: M.near.from })
        gsap.set(lines, { yPercent: 110 })
        gsap.set(kit, { opacity: 0, y: M.kit.from })
        gsap.set(panel, { opacity: 0, y: M.panel.from })
        gsap.set(thumbs, { opacity: 0, y: M.thumbs.from })
        zero(heroRolls)

        const tl = gsap.timeline({
          paused: true,
          defaults: { ease: EASE_GSAP.out },
          onStart: () => {
            markSeen()
            gsap.set(all, { willChange: 'transform, opacity' })
          },
          onComplete: () => {
            gsap.set(all, { clearProps: 'willChange' })
            // The layers keep their (now neutral) transform: the scroll drift shares it
            gsap.set(ui, { clearProps: 'transform,opacity' })
          },
        })
        tl.to(sky, { opacity: 1, duration: M.sky.dur, ease: 'power2.out' }, M.sky.at)
          .to(far, { yPercent: 0, duration: M.far.dur, ease: 'power3.out' }, M.far.at)
          .to(near, { opacity: 1, duration: M.near.fade, ease: 'power1.out' }, M.near.at)
          .to(near, { yPercent: 0, duration: M.near.dur, ease: 'power3.out' }, M.near.at)
          .to(lines, { yPercent: 0, duration: M.lines.dur, stagger: M.lines.each }, M.lines.at)
          .to(kit, { opacity: 1, y: 0, duration: M.kit.dur, stagger: M.kit.each }, M.kit.at)
          .to(panel, { opacity: 1, y: 0, duration: M.panel.dur }, M.panel.at)
          .to(thumbs, { opacity: 1, y: 0, duration: M.thumbs.dur, stagger: M.thumbs.each }, M.thumbs.at)
        rollUp(tl, heroRolls, M.counts.at, M.counts.dur)
        startWithArt(tl)
      }

      const mm = gsap.matchMedia()
      mm.add({ reduce: '(prefers-reduced-motion: reduce)', wide: '(min-width: 768px)', narrow: '(max-width: 767px)' }, (context) => {
        const { reduce, wide } = context.conditions as { reduce: boolean; wide: boolean }

        // Once per mount, never again when a breakpoint flips
        if (entrance) {
          entrance = false
          enter(reduce ? 'reduced' : seenThisSession() ? 'fade' : wide ? 'focal' : 'fades')
        }
        if (reduce) return

        // The stats roll up once, as their row comes in. They are only reset
        // to zero at that moment, just below the fold, so a page that never
        // scrolls (or a full-page capture) always shows the real figures.
        const stats = root.querySelector('.home-stats')
        if (stats && !statsRolled && statRolls.length > 0 && stats.getBoundingClientRect().top > window.innerHeight) {
          const roll = gsap.timeline({ paused: true })
          rollUp(roll, statRolls, 0, M.stats.dur, M.stats.each)
          ScrollTrigger.create({
            trigger: stats,
            start: 'top+=30 bottom',
            once: true,
            onEnter: () => {
              statsRolled = true
              zero(statRolls)
              roll.play()
            },
          })
        }

        // A phone gets no scroll-linked movement
        if (!wide)
          return () => {
            settle(heroRolls)
            settle(statRolls)
          }

        const inner = q('.home-hero__inner')
        const warm = (targets: Element[]) => {
          let hot = false
          return {
            onUpdate: () => {
              if (hot) return
              hot = true
              gsap.set(targets, { willChange: 'transform, opacity' })
            },
            onScrubComplete: () => {
              hot = false
              gsap.set(targets, { willChange: 'auto' })
            },
          }
        }

        // The sky drifts apart as the page scrolls: the further the layer, the more it lags
        gsap
          .timeline({
            defaults: { ease: 'none', duration: 1 },
            scrollTrigger: { start: 0, end: M.drift.range, scrub: M.drift.scrub, ...warm([...sky, ...far, ...near, ...inner]) },
          })
          .to(sky, { y: M.drift.sky }, 0)
          .to(far, { y: M.drift.far }, 0)
          .to(near, { y: M.drift.near }, 0)
          .to(inner, { y: M.drift.text, opacity: M.drift.dim, duration: 0.5 }, 0)

        // The second painting rises into place as "Mine" comes into view
        const mine = root.querySelector('.home-mine')
        if (mine) {
          const footSky = layer('foot', 'sky')
          const footFar = layer('foot', 'far')
          const footNear = layer('foot', 'near')
          gsap
            .timeline({
              defaults: { ease: 'none', duration: 1 },
              scrollTrigger: { trigger: mine, start: 'clamp(top bottom)', end: 'clamp(top 30%)', scrub: M.drift.scrub, ...warm([...footSky, ...footFar, ...footNear]) },
            })
            .fromTo(footSky, { y: M.foot.sky }, { y: 0 }, 0)
            .fromTo(footFar, { y: M.foot.far }, { y: 0 }, 0)
            .fromTo(footNear, { y: M.foot.near }, { y: 0 }, 0)
        }

        return () => {
          settle(heroRolls)
          settle(statRolls)
        }
      })

      // Hand over from the stylesheet's hold to the start state set above, in the same frame
      root.setAttribute('data-live', '')

      // The page's height changes when the chat docks or the images land: keep the scroll positions true
      let timer = 0
      const resize = new ResizeObserver(() => {
        window.clearTimeout(timer)
        timer = window.setTimeout(() => ScrollTrigger.refresh(), 200)
      })
      resize.observe(root)

      return () => {
        window.clearTimeout(timer)
        resize.disconnect()
        whenArt.current = null
        mm.revert()
        settle(heroRolls)
        settle(statRolls)
        root.removeAttribute('data-live')
      }
    },
    { scope },
  )

  return (
    <div ref={scope} className="home-page">
      {dials ? <LivingDials onReady={onArt} /> : <LivingDusk onReady={onArt} />}
      <DuskArt variant="foot" />
      {children}
    </div>
  )
}
