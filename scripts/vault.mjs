#!/usr/bin/env node
// One command for setting up and running the vault on macOS and Windows.
// Plain Node, no dependencies, so it runs before `npm ci`.
//
//   node scripts/vault.mjs setup [options]   install, configure, build, start, autostart, MCP
//   node scripts/vault.mjs start             start the site and the helper in the background
//   node scripts/vault.mjs stop              stop them
//   node scripts/vault.mjs status            show what runs and where
//   node scripts/vault.mjs run               run both in the foreground (autostart uses this)
//   node scripts/vault.mjs add <url>...      save links
//   node scripts/vault.mjs catalog           load Maximilian's catalog
//   node scripts/vault.mjs autostart on|off
//   node scripts/vault.mjs mcp on|off
//   node scripts/vault.mjs skills on|catalog|off   the vault skill; Impeccable and Stageshow; remove both
//   node scripts/vault.mjs signin on|off     passkey sign-in
//   node scripts/vault.mjs online <url>      the site is hosted: run only the helper, for <url>
//   node scripts/vault.mjs local             back to the site on this computer
//   node scripts/vault.mjs update            pull, install, build, migrate, restart
//   node scripts/vault.mjs uninstall         stop, remove autostart, MCP registration and the skills setup installed
//
// Run `node scripts/vault.mjs help` for the setup options.

import { spawn, spawnSync, execFileSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, openSync, appendFileSync, cpSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const WEB = path.join(ROOT, 'web')
const HELPER = path.join(ROOT, 'helper')
const MCP = path.join(ROOT, 'mcp')
const DATA = path.join(ROOT, '.data')
const LOGS = path.join(DATA, 'logs')
const STATE_FILE = path.join(DATA, 'vault-run.json')
const CONFIG_FILE = path.join(ROOT, 'vault.config.json')
const WEB_ENV = path.join(WEB, '.env.local')
const HELPER_ENV = path.join(HELPER, '.env')
const IS_WIN = process.platform === 'win32'
const IS_MAC = process.platform === 'darwin'
const NPM = IS_WIN ? 'npm.cmd' : 'npm'
const ALL_KINDS = ['skill', 'repo', 'mcp', 'website', 'image', 'video', 'reel', 'post', 'notebook']
const CATALOG_FILE = path.join(ROOT, 'catalog', 'maximilian.json')

// ---------- small helpers ----------

function say(line = '') { process.stdout.write(`${line}\n`) }
function step(line) { say(`\n==> ${line}`) }
function warn(line) { say(`    ! ${line}`) }
function fail(line, code = 1) { say(`\nERROR: ${line}`); process.exit(code) }

function parseArgs(argv) {
  const out = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith('--')) {
      const eq = a.indexOf('=')
      if (eq > 0) out[a.slice(2, eq)] = a.slice(eq + 1)
      else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) out[a.slice(2)] = argv[++i]
      else out[a.slice(2)] = 'yes'
    } else out._.push(a)
  }
  return out
}

function yes(v, fallback) {
  if (v === undefined) return fallback
  return /^(1|y|yes|true|on)$/i.test(String(v))
}

function readJson(file, fallback) {
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return fallback }
}

function readEnv(file) {
  const out = {}
  if (!existsSync(file)) return out
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line)
    if (m) out[m[1]] = m[2].replace(/^"(.*)"$/, '$1')
  }
  return out
}

/** Sets keys in a .env file, keeping every other line as it is. */
function writeEnv(file, values) {
  const lines = existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/) : []
  const seen = new Set()
  const next = lines.map((line) => {
    const m = /^\s*([A-Z0-9_]+)\s*=/.exec(line)
    if (m && m[1] in values) { seen.add(m[1]); return `${m[1]}=${values[m[1]]}` }
    return line
  })
  for (const [k, v] of Object.entries(values)) if (!seen.has(k)) next.push(`${k}=${v}`)
  writeFileSync(file, next.join('\n').replace(/\n*$/, '\n'))
}

