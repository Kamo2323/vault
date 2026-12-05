import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { VideoMeta } from '../../../web/src/lib/types'
import { youtubeId } from '../../../web/src/lib/shared/match-keys'
import { settings } from '../config'
import { childEnv, groupOptions, killTree } from '../process'
import { assertPublicUrl, fetchPublic } from '../network'
import { httpUrl } from './classify'
import { downloadImage } from './image'
import { ffmpegBin, warnOnce, ytDlpState } from '../tools'

export class UnsafeVideoUrl extends Error {}
export class NoPlayableVideo extends Error {}
type Metadata = Record<string, any>
type VideoEmbed = NonNullable<VideoMeta['embed']>
function vimeoEmbed(url: URL): VideoEmbed | null {
  const host = url.hostname.replace(/^www\./, '')
  const match = host === 'player.vimeo.com'
    ? url.pathname.match(/^\/video\/(\d+)\/?$/)
    : host === 'vimeo.com'
      ? url.pathname.match(/^\/(?:channels\/[^/]+\/|groups\/[^/]+\/videos\/|(?:showcase|album)\/\d+\/video\/)?(\d+)(?:\/([A-Za-z0-9]{1,128}))?\/?$/)
      : null
  if (!match) return null
  const hash = match[2] ?? url.searchParams.get('h')
  return { provider: 'vimeo', id: match[1], ...(hash && /^[A-Za-z0-9]{1,128}$/.test(hash) ? { hash } : {}) }
}
export interface VideoOptions {
  signal?: AbortSignal; note?: string
  guard?: typeof assertPublicUrl; fetcher?: typeof fetchPublic
  runPython?: (url: string, opts: VideoOptions) => Promise<Metadata>
  ffmpeg?: (input: string, output: string, signal?: AbortSignal) => Promise<void>
}
const CAP = 25 * 1024 * 1024
async function publicUrl(url: string, guard = assertPublicUrl): Promise<URL> {
  try { return await guard(url) } catch { throw new UnsafeVideoUrl('This video contains a private, local or invalid network address.') }
}
async function limitedBytes(response: Response, cap: number, truncate = false): Promise<Buffer> {
  if (!response.body) return Buffer.alloc(0)
  const reader = response.body.getReader(); const chunks: Uint8Array[] = []; let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break
      const remaining = cap - size
      if (value.byteLength > remaining && !truncate) throw new Error('Video metadata response is too large.')
      chunks.push(value.subarray(0, remaining)); size += Math.min(value.byteLength, remaining)
      if (size === cap) break
    }
  } finally { await reader.cancel() }
  return Buffer.concat(chunks)
}

