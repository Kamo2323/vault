'use client'

import { useState } from 'react'
import { GeneratedCover } from './Cover'
import { safeImageSrc } from './safe'

/** The phone-width screenshot in its frame; a quiet generated field if the image won't load. */
export function PhoneShot({ src, title }: { src: string; title: string }) {
  const [failed, setFailed] = useState(false)
  const safe = safeImageSrc(src)
  return (
    <figure className="pshot">
      {safe && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={safe} alt={`${title} on a phone`} onError={() => setFailed(true)} />
      ) : (
        <GeneratedCover title={title} kind="website" seed={`phone-${title}`} variant="field" />
      )}
    </figure>
  )
}