/** Windows .cmd files need a shell (Node refuses them otherwise); quote arguments for it. */
function needsShell(cmd) { return IS_WIN && /\.(cmd|bat)$/i.test(cmd) }
/** cmd.exe points %~dp0 at the current folder when a bare batch name is quoted, which breaks npm.cmd. Quote only paths with spaces. */
function shellCmd(cmd) { return needsShell(cmd) && /\s/.test(cmd) ? `"${cmd}"` : cmd }
function shellArgs(cmd, args) { return needsShell(cmd) ? args.map((a) => (/[\s&()^|<>"]/.test(a) ? `"${a.replace(/"/g, '""')}"` : a)) : args }
/** The [command, args] pair for spawn. Through a shell it is one string with no args, as Node 24 warns (DEP0190) about args next to shell: true. */
function argv(cmd, args) { return needsShell(cmd) ? [[shellCmd(cmd), ...shellArgs(cmd, args)].join(' '), []] : [cmd, args] }

function run(cmd, args, opts = {}) {
  const r = spawnSync(...argv(cmd, args), { stdio: 'inherit', shell: needsShell(cmd), ...opts })
  if (r.error) throw r.error
  return r.status ?? 1
}

function must(cmd, args, opts = {}) {
  const code = run(cmd, args, opts)
  if (code !== 0) fail(`${path.basename(cmd)} ${args.join(' ')} failed with exit code ${code}${opts.cwd ? ` (in ${path.relative(ROOT, opts.cwd) || '.'})` : ''}.`)
}

function capture(cmd, args, opts = {}) {
  try {
    return execFileSync(...argv(cmd, args), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 20000, shell: needsShell(cmd), ...opts }).trim()
  } catch { return null }
}

/** Finds a CLI on PATH. Returns its command name (or .cmd/.exe on Windows) or null. */
function which(name) {
  const r = IS_WIN ? capture('where', [name]) : capture('/bin/sh', ['-c', `command -v ${name}`])
  if (!r) return null
  const lines = r.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  // `where codex` lists the extensionless npm shim first; only .exe/.cmd can be spawned.
  return (IS_WIN ? lines.find((l) => /\.(exe|cmd|bat)$/i.test(l)) : lines[0]) || null
}

function config() {
  const c = readJson(CONFIG_FILE, {})
  return { port: 3000, ...c }
}

function port() { return Number(config().port) || 3000 }
/** Set by `online <url>`: the site runs elsewhere and only the helper runs here. */
function remoteUrl() { return config().onlineUrl || '' }
function siteUrl() { return remoteUrl() || `http://localhost:${port()}` }

function folderSlug() {
  return path.basename(ROOT).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'vault'
}

/** A short id of this folder, so two checkouts both called "vault" never share an autostart entry. */
function folderId() { return createHash('sha256').update(ROOT.toLowerCase()).digest('hex').slice(0, 6) }
function autostartName() { return config().autostartName || `vault-${folderSlug()}-${folderId()}` }
function mcpName() { return config().mcpName || 'vault' }

function portFree(p) {
  return new Promise((resolve) => {
    const srv = net.createServer()
    srv.once('error', () => resolve(false))
    srv.once('listening', () => srv.close(() => resolve(true)))
    srv.listen(p, '127.0.0.1')
  })
}

async function waitForSite(ms = 90000) {
  const until = Date.now() + ms
  while (Date.now() < until) {
    // Another program on the port would answer too; only count it while our supervisor runs.
    if (Date.now() > until - ms + 8000 && !runAlive(runState())) return false
    try {
      const r = await fetch(`${siteUrl()}/api/counts`)
      if (r.status < 500) return true
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 1000))
  }
  return false
}

function pidAlive(pid) {
  if (!pid) return false
  try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' }
}

function runState() { return readJson(STATE_FILE, null) }

/**
 * True when the state file's pid is still this vault's supervisor. After a crash or a
 * reboot the old pid can belong to another program, and trusting it would keep the
 * vault from ever starting again.
 */
function runAlive(state) {
  if (!state || !pidAlive(state.pid)) return false
  if (IS_WIN) return /node/i.test(capture('tasklist', ['/FI', `PID eq ${state.pid}`, '/NH']) ?? '')
  return (capture('ps', ['-p', String(state.pid), '-o', 'command=']) ?? '').includes('vault.mjs')
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Every descendant pid of the given pids (macOS and Linux). */
function descendants(pids) {
  const table = capture('ps', ['-A', '-o', 'pid=,ppid=']) ?? ''
  const kids = new Map()
  for (const line of table.split('\n')) {
    const [pid, ppid] = line.trim().split(/\s+/).map(Number)
    if (!pid) continue
    if (!kids.has(ppid)) kids.set(ppid, [])
    kids.get(ppid).push(pid)
  }
  const out = []
  const queue = [...pids]
  while (queue.length) {
    for (const k of kids.get(queue.shift()) ?? []) { out.push(k); queue.push(k) }
  }
  return out
}

/**
 * Safety net for macOS and Linux: kills anything still running from this folder's helper
 * or site, including research runs the helper started in their own process group. The
 * MCP server is left alone, since an open agent session may be using it.
 */
function sweepStrays() {
  if (IS_WIN) return 0
  const markers = [`${HELPER}${path.sep}`, path.join(WEB, 'node_modules', 'next'), `${fileURLToPath(import.meta.url)} run`]
  let n = 0
  for (const line of (capture('ps', ['-A', '-o', 'pid=,command=']) ?? '').split('\n')) {
    const m = /^\s*(\d+)\s+(.*)$/.exec(line)
    if (!m || Number(m[1]) === process.pid) continue
    if (markers.some((mark) => m[2].includes(mark))) { try { process.kill(Number(m[1]), 'SIGKILL'); n++ } catch { /* gone */ } }
  }
  return n
}

/**
 * Ends the vault MCP servers that agent sessions started from this folder. Uninstall needs
 * it: on Windows a running server keeps the folder from being deleted.
 */
function stopMcpServers() {
  const marker = path.join(MCP, 'start.mjs')
  if (IS_WIN) {
    const lit = marker.toLowerCase().replace(/'/g, "''")
    const ps = `Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -and $_.CommandLine.ToLower().Contains('${lit}') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; $_.ProcessId }`
    const out = capture('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], { timeout: 60000 })
    return (out ?? '').split(/\s+/).filter(Boolean).length
  }
  let n = 0
  for (const line of (capture('ps', ['-A', '-o', 'pid=,command=']) ?? '').split('\n')) {
    const m = /^\s*(\d+)\s+(.*)$/.exec(line)
    if (!m || Number(m[1]) === process.pid || !m[2].includes(marker)) continue
    try { process.kill(Number(m[1]), 'SIGTERM'); n++ } catch { /* gone */ }
  }
  return n
}

function openUrl(url) {
  if (IS_MAC) spawn('open', [url], { detached: true, stdio: 'ignore' }).unref()
  else if (IS_WIN) spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
  else spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref()
}

// ---------- tools check ----------

function checkTools() {
  const major = Number(process.versions.node.split('.')[0])
  const tools = {
    node: process.versions.node,
    git: which('git'),
    claude: which('claude'),
    codex: which('codex'),
    gh: which('gh'),
    chrome: chromePath(),
    python: which(IS_WIN ? 'python' : 'python3'),
    ffmpeg: which('ffmpeg'),
  }
  say(`    Node ${tools.node}${major < 22 ? '  (too old: install Node 22 or newer)' : ''}`)
  say(`    Claude Code: ${tools.claude ? 'yes' : 'no'}   Codex: ${tools.codex ? 'yes' : 'no'}`)
  say(`    gh: ${tools.gh ? 'yes' : 'no (GitHub repo list skipped)'}   Chrome: ${tools.chrome ? 'yes' : 'no (no website screenshots)'}`)
  say(`    python3: ${tools.python ? 'yes' : 'no'}   ffmpeg: ${tools.ffmpeg ? 'yes' : 'no'} (video posters only)`)
  if (major < 22) fail('Node 22 or newer is needed. Install it from https://nodejs.org and run setup again.')
  if (!tools.claude && !tools.codex) fail('The vault researches links with your coding agent. Install Claude Code or Codex first.')
  return tools
}

function chromePath() {
  const candidates = IS_MAC
    ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', path.join(os.homedir(), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome')]
    : IS_WIN
      ? [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean).map((d) => path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe'))
      : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable']
  return candidates.find((p) => existsSync(p)) || null
}

// ---------- config and env ----------

function detectTimeZone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || '' } catch { return '' }
}

/** First free port from `start`, so a fresh vault never fights another app for port 3000. */
async function pickPort(start = 3000) {
  for (let p = start; p < start + 50; p++) if (await portFree(p)) return p
  fail(`No free port between ${start} and ${start + 49}.`)
}

function writeConfig(opts, freePort) {
  const current = readJson(CONFIG_FILE, {})
  const ownerName = opts.name !== undefined ? String(opts.name).trim() : (current.ownerName ?? '')
  const vaultName = opts['vault-name'] !== undefined ? String(opts['vault-name']).trim()
    : current.vaultName ?? (ownerName ? `${ownerName}'s Vault` : 'My Vault')
  let kinds = current.kinds ?? ALL_KINDS
  if (opts.kinds !== undefined) {
    const asked = String(opts.kinds).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
    const alias = { skills: 'skill', repos: 'repo', 'mcp-servers': 'mcp', websites: 'website', images: 'image', videos: 'video', reels: 'reel', posts: 'post', 'x-posts': 'post', x: 'post' }
    kinds = asked.includes('all') ? ALL_KINDS : ALL_KINDS.filter((k) => asked.map((a) => alias[a] ?? a).includes(k))
  }
  const next = {
    ...current,
    ownerName,
    vaultName,
    timeZone: opts['time-zone'] ?? current.timeZone ?? detectTimeZone(),
    kinds,
    importMine: yes(opts['import-mine'], current.importMine ?? true),
    signIn: current.signIn ?? false,
    port: Number(opts.port ?? current.port ?? freePort ?? 3000),
  }
  next.autostartName = opts['autostart-name'] || current.autostartName || `vault-${folderSlug()}-${folderId()}`
  if (opts['mcp-name']) next.mcpName = opts['mcp-name']
  writeFileSync(CONFIG_FILE, `${JSON.stringify(next, null, 2)}\n`)
  return next
}

function writeEnvFiles(tools, opts) {
  const webEnv = readEnv(WEB_ENV)
  const helperEnv = readEnv(HELPER_ENV)
  const token = webEnv.VAULT_HELPER_TOKEN || helperEnv.VAULT_HELPER_TOKEN || randomBytes(32).toString('base64url')
  if (!existsSync(WEB_ENV)) {
    writeFileSync(WEB_ENV, [
      '# Written by scripts/vault.mjs. Local mode: PGlite on disk and uploads in ../.data.',
      'DATABASE_URL=',
      'PGLITE_DIR=../.data/pglite',
      'UPLOADS_DIR=../.data/uploads',
      'BLOB_READ_WRITE_TOKEN=',
      '',
    ].join('\n'))
  }
  writeEnv(WEB_ENV, { VAULT_HELPER_TOKEN: token })
  const research = opts.research || helperEnv.RESEARCH_CLI || (tools.claude ? 'claude' : 'codex')
  if (!existsSync(HELPER_ENV)) writeFileSync(HELPER_ENV, '# Written by scripts/vault.mjs.\n')
  writeEnv(HELPER_ENV, { VAULT_URL: siteUrl(), VAULT_HELPER_TOKEN: token, RESEARCH_CLI: research })
  // Autostart runs without your shell's exports, so a key that Claude Code uses from the shell
  // goes into helper/.env (gitignored, next to the helper token) for the background helper.
  if (process.env.ANTHROPIC_API_KEY && !helperEnv.ANTHROPIC_API_KEY) {
    writeEnv(HELPER_ENV, { ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY })
    say('    Saved your ANTHROPIC_API_KEY in helper/.env so the background helper can use Claude Code.')
  }
  return { token, research }
}

// ---------- install and build ----------

function npmCi(dir) {
  const lock = existsSync(path.join(dir, 'package-lock.json'))
  must(NPM, [lock ? 'ci' : 'install', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: dir })
}

function installAll() {
  for (const dir of [WEB, HELPER, MCP]) {
    step(`Installing ${path.basename(dir)} (npm ci)`)
    npmCi(dir)
  }
}

function build() {
  step('Building the site')
  must(NPM, ['run', 'build'], { cwd: WEB })
}

// ---------- run, start, stop ----------

function helperCommand() {
  const tsx = path.join(HELPER, 'node_modules', 'tsx', 'dist', 'cli.mjs')
  return [process.execPath, [tsx, path.join(HELPER, 'src', 'index.ts')]]
}

function webCommand() {
  const next = path.join(WEB, 'node_modules', 'next', 'dist', 'bin', 'next')
  return [process.execPath, [next, 'start', '-p', String(port()), '-H', '127.0.0.1']]
}

/** Foreground supervisor: starts the site and the helper, restarts either if it exits. */
async function cmdRun() {
  mkdirSync(LOGS, { recursive: true })
  const state = runState()
  if (state && state.pid !== process.pid && runAlive(state)) {
    say(`Already running (pid ${state.pid}) on ${siteUrl()}.`)
    return
  }
  if (!remoteUrl() && !(await portFree(port()))) fail(`Port ${port()} is already in use. Stop whatever uses it, or set another port with: node scripts/vault.mjs setup --port <n>`)
  writeFileSync(STATE_FILE, JSON.stringify({ pid: process.pid, port: port(), started: new Date().toISOString() }))
  const children = new Map()
  let stopping = false
  const launch = (name, [cmd, args], cwd, delay = 0) => {
    setTimeout(() => {
      if (stopping) return
      const log = openSync(path.join(LOGS, `${name}.log`), 'a')
      appendFileSync(path.join(LOGS, `${name}.log`), `\n--- ${new Date().toISOString()} starting ${name}\n`)
      // detached on macOS/Linux: each child leads its own process group, so stop can end the whole tree.
      const child = spawn(cmd, args, { cwd, stdio: ['ignore', log, log], windowsHide: true, detached: !IS_WIN, env: { ...process.env, NODE_ENV: 'production', PORT: String(port()) } })
      children.set(name, child)
      const started = Date.now()
      child.on('exit', (code) => {
        children.delete(name)
        if (stopping) return
        const wait = Date.now() - started < 30000 ? 15000 : 2000
        appendFileSync(path.join(LOGS, `${name}.log`), `--- ${name} exited with ${code}; restarting in ${wait / 1000}s\n`)
        launch(name, name === 'site' ? webCommand() : helperCommand(), cwd, wait)
      })
    }, delay)
  }
  if (!remoteUrl()) launch('site', webCommand(), WEB)
  // The helper talks to the site, so give the site a head start.
  launch('helper', helperCommand(), HELPER, remoteUrl() ? 0 : 4000)
  const shutdown = async () => {
    if (stopping) return
    stopping = true
    const pids = [...children.values()].map((c) => c.pid).filter(Boolean)
    if (IS_WIN) {
      for (const pid of pids) capture('taskkill', ['/PID', String(pid), '/T', '/F'])
    } else {
      // Ask nicely, give the helper 6 seconds to finish, then end every process in the tree.
      const tree = descendants(pids)
      for (const pid of pids) { try { process.kill(-pid, 'SIGTERM') } catch { try { process.kill(pid, 'SIGTERM') } catch { /* gone */ } } }
      const until = Date.now() + 6000
      while (Date.now() < until && children.size) await sleep(200)
      for (const pid of new Set([...tree, ...descendants(pids), ...pids])) { try { process.kill(pid, 'SIGKILL') } catch { /* gone */ } }
      for (const pid of pids) { try { process.kill(-pid, 'SIGKILL') } catch { /* gone */ } }
    }
    try { if (runState()?.pid === process.pid) rmSync(STATE_FILE) } catch { /* fine */ }
    process.exit(0)
  }
  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
  process.on('SIGHUP', shutdown)
  // `stop` on Windows cannot send signals, so it drops a file instead.
  const stopFile = path.join(DATA, 'stop-request')
  setInterval(() => { if (existsSync(stopFile)) { try { rmSync(stopFile) } catch { /* fine */ } shutdown() } }, 1000)
}

async function cmdStart({ quiet = false, remote = Boolean(remoteUrl()) } = {}) {
  const state = runState()
  if (runAlive(state)) {
    if (!quiet) say(`Already running on ${siteUrl()} (pid ${state.pid}).`)
    return true
  }
  mkdirSync(LOGS, { recursive: true })
  if (autostartInstalled()) {
    autostartKick()
  } else {
    const out = openSync(path.join(LOGS, 'run.log'), 'a')
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), 'run'], { cwd: ROOT, detached: true, stdio: ['ignore', out, out], windowsHide: true })
    child.unref()
  }
  if (remote) { if (!quiet) say(`Helper running for ${siteUrl()}. Logs: ${LOGS}`); return true }
  const up = (await waitForSite()) && runAlive(runState())
  if (!up) { warn(`The vault did not start on ${siteUrl()}. Read ${path.join(LOGS, 'run.log')} and ${path.join(LOGS, 'site.log')}.`); process.exitCode = 1; return false }
  if (!quiet) say(`Running on ${siteUrl()}. Logs: ${LOGS}`)
  return true
}

async function cmdStop({ quiet = false } = {}) {
  const state = runState()
  if (!runAlive(state)) {
    const swept = sweepStrays()
    if (!quiet) say(swept ? `Stopped ${swept} leftover process${swept === 1 ? '' : 'es'}.` : 'Not running.')
    try { rmSync(STATE_FILE) } catch { /* fine */ }
    return
  }
  if (IS_WIN) {
    writeFileSync(path.join(DATA, 'stop-request'), '')
  } else {
    try { process.kill(state.pid, 'SIGTERM') } catch { /* gone */ }
  }
  const until = Date.now() + 15000
  while (Date.now() < until && pidAlive(state.pid)) await new Promise((r) => setTimeout(r, 300))
  if (pidAlive(state.pid)) {
    if (IS_WIN) capture('taskkill', ['/PID', String(state.pid), '/T', '/F'])
    else { try { process.kill(state.pid, 'SIGKILL') } catch { /* gone */ } }
  }
  sweepStrays()
  try { rmSync(STATE_FILE) } catch { /* fine */ }
  try { rmSync(path.join(DATA, 'stop-request')) } catch { /* fine */ }
  say('Stopped.')
}

async function cmdStatus() {
  const c = config()
  const state = runState()
  const running = runAlive(state)
  say(`Vault:      ${c.vaultName ?? '(not set up)'}`)
  say(`Folder:     ${ROOT}`)
  say(`Site:       ${siteUrl()} ${running ? `(running, pid ${state.pid})` : '(stopped)'}`)
  say(`Autostart:  ${autostartInstalled() ? autostartName() : 'off'}`)
  say(`Sign-in:    ${c.signIn ? 'passkey' : 'off (only this computer can open it)'}`)
  say(`Logs:       ${LOGS}`)
}

// ---------- autostart ----------

function launchAgentPath() { return path.join(os.homedir(), 'Library', 'LaunchAgents', `local.${autostartName()}.plist`) }

function autostartInstalled() {
  if (IS_MAC) return existsSync(launchAgentPath())
  if (IS_WIN) return capture('schtasks', ['/Query', '/TN', autostartName()]) !== null
  return false
}

function autostartKick() {
  if (IS_MAC) {
    const uid = os.userInfo().uid
    if (capture('launchctl', ['print', `gui/${uid}/local.${autostartName()}`]) === null) {
      capture('launchctl', ['bootstrap', `gui/${uid}`, launchAgentPath()])
    }
    capture('launchctl', ['kickstart', `gui/${uid}/local.${autostartName()}`])
  } else if (IS_WIN) {
    capture('schtasks', ['/Run', '/TN', autostartName()])
  }
}

function xmlEscape(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') }

function cmdAutostartOn() {
  mkdirSync(LOGS, { recursive: true })
  const script = fileURLToPath(import.meta.url)
  if (IS_MAC) {
    const label = `local.${autostartName()}`
    // launchd starts with a bare PATH. Pass this shell's PATH so claude, codex, gh and git are found.
    const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${xmlEscape(label)}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${xmlEscape(process.execPath)}</string>
    <string>${xmlEscape(script)}</string>
    <string>run</string>
  </array>
  <key>WorkingDirectory</key><string>${xmlEscape(ROOT)}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>${xmlEscape(process.env.PATH ?? '/usr/bin:/bin')}</string>
    <key>HOME</key><string>${xmlEscape(os.homedir())}</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>StandardOutPath</key><string>${xmlEscape(path.join(LOGS, 'run.log'))}</string>
  <key>StandardErrorPath</key><string>${xmlEscape(path.join(LOGS, 'run.log'))}</string>
</dict>
</plist>
`
    mkdirSync(path.dirname(launchAgentPath()), { recursive: true })
    writeFileSync(launchAgentPath(), plist)
    const uid = os.userInfo().uid
    capture('launchctl', ['bootout', `gui/${uid}/${label}`])
    const r = spawnSync('launchctl', ['bootstrap', `gui/${uid}`, launchAgentPath()], { encoding: 'utf8' })
    if (r.status !== 0) warn(`launchctl bootstrap said: ${(r.stderr || r.stdout || '').trim()}`)
    say(`    Autostart on: ${launchAgentPath()}`)
    return true
  }
  if (IS_WIN) {
    const name = autostartName()
    const lit = (v) => String(v).replace(/'/g, "''")
    const ps = `
$ErrorActionPreference = 'Stop'
$a = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument '--headless "${lit(process.execPath)}" "${lit(script)}" run' -WorkingDirectory '${lit(ROOT)}'
$t = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\\$env:USERNAME"
$s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 20 -RestartInterval (New-TimeSpan -Minutes 2)
$p = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\\$env:USERNAME" -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName '${lit(name)}' -Action $a -Trigger $t -Settings $s -Principal $p -Description 'Runs the vault site and helper at sign-in.' -Force | Out-Null
`
    const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], { encoding: 'utf8' })
    if (r.status !== 0) { warn(`Could not register the Scheduled Task: ${(r.stderr || r.stdout).trim()}`); return false }
    say(`    Autostart on: Scheduled Task "${name}"`)
    return true
  }
  warn('Autostart is only set up on macOS and Windows.')
  return false
}

function cmdAutostartOff() {
  if (IS_MAC) {
    capture('launchctl', ['bootout', `gui/${os.userInfo().uid}/local.${autostartName()}`])
    try { rmSync(launchAgentPath()) } catch { /* not there */ }
  } else if (IS_WIN) {
    capture('schtasks', ['/Delete', '/TN', autostartName(), '/F'])
  }
  say('    Autostart off.')
}

// ---------- MCP registration ----------

function mcpCommand() {
  // mcp/start.mjs loads tsx from mcp/node_modules; plain node, no shell wrapper.
  return [process.execPath, path.join(MCP, 'start.mjs')]
}

/** Keeps another vault's MCP entry intact: if "vault" is taken by a different folder, use "vault-<folder>". */
function chooseMcpName(claude, codex) {
  const c = readJson(CONFIG_FILE, {})
  if (c.mcpName) return c.mcpName
  const mine = MCP
  const taken = (name) => {
    if (claude) {
      const r = spawnSync(...argv(claude, ['mcp', 'get', name]), { encoding: 'utf8', timeout: 30000, shell: needsShell(claude) })
      const text = `${r.stdout ?? ''}${r.stderr ?? ''}`
      // Only "No MCP server named" means free. Any other failure counts as taken, so we never remove someone else's entry.
      if (r.status === 0 ? !text.includes(mine) : !/No MCP server named/i.test(text)) return true
    }
    const codexToml = readFileSafe(path.join(os.homedir(), '.codex', 'config.toml'))
    const block = new RegExp(`\\[mcp_servers\\.${name}\\]([\\s\\S]*?)(\\n\\[|$)`).exec(codexToml)
    if (block && !block[1].replace(/\\\\/g, '\\').includes(mine)) return true
    return false
  }
  let name = 'vault'
  if (taken(name)) name = `vault-${folderSlug()}`
  if (taken(name)) name = `vault-${randomBytes(3).toString('hex')}`
  if (existsSync(CONFIG_FILE)) writeFileSync(CONFIG_FILE, `${JSON.stringify({ ...c, mcpName: name }, null, 2)}\n`)
  return name
}

function readFileSafe(file) { try { return readFileSync(file, 'utf8') } catch { return '' } }

function cmdMcpOn() {
  const claude0 = which('claude')
  const codex0 = which('codex')
  const name = chooseMcpName(claude0, codex0)
  const cmd = mcpCommand()
  let done = 0
  const claude = which('claude')
  if (claude) {
    capture(claude, ['mcp', 'remove', '--scope', 'user', name])
    const r = spawnSync(...argv(claude, ['mcp', 'add', '--scope', 'user', name, '--', ...cmd]), { encoding: 'utf8', shell: needsShell(claude) })
    if (r.status === 0) { say(`    Claude Code: MCP server "${name}" added (user scope).`); done++ }
    else warn(`Claude Code MCP add failed: ${(r.stderr || r.stdout).trim()}`)
  }
  const codex = which('codex')
  if (codex) {
    capture(codex, ['mcp', 'remove', name])
    const r = spawnSync(...argv(codex, ['mcp', 'add', name, '--', ...cmd]), { encoding: 'utf8', shell: needsShell(codex) })
    if (r.status === 0) { say(`    Codex: MCP server "${name}" added (~/.codex/config.toml).`); done++ }
    else warn(`Codex MCP add failed: ${(r.stderr || r.stdout).trim()}`)
  }
  if (!done) warn('No coding agent CLI found to register the MCP server with.')
  return done > 0
}

function cmdMcpOff() {
  const name = mcpName()
  const claude = which('claude')
  if (claude) { capture(claude, ['mcp', 'remove', '--scope', 'user', name]); say(`    Claude Code: MCP server "${name}" removed.`) }
  const codex = which('codex')
  if (codex) { capture(codex, ['mcp', 'remove', name]); say(`    Codex: MCP server "${name}" removed.`) }
}

// ---------- skills ----------

/** The two skills from Maximilian's catalog that setup can install, downloaded from their authors' repos at a pinned commit. */
const CATALOG_SKILLS = [
  { name: 'impeccable', title: 'Impeccable', author: 'Paul Bakaus', repo: 'pbakaus/impeccable', commit: 'fd00b34ef636a3b69b82e500b18370664dc9274e',
    dirs: { claude: '.claude/skills/impeccable', codex: '.agents/skills/impeccable' }, extra: ['LICENSE', 'NOTICE.md'] },
  { name: 'stageshow', title: 'Stageshow', author: 'Benji Taylor', repo: 'benjitaylor/skills', commit: '299140fafd08df55a9c234e610c3f64af3f45531',
    dirs: { claude: 'stageshow', codex: 'stageshow' }, extra: [] },
]
/** Setup writes this file into every skill folder it installs; uninstall removes only folders whose file names this vault. */
const SKILL_MARKER = '.vault-setup'

/** The skills folders of the coding agents on this computer. VAULT_CLAUDE_SKILLS and VAULT_CODEX_SKILLS point them elsewhere, for tests. */
function skillTargets() {
  const out = []
  const claudeHome = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')
  const codexHome = process.env.CODEX_HOME || path.join(os.homedir(), '.codex')
  if (process.env.VAULT_CLAUDE_SKILLS || which('claude') || existsSync(claudeHome)) out.push({ agent: 'claude', label: 'Claude Code', dir: process.env.VAULT_CLAUDE_SKILLS || path.join(claudeHome, 'skills') })
  if (process.env.VAULT_CODEX_SKILLS || which('codex') || existsSync(codexHome)) out.push({ agent: 'codex', label: 'Codex', dir: process.env.VAULT_CODEX_SKILLS || path.join(codexHome, 'skills') })
  return out
}

/** Whether this vault's setup installed the skill folder at dir. */
function ownSkill(dir) { return readJson(path.join(dir, SKILL_MARKER), null)?.root === ROOT }

function markSkill(dir, info) { writeFileSync(path.join(dir, SKILL_MARKER), `${JSON.stringify({ root: ROOT, ...info }, null, 2)}\n`) }

/** Writes the /vault skill, made for this vault, into each agent's skills folder. Leaves a vault skill it did not write alone. */
function installVaultSkill() {
  const c = config()
  const text = readFileSync(path.join(ROOT, 'templates', 'vault-skill', 'SKILL.md'), 'utf8')
    .replaceAll('{{VAULT_NAME}}', c.vaultName || 'My Vault').replaceAll('{{SITE_URL}}', siteUrl())
    .replaceAll('{{MCP_NAME}}', mcpName()).replaceAll('{{ROOT}}', ROOT)
  const targets = skillTargets()
  if (!targets.length) warn('Neither Claude Code nor Codex has a skills folder on this computer, so the vault skill was not installed.')
  for (const t of targets) {
    const dir = path.join(t.dir, 'vault')
    if (existsSync(dir) && !ownSkill(dir)) { say(`    ${t.label}: a "vault" skill already exists in ${t.dir}. Setup left it as it is.`); continue }
    mkdirSync(dir, { recursive: true })
    writeFileSync(path.join(dir, 'SKILL.md'), text)
    markSkill(dir, { skill: 'vault' })
    say(`    ${t.label}: installed the "vault" skill in ${dir}`)
  }
}

/** Downloads Impeccable and Stageshow at their pinned commits into each agent's skills folder. Skips a name that is already taken. */
async function installCatalogSkills() {
  const targets = skillTargets()
  if (!targets.length) { warn('Neither Claude Code nor Codex has a skills folder on this computer, so Impeccable and Stageshow were not installed.'); return }
  // Windows has bsdtar in System32. Running it inside the work folder keeps drive letters out of its arguments.
  const winTar = IS_WIN ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : null
  const tar = winTar && existsSync(winTar) ? winTar : which('tar')
  if (!tar) { warn('tar is missing, so Impeccable and Stageshow were not installed.'); return }
  for (const s of CATALOG_SKILLS) {
    const wanted = targets.filter((t) => {
      const dir = path.join(t.dir, s.name)
      if (!existsSync(dir) || ownSkill(dir)) return true
      say(`    ${t.label}: a "${s.name}" skill already exists in ${t.dir}. Setup left it as it is.`)
      return false
    })
    if (!wanted.length) continue
    const work = path.join(DATA, 'skill-download')
    rmSync(work, { recursive: true, force: true })
    mkdirSync(work, { recursive: true })
    try {
      const res = await fetch(`https://codeload.github.com/${s.repo}/tar.gz/${s.commit}`)
      if (!res.ok) throw new Error(`GitHub answered ${res.status}`)
      writeFileSync(path.join(work, 'skill.tar.gz'), Buffer.from(await res.arrayBuffer()))
      const top = `${s.repo.split('/')[1]}-${s.commit}`
      const dirs = [...new Set(wanted.map((t) => s.dirs[t.agent]))]
      const untar = spawnSync(tar, ['-xzf', 'skill.tar.gz', ...dirs.map((d) => `${top}/${d}`)], { cwd: work, encoding: 'utf8', stdio: ['ignore', 'ignore', 'pipe'] })
      if (s.extra.length) spawnSync(tar, ['-xzf', 'skill.tar.gz', ...s.extra.map((f) => `${top}/${f}`)], { cwd: work, stdio: 'ignore' })
      for (const t of wanted) {
        const src = path.join(work, top, ...s.dirs[t.agent].split('/'))
        if (!existsSync(path.join(src, 'SKILL.md'))) throw new Error(`the download has no ${s.dirs[t.agent]}/SKILL.md${untar.stderr?.trim() ? ` (tar: ${untar.stderr.trim().split('\n')[0]})` : ''}`)
        const dest = path.join(t.dir, s.name)
        rmSync(dest, { recursive: true, force: true })
        mkdirSync(t.dir, { recursive: true })
        cpSync(src, dest, { recursive: true })
        for (const f of s.extra) {
          const from = path.join(work, top, f)
          if (existsSync(from) && !existsSync(path.join(dest, f))) cpSync(from, path.join(dest, f))
        }
        markSkill(dest, { skill: s.name, repo: s.repo, commit: s.commit })
        say(`    ${t.label}: installed ${s.title} by ${s.author} in ${dest}`)
      }
    } catch (error) {
      warn(`Could not install ${s.title}: ${error.message}`)
    } finally {
      rmSync(work, { recursive: true, force: true })
    }
  }
}

/** Removes the skill folders this vault's setup installed, and nothing else. */
function removeInstalledSkills() {
  let n = 0
  for (const t of skillTargets()) {
    for (const name of ['vault', ...CATALOG_SKILLS.map((s) => s.name)]) {
      const dir = path.join(t.dir, name)
      if (!existsSync(dir) || !ownSkill(dir)) continue
      rmSync(dir, { recursive: true, force: true })
      say(`    ${t.label}: removed the "${name}" skill`)
      n++
    }
  }
  if (!n) say('    No skills to remove.')
}

// ---------- links and catalog ----------

function cmdAdd(urls) {
  const list = urls.flatMap((u) => u.split(/[\s,]+/)).filter((u) => /^https?:\/\//i.test(u))
  if (!list.length) { say('No links given.'); return }
  for (const url of list) {
    const code = run(NPM, ['run', '--silent', 'add', '--', url], { cwd: HELPER })
    if (code !== 0) warn(`Could not queue ${url}`)
  }
}

function cmdCatalog() {
  if (!existsSync(CATALOG_FILE)) { warn('Maximilian\'s catalog is not in this copy of the repo.'); return }
  must(NPM, ['run', '--silent', 'catalog', '--', '--file', CATALOG_FILE], { cwd: HELPER })
}

function catalogItems() {
  const raw = readJson(CATALOG_FILE, null)
  if (!raw) return null
  return Array.isArray(raw) ? raw : Array.isArray(raw.items) ? raw.items : []
}

function cmdCatalogInfo() {
  const items = catalogItems()?.filter((it) => it && it.source_url)
  if (!items) { say('No catalog in this copy of the repo.'); return }
  const counts = {}
  for (const it of items) counts[it.kind ?? 'other'] = (counts[it.kind ?? 'other'] ?? 0) + 1
  const many = { website: 'websites', image: 'images', video: 'videos', repo: 'repos', skill: 'skills', mcp: 'MCP servers', reel: 'reels', post: 'X posts' }
  const parts = Object.entries(counts).map(([k, n]) => `${n} ${n === 1 ? (many[k] ?? k).replace(/s$/, '') : (many[k] ?? k)}`)
  say(`Maximilian's catalog: ${parts.join(', ')}`)
}

async function cmdOnline(url) {
  if (!/^https:\/\//.test(url ?? '')) fail('Give the online address, for example: node scripts/vault.mjs online https://ana-vault.vercel.app')
  const c = readJson(CONFIG_FILE, null)
  if (!c) fail('Run setup first.')
  await cmdStop()
  c.onlineUrl = url.replace(/\/+$/, '')
  writeFileSync(CONFIG_FILE, `${JSON.stringify(c, null, 2)}\n`)
  writeEnv(HELPER_ENV, { VAULT_URL: c.onlineUrl })
  await cmdStart({ quiet: true, remote: true })
  say(`The helper now works for ${c.onlineUrl}. The local site is stopped.`)
}

async function cmdLocal() {
  const c = readJson(CONFIG_FILE, null)
  if (!c) fail('Run setup first.')
  await cmdStop()
  delete c.onlineUrl
  writeFileSync(CONFIG_FILE, `${JSON.stringify(c, null, 2)}\n`)
  writeEnv(HELPER_ENV, { VAULT_URL: `http://localhost:${Number(c.port) || 3000}` })
  await cmdStart()
}

// ---------- setup ----------

async function cmdSetup(opts) {
  step('Checking tools')
  const tools = checkTools()
  step('Writing vault.config.json and the .env files')
  // Stop an earlier run first so its port counts as free for this vault.
  await cmdStop({ quiet: true })
  const current = readJson(CONFIG_FILE, {})
  const freePort = opts.port || current.port ? undefined : await pickPort(3000)
  if (freePort && freePort !== 3000) say(`    Port 3000 is taken, so this vault uses port ${freePort}.`)
  const c = writeConfig(opts, freePort)
  const env = writeEnvFiles(tools, opts)
  say(`    ${c.vaultName}: ${c.kinds.join(', ')}; Mine import ${c.importMine ? 'on' : 'off'}; port ${c.port}; research with ${env.research}`)
  if (!yes(opts['skip-install'], false)) installAll()
  build()
  if (yes(opts.autostart, true)) {
    step('Turning on autostart')
    cmdAutostartOn()
  }
  step('Starting the site and the helper')
  const up = await cmdStart()
  if (!up) fail(`The site did not start. Read ${path.join(LOGS, 'site.log')}.`)
  if (yes(opts.mcp, true)) {
    step('Registering the MCP server with your coding agent')
    cmdMcpOn()
  }
  if (yes(opts.skill, true)) {
    step('Installing the vault skill')
    installVaultSkill()
  }
  if (yes(opts.catalog, false)) {
    step('Loading Maximilian\'s catalog')
    cmdCatalog()
    if (yes(opts['catalog-skills'], false)) {
      step('Installing Impeccable and Stageshow')
      await installCatalogSkills()
    }
  }
  if (opts.links) {
    step('Saving your first links')
    cmdAdd([opts.links])
  }
  if (yes(opts.open, true)) openUrl(siteUrl())
  step('Done')
  say(`    Your vault: ${siteUrl()}`)
  say('    The helper researches links while this computer is on. Links saved while it is off wait in the queue.')
}

async function cmdUpdate() {
  step('Stopping')
  await cmdStop()
  step('Pulling the latest code')
  must('git', ['pull', '--ff-only'], { cwd: ROOT })
  installAll()
  build()
  step('Updating the database')
  must(NPM, ['run', 'migrate'], { cwd: WEB })
  if (existsSync(CONFIG_FILE) && autostartInstalled() && IS_MAC) cmdAutostartOn()
  step('Starting')
  await cmdStart()
  step('Updating the vault skill')
  installVaultSkill()
}

async function cmdUninstall() {
  step('Stopping the site and the helper')
  await cmdStop()
  step('Removing autostart')
  cmdAutostartOff()
  step('Removing the MCP server registration')
  cmdMcpOff()
  const ended = stopMcpServers()
  if (ended) say(`    Ended ${ended} vault MCP server${ended === 1 ? '' : 's'} that open agent sessions were using.`)
  step('Removing the skills setup installed')
  removeInstalledSkills()
  say(`\nThe vault is stopped. Your data is still in ${DATA} and your settings in ${CONFIG_FILE}.`)
  say(`Delete the folder ${ROOT} to remove everything.`)
}

async function cmdSignin(on) {
  const c = readJson(CONFIG_FILE, null)
  if (!c) fail('Run setup first.')
  c.signIn = on
  writeFileSync(CONFIG_FILE, `${JSON.stringify(c, null, 2)}\n`)
  await cmdStop()
  build()
  await cmdStart()
  if (on) {
    step('Your one-time setup code (valid 10 minutes)')
    must(NPM, ['run', '--silent', 'setup-code'], { cwd: HELPER })
    say(`\nOpen ${siteUrl()}, enter the code and create a passkey with Touch ID, Windows Hello or your phone.`)
  } else say('Passkey sign-in is off. The vault now opens only on this computer.')
}

function help() {
  say(`Usage: node scripts/vault.mjs <command>

Commands: setup, start, stop, status, run, add <url>..., catalog, catalog-info,
          autostart on|off, mcp on|off, skills on|catalog|off, signin on|off, online <url>,
          local, update, uninstall

Setup options (all optional; setup keeps earlier answers):
  --name "Ana"                 your first name
  --vault-name "Ana's Vault"   the site's name (default: "<name>'s Vault")
  --kinds skill,repo,mcp,website,image,video,reel,post,notebook   or "all"
  --import-mine yes|no         import this computer's skills, repos and MCP servers into Mine
  --catalog yes|no             load Maximilian's catalog (default no)
  --catalog-skills yes|no      with the catalog, install its skills Impeccable and Stageshow (default no)
  --links "<url> <url>"        first links to save
  --port 3000                  local port
  --time-zone Europe/Lisbon    default: this computer's zone
  --research claude|codex      which CLI researches links (default: claude if installed)
  --autostart yes|no           start at sign-in (default yes)
  --mcp yes|no                 register the MCP server with Claude Code and Codex (default yes)
  --skill yes|no               install the vault skill for Claude Code and Codex (default yes)
  --open yes|no                open the site at the end (default yes)
  --autostart-name <name>      Scheduled Task / launchd name (default vault-<folder>)
  --mcp-name <name>            MCP server name (default vault)
  --skip-install yes           skip npm ci`)
}

// ---------- main ----------

const args = parseArgs(process.argv.slice(2))
const [command, ...rest] = args._
switch (command) {
  case 'setup': await cmdSetup(args); break
  case 'start': await cmdStart(); break
  case 'stop': await cmdStop(); break
  case 'restart': await cmdStop(); await cmdStart(); break
  case 'status': await cmdStatus(); break
  case 'run': await cmdRun(); break
  case 'add': cmdAdd(rest); break
  case 'catalog': cmdCatalog(); break
  case 'catalog-info': cmdCatalogInfo(); break
  case 'online': await cmdOnline(rest[0]); break
  case 'local': await cmdLocal(); break
  case 'autostart': rest[0] === 'off' ? cmdAutostartOff() : cmdAutostartOn(); break
  case 'mcp': rest[0] === 'off' ? cmdMcpOff() : cmdMcpOn(); break
  case 'skills': rest[0] === 'off' ? removeInstalledSkills() : rest[0] === 'catalog' ? await installCatalogSkills() : installVaultSkill(); break
  case 'signin': await cmdSignin(rest[0] !== 'off'); break
  case 'update': await cmdUpdate(); break
  case 'uninstall': await cmdUninstall(); break
  default: help()
}
