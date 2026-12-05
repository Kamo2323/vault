import type { ReactNode } from 'react'

/**
 * One key cap.
 *
 *   <Kbd>Esc</Kbd>
 */
export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return <kbd className={className ? `ui-kbd ${className}` : 'ui-kbd'}>{children}</kbd>
}

/**
 * A key combination as a row of caps.
 *
 *   <Keys keys={['Ctrl', 'K']} />
 */
export function Keys({ keys, className }: { keys: string[]; className?: string }) {
  return (
    <span className={className ? `ui-keys ${className}` : 'ui-keys'}>
      {keys.map((k) => (
        <Kbd key={k}>{k}</Kbd>
      ))}
    </span>
  )
}
