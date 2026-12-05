// One real job through processJob with an in-memory API (no vault site). Spends research usage.
//   RESEARCH_CLI=codex npx tsx tests/manual/job-smoke.ts https://example.com/
import { processJob } from '../../src/jobs/add'
const url = process.argv[2] ?? 'https://example.com/'
const steps: string[] = []
const api: any = {
  post: async (route: string, body: any) => {
    if (route === '/match') return { items: [] }
    if (route.endsWith('/steps')) { const last = body.steps.at(-1); if (last && steps.at(-1) !== last.label) { steps.push(last.label); console.log(`step: ${last.label}`) } return {} }
    if (route.endsWith('/complete')) { console.log(JSON.stringify({ status: body.status, error: body.error, items: body.items?.map((i: any) => ({ kind: i.kind, title: i.title, tagline: i.tagline, cover_url: i.cover_url, palette: i.meta?.palette })) })); return { items: body.items ?? [] } }
    return {}
  },
  get: async () => ({ items: [] }),
  upload: async (_bytes: Buffer, name: string) => `https://uploads.invalid/${name}`,
}
await processJob({ id: 'smoke-job', kind: 'link', input_url: url, input_text: null, note: '', status: 'running', created_at: new Date().toISOString() } as any, { api })
