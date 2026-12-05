import Link from 'next/link'
import { ArrowRight, Bookmark } from 'lucide-react'
import { KIND_LABEL, KIND_SLUG, type Kind } from '@/lib/types'
import { NOTEBOOK_ICON } from '@/components/shell/nav-icons'
import { Button, EmptyState, KindHead, Tag } from '@/components/ui'
import { SYNC_MINUTES, type HomeData } from './data'
import { HomeThumb } from './HomeThumb'

const num = (n: number) => n.toLocaleString('en-GB')

type Slot = { kind: Kind; shape: 'big' | 'wide' | 'small'; cols: 1 | 2 | 4; rows: 1 | 2 }

/**
 * Lays the kinds that hold something on a four-column grid so that every row
 * is full, whatever the vault holds. Images lead (two columns, two rows),
 * Websites take two columns, the rest take one; where a row would be left
 * short, the last tiles widen to two columns and show a second line.
 */
function plan(kinds: Kind[]): Slot[] {
  const big = kinds.includes('image') ? 'image' : null
  const rest = kinds.filter((k) => k !== big)
  const wide = rest.includes('website') ? 'website' : (rest[0] ?? null)
  const smalls = rest.filter((k) => k !== wide)
  const slots: Slot[] = []
  if (big) slots.push({ kind: big, shape: 'big', cols: wide ? 2 : 4, rows: 2 })
  if (!wide) return slots
  if (smalls.length === 0) {
    slots.push({ kind: wide, shape: 'wide', cols: big ? 2 : 4, rows: big ? 2 : 1 })
    return slots
  }
  slots.push({ kind: wide, shape: 'wide', cols: 2, rows: 1 })
  const short = (4 - ((2 + smalls.length) % 4)) % 4
  smalls.forEach((kind, i) => {
    const widen = i >= smalls.length - short
    slots.push({ kind, shape: widen ? 'wide' : 'small', cols: widen ? 2 : 1, rows: 1 })
  })
  return slots
}

function KindLink({ kind }: { kind: Kind }) {
  return (
    <Link href={`/saved/${KIND_SLUG[kind]}`} className="home-kind__link">
      {KIND_LABEL[kind].many}
    </Link>
  )
}

