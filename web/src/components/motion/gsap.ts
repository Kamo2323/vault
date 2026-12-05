'use client'

// GSAP is for the Home hero only. Import it from this file, never from the
// motion barrel: nothing in the shell may pull GSAP into its bundle.
//
//   import { registerGsap, gsap, ScrollTrigger, SplitText, useGSAP } from '@/components/motion/gsap'
//
//   registerGsap()                       // at module scope of the Home client component
//   useGSAP(() => { ... }, { scope })    // then animate as usual

import gsap from 'gsap'
import { CustomEase } from 'gsap/CustomEase'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'
import { useGSAP } from '@gsap/react'
import { DUR, EASE, EASE_GSAP } from './tokens'

let registered = false

/**
 * Registers `useGSAP`, ScrollTrigger, SplitText and CustomEase, once, and only
 * in the browser (on the server it does nothing). It also names the site's two
 * easings for GSAP ('dusk.out' and 'dusk.io', the same curves as the CSS
 * tokens) and makes 'dusk.out' at 220ms the default tween. Safe to call from
 * any number of components. Returns `gsap`.
 */
export function registerGsap() {
  if (registered || typeof window === 'undefined') return gsap
  gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText, CustomEase)
  CustomEase.create(EASE_GSAP.out, EASE.out.join(','))
  CustomEase.create(EASE_GSAP.io, EASE.io.join(','))
  gsap.defaults({ ease: EASE_GSAP.out, duration: DUR.base })
  registered = true
  return gsap
}

export { gsap, ScrollTrigger, SplitText, CustomEase, useGSAP }
