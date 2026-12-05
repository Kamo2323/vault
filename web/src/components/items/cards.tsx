import Link from 'next/link'
import { ArrowRight, ArrowUpRight, ChevronRight, Layers, Lock, PenLine, Play } from 'lucide-react'
import type { Item, Kind } from '@/lib/types'
import { KIND_LABEL } from '@/lib/types'
import { itemToClaudeMarkdown } from '@/lib/shared/claude-md'
import { KIND_ICON, NOTEBOOK_ICON } from '@/components/shell/nav-icons'
import { Button, KindHead, Palette, Tag } from '@/components/ui'
import { Cover } from './Cover'
import { CopyButton } from './CopyButton'
import { Avatar } from './Avatar'
import { Credit, SourceChip } from './bits'
import { VideoPlayer } from './VideoPlayer'
import { coverRatio, hostOf, notebookPreview, shortDate, sourceLabel, splitLinks, timeAgo } from './format'
import { installPromptForCopy, safeHttpUrl } from './safe'
import { SkillTile } from './SkillTile'
import { TIME_ZONE } from '@/lib/shared/owner-client'

const href = (item: Pick<Item, 'id'>) => `/item/${item.id}`

// One time zone for "Today" on the server and in the browser, so the two never disagree
const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })

/** "Today", "Yesterday", or "13 Nov 2026". */
export function savedDay(iso: string | null | undefined): string {
  const t = iso ? Date.parse(iso) : NaN
  if (Number.isNaN(t)) return ''
  const now = Date.now()
  const day = DAY.format(t)
  if (day === DAY.format(now)) return 'Today'
  if (day === DAY.format(now - 86_400_000)) return 'Yesterday'
  return shortDate(iso)
}

const dot = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(' · ')

/** His own note on a card. */
function Note({ text }: { text: string }) {
  if (!text) return null
  return (
    <p className="card-note">
      <PenLine aria-hidden />
      <span>{text}</span>
    </p>
  )
}

/** The small "Copy for Claude" square. `float` puts it in a card's corner, shown on hover and focus. */
function ClaudeCopy({ item, site, className, members, float = true }: { item: Item; site: string; className?: string; members?: Item[]; float?: boolean }) {
  const cls = [float ? 'card-copy' : 'lift', className].filter(Boolean).join(' ')
  return <CopyButton text={itemToClaudeMarkdown(item, site, members)} label="Copy for Claude" icon="claude" iconOnly className={cls} />
}

/** His labels on a card. */
function Labels({ labels }: { labels: string[] }) {
  if (!labels.length) return null
  return (
    <span className="labels">
      {labels.slice(0, 3).map((l) => (
        <Tag key={l}>{l}</Tag>
      ))}
    </span>
  )
}

/** Saved skills, repos and MCP servers: cover, headline, line, source, saved date, note, Copy install prompt. */
export function SavedCard({ item, site }: { item: Item; site: string; index?: number }) {
  const install = item.meta.install_prompt
  return (
    <article className="card">
      <div className="card__in">
        <Cover className="card__cover" src={item.cover_url} alt={item.cover_alt} title={item.title} kind={item.kind} seed={item.id} />
        <div className="card__body">
          <h3 className="card__title">
            <Link href={href(item)} className="stretch">
              {item.title}
            </Link>
          </h3>
          <p className="card__desc">{item.tagline}</p>
          <Note text={item.note} />
          <Credit item={item} />
        </div>
        <div className="card__foot">
          <div className="card__meta">
            <SourceChip item={item} />
            <span>Saved {savedDay(item.created_at).replace(/^[TY]/, (c) => c.toLowerCase())}</span>
          </div>
          {install && <CopyButton text={installPromptForCopy(install, item)} label="Copy install prompt" className="lift" />}
        </div>
      </div>
      <ClaudeCopy item={item} site={site} />
    </article>
  )
}

/** Mine repos: generated cover, name, line, stack tags, the folder in mono and when it last moved. */
export function RepoCard({ item, site }: { item: Item; site: string; index?: number }) {
  const { stack, last_commit_at, local_path, github } = item.meta
  return (
    <article className="card card--repo">
      <div className="card__in">
        <Cover className="card__cover" src={item.cover_url} alt={item.cover_alt} title={item.title} kind="repo" seed={item.id} />
        <div className="card__body">
          <h3 className="card__title">
            <Link href={href(item)} className="stretch">
              {item.title}
            </Link>
          </h3>
          <p className="card__desc">{item.tagline}</p>
          {stack?.length ? (
            <div className="card__stack">
              {stack.slice(0, 5).map((s) => (
                <Tag key={s}>{s}</Tag>
              ))}
            </div>
          ) : null}
          <Credit item={item} />
        </div>
        <div className="card__foot">
          <div className="card__meta">
            {local_path ? (
              <span className="card__path mono" title={local_path}>
                {local_path}
              </span>
            ) : github?.private ? (
              <span>
                <Lock aria-hidden />
                Private
              </span>
            ) : github ? (
              <span>GitHub only</span>
            ) : null}
          </div>
          {last_commit_at && <span className="card__when">Updated {timeAgo(last_commit_at)}</span>}
        </div>
      </div>
      <ClaudeCopy item={item} site={site} />
    </article>
  )
}

