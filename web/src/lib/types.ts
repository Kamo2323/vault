// The vault's shared contract. Every track (web, helper, MCP) builds against
// these types. Change them only through the orchestrator.

export type World = 'mine' | 'saved'
export type Kind = 'skill' | 'repo' | 'mcp' | 'website' | 'image' | 'reel' | 'post' | 'video'
export type Platform = 'tiktok' | 'instagram' | 'youtube' | 'github' | 'x' | 'web' | 'local' | 'other'

export const KINDS: readonly Kind[] = ['skill', 'repo', 'mcp', 'website', 'image', 'reel', 'post', 'video']
export const MINE_KINDS: readonly Kind[] = ['skill', 'repo', 'mcp']
/** Display order of the Saved pages. */
export const SAVED_KINDS: readonly Kind[] = ['skill', 'repo', 'mcp', 'website', 'image', 'video', 'reel', 'post']
/** His own label for websites kept as design inspiration. Always offered on Saved > Websites. */
export const LABEL_WEB_DESIGN = 'Web design'
/** Kinds that get a "Copy install prompt" button. */
export const INSTALLABLE_KINDS: readonly Kind[] = ['skill', 'repo', 'mcp']

/** URL segment <-> kind, e.g. /saved/mcp-servers. */
export const KIND_SLUG: Record<Kind, string> = {
  skill: 'skills',
  repo: 'repos',
  mcp: 'mcp-servers',
  website: 'websites',
  image: 'images',
  reel: 'reels',
  post: 'x-posts',
  video: 'videos',
}
export const KIND_LABEL: Record<Kind, { one: string; many: string }> = {
  skill: { one: 'Skill', many: 'Skills' },
  repo: { one: 'Repo', many: 'Repos' },
  mcp: { one: 'MCP server', many: 'MCP servers' },
  website: { one: 'Website', many: 'Websites' },
  image: { one: 'Image', many: 'Images' },
  reel: { one: 'Reel', many: 'Reels' },
  post: { one: 'X post', many: 'X posts' },
  video: { one: 'Video', many: 'Videos' },
}

/** post: the X post itself (read through the fxtwitter mirror). */
export interface XPostMeta {
  /** Status id, e.g. "1846987139428634858". */
  id: string
  author_name: string
  /** Without the @. */
  handle: string
  avatar_url: string | null
  posted_at: string | null
  /** Full post text. */
  text: string
  /** X Articles: complete=false when the mirror only gave the preview text. */
  article?: { title: string; text: string; complete: boolean }
}

/** video: link only (no copy of the video is stored). */
export interface VideoMeta {
  /** Directly playable address (mp4/webm), or null when it plays through an embed. */
  src: string | null
  /** hash: Vimeo unlisted-video key, passed to the player as ?h=<hash> (letters/digits only). */
  embed: { provider: 'youtube' | 'vimeo'; id: string; hash?: string } | null
  /** The page it came from (post, YouTube page...), when different from src. */
  page_url: string | null
  duration_s?: number
  /** Short site name for "Open on <site>", e.g. "x.com", "YouTube". */
  site: string
}

export interface Notebook {
  body_md: string
  version: number
  updated_at: string
}

export interface ItemMeta {
  /** Items imported from someone else's catalog: a small credit line linking back. */
  credit?: { label: string; url: string }
  /** skill | repo | mcp: a prompt he pastes into Claude Code to install it. */
  install_prompt?: string
  /** repo: tech chips, e.g. ["TypeScript", "Electron"]. */
  stack?: string[]
  /** mine skill: "Your skills" or the plugin name. mine mcp: "Claude Code" or plugin name. */
  group?: string
  /** mine: folder on the computer. */
  local_path?: string
  github?: { full_name: string; url: string; private?: boolean; stars?: number; language?: string }
  /** repo: last commit time, ISO. */
  last_commit_at?: string
  /** repo: how to run it, e.g. "npm run dev". */
  run_command?: string
  /** website | image: hex colours, most prominent first. */
  palette?: string[]
  /** website: font families in use. */
  fonts?: string[]
  /** website | image: what makes it look good, written for Claude. */
  layout_notes?: string
  /** website: phone-width screenshot. */
  screenshot_mobile_url?: string
  /** image | website screenshot natural size. */
  width?: number
  height?: number
  /** reel: the account that posted it. */
  creator?: string
  /** reel: what it says, in a few sentences. */
  transcript_summary?: string
  /** reel: items filed from it. */
  found_item_ids?: string[]
  /** item found inside a reel: the reel item's id. */
  from_reel_id?: string
  /** image group (an image item that stands for several): member image ids, in order. */
  member_ids?: string[]
  /** image that belongs to a group: the group item's id. Hidden from list grids. */
  group_id?: string
  /** item filed from an X post (its images, video, the auto group): the post item's id. */
  from_post_id?: string
  /** post only. Its filed media ids live in found_item_ids. */
  x?: XPostMeta
  /** video only. */
  video?: VideoMeta
  /** mine item that graduated from saved: where it was originally saved from. */
  saved_from?: { platform: Platform | null; url: string | null; at: string; note?: string }
  /** helper cache key (README hash, SKILL.md hash, HEAD sha...). */
  content_hash?: string
}