/** "Saved for later": every kind as a tile, sized by what it holds, then the Notebook and the kinds still empty. */
export function Saved({ data }: { data: HomeData }) {
  const { kinds, emptyKinds, images, notebook } = data
  const slots = plan(kinds.map((k) => k.kind))
  const of = (kind: Kind) => kinds.find((k) => k.kind === kind)!
  // The Notebook leads the quiet row and takes whatever columns the empty kinds leave over
  const quiet = (data.notebookOn ? 1 : 0) + emptyKinds.length
  const span = 1 + ((4 - (quiet % 4)) % 4)
  const span2 = emptyKinds.length % 2 === 0 ? 2 : 1

  return (
    <section className="home-saved" aria-labelledby="home-saved-title">
      <div className="home-sec__head">
        <div>
          <h2 className="t-section" id="home-saved-title">
            Saved <span className="dim">for later.</span>
          </h2>
          <p className="home-sec__sub">Things you came across and have not installed yet, filed by kind.</p>
        </div>
        <Button variant="ghost" href="/saved" icon={ArrowRight}>
          All saved
        </Button>
      </div>

      {slots.length === 0 ? (
        <EmptyState icon={<Bookmark />} title="Nothing saved yet" action={{ href: '/chat', label: 'Open the chat' }}>
          Send a link in the chat to start saving: a repo, a skill, a website, an image, a video, an X post or a reel.
        </EmptyState>
      ) : (
        <div className="home-kinds">
          {slots.map(({ kind, shape, cols, rows }) => {
            const k = of(kind)
            if (shape === 'big') {
              return (
                <article key={kind} className="home-kind" data-shape="big" data-cols={cols} data-rows={rows}>
                  <div className="home-kind__text">
                    <KindHead kind={kind} name={<KindLink kind={kind} />} as="h3" />
                    <p className="home-kind__big">{num(k.count)}</p>
                    <p className="home-kind__line">Reference images, palettes and textures.</p>
                    {images.labels.length > 0 && (
                      <div className="home-kind__tags">
                        {images.labels.map((l) => (
                          <Tag key={l.label} href={`/saved/images?label=${encodeURIComponent(l.label)}`} count={l.count}>
                            {l.label}
                          </Tag>
                        ))}
                      </div>
                    )}
                  </div>
                  {images.thumbs.length > 0 && (
                    <div className="home-mosaic" data-n={images.thumbs.length}>
                      {images.thumbs.map((t) => (
                        <Link key={t.id} href={`/item/${t.id}`} className="home-mosaic__a" aria-label={t.title}>
                          <HomeThumb src={t.src} text={t.text} kind={t.kind} tall={t.tall} eager />
                        </Link>
                      ))}
                    </div>
                  )}
                </article>
              )
            }
            if (shape === 'wide') {
              return (
                <article key={kind} className="home-kind" data-shape="wide" data-cols={cols} data-rows={rows}>
                  <KindHead kind={kind} name={<KindLink kind={kind} />} count={num(k.count)} as="h3" />
                  <ul className="home-sites">
                    {k.newest.slice(0, rows === 2 ? 4 : 2).map((item) => (
                      <li key={item.id}>
                        <Link href={`/item/${item.id}`} className="home-site">
                          <span>{item.title}</span>
                          {item.line && <small>{item.line}</small>}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </article>
              )
            }
            const item = k.newest[0]
            return (
              <article key={kind} className="home-kind" data-shape="small">
                <KindHead kind={kind} name={<KindLink kind={kind} />} count={num(k.count)} as="h3" />
                {item && (
                  <div className="home-kind__foot">
                    <p className="home-kind__item">{item.title}</p>
                    <p className="home-kind__meta">{item.meta}</p>
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}

      <div className="home-quiet">
        {data.notebookOn && (
        <article className="home-kind" data-shape="quiet" data-span={span} data-span2={span2} data-empty={notebook.words === 0 || undefined}>
          <KindHead
            icon={<NOTEBOOK_ICON aria-hidden />}
            name={
              <Link href="/saved/notebook" className="home-kind__link">
                Notebook
              </Link>
            }
            count={notebook.words > 0 ? num(notebook.words) : undefined}
            as="h3"
          />
          <div className="home-kind__foot home-kind__foot--row">
            {notebook.preview && <p className="home-kind__peek">{notebook.preview}</p>}
            <p className="home-kind__meta">{notebook.words > 0 ? `${notebook.words === 1 ? 'word' : 'words'} · edited ${notebook.edited}` : 'Nothing written yet'}</p>
          </div>
        </article>
        )}
        {emptyKinds.map((kind) => (
          <article key={kind} className="home-kind" data-shape="quiet" data-empty>
            <KindHead kind={kind} name={<KindLink kind={kind} />} count={0} as="h3" />
            <div className="home-kind__foot">
              <p className="home-kind__meta">Nothing here yet</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}

/** Four large figures. Each number carries data-roll: it rolls up from zero once, when the row scrolls into view. */
export function Stats({ data }: { data: HomeData }) {
  const stats = [
    { value: data.today, unit: 'new', label: 'Saved today' },
    { value: data.kinds.length, unit: `of ${data.kinds.length + data.emptyKinds.length}`, label: 'Kinds in use' },
    { value: data.colours, unit: 'hex', label: 'Colours kept in palettes' },
    { value: SYNC_MINUTES, unit: 'min', label: 'Between syncs with this computer' },
  ]
  return (
    <ul className="home-stats" aria-label="The vault in numbers">
      {stats.map((s) => (
        <li key={s.label} className="home-stat">
          <p className="home-stat__num">
            <span className="home-roll" data-roll={s.value}>
              {num(s.value)}
            </span>
            <small>{s.unit}</small>
          </p>
          <p className="home-stat__label">{s.label}</p>
        </li>
      ))}
    </ul>
  )
}