// The ONLY yt-dlp request handler is an IPC bridge. Python never opens a network
// connection: redirects, extractor API calls and manifests all use fetchPublic.
// No user config, cookies, plugins, JS runtimes, external downloaders or downloads.
const PYTHON = String.raw`
import sys, json, base64, io, socket
import yt_dlp
from yt_dlp.utils import UnsupportedError
from yt_dlp.networking.common import RequestHandler, Response
from yt_dlp.networking.exceptions import HTTPError, TransportError
def deny_network(*args, **kwargs):
    raise RuntimeError('Network is only available through the guarded vault transport')
socket.socket.connect = deny_network
socket.socket.connect_ex = deny_network
class VaultRH(RequestHandler):
    _SUPPORTED_URL_SCHEMES = ('http', 'https')
    def _check_extensions(self, extensions):
        super()._check_extensions(extensions)
        for key in ('cookiejar', 'timeout', 'legacy_ssl', 'keep_header_casing'):
            extensions.pop(key, None)
    def _send(self, request):
        data = request.data
        if data is not None and not isinstance(data, bytes):
            data = b''.join(data)
        print(json.dumps({'request': {'url': request.url, 'method': request.method, 'headers': dict(self._get_headers(request)), 'data': base64.b64encode(data).decode() if data else None}}), flush=True)
        reply = json.loads(sys.stdin.readline())
        if reply.get('error'):
            raise TransportError(reply['error'])
        response = Response(io.BytesIO(base64.b64decode(reply['body'])), reply['url'], reply['headers'], status=reply['status'])
        if response.status >= 400:
            raise HTTPError(response)
        return response
class Logger:
    def debug(self, msg): pass
    def warning(self, msg): pass
    def error(self, msg): pass
opts = {'skip_download': True, 'noplaylist': True, 'quiet': True, 'no_warnings': True, 'logger': Logger(), 'cachedir': False, 'proxy': '', 'socket_timeout': 20, 'retries': 0, 'extractor_retries': 0, 'ignore_no_formats_error': True, 'js_runtimes': {}, 'remote_components': []}
class NoPlayableVideoError(Exception): pass
try:
    with yt_dlp.YoutubeDL(opts) as ydl:
        ydl._request_director = ydl.build_request_director([VaultRH])
        info = ydl.sanitize_info(ydl.extract_info(sys.argv[1], download=False))
        if not info or info.get('_type') in ('playlist', 'multi_video'):
            raise NoPlayableVideoError('No single playable video found')
        keys = ('id', 'title', 'description', 'uploader', 'channel', 'thumbnail', 'thumbnails', 'duration', 'width', 'height', 'url', 'manifest_url', 'fragment_base_url', 'ext', 'vcodec', 'acodec', 'protocol', 'formats')
        print(json.dumps({'result': {k: info[k] for k in keys if k in info}}), flush=True)
except Exception as error:
    cause = getattr(error, 'exc_info', None)
    cause = cause[1] if cause else error
    missing = isinstance(cause, (UnsupportedError, NoPlayableVideoError))
    print(json.dumps({'error': 'No playable video found by yt-dlp.' if missing else 'Video metadata extraction failed: ' + str(error)[:500], 'code': 'no_playable' if missing else 'extraction_failed'}), flush=True)
    sys.exit(1)
`

export async function videoMetadata(url: string, opts: VideoOptions = {}): Promise<Metadata> {
  await publicUrl(url, opts.guard)
  if (opts.signal?.aborted) throw new Error('Video inspection was cancelled.')
  // Isolated mode ignores PYTHONUTF8; -X utf8 also enforces UTF-8 on Windows stdin.
  const child = spawn(settings.python, ['-I','-X','utf8','-c',PYTHON,url], { env: { ...childEnv(), PYTHONUTF8: '1' }, shell: false, windowsHide: true, ...groupOptions(), stdio: ['pipe','pipe','pipe'] })
  child.stdin.on('error', () => {}); child.stderr.resume()
  const lines = createInterface({ input: child.stdout }); let result: Metadata | undefined
  let failure: Error | undefined
  const transport = new AbortController()
  const signal = AbortSignal.any([transport.signal, AbortSignal.timeout(90_000), ...(opts.signal ? [opts.signal] : [])])
  const abort = () => { failure ??= new Error('Video inspection timed out.'); killTree(child) }
  signal.addEventListener('abort', abort, { once: true })
  try {
    return await new Promise<Metadata>((resolve, reject) => {
      lines.on('line', line => {
        void (async () => {
          if (line.length > 16 * 1024 * 1024) throw new Error('Video metadata is too large.')
          const message = JSON.parse(line)
          if (message.result) { result = message.result; return }
          if (message.error) throw message.code === 'no_playable' ? new NoPlayableVideo(message.error) : new Error(message.error)
          if (!message.request || failure) return
          const request = message.request
          await publicUrl(request.url, opts.guard)
          const headers = new Headers(request.headers)
          // Let fetch set transport headers and decompress; never replay an untrusted Host.
          for (const name of ['host','connection','content-length','accept-encoding']) headers.delete(name)
          headers.set('accept-encoding','identity')
          const response = await (opts.fetcher ?? fetchPublic)(request.url, { method: request.method, headers, body: request.data ? Buffer.from(request.data,'base64') : undefined, signal }, async raw => publicUrl(raw, opts.guard))
          const body = await limitedBytes(response, 8 * 1024 * 1024)
          const replyHeaders = Object.fromEntries(response.headers)
          delete replyHeaders['content-encoding']; delete replyHeaders['content-length']
          child.stdin.write(JSON.stringify({ url: response.url || request.url, status: response.status, headers: replyHeaders, body: body.toString('base64') }) + '\n')
        })().catch(error => { failure ??= error; killTree(child) })
      })
      child.once('error', () => reject(new Error('Could not start Python for video metadata. Check PYTHON_BIN.')))
      child.once('close', code => {
        if (failure) reject(failure)
        else if (code === 0 && result) resolve(result)
        else reject(new Error(`Video metadata process exited without a result (exit ${code}).`))
      })
      if (signal.aborted) abort()
    })
  } finally { signal.removeEventListener('abort', abort); transport.abort(); lines.close(); child.stdin.end() }
}

