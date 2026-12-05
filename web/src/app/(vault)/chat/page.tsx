import { requireSession } from '@/lib/server/auth'
import { ChatPanel } from '@/components/chat/ChatPanel'

export const metadata = { title: 'Add to vault' }

/** The chat as a page: the phone's Add tab, and a roomy chat on a desktop. */
export default async function ChatPage() {
  await requireSession()
  return (
    <div className="wrap chat-page">
      <ChatPanel variant="page" />
    </div>
  )
}
