import Link from 'next/link'
import { ArrowRight, HardDrive } from 'lucide-react'
import { requireSession } from '@/lib/server/auth'
import { helperStatus } from '@/lib/server/chat'
import { getCounts, listGroups, listItems } from '@/lib/server/items'
import { KIND_SLUG, MINE_KINDS, type Item, type Kind } from '@/lib/types'
import { Dot, EmptyState, PageHeader, Tag } from '@/components/ui'
import { DuskArt } from '@/components/art/DuskArt'
import { KindTile, RepoCard } from '@/components/items/cards'
import { timeAgo } from '@/components/items/format'
import { siteUrl } from '../../_lib/site'
import { OWNER, enabledKinds, sectionEnabled } from '@/lib/shared/owner-client'

export const metadata = { title: 'Mine' }

export default async function MinePage() {
  await requireSession()
  const [counts, skills, repos, mcps, groups, helper, site] = await Promise.all([
    getCounts(),
    listItems({ world: 'mine', kind: 'skill', limit: 5 }),
    listItems({ world: 'mine', kind: 'repo', limit: 5 }),
    listItems({ world: 'mine', kind: 'mcp', limit: 5 }),
    listGroups('skill'),
    helperStatus(),
    siteUrl(),
  ])
  const byKind: Partial<Record<Kind, Item[]>> = { skill: skills, repo: repos, mcp: mcps }
  const latest = sectionEnabled('repo') ? repos.slice(0, 4) : []
  const kinds = enabledKinds(MINE_KINDS)
  const empty = kinds.every((kind) => counts.mine[kind as 'skill' | 'repo' | 'mcp'] === 0)
  return (
    <>
      <DuskArt variant="band" />
      <div className="wrap lp">
        <PageHeader className="lp-top" title="Mine" dim="on this computer." sub="What is on this computer right now. The helper keeps it up to date every ten minutes." />

        {(kinds.length === 0 || (!OWNER.importMine && empty)) && (
          <EmptyState icon={<HardDrive />} title="Nothing imported from this computer">
            {kinds.length === 0
              ? 'Skills, repos and MCP servers are all turned off in vault.config.json, so Mine has nothing to list.'
              : 'Importing is turned off (importMine in vault.config.json). Turn it on and the helper lists the skills, repos and MCP servers installed here.'}
          </EmptyState>
        )}

        <div className="kinds kinds--mine">
          {kinds.map((kind) => (
            <KindTile key={kind} href={`/mine/${KIND_SLUG[kind]}`} kind={kind} count={counts.mine[kind as 'skill' | 'repo' | 'mcp']} items={byKind[kind]} rows />
          ))}
        </div>

        <p className="helper">
          <span className="helper__state">
            <Dot tone={helper.online ? 'ok' : 'idle'} size={7} />
            {helper.online ? 'Helper online' : 'Helper offline'}
          </span>
          <span className="helper__note">
            {helper.online ? 'Checks this computer every 10 minutes' : helper.last_seen_at ? `Last heard from ${timeAgo(helper.last_seen_at)}` : 'It has not checked in yet'}
          </span>
        </p>

        {groups.length > 0 && sectionEnabled('skill') && (
          <section className="lp-sub" aria-labelledby="skills-by-source">
            <div className="lp-sub__head">
              <h2 className="t-sub" id="skills-by-source">
                Skills by source
              </h2>
              <Link href="/mine/skills" className="link">
                All skills <ArrowRight aria-hidden />
              </Link>
            </div>
            <div className="lp-tags">
              {groups.map((g) => (
                <Tag key={g.group} href={`/mine/skills#${encodeURIComponent(g.group)}`} count={g.count} size="md">
                  {g.group}
                </Tag>
              ))}
            </div>
          </section>
        )}

        {latest.length > 0 && (
          <section className="lp-sub" aria-labelledby="latest-repos">
            <div className="lp-sub__head">
              <h2 className="t-sub" id="latest-repos">
                Latest repos
              </h2>
              <Link href="/mine/repos" className="link">
                All repos <ArrowRight aria-hidden />
              </Link>
            </div>
            <div className="lp-grid lp-grid--cards">
              {latest.map((item) => (
                <RepoCard key={item.id} item={item} site={site} />
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  )
}
