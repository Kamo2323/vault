import Link from 'next/link'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

/**
 * README-style markdown, shared by the item page (`prose`) and the chat
 * (`agent-text`, no images). Vault links (/item/...) stay in the app; others
 * open in a new tab.
 */
export function Markdown({ children, className = 'prose', images = true }: { children: string; className?: string; images?: boolean }) {
  return (
    <div className={className}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children: kids }) =>
            href && href.startsWith('/') ? (
              <Link href={href}>{kids}</Link>
            ) : (
              <a href={href} target="_blank" rel="noreferrer">
                {kids}
              </a>
            ),
          // eslint-disable-next-line @next/next/no-img-element
          img: ({ src, alt }) => (images && typeof src === 'string' ? <img src={src} alt={alt ?? ''} loading="lazy" /> : null),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  )
}
