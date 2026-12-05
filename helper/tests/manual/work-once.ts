// Manual integration aid: requires a ready API, processes only one queued job.
// This spends subscription usage when that job requires research.
import os from 'node:os'
import path from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { VaultApi } from '../../src/api'
import { settings } from '../../src/config'
import { runIteration } from '../../src/loop'
import { processJob } from '../../src/jobs/add'

class ReportingApi extends VaultApi {
  override async post<T = any>(route: string, body?: unknown): Promise<T> {
    const result = await super.post<T>(route, body)
    if (route.endsWith('/complete')) {
      await mkdir(settings.dataDir, { recursive: true })
      await writeFile(path.join(settings.dataDir, 'last-job-result.json'), JSON.stringify({ completion: body, result }, null, 2))
      console.log(JSON.stringify({ completion: body, result }))
    }
    return result
  }
}
const api = new ReportingApi()
await api.post('/heartbeat', { version: '1.0.0', host: os.hostname() })
console.log('Authenticated heartbeat: 200')
const worked = await runIteration(api, job => processJob(job, { api, recordStreamPath: path.join(settings.dataDir, 'last-job-stream.jsonl') }))
if (!worked) console.log('No queued job.')
