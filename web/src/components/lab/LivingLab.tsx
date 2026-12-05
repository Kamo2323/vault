'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, Copy, RotateCcw, SlidersHorizontal, Sparkles, X } from 'lucide-react'
import { Button } from '@/components/ui'
import { LIVING, LivingDusk, type LivingHandle, type LivingSettings } from '@/components/art/LivingDusk'
import '@/styles/lab.css'

// The dials for tuning the living Home painting (components/art/LivingDusk).
// A local tool: Home renders this in the painting's place when it is opened as
// /?dials=1 on a dev server, and never in a production build. The site itself
// uses the settings in LivingDusk's LIVING; to change those, tune here, press
// Copy settings and put the numbers there.

const STORE = 'vault:lab-living'
const ENTERED = 'vault:home-entered'

function load(): LivingSettings {
  try {
    const raw = window.localStorage.getItem(STORE)
    if (!raw) return LIVING
    const saved = JSON.parse(raw) as Partial<LivingSettings>
    // One level deep is all the settings have
    return {
      ...LIVING,
      ...saved,
      clouds: { ...LIVING.clouds, ...saved.clouds },
      stars: { ...LIVING.stars, ...saved.stars },
      shooting: { ...LIVING.shooting, ...saved.shooting },
      glow: { ...LIVING.glow, ...saved.glow },
      mist: { ...LIVING.mist, ...saved.mist },
      lean: { ...LIVING.lean, ...saved.lean },
    }
  } catch {
    return LIVING
  }
}

export function LivingHero({ onReady }: { onReady?: () => void }) {
  const [settings, setSettings] = useState(LIVING)
  const handle = useRef<LivingHandle>(null)

  useEffect(() => {
    setSettings(load())
  }, [])
  // Saved when he moves a dial, never from an effect: an effect would write the defaults over his choices on load
  const change = (next: LivingSettings) => {
    setSettings(next)
    try {
      window.localStorage.setItem(STORE, JSON.stringify(next))
    } catch {
      // No storage: the dials simply start from the defaults next time
    }
  }

  return (
    <>
      <LivingDusk settings={settings} onReady={onReady} handle={handle} />
      <Dials settings={settings} onChange={change} onShoot={() => handle.current?.shoot()} />
    </>
  )
}

type Group = 'clouds' | 'stars' | 'shooting' | 'glow' | 'mist' | 'lean'

function Dial({ label, value, min, max, step, off, show, onChange }: { label: string; value: number; min: number; max: number; step: number; off: boolean; show: string; onChange: (v: number) => void }) {
  return (
    <label className="lab__dial" data-off={off || undefined}>
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <output>{show}</output>
    </label>
  )
}

