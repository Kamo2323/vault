import { requireSession } from '@/lib/server/auth'
import { getNotebook } from '@/lib/server/notebook'
import { PageHeader } from '@/components/ui'
import { NotebookEditor } from '@/components/notebook/NotebookEditor'

export const metadata = { title: 'Saved notebook' }
export const dynamic = 'force-dynamic'

export default async function NotebookPage() {
  await requireSession()
  const notebook = await getNotebook()
  return (
    <div className="wrap nb-page">
      <PageHeader
        crumbs={[{ label: 'Saved', href: '/saved' }, { label: 'Notebook' }]}
        title="Notebook"
        dim="one long page."
        sub={
          <>
            For anything that does not need a link. It saves as you type. Start a chat message with <code>note:</code> to add a line at the bottom.
          </>
        }
      />
      <NotebookEditor initial={notebook} />
    </div>
  )
}
