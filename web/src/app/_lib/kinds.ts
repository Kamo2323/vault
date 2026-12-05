import type { Kind } from '@/lib/types'
import { KIND_SLUG } from '@/lib/types'

export function kindFromSlug(slug: string): Kind | null {
  const hit = (Object.entries(KIND_SLUG) as [Kind, string][]).find(([, s]) => s === slug)
  return hit ? hit[0] : null
}

/** What each Saved page is for, in a line. */
export const SAVED_SUB: Record<Kind, string> = {
  skill: 'Claude skills you came across and want to try. Copy the install prompt into Claude Code when you are ready.',
  repo: 'Repos worth keeping an eye on or building with.',
  mcp: 'MCP servers to plug into Claude later.',
  website: 'Sites worth keeping: for their design, or just to remember them.',
  image: 'Reference images, palettes and textures, alone or in sets.',
  reel: 'Reels, TikToks and Shorts, and the things found in them.',
  post: 'X posts and articles worth coming back to.',
  video: 'Launch videos and anything else worth watching again.',
}

export const SAVED_EMPTY: Record<Kind, string> = {
  skill: 'Send a link to a skill (a GitHub repo, a post, a reel that shows one) in the chat and it lands here.',
  repo: 'Send a GitHub link in the chat to start saving repos.',
  mcp: 'Send a link to an MCP server in the chat to start saving them.',
  website: 'Send a website link in the chat and it is filed here with screenshots, its palette and fonts.',
  image: 'Send an image link, or an X post with images, in the chat to start a visual bank.',
  reel: 'Send an Instagram, TikTok or YouTube Shorts link in the chat; it gets watched and whatever it mentions is saved too.',
  post: 'Send an X post or article link in the chat and it is kept here with its text and media.',
  video: 'Send a video address in the chat: an X post with a video, a YouTube or Vimeo link, or a direct video file.',
}
