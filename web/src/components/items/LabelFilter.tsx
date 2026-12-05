import { Segmented } from '@/components/ui'

/**
 * The filter under a list page's header: All, then each label used on the page with its count.
 * The choice lives in the URL (?label=), so it can be shared, and the page keeps its scroll.
 */
export function LabelFilter({
  base,
  labels,
  active,
  total,
  always = [],
}: {
  base: string
  labels: { label: string; count: number }[]
  active: string | null
  total: number
  /** Labels offered even when nothing carries them yet (Web design on Websites). */
  always?: string[]
}) {
  const chips = [...labels]
  for (const label of always) if (!chips.some((c) => c.label.toLowerCase() === label.toLowerCase())) chips.push({ label, count: 0 })
  // A label from the URL that nothing carries still shows, so the page says what it is filtered by
  if (active && !chips.some((c) => c.label.toLowerCase() === active.toLowerCase())) chips.push({ label: active, count: 0 })
  const on = active ? (chips.find((c) => c.label.toLowerCase() === active.toLowerCase())?.label ?? '') : ''
  return (
    <Segmented
      label="Filter by label"
      className="label-filter"
      value={on}
      items={[
        { value: '', label: 'All', count: total, href: base },
        ...chips.map((c) => ({ value: c.label, label: c.label, count: c.count, href: `${base}?label=${encodeURIComponent(c.label)}` })),
      ]}
    />
  )
}
