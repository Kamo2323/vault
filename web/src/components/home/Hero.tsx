import Link from 'next/link'
import type { ReactNode } from 'react'
import { ArrowRight, ArrowUpRight } from 'lucide-react'
import { Dot, Glass } from '@/components/ui'
import type { HomeData } from './data'
import { HeroComposer } from './HeroComposer'
import { HomeThumb } from './HomeThumb'
import { Bars, Squares, Ticks } from './viz'
import { OWNER } from '@/lib/shared/owner-client'

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen', 'Twenty']

const num = (n: number) => n.toLocaleString('en-GB')

/** "Good evening, Ana." or, with no name set, "Good evening." */
export function greetingLine(greeting: string, name: string): string {
  return name ? `${greeting}, ${name}.` : `${greeting}.`
}

/**
 * The first screen, over the painting: what came in today, and the vault's one
 * real action. The classes the entrance animates (HomeMotion) are home-pill,
 * home-line__in, home-composer and home-hero__hint.
 */
export function Hero({ data }: { data: HomeData }) {
  const { today, savedTotal, lastSaved } = data
  return (
    <section className="home-hero">
      <div className="home-hero__inner">
        <div className="home-hero__enter home-hold">
          <p className="home-pill">
            <Dot tone={today > 0 ? 'lit' : 'idle'} />
            {savedTotal === 0 ? (
              <span>Nothing saved yet</span>
            ) : (
              <span>
                <b>{num(savedTotal)} saved</b> · {today > 0 ? `${num(today)} new today` : `last one ${lastSaved}`}
              </span>
            )}
          </p>
          <h1 className="t-hero home-hero__title">
            <span className="home-line">
              <span className="home-line__in">{greetingLine(data.greeting, OWNER.ownerName)}</span>
            </span>
            <span className="home-line dim">
              <span className="home-line__in">
                {today > 0 ? `${WORDS[today] ?? num(today)} new ${today === 1 ? 'thing' : 'things'} in the vault.` : 'Nothing new today.'}
              </span>
            </span>
          </h1>
          <HeroComposer />
          <p className="home-hero__hint">Send a link and it gets looked at, checked against what you already have, and filed.</p>
        </div>
      </div>
    </section>
  )
}

function CountTile({ href, name, sub, value, suffix, children }: { href: string; name: string; sub: string; value: number; suffix?: string; children?: ReactNode }) {
  return (
    <Link href={href} className="home-tile">
      <span className="home-tile__head">
        {name}
        <ArrowUpRight aria-hidden />
      </span>
      <span className="home-tile__sub">{sub}</span>
      <span className="home-tile__foot">
        <span className="home-tile__num">
          <span className="home-roll" data-roll={value}>
            {num(value)}
          </span>
          {suffix && <small>{suffix}</small>}
        </span>
        {children}
      </span>
    </Link>
  )
}

/** The glass panel over the foot of the painting: the four counts, then the newest saves. */
export function Panel({ data }: { data: HomeData }) {
  const { counts, recent } = data
  const mineOn = (kind: string) => data.mine.some((m) => m.kind === kind)
  return (
    <Glass as="section" className="home-panel home-hold" aria-label="The vault at a glance">
      <div className="home-tiles">
        <CountTile href="/saved" name="Saved" sub="Last 14 days" value={data.savedTotal} suffix={data.today > 0 ? `+${num(data.today)} today` : undefined}>
          <Bars days={data.days} />
        </CountTile>
        {mineOn('skill') && (
          <CountTile href="/mine/skills" name="Skills" sub="Installed on this computer" value={counts.mine.skill}>
            <Ticks count={counts.mine.skill} />
          </CountTile>
        )}
        {mineOn('repo') && (
          <CountTile href="/mine/repos" name="Repos" sub="Local and GitHub" value={counts.mine.repo}>
            <Squares count={counts.mine.repo} />
          </CountTile>
        )}
        {mineOn('mcp') && (
          <CountTile href="/mine/mcp-servers" name="MCP servers" sub="Plugged into Claude" value={counts.mine.mcp}>
            {counts.mine.mcp <= 6 ? <Squares count={counts.mine.mcp} size={12} gap={4} /> : <Squares count={counts.mine.mcp} />}
          </CountTile>
        )}
      </div>

      <div className="home-recent">
        <div className="home-recent__head">
          <h2 className="home-recent__title">Recently saved</h2>
          {recent.length > 0 && <span className="home-recent__note">Newest first</span>}
          <Link href="/saved" className="link">
            All saved <ArrowRight aria-hidden />
          </Link>
        </div>
        {recent.length > 0 ? (
          <ul className="home-strip">
            {recent.map((item, i) => (
              <li key={item.id} className="home-recent__item">
                <Link href={`/item/${item.id}`} className="home-recent__link">
                  <HomeThumb src={item.src} text={item.text} kind={item.kind} tall={item.tall} eager={i < 5} />
                  <span className="home-recent__cap">{item.title}</span>
                  <span className="home-recent__meta">{item.meta}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="home-recent__none">Nothing saved yet. Paste a link above and it lands here, with an image and a short write-up.</p>
        )}
      </div>
    </Glass>
  )
}