function Dials({ settings, onChange, onShoot }: { settings: LivingSettings; onChange: (s: LivingSettings) => void; onShoot: () => void }) {
  // Closed to begin with, so the first look at the painting is unobstructed
  const [open, setOpen] = useState(false)
  const [fps, setFps] = useState<number | null>(null)
  const [copied, setCopied] = useState(false)
  const [reduced, setReduced] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const on = () => setReduced(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])

  // How many frames the page manages a second, counted over each second
  useEffect(() => {
    if (!open) return
    let raf = 0
    let frames = 0
    let since = performance.now()
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      frames++
      if (now - since >= 1000) {
        setFps(Math.round((frames * 1000) / (now - since)))
        frames = 0
        since = now
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [open])

  const s = settings
  const patch = <K extends Group>(key: K, part: Partial<LivingSettings[K]>) => onChange({ ...s, [key]: { ...s[key], ...part } })
  const times = (v: number) => `${v.toFixed(1)}x`
  const all = !s.on

  const row = (key: Group, label: string) => (
    <label className="lab__switch">
      <input type="checkbox" checked={s[key].on} disabled={all} onChange={(e) => patch(key, { on: e.target.checked })} />
      <span>{label}</span>
    </label>
  )

  if (!open)
    return (
      <div className="lab glass glass--dense" data-closed>
        <Button variant="ghost" icon={SlidersHorizontal} onClick={() => setOpen(true)}>
          Painting dials
        </Button>
      </div>
    )

  return (
    <aside className="lab glass glass--dense" aria-label="Living painting dials">
      <div className="lab__head">
        <div className="lab__title">
          Living painting<span>Dials</span>
        </div>
        <Button variant="icon" icon={X} aria-label="Hide the dials" onClick={() => setOpen(false)} />
      </div>
      <p className="lab__note">A local tool. Tune it here, press Copy settings and paste them to Claude to make them the site's.</p>
      {reduced && (
        <p className="lab__note" data-warn>
          This computer asks for reduced motion, so the painting is held still.
          <label className="lab__switch" style={{ marginTop: 6 }}>
            <input type="checkbox" checked={!!s.force} onChange={(e) => onChange({ ...s, force: e.target.checked })} />
            <span>Play it anyway, here only</span>
          </label>
        </p>
      )}

      <div className="lab__row">
        <label className="lab__switch">
          <input type="checkbox" checked={s.on} onChange={(e) => onChange({ ...s, on: e.target.checked })} />
          <span>Everything (off is the still painting)</span>
        </label>
      </div>

      <div className="lab__row">
        {row('clouds', 'Clouds drift')}
        <Dial label="Speed" value={s.clouds.speed} min={0} max={6} step={0.1} off={all || !s.clouds.on} show={times(s.clouds.speed)} onChange={(v) => patch('clouds', { speed: v })} />
      </div>

      <div className="lab__row">
        {row('stars', 'Stars twinkle')}
        <Dial label="Amount" value={s.stars.amount} min={0} max={1.5} step={0.05} off={all || !s.stars.on} show={s.stars.amount.toFixed(2)} onChange={(v) => patch('stars', { amount: v })} />
      </div>

      <div className="lab__row">
        {row('shooting', 'Shooting stars')}
        <Dial label="Every" value={s.shooting.every} min={5} max={120} step={5} off={all || !s.shooting.on} show={`~${s.shooting.every} s`} onChange={(v) => patch('shooting', { every: v })} />
        <Button variant="ghost" icon={Sparkles} disabled={all} onClick={onShoot}>
          Send one now
        </Button>
      </div>

      <div className="lab__row">
        {row('glow', 'Last light breathes')}
        <Dial label="Strength" value={s.glow.strength} min={0} max={2} step={0.05} off={all || !s.glow.on} show={s.glow.strength.toFixed(2)} onChange={(v) => patch('glow', { strength: v })} />
      </div>

      <div className="lab__row">
        {row('mist', 'Mist in the valleys')}
        <Dial label="Strength" value={s.mist.strength} min={0} max={2} step={0.05} off={all || !s.mist.on} show={s.mist.strength.toFixed(2)} onChange={(v) => patch('mist', { strength: v })} />
        <Dial label="Speed" value={s.mist.speed} min={0} max={6} step={0.1} off={all || !s.mist.on} show={times(s.mist.speed)} onChange={(v) => patch('mist', { speed: v })} />
      </div>

      <div className="lab__row">
        {row('lean', 'Leans with the mouse')}
        <Dial label="Amount" value={s.lean.strength} min={0} max={1.5} step={0.05} off={all || !s.lean.on} show={s.lean.strength.toFixed(2)} onChange={(v) => patch('lean', { strength: v })} />
      </div>

      <div className="lab__foot">
        <div className="lab__fps">{fps === null ? 'Counting frames' : `${fps} frames a second`}</div>
        <Button
          variant="ghost"
          icon={RotateCcw}
          onClick={() => {
            try {
              window.sessionStorage.removeItem(ENTERED)
            } catch {
              // No storage: the entrance plays on every load anyway
            }
            window.location.reload()
          }}
        >
          Replay the entrance
        </Button>
        <Button variant="ghost" icon={null} onClick={() => onChange({ ...LIVING, force: s.force })}>
          Reset
        </Button>
        <Button
          variant="ghost"
          icon={Copy}
          swapIcon={Check}
          swapped={copied}
          onClick={() => {
            void navigator.clipboard.writeText(JSON.stringify(s)).then(() => {
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1600)
            })
          }}
        >
          Copy settings
        </Button>
      </div>
    </aside>
  )
}