/** Saved websites: the desktop screenshot at 16:10, then the name, host, palette, line and labels. */
export function WebsiteShot({ item, site }: { item: Item; site: string; index?: number }) {
  const host = hostOf(item.source_url)
  return (
    <article className="shot shot--site">
      <div className="shot__frame">
        <Cover src={item.cover_url} alt={item.cover_alt} title={item.title} kind="website" seed={item.id} variant="banner" />
        <ClaudeCopy item={item} site={site} className="shot__copy" />
      </div>
      <div className="shot__cap">
        <Link href={href(item)} className="shot__title stretch">
          {item.title}
          {host && <span className="shot__host">{host}</span>}
        </Link>
        <Palette colors={item.meta.palette} max={5} />
      </div>
      {item.note ? <Note text={item.note} /> : item.tagline ? <p className="shot__sub">{item.tagline}</p> : null}
      <Labels labels={item.labels} />
      <Credit item={item} />
    </article>
  )
}

/** Saved images: the image itself at its own shape, a name, its palette, label and saved date. */
export function ImageShot({ item, site }: { item: Item; site: string; index?: number }) {
  return (
    <article className="shot shot--image">
      <div className="shot__frame" style={{ aspectRatio: coverRatio(item) }}>
        <Cover src={item.cover_url} alt={item.cover_alt} title={item.title} kind="image" seed={item.id} variant="banner" />
        <ClaudeCopy item={item} site={site} className="shot__copy" />
      </div>
      <div className="shot__cap">
        <Link href={href(item)} className="shot__title stretch">
          {item.title}
        </Link>
        <Palette colors={item.meta.palette} max={6} />
      </div>
      <p className="shot__meta">{dot(item.labels.slice(0, 2).join(', '), savedDay(item.created_at))}</p>
      <Note text={item.note} />
      <Credit item={item} />
    </article>
  )
}

/** An image group: up to four of its images as a mosaic with the count, opening to its own page. */
export function GroupCard({ item, site, members = [] }: { item: Item; site: string; members?: Item[]; index?: number }) {
  const count = item.meta.member_ids?.length ?? members.length
  const tiles = members.slice(0, 4)
  const shown = tiles.length >= 2 ? tiles : null
  return (
    <article className="shot shot--image shot--group">
      <div className="shot__frame">
        <div className={`gmosaic gmosaic--${shown ? shown.length : 1}`}>
          {shown ? (
            shown.map((m) => <Cover key={m.id} className="gmosaic__cell" src={m.cover_url} alt={m.cover_alt} title={m.title} kind="image" seed={m.id} variant="field" />)
          ) : (
            <Cover className="gmosaic__cell" src={item.cover_url} alt={item.cover_alt} title={item.title} kind="image" seed={item.id} variant="banner" />
          )}
        </div>
        <span className="gbadge">
          <Layers aria-hidden />
          {count} images
        </span>
        <ClaudeCopy item={item} site={site} members={members} className="shot__copy" />
      </div>
      <div className="shot__cap">
        <Link href={href(item)} className="shot__title stretch">
          {item.title}
        </Link>
        <Palette colors={item.meta.palette} max={6} />
      </div>
      <p className="shot__meta">{dot(item.labels.slice(0, 2).join(', '), `Set of ${count}`, savedDay(item.created_at))}</p>
      <Note text={item.note} />
      <Credit item={item} />
    </article>
  )
}

