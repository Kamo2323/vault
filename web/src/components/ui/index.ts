// The Dusk primitives. Styles are in styles/ui.css; the guide is README.md beside this file.

export { Button, type ButtonProps, type ButtonSize, type ButtonVariant } from './Button'
export { Tag } from './Tag'
export { Segmented, type SegmentedItem } from './Segmented'
export { Select, type SelectOption } from './Select'
export { Field, type FieldProps } from './Field'
export { Glass } from './Glass'
export { Kbd, Keys } from './Kbd'
export { Palette } from './Palette'
export { KindHead } from './KindHead'
export { PageHeader, Crumbs, type Crumb } from './PageHeader'
export { EmptyState } from './EmptyState'
export { Dot, type DotTone } from './Dot'
export { usePopover, POP_ITEM } from './usePopover'

/** Props for every Lucide glyph on the site: one size, one stroke. */
export const ICON = { size: 16, strokeWidth: 1.5 } as const
