import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { CSSProperties, ReactNode } from 'react'
import { ArrowRight, Clock, HardDrive, Lock, Star } from 'lucide-react'
import { requireSession } from '@/lib/server/auth'
import { getItem, getItemsByIds, listLabels, relatedItems } from '@/lib/server/items'
import { itemToClaudeMarkdown } from '@/lib/shared/claude-md'
import { KIND_LABEL, KIND_SLUG, LABEL_WEB_DESIGN, type Item } from '@/lib/types'
import { Button, Crumbs, EmptyState, Tag, type Crumb } from '@/components/ui'
import { Cover } from '@/components/items/Cover'
import { CopyButton } from '@/components/items/CopyButton'
import { ItemCard, videoRatio } from '@/components/items/cards'
import { Avatar } from '@/components/items/Avatar'
import { Credit } from '@/components/items/bits'
import { RemoveFromGroup, UndoGroup } from '@/components/items/GroupControls'
import { LabelEditor } from '@/components/items/LabelEditor'
import { Markdown } from '@/components/items/Markdown'
import { PhoneShot } from '@/components/items/PhoneShot'
import { VideoPlayer } from '@/components/items/VideoPlayer'
import { hexColors, installPromptForCopy, installSourceHost, safeHttpUrl, safeImageSrc } from '@/components/items/safe'
import { DeleteItem, NoteEditor, Swatch } from '@/components/items/ItemControls'
import { clock, hostOf, shortDate, sourceLabel, splitLinks, timeAgo } from '@/components/items/format'
import { siteUrl } from '../../../_lib/site'
import { loadRelated, type Related } from '../../../_lib/related'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  // Signed in first: nothing is read for a visitor
  await requireSession()
  const item = await getItem((await params).id)
  return { title: item?.title ?? 'Not found' }
}

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession()
  const item = await getItem((await params).id)
  if (!item) notFound()
  // A saved item that was installed lives on as its Mine twin
  if (item.graduated_to) {
    const twin = await getItem(item.graduated_to)
    if (twin) return <Graduated from={item} to={twin} />
  }
  const m = item.meta
  const isPost = item.kind === 'post'
  const isGroup = Array.isArray(m.member_ids)
  const [relatedAll, site, found, fromReel, members, partOf, fromPost, usedLabels] = await Promise.all([
    isPost ? Promise.resolve([]) : relatedItems(item, 8),
    siteUrl(),
    getItemsByIds(item.meta.found_item_ids ?? []),
    item.meta.from_reel_id ? getItem(item.meta.from_reel_id) : Promise.resolve(null),
    isGroup ? getItemsByIds(m.member_ids ?? []) : Promise.resolve([] as Item[]),
    m.group_id ? getItem(m.group_id) : Promise.resolve(null),
    m.from_post_id ? getItem(m.from_post_id) : Promise.resolve(null),
    item.world === 'saved' ? listLabels('saved', item.kind) : Promise.resolve([]),
  ])
  // Images inside a group show through their group, not as "more images"
  const related = relatedAll.filter((r) => !r.meta.group_id).slice(0, 6)
  const relatedExtra = await loadRelated(related)
  const labelSuggestions = [...usedLabels.map((l) => l.label), ...(item.kind === 'website' ? [LABEL_WEB_DESIGN] : [])]
  return (
    <ItemView
      item={item}
      site={site}
      found={found}
      fromReel={fromReel}
      members={members}
      partOf={partOf}
      fromPost={fromPost}
      labelSuggestions={labelSuggestions}
      related={related}
      relatedExtra={relatedExtra}
    />
  )
}

interface ViewProps {
  item: Item
  site: string
  /** What was filed from a reel or an X post. */
  found: Item[]
  fromReel: Item | null
  /** An image set's images, in order. */
  members: Item[]
  partOf: Item | null
  fromPost: Item | null
  labelSuggestions: string[]
  related: Item[]
  relatedExtra: Pick<Related, 'members' | 'media'>
}

