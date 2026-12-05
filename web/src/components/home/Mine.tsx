import Link from 'next/link'
import { ArrowRight, ChevronRight, HardDrive } from 'lucide-react'
import { KIND_LABEL, KIND_SLUG } from '@/lib/types'
import { KIND_ICON } from '@/components/shell/nav-icons'
import { Button, Dot, EmptyState, Glass, KindHead, Tag } from '@/components/ui'
import { SYNC_MINUTES, type HomeData } from './data'
import { OWNER } from '@/lib/shared/owner-client'

const num = (n: number) => n.toLocaleString('en-GB')

/** "Mine on this computer": the three kinds with their newest names, the helper's status, and the two latest repos, on glass over the second painting. */
export function Mine({ data }: { data: HomeData }) {
  const { mine, helper, repos } = data
  const RepoIcon = KIND_ICON.repo
  // No Mine kinds ticked in vault.config.json: Home has no Mine section
  if (mine.length === 0) return null
  // Import turned off and nothing in Mine: say why, rather than three empty columns
  const off = !data.importMine && mine.every((m) => m.count === 0)
  return (
    <section className="home-mine" aria-labelledby="home-mine-title">
      <div className="home-sec__head">
        <div>
          <h2 className="t-section" id="home-mine-title">
            Mine <span className="dim">on this computer.</span>
          </h2>
          <p className="home-sec__sub">What is installed here, kept in step by the helper.</p>
        </div>
        <Button variant="ghost" href="/mine" icon={ArrowRight}>
          Everything you have
        </Button>
      </div>

      {off ? (
        <EmptyState icon={<HardDrive />} title="Not importing from this computer">
          Mine lists the skills, repos and MCP servers installed here. Turn on importMine in vault.config.json and the helper fills it in.
        </EmptyState>
      ) : (
      <div className="home-cols">
        {mine.map(({ kind, count, names }) => {
          const href = `/mine/${KIND_SLUG[kind]}`
          const more = count - names.length
          return (
            <Glass as="article" flat key={kind} className="home-col">
              <KindHead kind={kind} count={num(count)} as="h3" />
              {names.length > 0 ? (
                <ul className="home-col__list">
                  {names.map((n) => (
                    <li key={n.id}>
                      <Link href={`/item/${n.id}`} className="home-li">
                        <span>{n.title}</span>
                        <ChevronRight aria-hidden />
                      </Link>
                    </li>
                  ))}
                  <li>
                    <Link href={href} className="home-li" data-more>
                      <span>{more > 0 ? `and ${num(more)} more` : `Open ${KIND_LABEL[kind].many}`}</span>
                      <ArrowRight aria-hidden />
                    </Link>
                  </li>
                </ul>
              ) : (
                <p className="home-col__none">Nothing found on this computer yet.</p>
              )}
            </Glass>
          )
        })}
      </div>
      )}

      <p className="home-helper">
        <span className="home-helper__state">
          <Dot tone={helper.online ? 'ok' : 'idle'} size={7} />
          {helper.online ? 'Helper online' : 'Helper offline'}
        </span>
        <span className="home-helper__note">
          {helper.online ? `Checks this computer every ${SYNC_MINUTES} minutes` : helper.seen ? `Last heard from ${helper.seen}` : 'It has not checked in yet'}
        </span>
      </p>

      {repos.length > 0 && (
        <div className="home-repos">
          <div className="home-repos__head">
            <h3 className="home-repos__title">Latest repos</h3>
            <Link href="/mine/repos" className="link">
              All repos <ArrowRight aria-hidden />
            </Link>
          </div>
          <div className="home-repogrid">
            {repos.map((r) => (
              <Glass as="article" flat key={r.id} className="home-repo">
                <div className="home-repo__head">
                  <RepoIcon aria-hidden />
                  <h4 className="home-repo__name">
                    <Link href={`/item/${r.id}`} className="home-repo__link">
                      {r.title}
                    </Link>
                  </h4>
                  {r.updated && <span className="home-repo__when">Updated {r.updated}</span>}
                </div>
                {r.line && <p className="home-repo__line">{r.line}</p>}
                <div className="home-repo__foot">
                  {r.stack.length > 0 && (
                    <div className="home-repo__stack">
                      {r.stack.map((s) => (
                        <Tag key={s}>{s}</Tag>
                      ))}
                    </div>
                  )}
                  {r.path && <p className="home-repo__path mono">{r.path}</p>}
                </div>
              </Glass>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

export function HomeFoot() {
  return (
    <footer className="home-foot">
      <b>{OWNER.vaultName}</b>
      <span>{OWNER.signIn ? 'Private. Signed in with a passkey.' : 'Private. Opens only on this computer.'}</span>
    </footer>
  )
}
