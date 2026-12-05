import Link from 'next/link'
import type { Kind } from '@/lib/types'
import { CopyButton } from './CopyButton'

/**
 * Compact tile for Mine skills and MCP servers: the name and one line on what
 * it does (for an MCP server, how it connects). Every one of them would get
 * the same glyph, so there is no icon box; the names carry the list.
 * Safe to render from client components.
 */
export function SkillTile({ id, title, tagline, claude }: { id: string; title: string; tagline: string; kind?: Kind; claude: string }) {
  return (
    <article className="tile">
      <Link href={`/item/${id}`} className="tile__title stretch">
        {title}
      </Link>
      {tagline && (
        <span className="tile__desc" title={tagline}>
          {tagline}
        </span>
      )}
      <CopyButton text={claude} label="Copy for Claude" icon="claude" iconOnly className="tile__copy" />
    </article>
  )
}