/** Saved X posts: the words lead (author, date, text), then the pictures, then a way to the original. */
export function PostCard({ item, site, media = [] }: { item: Item; site: string; media?: Item[]; index?: number }) {
  const x = item.meta.x
  const body = x?.article ? x.article.text : (x?.text ?? item.body_md)
  const long = body.length > 380 || body.split('\n').length > 8
  const photos = media.filter((m) => m.kind === 'image' && !m.meta.member_ids && m.cover_url)
  const video = media.find((m) => m.kind === 'video')
  const strip = photos.slice(0, 4)
  const open = safeHttpUrl(item.source_url)
  // No filed media (older save, or the photos were removed): fall back to the post's own cover
  const lead = !strip.length && !video && item.cover_url ? item.cover_url : null
  return (
    <article className="xcard">
      <header className="xcard__head">
        <Avatar src={x?.avatar_url} name={x?.author_name ?? item.title} />
        <span className="xcard__who">
          <b>{x?.author_name ?? item.title}</b>
          {x?.handle && <span>@{x.handle}</span>}
        </span>
        <Link href={href(item)} className="xcard__when stretch">
          {shortDate(x?.posted_at ?? item.created_at)}
        </Link>
      </header>
      {x?.article && (
        <h3 className="xcard__article">
          <Tag>Article</Tag>
          <span>{x.article.title}</span>
        </h3>
      )}
      <p className="xcard__text">
        {splitLinks(body).map((part, i) =>
          part.href && safeHttpUrl(part.href) ? (
            <a key={i} href={safeHttpUrl(part.href)!} target="_blank" rel="noreferrer" className="lift">
              {part.text.replace(/^https?:\/\/(www\.)?/, '')}
            </a>
          ) : (
            part.text
          ),
        )}
      </p>
      {x?.article && !x.article.complete && <p className="xcard__warn">The full article text was not available. This is the preview.</p>}
      {long && (
        <Link href={href(item)} className="link xcard__more lift">
          Read all
          <ArrowRight aria-hidden />
        </Link>
      )}
      {strip.length > 0 && (
        <div className={`xcard__media xcard__media--${strip.length}`}>
          {strip.map((m) => (
            <Cover key={m.id} className="xcard__img" src={m.cover_url} alt={m.cover_alt} title={m.title} kind="image" seed={m.id} variant="field" />
          ))}
        </div>
      )}
      {video && (
        <div className="xcard__media xcard__media--1">
          <Cover className="xcard__img" src={video.cover_url} alt={video.cover_alt} title={video.title} kind="video" seed={video.id} variant="field" />
          <span className="xcard__play" aria-hidden>
            <Play />
          </span>
        </div>
      )}
      {lead && (
        <div className="xcard__media xcard__media--1">
          <Cover className="xcard__img" src={lead} alt={item.cover_alt} title={item.title} kind="post" seed={item.id} variant="field" />
        </div>
      )}
      <Credit item={item} />
      <footer className="xcard__foot">
        <Labels labels={item.labels} />
        <span className="xcard__acts">
          {open && (
            <Button variant="quiet" href={open} icon={ArrowUpRight} className="lift">
              Open on X
            </Button>
          )}
          <ClaudeCopy item={item} site={site} float={false} />
        </span>
      </footer>
    </article>
  )
}

/** Width over height of a video's poster, kept to a sensible range (16:9 when unknown). */
export function videoRatio(item: Item): number {
  const { width, height } = item.meta
  if (width && height) return Math.min(Math.max(width / height, 0.56), 2)
  return 16 / 9
}

/** Saved videos: a 16:9 poster with its length; pressing play plays it right there. */
export function VideoCard({ item, site }: { item: Item; site: string; index?: number }) {
  const v = item.meta.video
  return (
    <article className="shot shot--video">
      <div className="shot__frame">
        {v ? (
          <VideoPlayer video={v} poster={item.cover_url} title={item.title} seed={item.id} fallbackUrl={item.source_url} ratio={16 / 9} mode="card" />
        ) : (
          <Cover src={item.cover_url} alt={item.cover_alt} title={item.title} kind="video" seed={item.id} variant="banner" />
        )}
        <ClaudeCopy item={item} site={site} className="shot__copy" />
      </div>
      <div className="shot__cap">
        <Link href={href(item)} className="shot__title stretch">
          {item.title}
        </Link>
        {v?.site && <span className="shot__site">{v.site}</span>}
      </div>
      {item.note ? <Note text={item.note} /> : item.tagline ? <p className="shot__sub">{item.tagline}</p> : null}
      <Labels labels={item.labels} />
      <Credit item={item} />
    </article>
  )
}

