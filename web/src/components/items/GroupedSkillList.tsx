'use client'

import { useDeferredValue, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import type { Kind } from '@/lib/types'
import { Field, Segmented } from '@/components/ui'
import { SkillTile } from './SkillTile'
import { CopyButton } from './CopyButton'
import { OWNER } from '@/lib/shared/owner-client'
import { ownerPossessive } from '@/lib/shared/owner'

export interface LiteItem {
  id: string
  title: string
  tagline: string
  group: string
  tags: string[]
  claude: string
}

/** "Skills" to "skills", but "MCP servers" stays as it is. */
const lower = (s: string) => s.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())

/**
 * Every skill (or MCP server) in one place, grouped by where it comes from:
 * "Your skills" first, then each plugin. All treated the same; the source
 * filter and a search field narrow the list without leaving the page.
 */
export function GroupedSkillList({
  items,
  groups,
  kind,
  noun,
}: {
  items: LiteItem[]
  groups: { group: string; count: number }[]
  kind: Kind
  noun: { one: string; many: string }
}) {
  const [active, setActive] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const q = useDeferredValue(query.trim().toLowerCase())
  const many = lower(noun.many)

  const shown = useMemo(() => {
    const byGroup = new Map<string, LiteItem[]>()
    for (const g of groups) byGroup.set(g.group, [])
    for (const item of items) {
      if (active && item.group !== active) continue
      if (q && !`${item.title} ${item.tagline} ${item.group} ${item.tags.join(' ')}`.toLowerCase().includes(q)) continue
      if (!byGroup.has(item.group)) byGroup.set(item.group, [])
      byGroup.get(item.group)!.push(item)
    }
    return [...byGroup.entries()].filter(([, list]) => list.length > 0)
  }, [items, groups, active, q])

  const total = shown.reduce((n, [, list]) => n + list.length, 0)

  return (
    <>
      <div className="skillbar">
        <Field
          className="skillbar__search"
          type="search"
          icon={<Search aria-hidden />}
          placeholder={`Search ${items.length} ${many}`}
          aria-label={`Search ${many}`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Segmented
          label="Sources"
          className="skillbar__sources"
          // "all" cannot clash with a plugin called "All": group values carry a prefix
          value={active === null ? 'all' : `g:${active}`}
          onChange={(v) => setActive(v === 'all' || v === `g:${active}` ? null : v.slice(2))}
          items={[{ value: 'all', label: 'All', count: items.length }, ...groups.map((g) => ({ value: `g:${g.group}`, label: g.group, count: g.count }))]}
        />
      </div>

      {total === 0 && (
        <p className="skillbar__none" role="status">
          No {many} match “{query}”.
        </p>
      )}

      {shown.map(([group, list]) => (
        <section key={group} id={group} className="sgroup" aria-label={group}>
          <div className="sgroup__head">
            <h2 className="t-sub">
              {group} <span className="dim tnum">{list.length}</span>
            </h2>
            {/* The page header already copies everything; a group gets its own copy once it is a real list */}
            {list.length >= 3 && (
              <CopyButton
                text={`## ${group} (${noun.many.toLowerCase()} on ${ownerPossessive(OWNER)} computer)\n\n${list.map((i) => i.claude).join('\n')}`}
                label="Copy for Claude"
                icon="claude"
                variant="quiet"
              />
            )}
          </div>
          <div className="lp-grid lp-grid--tiles">
            {list.map((item) => (
              <SkillTile key={item.id} id={item.id} title={item.title} tagline={item.tagline} kind={kind} claude={item.claude} />
            ))}
          </div>
        </section>
      ))}
    </>
  )
}
