import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import type { Job, Item, JobStep, NewItem } from '../contracts'
import { detectPlatform, githubFullName, matchKeysFor } from '../contracts'
import { settings } from '../config'
import { VaultApi } from '../api'
import { runResearch } from '../claude/research'
import { researchJsonSchema, researchSchema } from '../claude/schema'
import { imageType } from '../pages/covers'
import { classify, httpUrl } from './classify'
import { githubInfo } from './github'
import { downloadImage } from './image'
import { captureWebsite } from './website'
import { reelInfo } from './reel'
import { answerQuestion } from './question'
import { dataPrompt } from '../prompts'
import { sanitizeItem, sanitizeResearch } from '../validate'
import { fitItemsPayload } from '../limits'
import { fetchXPost, type XPost } from './x'
import { assertPublicUrl } from '../network'
import { inspectVideo, NoPlayableVideo } from './video'
import { normalizeLabels } from '../../../web/src/lib/shared/labels'
import { ownerPossessive } from '../../../web/src/lib/shared/owner'
import { chromePath, warnOnce } from '../tools'
import { pruneWorkDirs } from '../work'

export interface JobDeps {
  api: VaultApi; run?: typeof runResearch; workDir?: string; recordStreamPath?: string;
  github?: typeof githubInfo; website?: typeof captureWebsite; image?: typeof downloadImage; reel?: typeof reelInfo;
  classify?: typeof classify; x?: typeof fetchXPost; video?: typeof inspectVideo; timeoutMs?: number; chrome?: typeof chromePath
}
export function safeError(error: unknown): string {
  let message = error instanceof Error ? error.message : 'Something went wrong while filing this link.'
  if (settings.token) message = message.split(settings.token).join('[redacted]')
  return message.slice(0, 500)
}
export async function processJob(job: Job, deps: JobDeps): Promise<void> {
  const { api } = deps; const run = deps.run ?? runResearch
  const controller = new AbortController(); const signal = controller.signal
  let timer: ReturnType<typeof setTimeout> | undefined
  const check = () => { if (signal.aborted) throw new Error('This job timed out. Please try again.') }
  const post = <T = any>(route: string, body: unknown): Promise<T> => { check(); return api.post<T>(route, body,signal) }
  const dir = path.join(deps.workDir ?? settings.workDir, job.id.replace(/[^a-zA-Z0-9_-]/g, '_'))
  const steps: JobStep[] = []
  let queue: Promise<unknown> = Promise.resolve()
  const step = (label: string, state: JobStep['state'] = 'active') => {
    if (signal.aborted && state !== 'failed') return Promise.resolve()
    for (const prior of steps) if (prior.state === 'active') prior.state = state === 'failed' ? 'failed' : 'done'
    steps.push({ label: label.slice(0,2000), state }); if (steps.length > 190) steps.shift()
    const snapshot = steps.map(x => ({ ...x }))
    queue = queue.then(() => { if(!signal.aborted) return api.post(`/jobs/${encodeURIComponent(job.id)}/steps`, { steps: snapshot },signal) }).catch(() => { if(!signal.aborted) console.warn('Could not post job progress; continuing.') })
    return queue
  }
  const matches = async (keys: string[]) => (await post<{ items: Item[] }>('/match', { keys })).items
  const duplicateStep = (item: Item) => step(item.world === 'mine' ? 'You already have this' : `Already saved on ${new Date(item.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`)
  const work = async () => {
    await mkdir(dir, { recursive: true })
    if (job.kind === 'question') {
      await step('Looking through your vault')
      const answer_md = await answerQuestion(job, api, dir, run, signal)
      await step('Answer ready', 'done'); await post(`/jobs/${job.id}/complete`, { status: 'done', answer_md: answer_md.slice(0,100_000) }); return
    }
    if (!job.input_url) throw new Error('This job has no link to file.')
    const url = httpUrl(job.input_url).href
    await step('Checking your vault')
    const existing = await matches(matchKeysFor({ source_url: url }))
    if (existing.length) {
      await duplicateStep(existing[0]); await step('Linked existing reference', 'done'); await post(`/jobs/${job.id}/complete`, { status: 'done', linkItemIds: existing.map(x => x.graduated_to ?? x.id) }); return
    }
    let kind = await (deps.classify ?? classify)(url, undefined, { note: job.note })
    let evidence: unknown; let files: string[] = []; let cover: string | null = null; let mobile: string | undefined
    let palette: string[] = []; let fonts: string[] = []; let dimensions: { width?: number; height?: number } = {}
    let gh: any; let creator: string | undefined
    let xPost: XPost | undefined; const children: NewItem[] = []
    let videoInfo: Awaited<ReturnType<typeof inspectVideo>> | undefined
    const uploadFile = async (file: string) => { check(); return api.upload(await readFile(file), path.basename(file), imageType(file),signal) }
    const website = async () => {
      // Without Google Chrome the site is filed from research alone, without screenshots.
      if (!deps.website && !await (deps.chrome ?? chromePath)()) {
        warnOnce('chrome', 'Website screenshots skipped: Google Chrome is not installed.')
        await step('No screenshot: Google Chrome is not installed on the helper computer')
        evidence = { note: 'No screenshot or page text was captured. Research the link on the web.' }; return
      }
      await step('Taking desktop and phone screenshots')
      const capture = await (deps.website ?? captureWebsite)(url, dir, { signal })
      cover = await uploadFile(capture.desktop); mobile = await uploadFile(capture.mobile)
      files = [capture.desktop]; palette = capture.palette; fonts = capture.fonts; dimensions = { width: 1440, height: 900 }
      evidence = { title: capture.title, text: capture.text, palette, fonts }
    }
    if (kind === 'github') {
      await step('Reading the GitHub repository'); gh = await (deps.github ?? githubInfo)(url); evidence = gh
      cover = `https://opengraph.githubassets.com/1/${githubFullName(url)}`
    } else if (kind === 'x') {
      await step('Reading the X post')
      xPost = await (deps.x ?? fetchXPost)(url, { signal }); evidence = xPost.meta
      if (xPost.photos.length) await step(`Saving ${xPost.photos.length} images`)
      let skippedPhotos = 0
      for (const [i, photo] of xPost.photos.entries()) {
        let image: Awaited<ReturnType<typeof downloadImage>> = null
        const smaller = new URL(photo.url); smaller.searchParams.set('name', 'large')
        for (const source of [photo.url, smaller.href]) {
          try { image = await (deps.image ?? downloadImage)(source, path.join(dir, `photo-${i}`), { signal }) }
          catch { check() }
          if (image) break
        }
        if (!image) { skippedPhotos++; continue }
        check(); const saved = await api.upload(image.bytes, path.basename(image.file), image.contentType, signal)
        cover ??= saved; files.push(image.file)
        children.push({ kind: 'image', title: `Photo ${i + 1}`, tagline: '', description: '', source_url: photo.url, source_platform: 'x', cover_url: saved, match_keys: matchKeysFor({ source_url: photo.url }), meta: { width: photo.width ?? image.width, height: photo.height ?? image.height } })
      }
      if (skippedPhotos) await step(`Skipped ${skippedPhotos} image${skippedPhotos === 1 ? '' : 's'} that couldn't be saved`)
      if (xPost.video) {
        const video = xPost.video; await assertPublicUrl(video.url)
        let poster: string | null = null
        if (video.thumbnail) {
          try {
            const image = await (deps.image ?? downloadImage)(video.thumbnail, path.join(dir,'video-poster'), { signal })
            if (image) { check(); poster = await api.upload(image.bytes, path.basename(image.file), image.contentType, signal) }
          } catch { check() /* A missing poster must not lose the post. */ }
        }
        cover ??= poster
        children.push({ kind: 'video', title: 'Post video', tagline: '', description: '', source_url: video.url, source_platform: 'x', cover_url: poster, match_keys: matchKeysFor({ source_url: video.url }), meta: { width: video.width, height: video.height, video: { src: video.url, embed: null, page_url: url, duration_s: video.duration_s, site: 'x.com' } } })
      }
      if (!cover && xPost.meta.avatar_url) {
        try { const avatar = await (deps.image ?? downloadImage)(xPost.meta.avatar_url, path.join(dir,'avatar'), { signal }); if (avatar) { check(); cover = await api.upload(avatar.bytes, path.basename(avatar.file), avatar.contentType, signal) } } catch { check() }
      }
    } else if (kind === 'video') {
      await step('Reading the video')
      try {
        videoInfo = await (deps.video ?? inspectVideo)(url, dir, { signal, note: job.note })
      } catch (error) {
        if (!(error instanceof NoPlayableVideo)) throw error
        check(); kind = 'website'; await website(); await step('No video found, saved as a website')
      }
      if (videoInfo) {
        if (videoInfo.warning) await step(`Saved using the video link. ${videoInfo.warning}`)
        evidence = { title: videoInfo.title, description: videoInfo.description, uploader: videoInfo.uploader, video: videoInfo.meta }
        dimensions = { width: videoInfo.width, height: videoInfo.height }
        if (videoInfo.poster) { cover = await uploadFile(videoInfo.poster); files = [videoInfo.poster] }
      }
    } else if (kind === 'reel') {
      await step(detectPlatform(url) === 'tiktok' ? 'Reading the TikTok page' : 'Reading the reel page')
      const reel = await (deps.reel ?? reelInfo)(url, dir, { signal })
      evidence = { title: reel.title, description: reel.description, creator: reel.creator }
      creator = reel.creator
      if (reel.poster) { cover = await uploadFile(reel.poster); files = [reel.poster] }
    } else if (kind === 'image') {
      await step('Reading the image')
      const image = await (deps.image ?? downloadImage)(url, dir, { signal })
      if (!image) {kind='website';await website()}
      else { check();cover = await api.upload(image.bytes, path.basename(image.file), image.contentType,signal); files = [image.file]; dimensions = { width: image.width, height: image.height }; evidence = dimensions }
    } else await website()
    await step('Writing the reference')
    check()
    const owner = settings.owner
    const result = await run({ cwd: dir, tools: kind === 'github' || !files.length ? ['WebFetch','WebSearch'] : ['WebFetch','WebSearch','Read'], signal, jsonSchema: researchJsonSchema, jobId: job.id, recordStreamPath: deps.recordStreamPath,
      onStep: label => { void step(label).catch(() => {}) },
      prompt: dataPrompt(`Research and file this link in ${owner.vaultName}. Return JSON matching the schema. Plain English. title: just the name people call it (e.g. Linear, Excalidraw, Context7, The Starry Night), at most 5 words, no dashes or slogans; tagline: one plain line <=120 characters saying what it is, short description, useful README-style body_md, tags. labels: only labels ${ownerPossessive(owner)} own note asks for (e.g. note 'for web design' -> ['Web design']); never infer from the page; [] otherwise. Labels go on the first item only. Empty strings/arrays for irrelevant fields. For GitHub decide repo vs skill vs mcp; SKILL.md collections belong to skills. install_prompt may contain a one-line plain-language installation hint only. For visual references include palette and layout_notes. For an X capture return one post, with the full post or article text as body_md. For videos return one video, a headline and description, no transcript. For reels return the reel FIRST (title, creator account, a short description from the page metadata and the web; no transcript), then every repo/skill/MCP/site the reel's caption names, each with a verified source URL (find with WebSearch). Websites may be skill/repo/MCP landing pages. Capture type: ${kind}. ${files.length ? 'Read only the job-local files listed above.' : ''}`, { link: url, note: job.note, files, evidence: JSON.stringify(evidence).slice(0,90_000) }),
    })
    check()
    const researched = researchSchema.parse(result.json).items.map((x,i) => sanitizeResearch(x,kind,i > 0))
    const items: NewItem[] = []; const linked = new Set<string>(); const filedKeys = new Set<string>()
    for (const [i, data] of researched.entries()) {
      if (i > 0 && kind !== 'reel') continue
      if (i > 0 && !data.source_url) continue
      const source_url = i === 0 ? url : httpUrl(data.source_url!).href
      const keys = matchKeysFor({ source_url, skill_name: data.skill_name || undefined, mcp_name: data.mcp_name || undefined, npm_package: data.npm_package || undefined })
      if (keys.some(k => filedKeys.has(k))) continue
      const hits = await matches(keys)
      if (hits.length) { await duplicateStep(hits[0]); hits.forEach(x => linked.add(x.graduated_to ?? x.id)); continue }
      if (i > 0) await step(`Found it: ${data.title}`)
      const fullName = githubFullName(source_url)
      // A website named in a reel gets its own screenshot as a cover (best effort, bounded).
      let foundCover: string | null = null
      if (i > 0 && data.kind === 'website' && !fullName) {
        try {
          const shot = await (deps.website ?? captureWebsite)(source_url, path.join(dir, `found-${i}`), { signal, timeoutMs: 60_000 })
          foundCover = await uploadFile(shot.desktop)
        } catch { /* keep the generated cover */ }
      }
      const namedLabels = i === 0 && job.note.trim() ? normalizeLabels(data.labels).filter(label => {
        const literal = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        return new RegExp(`(?<![\\p{L}\\p{N}\\p{M}\\p{Pc}])${literal}(?![\\p{L}\\p{N}\\p{M}\\p{Pc}])`, 'iu').test(job.note.replace(/\s+/g, ' '))
      }) : []
      items.push(sanitizeItem({ kind: data.kind, title: data.title, tagline: data.tagline, description: data.description, body_md: i === 0 && xPost ? xPost.meta.article?.text ?? xPost.meta.text : data.body_md, source_url, source_platform: detectPlatform(source_url), cover_url: i === 0 ? cover : fullName ? `https://opengraph.githubassets.com/1/${fullName}` : foundCover, cover_alt: data.title, note: i === 0 ? job.note.slice(0,10_000) : '', tags: data.tags, labels: namedLabels, match_keys: keys, meta: {
        ...(i === 0 && xPost ? { x: xPost.meta } : {}),
        ...(i === 0 && videoInfo ? { video: videoInfo.meta } : {}),
        ...(data.install_prompt ? { install_prompt: data.install_prompt } : {}),
        ...(fullName ? { github: { full_name: fullName, url: `https://github.com/${fullName}`, ...(i === 0 && gh ? { private: gh.private, stars: gh.stars, language: gh.language } : {}) } } : {}),
        ...(i === 0 ? { palette: palette.length ? palette : data.palette, fonts: fonts.length ? fonts : data.fonts, screenshot_mobile_url: mobile, ...dimensions } : {}),
        ...(data.layout_notes ? { layout_notes: data.layout_notes } : {}), ...(data.transcript_summary ? { transcript_summary: data.transcript_summary } : {}),
        ...(i === 0 && kind === 'reel' ? { creator: (creator || data.creator || new URL(url).pathname.match(/\/@([^/]+)/)?.[1] || '').slice(0,200) } : {}),
      } }))
      keys.forEach(k => filedKeys.add(k))
    }
    if (items[0]?.kind === 'post') {
      for (const child of children) {
        child.title = `${items[0].title} ${child.kind === 'image' ? child.title : 'video'}`
        child.tagline = items[0].tagline; child.description = items[0].description
        items.push(sanitizeItem(child))
      }
    }
    await queue
    await step('Reference ready', 'done')
    // Post the last step BEFORE completing: once a job is done the server refuses step updates.
    if (items.length) {
      // Best effort: a hanging progress post may delay completion by at most 2 s, never fail it.
      const filed = step(`Filed in Saved › ${{ skill: 'Skills', repo: 'Repos', mcp: 'MCP servers', website: 'Websites', image: 'Images', reel: 'Reels', post: 'X posts', video: 'Videos' }[items[0].kind]}`, 'done')
      const grace = Math.min(2000, (deps.timeoutMs ?? 600_000) / 10)
      await Promise.race([filed.catch(() => {}), new Promise(r => setTimeout(r, grace))])
    }
    await post<{ items: Item[] }>(`/jobs/${job.id}/complete`, fitItemsPayload({ status: 'done', items, linkItemIds: [...linked] }))
  }
  try {
    await Promise.race([work(), new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new Error('This job timed out. Please try again.')) }, deps.timeoutMs ?? 600_000) })])
  } catch (error) {
    const message = safeError(error)
    // A failed progress request must not prevent terminal job completion.
    if (!signal.aborted) { await queue; await step(message, 'failed') }
    else { void api.post(`/jobs/${job.id}/steps`, { steps: [{ label: message, state: 'failed' }] }).catch(() => {}) }
    await api.post(`/jobs/${job.id}/complete`, { status: 'failed', error: message })
  } finally {
    clearTimeout(timer)
    await pruneWorkDirs(deps.workDir ?? settings.workDir).catch(() => console.warn('Could not clean up old job work folders.'))
  }
}