/** Reels: the whole 9:16 poster beside what was said in it and the things found in it. */
export function ReelCard({ item, site, found = [] }: { item: Item; site: string; found?: Item[]; index?: number }) {
  const watch = safeHttpUrl(item.source_url)
  return (
    // The box is a size container, so the card lays itself out for the room it gets (a page row or a grid cell)
    <div className="reelbox">
      <article className="reel">
        <div className="reel__poster">
          <Cover src={item.cover_url} alt={item.cover_alt} title={item.title} kind="reel" seed={item.id} variant="banner" />
        </div>
        <div className="reel__head">
          <span className="reel__by">
            <SourceChip item={item} />
            {item.meta.creator && <span className="reel__creator">{item.meta.creator}</span>}
          </span>
          <h3 className="reel__title">
            <Link href={href(item)} className="stretch">
              {item.title}
            </Link>
          </h3>
          <p className="reel__said">{item.meta.transcript_summary || item.tagline}</p>
          <Note text={item.note} />
        </div>
        {found.length > 0 && (
          <div className="reel__found">
            <span className="reel__label">Found in it</span>
            <div className="reel__cards">
              {found.map((f) => {
                const Icon = KIND_ICON[f.kind]
                return (
                  <Link key={f.id} href={href(f)} className="fcard lift">
                    <span className="fcard__img">
                      <Cover src={f.cover_url} alt={f.cover_alt} title={f.title} kind={f.kind} seed={f.id} variant="field" />
                    </span>
                    <span className="fcard__text">
                      <span className="fcard__kind">
                        <Icon aria-hidden />
                        {KIND_LABEL[f.kind].one}
                      </span>
                      <span className="fcard__title">{f.title}</span>
                    </span>
                  </Link>
                )
              })}
            </div>
          </div>
        )}
        <Credit item={item} />
        <div className="reel__foot">
          <CopyButton text={itemToClaudeMarkdown(item, site)} label="Copy for Claude" icon="claude" variant="ghost" className="lift" />
          {watch && (
            <Button variant="ghost" href={watch} className="lift">
              Watch on {sourceLabel(item) ?? 'the web'}
            </Button>
          )}
        </div>
      </article>
    </div>
  )
}

/** Any item in the right card for its world and kind (search results, related items). */
export function ItemCard({ item, site, index, members, media }: { item: Item; site: string; index?: number; members?: Item[]; media?: Item[] }) {
  if (item.kind === 'website') return <WebsiteShot item={item} site={site} index={index} />
  if (item.kind === 'image') return item.meta.member_ids ? <GroupCard item={item} site={site} members={members} index={index} /> : <ImageShot item={item} site={site} index={index} />
  if (item.kind === 'post') return <PostCard item={item} site={site} media={media} index={index} />
  if (item.kind === 'video') return <VideoCard item={item} site={site} index={index} />
  if (item.kind === 'reel') return <ReelCard item={item} site={site} index={index} />
  if (item.world === 'mine' && item.kind === 'repo') return <RepoCard item={item} site={site} index={index} />
  if (item.world === 'mine')
    return <SkillTile id={item.id} title={item.title} tagline={item.tagline} kind={item.kind} claude={itemToClaudeMarkdown(item, site)} />
  return <SavedCard item={item} site={site} index={index} />
}

/** One newly saved thing in a strip: its picture (or generated cover), its name, its kind and when. */
export function Feature({ item, index = 0 }: { item: Item; index?: number }) {
  return (
    <Link href={href(item)} className="feature">
      <span className="feature__img">
        <Cover src={item.cover_url} alt={item.cover_alt} title={item.title} kind={item.kind} seed={item.id} variant="tile" eager={index < 5} />
      </span>
      <span className="feature__title">{item.title}</span>
      <span className="feature__meta">{dot(item.labels[0] ?? KIND_LABEL[item.kind].one, savedDay(item.created_at))}</span>
    </Link>
  )
}

/**
 * A doorway into one kind's page: its icon, name and count, and something
 * real from inside it. Images get the big count and a mosaic of the newest
 * (`items`, `labels`, `line`); Websites list their newest (`items`); with
 * `rows` the newest become rows that open each item (Mine); otherwise the
 * newest item is named, or `names` are listed. An empty kind is drawn quietly.
 */
