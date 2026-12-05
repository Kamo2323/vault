import { AtSign, Blocks, Clapperboard, FolderGit2, Globe, Image as ImageIcon, NotebookPen, Server, SquarePlay } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Kind } from '@/lib/types'

/** The notebook is a page, not a kind of item. */
export const NOTEBOOK_ICON: LucideIcon = NotebookPen

export const KIND_ICON: Record<Kind, LucideIcon> = {
  skill: Blocks,
  repo: FolderGit2,
  mcp: Server,
  website: Globe,
  image: ImageIcon,
  reel: Clapperboard,
  post: AtSign,
  video: SquarePlay,
}