/**
 * The page itself. Top to bottom: the media, the breadcrumb and title, the one-line summary,
 * the source and dates, the actions, then the write-up as a reading column with the facts
 * (palette, fonts, labels, note, details) beside it at 1100px and up.
 */
function ItemView({ item, site, found, fromReel, members, partOf, fromPost, labelSuggestions, related, relatedExtra }: ViewProps) {
  const m = item.meta
  const isPost = item.kind === 'post'
  const isGroup = Array.isArray(m.member_ids)
  const isVideo = item.kind === 'video' && Boolean(m.video)
  const saved = item.world === 'saved'
  const world = saved ? 'Saved' : 'Mine'
  const kindHref = `/${item.world}/${KIND_SLUG[item.kind]}`
  const install = saved ? m.install_prompt : undefined
  const installText = install ? installPromptForCopy(install, item) : undefined
  const sourceHref = safeHttpUrl(item.source_url)
  const githubHref = safeHttpUrl(m.github?.url)
  const phoneSrc = safeImageSrc(m.screenshot_mobile_url)
  const palette = hexColors(m.palette)
  const visual = item.kind === 'website' || item.kind === 'image'
  const reelPoster = item.kind === 'reel' && Boolean(item.cover_url)
  const source = sourceLabel(item)
  const ratio = naturalRatio(item)
  // The page has its own title: drop a README's leading "# Title" line
  const body = dropTitleLine(item.body_md.trim(), item.title)
  const head = body.slice(0, 500)
  const showLead = Boolean(item.description) && !head.includes(item.description.slice(0, 50)) && !head.includes(item.tagline)
  const notes = visual ? m.layout_notes : undefined
  const said = item.kind === 'reel' ? m.transcript_summary : undefined
  const reelFound = item.kind === 'reel' && found.length > 0
  // The summary line already sits under the title: the same sentence is not printed again
  // straight below it, as long as the column has something else to say
  const echo = item.description.trim() === item.tagline.trim() && Boolean(body || notes || said || reelFound || installText || isPost)

  const crumbs: Crumb[] = [
    { label: world, href: `/${item.world}` },
    { label: KIND_LABEL[item.kind].many, href: kindHref },
    ...(m.group ? [{ label: m.group, href: `${kindHref}#${encodeURIComponent(m.group)}` }] : []),
    { label: item.title },
  ]

  const cover = <Cover src={item.cover_url} alt={item.cover_alt} title={item.title} kind={item.kind} seed={item.id} variant={item.cover_url ? 'banner' : 'tile'} eager />
  let lead: ReactNode
  if (isVideo && m.video) {
    lead = (
      <div className="ip-lead" data-fit="ratio" style={ratioVar(videoRatio(item))}>
        <VideoPlayer video={m.video} poster={item.cover_url} title={item.title} seed={item.id} fallbackUrl={item.source_url} ratio={videoRatio(item)} />
      </div>
    )
  } else if (isPost) {
    // An X post leads with what was filed from it: its video, its photos
    lead = <PostMedia item={item} found={found} />
  } else if (isGroup) {
    // A set has no one picture: its images are listed under the header
    lead = null
  } else if (item.kind === 'website' && item.cover_url) {
    lead = phoneSrc ? (
      <div className="ip-shots">
        <figure className="ip-lead" data-fit="fill" style={ratio ? ratioVar(Math.max(ratio, 1.25)) : undefined}>
          {cover}
        </figure>
        <PhoneShot src={phoneSrc} title={item.title} />
      </div>
    ) : (
      <figure className="ip-lead" data-fit="shot" style={ratio ? ratioVar(Math.max(ratio, 1.25)) : undefined}>
        {cover}
      </figure>
    )
  } else if (reelPoster) {
    // A reel is a 9:16 frame: shown whole, like a poster, with the header beside it
    lead = (
      <figure className="ip-lead" data-fit="poster">
        {cover}
      </figure>
    )
  } else if (item.cover_url && item.kind === 'image') {
    lead = (
      <figure className="ip-lead" data-fit={ratio ? 'ratio' : 'auto'} style={ratio ? ratioVar(ratio) : undefined}>
        {cover}
      </figure>
    )
  } else {
    // Skills, repos and MCP servers: the GitHub card when there is one, else the generated cover
    lead = (
      <figure className="ip-lead" data-fit="card" data-generated={item.cover_url ? undefined : ''}>
        <Cover src={item.cover_url} alt={item.cover_alt} title={item.title} kind={item.kind} seed={item.id} variant={item.cover_url ? 'banner' : 'tile'} eager />
      </figure>
    )
  }

  return (
    <div className="wrap ip" data-kind={item.kind} data-world={item.world}>
      <div className="ip-top" data-beside={reelPoster ? '' : undefined}>
        {lead}
        <header className="ip-head">
          <Crumbs className="ip-crumbs" items={crumbs} />
          <h1 className="t-page ip-title">{item.title}</h1>
          {item.tagline && <p className="ip-line">{item.tagline}</p>}
          <Credit item={item} className="ip-credit" />
          <div className="ip-meta">
            {source && <Tag>{source}</Tag>}
            {m.creator && <Tag>{m.creator}</Tag>}
            {m.stack?.map((s) => <Tag key={s}>{s}</Tag>)}
            {m.github?.private && <Tag icon={<Lock aria-hidden />}>Private</Tag>}
            {m.github?.stars != null && <Tag icon={<Star aria-hidden />}>{m.github.stars.toLocaleString('en-GB')}</Tag>}
            {item.labels.map((l) => (
              <Tag key={l} href={`${kindHref}?label=${encodeURIComponent(l)}`}>
                {l}
              </Tag>
            ))}
            {saved && <span className="ip-meta__when">Saved {shortDate(item.created_at)}</span>}
            {m.last_commit_at && (
              <span className="ip-meta__when">
                <Clock aria-hidden />
                Updated {timeAgo(m.last_commit_at)}
              </span>
            )}
          </div>
          <div className="ip-actions">
            {installText && <CopyButton text={installText} label="Copy install prompt" size="md" />}
            <CopyButton
              text={itemToClaudeMarkdown(item, site, members)}
              label={isGroup ? 'Copy set for Claude' : 'Copy for Claude'}
              icon="claude"
              size="md"
              variant={installText ? 'ghost' : 'fill'}
            />
            {sourceHref && (
              <Button variant="ghost" href={sourceHref}>
                Open {item.source_platform === 'web' || !source ? hostOf(sourceHref) || 'link' : `on ${source}`}
              </Button>
            )}
            {githubHref && githubHref !== sourceHref && (
              <Button variant="ghost" href={githubHref}>
                GitHub
              </Button>
            )}
            {saved && isGroup && <UndoGroup groupId={item.id} />}
            {saved && !isGroup && <DeleteItem id={item.id} back={kindHref} />}
          </div>
        </header>
      </div>

      {isGroup && (
        <section className="ip-set" aria-labelledby="set-label">
          <h2 id="set-label" className="ip-sub">
            Images in this set <span className="dim tnum">{members.length}</span>
          </h2>
          <div className="ip-set__wall">
            {members.map((img) => {
              const r = naturalRatio(img)
              return (
                <figure key={img.id} className="ip-set__item">
                  <Link href={`/item/${img.id}`} className="ip-set__link" data-sized={r ? '' : undefined} style={r ? { aspectRatio: String(r) } : undefined}>
                    <Cover src={img.cover_url} alt={img.cover_alt} title={img.title} kind="image" seed={img.id} variant="banner" eager />
                  </Link>
                  <figcaption className="ip-set__cap">
                    <span>{img.title}</span>
                    <RemoveFromGroup groupId={item.id} imageId={img.id} title={img.title} />
                  </figcaption>
                </figure>
              )
            })}
          </div>
        </section>
      )}

      <div className="ip-cols">
        <article className="ip-body">
          {installText && (
            <section className="ip-install" aria-labelledby="install-label">
              <h2 id="install-label" className="ip-sub">
                Install prompt
              </h2>
              <p className="ip-install__hint">Written from {installSourceHost(item)}. Read it before pasting.</p>
              <pre className="ip-install__text" tabIndex={0}>
                <code>{installText}</code>
              </pre>
            </section>
          )}
          {isPost && <PostText item={item} />}
          {showLead && !echo && <p className="ip-lede">{item.description}</p>}
          {isPost ? null : body ? <Markdown>{body}</Markdown> : !showLead && <p className="ip-lede">{item.description || item.tagline}</p>}
          {notes && (
            <section className="ip-section">
              <h2 className="ip-sub">Why it looks good</h2>
              <p className="ip-text">{notes}</p>
            </section>
          )}
          {said && (
            <section className="ip-section">
              <h2 className="ip-sub">What it says</h2>
              <p className="ip-text">{said}</p>
            </section>
          )}
          {reelFound && (
            <section className="ip-section">
              <h2 className="ip-sub">Found in this reel</h2>
              <div className="ip-grid" data-cols="2">
                {found.map((f, i) => (
                  <ItemCard key={f.id} item={f} site={site} index={i} />
                ))}
              </div>
            </section>
          )}
        </article>

        <aside className="ip-side">
          {visual && palette.length ? (
            <section className="ip-sec">
              <h2 className="ip-sec__title">Palette</h2>
              <div className="ip-swatches">
                {palette.map((c, i) => (
                  <Swatch key={`${c}-${i}`} color={c} />
                ))}
              </div>
            </section>
          ) : null}
          {visual && m.fonts?.length ? (
            <section className="ip-sec">
              <h2 className="ip-sec__title">Fonts</h2>
              <ul className="ip-fonts">
                {m.fonts.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </section>
          ) : null}
          {saved && <LabelEditor id={item.id} initial={item.labels} suggestions={labelSuggestions} />}
          <NoteEditor id={item.id} initial={item.note} />
          <Facts item={item} fromReel={fromReel} partOf={partOf} fromPost={fromPost} />
        </aside>
      </div>

      {related.length > 0 && (
        <section className="ip-more">
          <h2 className="ip-more__title">
            More <span className="dim">{item.kind === 'reel' ? 'reels' : `${item.world === 'mine' ? 'of your' : 'saved'} ${KIND_LABEL[item.kind].many.toLowerCase()}`}</span>
          </h2>
          <div className="ip-grid" data-cols={relatedCols(item)} data-wall={item.kind === 'image' ? '' : undefined}>
            {related.map((r, i) => (
              <ItemCard key={r.id} item={r} site={site} index={i} members={relatedExtra.members[r.id]} media={relatedExtra.media[r.id]} />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

/** Width over height, when the item knows its picture's natural size. */
function naturalRatio(item: Item): number | null {
  const { width, height } = item.meta
  return width && height && width > 0 && height > 0 ? width / height : null
}

/** Hands a frame its aspect ratio, so it holds its place before the picture loads. */
function ratioVar(ratio: number): CSSProperties {
  return { ['--ar' as string]: String(Math.round(ratio * 1000) / 1000) }
}

/** How many cards sit side by side under "More ...", following each kind's own list page. */
function relatedCols(item: Item): '2' | '3' {
  if (item.kind === 'website' || item.kind === 'image' || item.kind === 'video') return '3'
  if (item.world === 'mine' && item.kind !== 'repo') return '3'
  return '2'
}

function dropTitleLine(md: string, title: string) {
  const [first, ...rest] = md.split('\n')
  if (first && /^#\s+/.test(first) && first.replace(/^#\s+/, '').trim().toLowerCase() === title.trim().toLowerCase()) {
    return rest.join('\n').trimStart()
  }
  return md
}

/** What was filed from an X post, leading its page: the video, then the photos. */
function PostMedia({ item, found }: { item: Item; found: Item[] }) {
  const group = found.find((f) => f.kind === 'image' && f.meta.member_ids)
  const photos = found.filter((f) => f.kind === 'image' && !f.meta.member_ids)
  const video = found.find((f) => f.kind === 'video' && f.meta.video)
  if (!video?.meta.video && photos.length === 0 && !group) {
    // Nothing was filed from it: the post's own picture, when it came with one
    if (!item.cover_url) return null
    const r = naturalRatio(item)
    return (
      <figure className="ip-lead" data-fit={r ? 'ratio' : 'auto'} style={r ? ratioVar(r) : undefined}>
        <Cover src={item.cover_url} alt={item.cover_alt} title={item.title} kind="post" seed={item.id} variant="banner" eager />
      </figure>
    )
  }
  // Four or more go two to a row; fewer share one row
  const perRow = photos.length >= 4 ? 2 : photos.length
  const rows: Item[][] = []
  for (let i = 0; i < photos.length; i += perRow) rows.push(photos.slice(i, i + perRow))
  const one = photos.length === 1 ? photos[0] : null
  const oneRatio = one ? naturalRatio(one) : null
  return (
    <div className="ip-pmedia">
      {video?.meta.video && (
        <div className="ip-pmedia__block">
          <div className="ip-lead" data-fit="ratio" style={ratioVar(videoRatio(video))}>
            <VideoPlayer video={video.meta.video} poster={video.cover_url} title={video.title} seed={video.id} fallbackUrl={item.source_url} ratio={videoRatio(video)} />
          </div>
          <Link href={`/item/${video.id}`} className="link">
            Open the video
            <ArrowRight aria-hidden />
          </Link>
        </div>
      )}
      {one ? (
        <Link href={`/item/${one.id}`} className="ip-lead" data-fit={oneRatio ? 'ratio' : 'auto'} style={oneRatio ? ratioVar(oneRatio) : undefined}>
          <Cover src={one.cover_url} alt={one.cover_alt} title={one.title} kind="image" seed={one.id} variant="banner" eager />
        </Link>
      ) : (
        rows.length > 0 && (
          <div className="ip-photos">
            {rows.map((row, r) => {
              const ratios = row.map((p) => naturalRatio(p) ?? 1.25)
              // A last photo on its own keeps the width it would have had beside another
              const spare = row.length < perRow ? ratios[0] : 0
              const sum = ratios.reduce((a, b) => a + b, 0) + spare
              return (
                <div key={r} className="ip-photos__row" style={{ ['--sum' as string]: String(Math.round(sum * 1000) / 1000), ['--gaps' as string]: String(row.length - 1 + (spare ? 1 : 0)) }}>
                  {row.map((p, i) => (
                    <Link key={p.id} href={`/item/${p.id}`} className="ip-photos__cell" style={{ flexGrow: ratios[i], aspectRatio: String(ratios[i]) }}>
                      <Cover src={p.cover_url} alt={p.cover_alt} title={p.title} kind="image" seed={p.id} variant="banner" eager />
                    </Link>
                  ))}
                  {spare ? <span className="ip-photos__spare" style={{ flexGrow: spare }} aria-hidden /> : null}
                </div>
              )
            })}
          </div>
        )
      )}
      {group && (
        <p className="ip-pmedia__set">
          These images are saved as a set.{' '}
          <Link href={`/item/${group.id}`}>Open the set</Link>
        </p>
      )}
    </div>
  )
}

/** An X post's words in full (or its article). */
function PostText({ item }: { item: Item }) {
  const x = item.meta.x
  const text = x?.article ? x.article.text : (x?.text ?? item.body_md)
  return (
    <section className="ip-post" aria-label="The post">
      <header className="ip-post__head">
        <Avatar src={x?.avatar_url} name={x?.author_name ?? item.title} size={44} />
        <span className="ip-post__who">
          <b>{x?.author_name ?? 'X post'}</b>
          {x?.handle && <span>@{x.handle}</span>}
        </span>
        {(x?.posted_at ?? item.created_at) && <span className="ip-post__when">{shortDate(x?.posted_at ?? item.created_at)}</span>}
      </header>
      {x?.article && <h2 className="ip-post__article">{x.article.title}</h2>}
      <p className="ip-post__text">
        {splitLinks(text).map((part, i) =>
          part.href && safeHttpUrl(part.href) ? (
            <a key={i} href={safeHttpUrl(part.href)!} target="_blank" rel="noreferrer">
              {part.text.replace(/^https?:\/\/(www\.)?/, '')}
            </a>
          ) : (
            part.text
          ),
        )}
      </p>
      {x?.article && !x.article.complete && <p className="ip-post__warn">The full article text was not available. This is the preview.</p>}
    </section>
  )
}

function Facts({ item, fromReel, partOf, fromPost }: { item: Item; fromReel: Item | null; partOf: Item | null; fromPost: Item | null }) {
  const m = item.meta
  const rows: [string, ReactNode][] = []
  if (item.source_url) {
    const href = safeHttpUrl(item.source_url)
    const text = item.source_url.replace(/^https?:\/\/(www\.)?/, '')
    rows.push([
      'Source',
      href ? (
        <a key="s" href={href} target="_blank" rel="noreferrer">
          {text}
        </a>
      ) : (
        <span key="s" className="ip-path">
          {text}
        </span>
      ),
    ])
  }
  if (m.local_path) rows.push(['On this computer', <span key="p" className="ip-path">{m.local_path}</span>])
  if (m.github?.url) {
    const href = safeHttpUrl(m.github.url)
    rows.push([
      'GitHub',
      href ? (
        <a key="g" href={href} target="_blank" rel="noreferrer">
          {m.github.full_name}
        </a>
      ) : (
        m.github.full_name
      ),
    ])
  }
  if (m.run_command) rows.push(['Run it with', <code key="r" className="ip-path">{m.run_command}</code>])
  if (m.github?.language && !m.stack?.length) rows.push(['Language', m.github.language])
  if (fromReel) rows.push(['Found in', <Link key="f" href={`/item/${fromReel.id}`}>{fromReel.title}</Link>])
  if (partOf) rows.push(['Part of', <Link key="po" href={`/item/${partOf.id}`}>{partOf.title}</Link>])
  if (fromPost) rows.push(['From the post', <Link key="fp" href={`/item/${fromPost.id}`}>{fromPost.title}</Link>])
  if (item.meta.member_ids) rows.push(['Images', String(item.meta.member_ids.length)])
  if (item.kind === 'video' && m.video?.duration_s) rows.push(['Length', clock(m.video.duration_s)])
  if (item.kind === 'video' && m.video?.site) rows.push(['Plays from', m.video.site])
  if (m.saved_from)
    rows.push([
      'Saved before you installed it',
      <span key="sf">
        {shortDate(m.saved_from.at)}
        {safeHttpUrl(m.saved_from.url) ? (
          <>
            {' '}
            from{' '}
            <a href={safeHttpUrl(m.saved_from.url) ?? undefined} target="_blank" rel="noreferrer">
              {hostOf(m.saved_from.url) || 'a link'}
            </a>
          </>
        ) : null}
        {m.saved_from.note ? `: “${m.saved_from.note}”` : ''}
      </span>,
    ])
  if (item.tags.length)
    rows.push([
      'Tags',
      <span key="t" className="ip-tags">
        {item.tags.map((t) => (
          <Tag key={t}>{t}</Tag>
        ))}
      </span>,
    ])
  rows.push([item.world === 'mine' ? 'Last seen' : 'Added', item.world === 'mine' ? timeAgo(item.updated_at) : shortDate(item.created_at)])
  return (
    <section className="ip-sec">
      <h2 className="ip-sec__title">Details</h2>
      <dl className="ip-facts">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function Graduated({ from, to }: { from: Item; to: Item }) {
  return (
    <div className="wrap ip">
      <EmptyState icon={<HardDrive />} title={`${from.title} is installed now`} action={{ href: `/item/${to.id}`, label: 'Open it in Mine' }}>
        You saved it {shortDate(from.created_at)} and it has since turned up on your computer, so it lives in Mine.
      </EmptyState>
    </div>
  )
}
