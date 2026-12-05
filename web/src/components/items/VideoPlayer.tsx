'use client'

import { useState } from 'react'
import { Play } from 'lucide-react'
import type { VideoMeta } from '@/lib/types'
import { Button } from '@/components/ui'
import { Cover } from './Cover'
import { clock } from './format'
import { safeHttpUrl, safeImageSrc } from './safe'

/** The address of a click-to-load embed. Only these two hosts, only plain ids. */
export function embedSrc(embed: VideoMeta['embed']): string | null {
  if (!embed) return null
  if (embed.provider === 'youtube' && /^[A-Za-z0-9_-]{6,20}$/.test(embed.id)) return `https://www.youtube-nocookie.com/embed/${embed.id}?autoplay=1&rel=0`
  if (embed.provider === 'vimeo' && /^\d{4,14}$/.test(embed.id)) {
    // Unlisted Vimeo videos only play with their hash (?h=...).
    const hash = embed.hash && /^[A-Za-z0-9]{1,128}$/.test(embed.hash) ? `&h=${embed.hash}` : ''
    return `https://player.vimeo.com/video/${embed.id}?autoplay=1${hash}`
  }
  return null
}

/**
 * Plays a saved video where it sits.
 * - A direct address plays in a video tag (nothing loads until play: preload none, with the poster).
 * - YouTube and Vimeo stay a poster until pressed; only then is the third-party player loaded.
 * - If the original is gone, the poster stays with "Open on <site>".
 * Card mode always waits for a press first, so a grid of videos stays light.
 */
export function VideoPlayer({
  video,
  poster,
  title,
  seed,
  fallbackUrl,
  ratio = 16 / 9,
  mode = 'page',
  className,
}: {
  video: VideoMeta
  poster: string | null
  title: string
  seed: string
  fallbackUrl?: string | null
  ratio?: number
  mode?: 'page' | 'card'
  className?: string
}) {
  const src = safeHttpUrl(video.src)
  const embed = embedSrc(video.embed)
  const openUrl = safeHttpUrl(video.page_url) ?? safeHttpUrl(fallbackUrl) ?? src
  const [state, setState] = useState<'idle' | 'playing' | 'failed'>(mode === 'page' && src ? 'playing' : 'idle')
  const playable = Boolean(src || embed)
  const posterSrc = safeImageSrc(poster)

  return (
    <div className={`vp${className ? ` ${className}` : ''}`} style={{ aspectRatio: String(ratio) }}>
      {state === 'playing' && src ? (
        <video
          className="vp__media"
          src={src}
          poster={posterSrc ?? undefined}
          controls
          playsInline
          preload="none"
          autoPlay={mode === 'card'}
          aria-label={title}
          onError={() => setState('failed')}
        />
      ) : state === 'playing' && embed ? (
        <iframe
          className="vp__media"
          src={embed}
          title={title}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
        />
      ) : (
        <>
          <Cover className="vp__poster" src={poster} alt={title} title={title} kind="video" seed={seed} variant={mode === 'page' && !poster ? 'tile' : 'banner'} eager={mode === 'page'} />
          {state === 'failed' ? (
            <div className="vp__fail" role="status">
              <p>Couldn&apos;t play this one here.</p>
              {openUrl && (
                <Button variant="ghost" href={openUrl}>
                  Open on {video.site || 'the site'}
                </Button>
              )}
            </div>
          ) : playable ? (
            <button type="button" className="vp__play" aria-label={`Play ${title}`} onClick={() => setState('playing')}>
              <Play aria-hidden />
            </button>
          ) : openUrl ? (
            <Button variant="ghost" href={openUrl} className="vp__open">
              Open on {video.site || 'the site'}
            </Button>
          ) : null}
          {state !== 'failed' && video.duration_s ? <span className="vp__time">{clock(video.duration_s)}</span> : null}
        </>
      )}
    </div>
  )
}
