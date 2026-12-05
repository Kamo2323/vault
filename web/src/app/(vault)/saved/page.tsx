import { Bookmark } from 'lucide-react'
import { requireSession } from '@/lib/server/auth'
import { getCounts, listItems, listLabels } from '@/lib/server/items'
import { getNotebook } from '@/lib/server/notebook'
import { KIND_SLUG, type Item, type Kind } from '@/lib/types'
import { EmptyState, PageHeader } from '@/components/ui'
import { DuskArt } from '@/components/art/DuskArt'
import { Feature, KindTile, NotebookTile, SavedCard } from '@/components/items/cards'
import { siteUrl } from '../../_lib/site'
import { enabledKinds, sectionEnabled } from '@/lib/shared/owner-client'

export const metadata = { title: 'Saved' }

// The tiles lead with what he browses most: Images and Websites are the large ones
const TILES: Kind[] = ['image', 'website', 'skill', 'repo', 'mcp', 'video', 'reel', 'post']

export default async function SavedPage() {
  await requireSession()
  const newestOf = (kind: Kind, limit: number) => listItems({ world: 'saved', kind, limit })
  const [counts, skills, repos, mcps, websites, images, videos, reels, posts, imageLabels, newestAll, site, notebook] = await Promise.all([
    getCounts(),
    // The newest installable things, whatever else was saved more recently
    newestOf('skill', 6),
    newestOf('repo', 6),
    newestOf('mcp', 6),
    newestOf('website', 3),
    newestOf('image', 8),
    newestOf('video', 1),
    newestOf('reel', 1),
    newestOf('post', 1),
    listLabels('saved', 'image'),
    listItems({ world: 'saved', limit: 30 }),
    siteUrl(),
    getNotebook(),
  ])
  // Kinds left out of vault.config.json stay off this page
  const newest = newestAll.filter((i) => sectionEnabled(i.kind)).slice(0, 10)
  const byKind: Record<Kind, Item[]> = { skill: skills, repo: repos, mcp: mcps, website: websites, image: images, video: videos, reel: reels, post: posts }
  const installables: Item[] = [...skills, ...repos, ...mcps].filter((i) => sectionEnabled(i.kind)).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 6)
  return (
    <>
      <DuskArt variant="band" />
      <div className="wrap lp">
        <PageHeader
          className="lp-top"
          title="Saved"
          dim="for later."
          sub="Everything you came across and kept, not installed yet. Once you install something it moves to Mine on its own."
        />

        <div className="kinds kinds--saved">
          {enabledKinds(TILES).map((kind) => (
            <KindTile
              key={kind}
              href={`/saved/${KIND_SLUG[kind]}`}
              kind={kind}
              count={counts.saved[kind]}
              items={byKind[kind]}
              labels={kind === 'image' ? imageLabels : undefined}
              line={kind === 'image' ? 'Reference images, palettes and textures.' : undefined}
            />
          ))}
          {sectionEnabled('notebook') && <NotebookTile body={notebook.body_md} />}
        </div>

        <section className="lp-sec" aria-labelledby="ready-to-install">
          <div className="lp-sec__head">
            <h2 className="t-section" id="ready-to-install">
              Ready <span className="dim">to install.</span>
            </h2>
            <p className="lp-sec__sub">Saved skills, repos and MCP servers, each with a prompt to paste into Claude Code.</p>
          </div>
          {installables.length > 0 ? (
            <div className="lp-grid lp-grid--cards">
              {installables.map((item) => (
                <SavedCard key={item.id} item={item} site={site} />
              ))}
            </div>
          ) : (
            <EmptyState icon={<Bookmark />} title="Nothing waiting" action={{ href: '/chat', label: 'Open the chat' }}>
              Skills, repos and MCP servers you save show up here with a prompt to install them.
            </EmptyState>
          )}
        </section>

        {newest.length > 0 && (
          <section className="lp-sec" aria-labelledby="newest-saves">
            <div className="lp-sec__head">
              <h2 className="t-section" id="newest-saves">
                Newest <span className="dim">saves.</span>
              </h2>
              <p className="lp-sec__sub">The last things filed, of any kind.</p>
            </div>
            <div className="lp-grid lp-grid--strip">
              {newest.map((item, i) => (
                <Feature key={item.id} item={item} index={i} />
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  )
}
