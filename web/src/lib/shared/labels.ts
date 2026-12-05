// His own labels ("Web design", "UI"). Shared by the web app and the helper.

export const MAX_LABELS = 12
export const MAX_LABEL_LENGTH = 40

/** Trims, collapses spaces, drops empty and over-long labels, de-duplicates case-insensitively
 *  (first spelling wins) and keeps at most 12. */
export function normalizeLabels(input: readonly unknown[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const raw of input) {
    if (typeof raw !== 'string') continue
    const label = raw.replace(/\s+/g, ' ').trim()
    if (!label || label.length > MAX_LABEL_LENGTH) continue
    const key = label.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(label)
    if (out.length >= MAX_LABELS) break
  }
  return out
}

export function sameLabel(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}