export function KindTile({
  href: to,
  kind,
  count,
  cover,
  names = [],
  items,
  labels,
  line,
  rows,
}: {
  href: string
  kind: Kind
  count: number
  cover?: Item
  names?: string[]
  /** The newest items of this kind, newest first. */
  items?: Item[]
  /** Images: his labels with their counts, linked to the filtered page. */
  labels?: { label: string; count: number }[]
  /** Images: one line under the count. */
  line?: string
  /** Mine: list `items` as rows that open each one, then "and N more". */
  rows?: boolean
}) {
  const head = (withCount = true) => (
    <KindHead
      kind={kind}
      as="h3"
      count={withCount ? count.toLocaleString('en-GB') : undefined}
      name={
        <Link href={to} className="stretch">
          {KIND_LABEL[kind].many}
        </Link>
      }
    />
  )

  if (count === 0) {
    return (
      <article className="ktile" data-kind={kind} data-empty>
        <KindHead
          kind={kind}
          as="h3"
          count={0}
          name={
            <Link href={to} className="stretch">
              {KIND_LABEL[kind].many}
            </Link>
          }
        />
        <p className="ktile__none">Nothing here yet</p>
      </article>
    )
  }

  const shots = (items ?? (cover ? [cover] : [])).filter((i) => i.cover_url)
  if (kind === 'image' && shots.length > 0) {
    const n = shots.length >= 6 ? 6 : shots.length >= 4 ? 4 : shots.length >= 2 ? 2 : 1
    return (
      <article className="ktile ktile--images" data-kind={kind}>
        <div className="ktile__lead">
          {head(false)}
          <span className="ktile__big t-count">{count.toLocaleString('en-GB')}</span>
          {line && <p className="ktile__line">{line}</p>}
          {labels && labels.length > 0 && (
            <span className="ktile__labels lift">
              {labels.slice(0, 3).map((l) => (
                <Tag key={l.label} href={`${to}?label=${encodeURIComponent(l.label)}`} count={l.count}>
                  {l.label}
                </Tag>
              ))}
            </span>
          )}
        </div>
        <div className="ktile__mosaic" data-n={n} aria-hidden>
          {shots.slice(0, n).map((s, i) => (
            <Cover key={s.id} className="ktile__shot" src={s.cover_url} title="" kind="image" seed={s.id} variant="field" eager={i < 6} />
          ))}
        </div>
      </article>
    )
  }

  if (kind === 'website' && items && items.length > 0) {
    return (
      <article className="ktile ktile--sites" data-kind={kind}>
        {head()}
        <ul className="ktile__sites">
          {items.slice(0, 3).map((s) => (
            <li key={s.id} className="ktile__site">
              <span className="ktile__sitethumb" aria-hidden>
                <Cover src={s.cover_url} title="" kind="website" seed={s.id} variant="field" eager />
              </span>
              <span className="ktile__sitename">{s.title}</span>
              <span className="ktile__siteline">{s.tagline}</span>
            </li>
          ))}
        </ul>
      </article>
    )
  }

  if (rows && items && items.length > 0) {
    const more = count - items.length
    return (
      <article className="ktile ktile--rows" data-kind={kind}>
        {head()}
        <ul className="ktile__rows">
          {items.map((i) => (
            <li key={i.id}>
              <Link href={href(i)} className="ktile__row lift">
                <span className="ktile__rowname">{i.title}</span>
                <span className="ktile__rowline">{i.tagline}</span>
                <ChevronRight aria-hidden />
              </Link>
            </li>
          ))}
          {more > 0 && (
            <li>
              <Link href={to} className="ktile__row lift" data-more>
                <span className="ktile__rowname">and {more.toLocaleString('en-GB')} more</span>
                <ArrowRight aria-hidden />
              </Link>
            </li>
          )}
        </ul>
      </article>
    )
  }

  const newest = items?.[0]
  const more = count - names.length
  return (
    <article className="ktile" data-kind={kind}>
      {head()}
      <div className="ktile__foot">
        {newest ? (
          <>
            <span className="ktile__item">{newest.title}</span>
            <span className="ktile__meta">{dot(sourceLabel(newest), savedDay(newest.created_at))}</span>
          </>
        ) : (
          <>
            {names.map((n) => (
              <span key={n} className="ktile__item">
                {n}
              </span>
            ))}
            {names.length > 0 && more > 0 && <span className="ktile__meta">and {more.toLocaleString('en-GB')} more</span>}
          </>
        )}
      </div>
    </article>
  )
}

/** The Notebook's doorway beside the kind tiles: its first line and its word count. */
export function NotebookTile({ body }: { body: string }) {
  const { names, words } = notebookPreview(body, 2)
  // A notebook that opens with its own name as a heading: show the line after it
  const first = names.find((n) => n.toLowerCase() !== 'notebook') ?? names[0]
  return (
    <article className="ktile ktile--notebook">
      <KindHead
        icon={<NOTEBOOK_ICON aria-hidden />}
        as="h3"
        count={words > 0 ? words.toLocaleString('en-GB') : undefined}
        name={
          <Link href="/saved/notebook" className="stretch">
            Notebook
          </Link>
        }
      />
      <div className="ktile__foot ktile__foot--row">
        <span className="ktile__item">{first ?? 'Empty. Type, or send note: in the chat.'}</span>
        {words > 0 && <span className="ktile__meta">{words === 1 ? 'word' : 'words'}</span>}
      </div>
    </article>
  )
}
