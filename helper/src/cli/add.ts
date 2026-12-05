import { VaultApi } from '../api'
import { safeError } from '../jobs/add'
try {
  const text = process.argv.slice(2).filter(x => x !== '--').join(' ')
  if (!text) throw new Error('Usage: npm run add -- <link or question>')
  const { job } = await new VaultApi().post<{ job: { id: string } }>('/chat', { text })
  console.log(`Queued ${job.id}. The running helper will pick it up.`)
} catch (e) { console.error(safeError(e)); process.exitCode = 1 }