export interface Item {
  id: string
  world: World
  kind: Kind
  /** Plain headline, e.g. "Excalidraw diagrams". */
  title: string
  /** One line: "Turns a prompt into a hand-drawn diagram". */
  tagline: string
  /** Short paragraph (2-4 sentences). */
  description: string
  /** The one-pager, markdown (README-style for repos/skills). */
  body_md: string
  cover_url: string | null
  cover_alt: string
  source_url: string | null
  source_platform: Platform | null
  /** His own note ("love the nav on this"). */
  note: string
  /** Research tags written by the agent (used by search). */
  tags: string[]
  /** His own labels ("Web design", "UI"): drive the filter chips. See shared/labels.ts. */
  labels: string[]
  meta: ItemMeta
  /** Lower-case identity keys for duplicate checks and graduation. See shared/match-keys.ts. */
  match_keys: string[]
  /** Stable scanner id for mine items, e.g. "skill:plugin:superpowers:brainstorming". Null for saved. */
  local_key: string | null
  /** Saved item that has been installed: id of the mine item it became. Hidden from Saved. */
  graduated_to: string | null
  created_at: string
  updated_at: string
}

/** What the helper sends to file a new saved item. */
export interface NewItem {
  kind: Kind
  title: string
  tagline: string
  description: string
  body_md?: string
  cover_url?: string | null
  cover_alt?: string
  source_url?: string | null
  source_platform?: Platform | null
  note?: string
  tags?: string[]
  labels?: string[]
  meta?: ItemMeta
  match_keys?: string[]
}

/** What the helper's scanner sends for each mine item. */
export interface MineItemInput {
  local_key: string
  kind: 'skill' | 'repo' | 'mcp'
  title: string
  tagline: string
  description: string
  body_md: string
  cover_url: string | null
  cover_alt?: string
  source_url?: string | null
  tags?: string[]
  meta: ItemMeta
  match_keys: string[]
}

export type JobKind = 'add' | 'question'
export type JobStatus = 'queued' | 'running' | 'done' | 'failed'
export interface JobStep {
  label: string
  state: 'active' | 'done' | 'failed'
}
export interface Job {
  id: string
  kind: JobKind
  status: JobStatus
  /** add: the link. */
  input_url: string | null
  /** The full text he sent. */
  input_text: string
  /** add: anything he wrote besides the link. */
  note: string
  steps: JobStep[]
  result_item_ids: string[]
  /** question: the answer. add: optional short summary ("Filed 2 things"). */
  answer_md: string | null
  error: string | null
  source: 'web' | 'shortcut'
  created_at: string
  claimed_at: string | null
  finished_at: string | null
}

export interface Message {
  id: string
  role: 'user' | 'agent'
  body: string
  job_id: string | null
  created_at: string
}

export interface HelperStatus {
  online: boolean
  last_seen_at: string | null
}

export interface Counts {
  mine: Record<'skill' | 'repo' | 'mcp', number>
  saved: Record<Kind, number>
}

export interface ListQuery {
  world?: World
  kind?: Kind
  /** Free-text search over title, tagline, description, note, tags. */
  q?: string
  /** mine skills/mcp: filter by meta.group. */
  group?: string
  /** One of his labels, compared case-insensitively. */
  label?: string
  /** Include images that sit inside a group (hidden from lists by default). */
  include_members?: boolean
  limit?: number
  offset?: number
}
