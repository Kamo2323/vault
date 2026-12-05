import { exec, type Exec } from '../scan/common'
import { githubFullName } from '../contracts'
import { fetchPublic } from '../network'
import { ghMessage, ghState, warnOnce, type GhState } from '../tools'

/** Unauthenticated GitHub REST call (public repositories, 60 requests an hour). */
async function publicApi(route: string): Promise<string> {
  const response = await fetchPublic(`https://api.github.com/${route}`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'vault-helper' }, signal: AbortSignal.timeout(20_000) })
  if (!response.ok) { await response.body?.cancel(); throw new Error(`GitHub answered ${response.status}.`) }
  return response.text()
}
export async function githubInfo(url: string, run: Exec = exec, state: () => Promise<GhState> = ghState): Promise<unknown> {
  const name = githubFullName(url); if (!name) throw new Error('This GitHub link does not identify a repository.')
  const gh = await state()
  if (gh !== 'ready') warnOnce('gh-jobs', `GitHub links use the public GitHub API: ${ghMessage(gh)}.`)
  const api = gh === 'ready' ? (route: string) => run('gh', ['api', route]) : publicApi
  let repo: any
  try { repo = JSON.parse(await api(`repos/${name}`)) }
  catch (error) {
    // Private or rate-limited without gh: the research run still reads the page on the web.
    if (gh === 'ready') throw error
    return { note: `GitHub details unavailable (${ghMessage(gh)}). Research the repository page on the web.` }
  }
  let readme = ''; let tree: string[] = []
  try { const data = JSON.parse(await api(`repos/${name}/readme`)); readme = Buffer.from(data.content, 'base64').toString('utf8').slice(0, 60_000) } catch {}
  try { tree = JSON.parse(await api(`repos/${name}/contents`)).map((x: any) => x.name) } catch {}
  return { description: repo.description, stars: repo.stargazers_count, topics: repo.topics, language: repo.language, private: repo.private, readme, tree }
}
