import type { ReactNode } from 'react'
import { notFound } from 'next/navigation'
import { requireSession } from '@/lib/server/auth'
import { getItemsByIds, listItems, listLabels } from '@/lib/server/items'
import { itemsToClaudeMarkdown } from '@/lib/shared/claude-md'
import { KIND_LABEL, KIND_SLUG, LABEL_WEB_DESIGN, type Item, type Kind } from '@/lib/types'
import { EmptyState, PageHeader } from '@/components/ui'
import { DuskArt } from '@/components/art/DuskArt'
import { PostCard, ReelCard, SavedCard, VideoCard, WebsiteShot } from '@/components/items/cards'
import { CopyButton } from '@/components/items/CopyButton'
import { ImageBoard } from '@/components/items/ImageBoard'
import { LabelFilter } from '@/components/items/LabelFilter'
import { Pickable, SavedSelection } from '@/components/items/SavedSelect'
import { KIND_ICON } from '@/components/shell/nav-icons'
import { siteUrl } from '../../../_lib/site'
import { kindFromSlug, SAVED_EMPTY, SAVED_SUB } from '../../../_lib/kinds'
import { loadRelated } from '../../../_lib/related'

type Props = { params: Promise<{ kind: string }>; searchParams: Promise<{ label?: string | string[] }> }

/** "Skills" to "skills", but "MCP servers" and "X posts" stay as they are. */
const lower = (s: string) => s.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())

/** The second tone of the title: the count and what is counted. */
function countLine(kind: Kind, n: number): string {
  if (n === 0) return 'none yet'
  if (kind === 'image') return `${n.toLocaleString('en-GB')} ${n === 1 ? 'reference' : 'references'}`
  return `${n.toLocaleString('en-GB')} saved`
}

// Image-led lists get the wide page
const WIDE: Kind[] = ['image', 'website', 'video']

export async function generateMetadata({ params }: Pick<Props, 'params'>) {
  const kind = kindFromSlug((await params).kind)
  return { title: kind ? `Saved ${lower(KIND_LABEL[kind].many)}` : 'Saved' }
}

export default async function SavedKindPage({ params, searchParams }: Props) {
  await requireSession()
  const kind = kindFromSlug((await params).kind)
  if (!kind) notFound()
  const rawLabel = (await searchParams).label
  const label = (Array.isArray(rawLabel) ? rawLabel[0] : rawLabel)?.trim().slice(0, 100) || null
  const [items, labels, site] = await Promise.all([
    listItems({ world: 'saved', kind, ...(label ? { label } : {}) }),
    listLabels('saved', kind),
    siteUrl(),
  ])
  // "All 12" counts the whole page, even while one label is picked
  const total = label ? (await listItems({ world: 'saved', kind })).length : items.length
  const related = await loadRelated(items)
  const kindLabel = KIND_LABEL[kind]
  const many = lower(kindLabel.many)
  const Icon = KIND_ICON[kind]
  const base = `/saved/${KIND_SLUG[kind]}`

  let found = new Map<string, Item[]>()
  if (kind === 'reel') {
    const ids = [...new Set(items.flatMap((r) => r.meta.found_item_ids ?? []))]
    const all = await getItemsByIds(ids)
    const byId = new Map(all.map((i) => [i.id, i]))
    found = new Map(items.map((r) => [r.id, (r.meta.found_item_ids ?? []).map((id) => byId.get(id)).filter((x): x is Item => Boolean(x))]))
  }

  const showFilter = labels.length > 0 || kind === 'website' || Boolean(label)
  const filters = showFilter ? <LabelFilter base={base} labels={labels} active={label} total={total} always={kind === 'website' ? [LABEL_WEB_DESIGN] : []} /> : null

  // Every card is wrapped so select mode can tick it
  const pick = (item: Item, card: ReactNode) => (
    <Pickable key={item.id} id={item.id} title={item.title}>
      {card}
    </Pickable>
  )

  const list =
    items.length === 0 ? (
      label ? (
        <EmptyState icon={<Icon />} title={`Nothing labelled ${label} yet`} action={{ href: base, label: `Show all ${many}` }}>
          Open one of your {many} and add the label there. When you send a link, say &ldquo;for {label.toLowerCase()}&rdquo; and it is labelled for you.
        </EmptyState>
      ) : (
        <EmptyState icon={<Icon />} title={`No saved ${many} yet`} action={{ href: '/chat', label: 'Open the chat' }}>
          {SAVED_EMPTY[kind]}
        </EmptyState>
      )
    ) : kind === 'image' ? (
      <ImageBoard items={items} site={site} members={related.members} filters={filters} />
    ) : kind === 'website' ? (
      <div className="lp-grid lp-grid--shots">{items.map((item) => pick(item, <WebsiteShot item={item} site={site} />))}</div>
    ) : kind === 'video' ? (
      <div className="lp-grid lp-grid--shots">{items.map((item) => pick(item, <VideoCard item={item} site={site} />))}</div>
    ) : kind === 'post' ? (
      <div className="lp-posts">{items.map((item) => pick(item, <PostCard item={item} site={site} media={related.media[item.id]} />))}</div>
    ) : kind === 'reel' ? (
      <div className="lp-grid lp-grid--reels">{items.map((item) => pick(item, <ReelCard item={item} site={site} found={found.get(item.id)} />))}</div>
    ) : (
      <div className="lp-grid lp-grid--cards">{items.map((item) => pick(item, <SavedCard item={item} site={site} />))}</div>
    )

  return (
    <>
      <DuskArt variant="band" />
      <div className={`wrap${WIDE.includes(kind) ? ' wrap--wide' : ''} lp`}>
        <PageHeader
          crumbs={[{ label: 'Saved', href: '/saved' }, { label: kindLabel.many }]}
          title={kindLabel.many}
          dim={countLine(kind, total)}
          sub={SAVED_SUB[kind]}
          actions={
            items.length > 0 && (
              <CopyButton
                text={itemsToClaudeMarkdown(`Saved ${kindLabel.many.toLowerCase()}${label ? ` labelled ${label}` : ''}`, items, site, related.byId)}
                label="Copy all for Claude"
                icon="claude"
                variant="ghost"
              />
            )
          }
        />

        {kind === 'image' ? (
          list
        ) : (
          // Select mode: tick cards, then delete them with the bin (the Images board has its own)
          <SavedSelection filters={filters} count={items.length} noun={[lower(kindLabel.one), many]}>
            {list}
          </SavedSelection>
        )}
      </div>
    </>
  )
}
