import Link from 'next/link'
import { ArrowRight, Search as SearchIcon } from 'lucide-react'
import { requireSession } from '@/lib/server/auth'
import { listItems } from '@/lib/server/items'
import { getNotebook } from '@/lib/server/notebook'
import { itemToClaudeMarkdown } from '@/lib/shared/claude-md'
import { KIND_LABEL, MINE_KINDS, SAVED_KINDS, type Item, type Kind, type World } from '@/lib/types'
import { EmptyState, PageHeader, Tag } from '@/components/ui'
import { DuskArt } from '@/components/art/DuskArt'
import { ItemCard } from '@/components/items/cards'
import { SkillTile } from '@/components/items/SkillTile'
import { plural } from '@/components/items/format'
import { SearchBox } from '@/components/search/SearchBox'
import { KIND_ICON } from '@/components/shell/nav-icons'
import { siteUrl } from '../../_lib/site'
import { loadRelated, type Related } from '../../_lib/related'
import { sectionEnabled } from '@/lib/shared/owner-client'

export const metadata = { title: 'Search' }

const SUGGEST = ['diagram', 'video', 'animation', 'landing page', 'react', 'superpowers']

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  await requireSession()
  const raw = (await searchParams).q
  const q = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? ''
  const [mineAll, savedAll, site, notebook] = q
    ? await Promise.all([listItems({ world: 'mine', q, limit: 200 }), listItems({ world: 'saved', q, limit: 200 }), siteUrl(), sectionEnabled('notebook') ? getNotebook() : null])
    : [[], [], await siteUrl(), null]
  // Kinds left out of vault.config.json are not listed here either
  const mine = mineAll.filter((i) => sectionEnabled(i.kind))
  const saved = savedAll.filter((i) => sectionEnabled(i.kind))
  const related = await loadRelated(saved)
  const hit = notebook ? notebookHit(notebook.body_md, q) : null
  const found = mine.length + saved.length + (hit ? 1 : 0)

  return (
    <>
      <DuskArt variant="band" />
      <div className="wrap lp">
        <PageHeader className="lp-top" title="Search" dim={!q ? 'the vault.' : found === 0 ? 'nothing found.' : `${plural(found, 'result')}.`} />
        <SearchBox initial={q} />

        {!q && (
          <div className="search-hint">
            <p>Searches names, one-liners, descriptions, your notes, tags and plugin names, across Mine and Saved.</p>
            <div className="lp-tags">
              {SUGGEST.map((s) => (
                <Tag key={s} href={`/search?q=${encodeURIComponent(s)}`} size="md">
                  {s}
                </Tag>
              ))}
            </div>
          </div>
        )}

        {q && found === 0 && (
          <EmptyState className="search-none" icon={<SearchIcon />} title={`Nothing for “${q}”`} action={{ href: '/chat', label: 'Ask in the chat' }}>
            Try fewer words, or ask the chat: it reads every description and can find things by what they do.
          </EmptyState>
        )}

        {mine.length > 0 && <WorldResults world="mine" items={mine} site={site} />}
        {saved.length > 0 && <WorldResults world="saved" items={saved} site={site} related={related} />}
        {hit && (
          <section className="results-world" aria-label="Notebook">
            <h2 className="t-section">
              Notebook <span className="dim">1 match</span>
            </h2>
            <Link href="/saved/notebook" className="nbhit">
              <span className="nbhit__text">{hit}</span>
              <span className="link nbhit__go">
                Open the notebook
                <ArrowRight aria-hidden />
              </span>
            </Link>
          </section>
        )}
      </div>
    </>
  )
}

/** A short line of the notebook around the match, or null when the text does not match. */
function notebookHit(md: string, q: string): string | null {
  const at = md.toLowerCase().indexOf(q.toLowerCase())
  if (at < 0) return null
  const from = Math.max(0, at - 60)
  const slice = md.slice(from, at + q.length + 100).replace(/[#*_`>]+|\[( |x)\]/g, ' ').replace(/\s+/g, ' ').trim()
  return `${from > 0 ? '… ' : ''}${slice}${at + q.length + 100 < md.length ? ' …' : ''}`
}

function WorldResults({ world, items, site, related }: { world: World; items: Item[]; site: string; related?: Related }) {
  const kinds = (world === 'mine' ? MINE_KINDS : SAVED_KINDS).filter((k) => items.some((i) => i.kind === k))
  return (
    <section className="results-world" aria-label={world === 'mine' ? 'Mine' : 'Saved'}>
      <h2 className="t-section">
        {world === 'mine' ? 'Mine' : 'Saved'} <span className="dim tnum">{items.length}</span>
      </h2>
      {kinds.map((kind) => (
        <KindResults key={kind} kind={kind} world={world} items={items.filter((i) => i.kind === kind)} site={site} related={related} />
      ))}
    </section>
  )
}

/** The same grid each kind sits in on its own list page. */
function gridFor(kind: Kind, world: World): string {
  if (world === 'mine' && kind !== 'repo') return 'lp-grid lp-grid--tiles'
  if (kind === 'website' || kind === 'video') return 'lp-grid lp-grid--shots'
  if (kind === 'image') return 'lp-wall'
  if (kind === 'post') return 'lp-posts'
  if (kind === 'reel') return 'lp-grid lp-grid--reels'
  return 'lp-grid lp-grid--cards'
}

function KindResults({ kind, world, items, site, related }: { kind: Kind; world: World; items: Item[]; site: string; related?: Related }) {
  const compact = world === 'mine' && kind !== 'repo'
  const Icon = KIND_ICON[kind]
  return (
    <>
      <h3 className="results-kind">
        <Icon aria-hidden />
        {KIND_LABEL[kind].many}
        <small className="tnum">{items.length}</small>
      </h3>
      <div className={gridFor(kind, world)}>
        {items.map((item, i) =>
          compact ? (
            <SkillTile key={item.id} id={item.id} title={item.title} tagline={item.tagline} kind={item.kind} claude={itemToClaudeMarkdown(item, site)} />
          ) : (
            <ItemCard key={item.id} item={item} site={site} index={i} members={related?.members[item.id]} media={related?.media[item.id]} />
          ),
        )}
      </div>
    </>
  )
}
