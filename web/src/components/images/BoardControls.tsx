'use client'

import type { ReactNode } from 'react'
import { Check, SquareMousePointer } from 'lucide-react'
import { Button, Select, Tag } from '@/components/ui'
import { SETS_OPTIONS, SORT_OPTIONS, type BoardState, type SetsFilter, type Sort } from './board'

/**
 * The row above the wall: the label filter (handed in by the page), the tag
 * chips, the Sets and Sort choices, and Select.
 */
export function BoardControls({
  filters,
  tags,
  state,
  canSelect,
  selecting,
  onTag,
  onSets,
  onSort,
  onSelecting,
}: {
  filters?: ReactNode
  /** The tags offered as chips, most used first. */
  tags: string[]
  state: BoardState
  /** There are at least two single images to put in a set. */
  canSelect: boolean
  selecting: boolean
  onTag: (tag: string) => void
  onSets: (sets: SetsFilter) => void
  onSort: (sort: Sort) => void
  onSelecting: (on: boolean) => void
}) {
  // A tag from the address that is not among the chips still shows, so the wall says what it is filtered by
  const chips = state.tag && !tags.includes(state.tag) ? [...tags, state.tag] : tags
  return (
    <div className="ib-bar">
      {filters && <div className="ib-bar__filters">{filters}</div>}
      {filters && chips.length > 0 && <i className="ib-bar__rule" aria-hidden />}
      {chips.length > 0 && (
        <div className="ib-bar__tags" role="group" aria-label="Filter by tag">
          {chips.map((t) => (
            <Tag key={t} size="md" tone="fill" pressed={state.tag === t} onClick={() => onTag(t)}>
              {t}
            </Tag>
          ))}
        </div>
      )}
      <div className="ib-bar__end">
        <Select label="Sets" value={state.sets} options={SETS_OPTIONS} onChange={(v) => onSets(v as SetsFilter)} align="end" />
        <Select label="Sort" value={state.sort} options={SORT_OPTIONS} onChange={(v) => onSort(v as Sort)} align="end" className="ib-bar__sort" />
        {canSelect && (
          <Button variant="ghost" icon={selecting ? Check : SquareMousePointer} className="ib-bar__select" aria-pressed={selecting} onClick={() => onSelecting(!selecting)}>
            {selecting ? 'Done' : 'Select'}
          </Button>
        )}
      </div>
    </div>
  )
}
