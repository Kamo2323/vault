import { notFound } from 'next/navigation'
import { requireSession } from '@/lib/server/auth'
import { listGroups, listItems } from '@/lib/server/items'
import { itemToClaudeMarkdown, itemsToClaudeMarkdown } from '@/lib/shared/claude-md'
import { KIND_LABEL } from '@/lib/types'
import { EmptyState, PageHeader } from '@/components/ui'
import { DuskArt } from '@/components/art/DuskArt'
import { RepoCard } from '@/components/items/cards'
import { CopyButton } from '@/components/items/CopyButton'
import { GroupedSkillList, type LiteItem } from '@/components/items/GroupedSkillList'
import { KIND_ICON } from '@/components/shell/nav-icons'
import { plural } from '@/components/items/format'
import { siteUrl } from '../../../_lib/site'
import { kindFromSlug } from '../../../_lib/kinds'

/** "Skills" to "skills", but "MCP servers" stays as it is. */
const lower = (s: string) => s.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())

export async function generateMetadata({ params }: { params: Promise<{ kind: string }> }) {
  const kind = kindFromSlug((await params).kind)
  return { title: kind ? `My ${lower(KIND_LABEL[kind].many)}` : 'Mine' }
}

export default async function MineKindPage({ params }: { params: Promise<{ kind: string }> }) {
  await requireSession()
  const kind = kindFromSlug((await params).kind)
  if (!kind || (kind !== 'skill' && kind !== 'repo' && kind !== 'mcp')) notFound()
  const [items, site, groups] = await Promise.all([
    listItems({ world: 'mine', kind, limit: 1000 }),
    siteUrl(),
    kind === 'repo' ? Promise.resolve([]) : listGroups(kind),
  ])
  const label = KIND_LABEL[kind]
  const many = lower(label.many)
  const Icon = KIND_ICON[kind]
  const n = items.length.toLocaleString('en-GB')

  // The count is in the title; the line under it says where they come from
  const dim = items.length === 0 ? 'none yet' : kind === 'skill' ? `${n} installed` : kind === 'repo' ? `${n} of yours` : `${n} plugged in`
  const sub =
    kind === 'skill'
      ? `On this computer from ${plural(groups.length, 'source')}: your own first, then each plugin.`
      : kind === 'repo'
        ? 'On this computer and on GitHub, most recently worked on first.'
        : 'What Claude Code can use, grouped by where each one comes from.'

  const lite: LiteItem[] = items.map((i) => ({
    id: i.id,
    title: i.title,
    tagline: i.tagline,
    group: i.meta.group ?? 'Other',
    tags: i.tags,
    claude: itemToClaudeMarkdown(i, site),
  }))

  return (
    <>
      <DuskArt variant="band" />
      <div className="wrap lp">
        <PageHeader
          crumbs={[{ label: 'Mine', href: '/mine' }, { label: label.many }]}
          title={label.many}
          dim={dim}
          sub={sub}
          actions={
            items.length > 0 && (
              <CopyButton text={itemsToClaudeMarkdown(`My ${label.many.toLowerCase()}`, items, site)} label="Copy all for Claude" icon="claude" variant="ghost" />
            )
          }
        />

        {items.length === 0 ? (
          <EmptyState
            icon={<Icon />}
            title={`No ${many} found yet`}
            action={<CopyButton text="node scripts/vault.mjs start" label="Copy the start command" variant="ghost" />}
          >
            The helper on your computer fills this in within 10 minutes of starting. If it is not running, start it with{' '}
            <code className="mono">node scripts/vault.mjs start</code> in the vault folder.
          </EmptyState>
        ) : kind === 'repo' ? (
          <div className="lp-grid lp-grid--cards">
            {items.map((item) => (
              <RepoCard key={item.id} item={item} site={site} />
            ))}
          </div>
        ) : (
          <GroupedSkillList items={lite} groups={groups} kind={kind} noun={label} />
        )}
      </div>
    </>
  )
}
