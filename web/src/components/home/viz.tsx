// The small marks beside the four counts in the hero panel. Each is drawn from
// the count it sits beside; none is decoration standing in for data. They are
// hidden from assistive tech because the number next to them says the same.

/** Saves per day over the last fortnight. The last bar is today's, lit when something came in. */
export function Bars({ days }: { days: number[] }) {
  const max = Math.max(1, ...days)
  const step = 7
  const width = days.length * step - 3
  return (
    <svg className="home-viz" width={width} height={36} viewBox={`0 0 ${width} 36`} aria-hidden>
      {days.map((d, i) => {
        const h = d === 0 ? 2 : Math.max(5, Math.round((d / max) * 36))
        const today = i === days.length - 1
        return <rect key={i} x={i * step} y={36 - h} width={4} height={h} data-tone={d === 0 ? 'faint' : today ? 'lit' : 'strong'} />
      })}
    </svg>
  )
}

/** One tick per thing, up to `cap` ticks; past that each tick stands for a few. */
export function Ticks({ count, cap = 28 }: { count: number; cap?: number }) {
  if (count <= 0) return null
  const n = Math.ceil(count / Math.ceil(count / cap))
  return (
    <svg className="home-viz" width={n * 4 - 2} height={20} viewBox={`0 0 ${n * 4 - 2} 20`} aria-hidden>
      {Array.from({ length: n }, (_, i) => (
        <rect key={i} x={i * 4} y={0} width={2} height={20} />
      ))}
    </svg>
  )
}

/** One square per thing, in rows; past `cap` each square stands for a few. */
export function Squares({ count, cols = 10, size = 6, gap = 3, cap = 30 }: { count: number; cols?: number; size?: number; gap?: number; cap?: number }) {
  if (count <= 0) return null
  const n = Math.ceil(count / Math.ceil(count / cap))
  const across = Math.min(cols, n)
  const rows = Math.ceil(n / across)
  const w = across * size + (across - 1) * gap
  const h = rows * size + (rows - 1) * gap
  return (
    <svg className="home-viz" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      {Array.from({ length: n }, (_, i) => (
        <rect key={i} x={(i % across) * (size + gap)} y={Math.floor(i / across) * (size + gap)} width={size} height={size} />
      ))}
    </svg>
  )
}