export class FfmpegMissing extends Error {}
async function ffmpegFrame(input: string, output: string, signal?: AbortSignal): Promise<void> {
  const bin = await ffmpegBin()
  if (!bin) throw new FfmpegMissing('ffmpeg is not installed, so this video has no poster.')
  if (signal?.aborted) throw new Error('Video inspection was cancelled.')
  // Explicit local file input and file-only protocols prevent network access by ffmpeg.
  const child = spawn(bin, ['-nostdin','-y','-protocol_whitelist','file','-i',input,'-frames:v','1','-vf','scale=1280:-2',output], { env: childEnv(), shell: false, windowsHide: true, ...groupOptions(), stdio: 'ignore' })
  let timer: ReturnType<typeof setTimeout> | undefined
  const abort = () => killTree(child)
  signal?.addEventListener('abort', abort, { once: true })
  try {
    await new Promise<void>((resolve,reject) => {
      timer = setTimeout(() => { abort(); reject(new Error('Poster extraction timed out.')) }, 20_000)
      child.once('error', () => reject(new Error('ffmpeg is unavailable.')))
      child.once('close', code => code === 0 ? resolve() : reject(new Error('Could not extract a poster.')))
      if (signal?.aborted) abort()
    })
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort) }
}

export async function inspectVideo(raw: string, dir: string, opts: VideoOptions = {}): Promise<{ meta: VideoMeta; title: string; description: string; uploader: string; poster: string | null; width?: number; height?: number; warning?: string }> {
  const parsed = httpUrl(raw); const url = parsed.href
  await publicUrl(url, opts.guard)
  const signal = AbortSignal.any([AbortSignal.timeout(120_000), ...(opts.signal ? [opts.signal] : [])])
  opts = { ...opts, signal }
  await mkdir(dir, { recursive: true })
  const host = parsed.hostname.replace(/^www\./,'')
  const youtube = youtubeId(url)
  const vimeo = vimeoEmbed(parsed)
  const embed: VideoEmbed | null = youtube ? { provider: 'youtube', id: youtube } : vimeo
  let direct = /\.(mp4|webm|mov|m4v)$/i.test(parsed.pathname)
  if (!direct && !embed) {
    const response = await (opts.fetcher ?? fetchPublic)(url, { method: 'HEAD', signal }, async raw => publicUrl(raw, opts.guard))
    direct = response.ok && Boolean(response.headers.get('content-type')?.toLowerCase().startsWith('video/'))
    await response.body?.cancel()
  }
  let info: Metadata = {}; let src: string | null = direct ? url : null; let poster: string | null = null; let warning: string | undefined
  if (!direct) {
    // Vimeo's web extractor now requires login; the public player extractor
    // returns the same embed metadata without credentials.
    const metadataUrl = vimeo ? `https://player.vimeo.com/video/${vimeo.id}${vimeo.hash ? `?h=${vimeo.hash}` : ''}` : url
    await publicUrl(metadataUrl, opts.guard)
    const ytDlp = opts.runPython ? { ok: true } : await ytDlpState(settings.python)
    if (!ytDlp.ok) {
      const reason = `Video details skipped: ${ytDlp.reason}.`
      warnOnce('yt-dlp', reason)
      // No extractor: keep the link itself, without a poster or a playable source.
      if (!embed) return { meta: { src: null, embed: null, page_url: url, site: host }, title: parsed.pathname.split('/').filter(Boolean).pop() ?? host, description: '', uploader: '', poster: null, warning: reason }
    }
    try {
      if (!ytDlp.ok) throw new Error(`Video details skipped: ${ytDlp.reason}.`)
      info = await (opts.runPython ?? videoMetadata)(metadataUrl, opts)
    } catch (error) {
      if (!embed || error instanceof UnsafeVideoUrl || signal.aborted) throw error
      warning = error instanceof Error ? error.message : 'Could not read video metadata.'
      info = { title: `${youtube ? 'YouTube' : 'Vimeo'} video ${embed.id}`, ...(youtube ? { thumbnail: `https://i.ytimg.com/vi/${youtube}/hqdefault.jpg` } : {}) }
    }
    // Text is evidence, never a network address. Check only extractor URL fields,
    // including unused HTTP formats; discard formats using unsupported protocols.
    const urlFields = ['url', 'manifest_url', 'fragment_base_url', 'thumbnail'] as const
    const validate = async (record: Metadata): Promise<void> => {
      for (const key of urlFields) if (record[key]) await publicUrl(record[key], opts.guard)
      for (const thumbnail of record.thumbnails ?? []) if (thumbnail.url) await publicUrl(thumbnail.url, opts.guard)
      for (const fragment of record.fragments ?? []) if (fragment.url) await publicUrl(fragment.url, opts.guard)
    }
    await validate(info)
    info.formats = (info.formats ?? []).filter((format: Metadata) => !urlFields.some(key => typeof format[key] === 'string' && format[key] && !/^https?:\/\//i.test(format[key])))
    for (const format of info.formats) await validate(format)
    if (!embed) {
      const formats = [...(info.formats ?? []), ...(info.url ? [info] : [])]
      const progressive = formats.filter((f: any) => typeof f.url === 'string' && f.url.startsWith('https://') && (f.ext === 'mp4' || /\.mp4(?:\?|$)/i.test(f.url)) && f.vcodec !== 'none' && f.acodec !== 'none' && (!f.protocol || ['https','http'].includes(f.protocol)))
      progressive.sort((a: any,b: any) => (b.height ?? 0) - (a.height ?? 0) || (b.tbr ?? 0) - (a.tbr ?? 0))
      src = progressive[0]?.url ?? null
      if (!src) throw new NoPlayableVideo('No playable video found. Save this as a website instead.')
      info.width ??= progressive[0].width; info.height ??= progressive[0].height
      if (host === 'tiktok.com' || host.endsWith('.tiktok.com') || host === 'instagram.com' || host.endsWith('.instagram.com')) src = null
    }
    const thumbnail = info.thumbnail ?? info.thumbnails?.at(-1)?.url
    if (thumbnail) {
      try { const image = await downloadImage(thumbnail, path.join(dir,'poster'), { signal, guard: opts.guard, fetcher: opts.fetcher }); poster = image?.file ?? null } catch (e) { if (e instanceof UnsafeVideoUrl || signal.aborted) throw e }
    }
  }
  if (direct) {
    const temp = await mkdtemp(path.join(dir,'video-'))
    const input = path.join(temp,`partial${path.extname(parsed.pathname) || '.mp4'}`); const output = path.join(dir,'video-poster.jpg')
    try {
      const response = await (opts.fetcher ?? fetchPublic)(url, { headers: { Range: `bytes=0-${CAP-1}` }, signal }, async raw => publicUrl(raw, opts.guard))
      if (!response.ok) { await response.body?.cancel(); throw new Error('Could not read the video.') }
      await writeFile(input, await limitedBytes(response, CAP, true))
      await (opts.ffmpeg ?? ffmpegFrame)(input, output, signal)
      await access(output); poster = output
    } catch (e) {
      if (e instanceof UnsafeVideoUrl || signal.aborted) throw e
      if (e instanceof FfmpegMissing) { warning = e.message; warnOnce('ffmpeg', `Video posters skipped: ${e.message}`) }
      await rm(output, { force: true })
    }
    finally { await rm(temp, { recursive: true, force: true }) }
  }
  if (signal.aborted) throw new Error('Video inspection was cancelled.')
  const duration = typeof info.duration === 'number' && Number.isFinite(info.duration) && info.duration >= 0 ? info.duration : undefined
  return { meta: { src: embed ? null : src, embed, page_url: direct ? null : url, duration_s: duration, site: youtube ? 'YouTube' : vimeo ? 'Vimeo' : host }, title: String(info.title ?? parsed.pathname.split('/').pop() ?? 'Video').slice(0,500), description: String(info.description ?? '').slice(0,40_000), uploader: String(info.uploader ?? info.channel ?? '').slice(0,200), poster, width: info.width, height: info.height, ...(warning ? { warning } : {}) }
}
