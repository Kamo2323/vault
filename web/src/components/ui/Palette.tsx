import { hexColors } from '@/components/items/safe'

/**
 * An item's colours. `dots` are the 10px squares under a tile; `bars` are the
 * wide swatches of the viewer and item page, with the hex value under each when
 * `hex` is set. Anything that is not a plain hex colour is dropped, so the
 * values are safe to put in a style. Renders nothing when no colour is valid.
 *
 *   <Palette colors={item.meta.palette} />
 *   <Palette colors={item.meta.palette} variant="bars" hex />
 */
export function Palette({
  colors,
  variant = 'dots',
  hex,
  max,
  className,
}: {
  colors?: string[] | null
  variant?: 'dots' | 'bars'
  /** bars only: print the hex value under each swatch. */
  hex?: boolean
  /** Show at most this many. Default 6. */
  max?: number
  className?: string
}) {
  const valid = hexColors(colors).slice(0, max ?? 6)
  if (!valid.length) return null
  const label = `Palette: ${valid.join(', ')}`
  if (variant === 'bars') {
    return (
      <div className={className ? `ui-palette ${className}` : 'ui-palette'} data-variant="bars" role="img" aria-label={label}>
        {valid.map((c, i) => (
          <div key={`${c}-${i}`}>
            <i className="ui-palette__sw" style={{ backgroundColor: c }} />
            {hex && <span className="ui-palette__hex">{c.toUpperCase()}</span>}
          </div>
        ))}
      </div>
    )
  }
  return (
    <span className={className ? `ui-palette ${className}` : 'ui-palette'} data-variant="dots" role="img" aria-label={label}>
      {valid.map((c, i) => (
        <i key={`${c}-${i}`} className="ui-palette__sw" style={{ backgroundColor: c }} />
      ))}
    </span>
  )
}
