// Dev fixture data so the UI can be built and judged before the helper runs.
// Run with the dev server STOPPED (PGlite allows one process per data dir):
//   npm run seed            -> adds fixtures (mine fixtures use local_key "seed:*")
//   npm run seed -- --reset -> wipes items/jobs/messages first
// The helper's first real sync replaces every mine fixture (seed:* keys are
// not in the PC scan, so sync removes them).

import { getDb } from '../src/lib/server/db'
import { insertItem } from '../src/lib/server/items'
import { matchKeysFor } from '../src/lib/shared/match-keys'
import type { MineItemInput, NewItem } from '../src/lib/types'

const skillBody = (name: string, what: string) =>
  `## What it does\n\n${what}\n\n## When it kicks in\n\nWhen you ask Claude to ${what.toLowerCase().replace(/\.$/, '')}.\n\n## Where it lives\n\n\`~/.claude/skills/${name}/SKILL.md\``

// Plain made-up fixtures: no real people, brands, screenshots or machine paths.
// Covers are left empty so the site draws its own generated ones.
const mine: MineItemInput[] = [
  ['meeting-notes', 'Your skills', 'Meeting notes', 'Turns a rough transcript into tidy notes with actions.'],
  ['changelog', 'Your skills', 'Changelog writer', 'Writes a changelog entry from the commits since the last tag.'],
  ['screenshot-review', 'Your skills', 'Screenshot review', 'Looks at a screenshot of a page and lists what to fix.'],
  ['brainstorming', 'example-plugin', 'Brainstorming', 'Finds out what you actually want before anything gets built.'],
  ['writing-plans', 'example-plugin', 'Writing plans', 'Turns a design into a step-by-step plan another engineer can follow.'],
  ['debugging', 'example-plugin', 'Systematic debugging', 'Finds the root cause of a bug before proposing a fix.'],
].map(([name, group, title, what]) => ({
  local_key: `seed:skill:${name}`,
  kind: 'skill' as const,
  title,
  tagline: what,
  description: `${what} ${group === 'Your skills' ? 'One of your own skills.' : `Comes with the ${group} plugin.`}`,
  body_md: skillBody(name, what),
  cover_url: null,
  meta: { group, local_path: group === 'Your skills' ? `~/.claude/skills/${name}` : undefined },
  match_keys: matchKeysFor({ skill_name: name }),
}))

const repos: MineItemInput[] = [
  ['notes-app', 'A small desktop notes app.', ['TypeScript', 'Electron', 'React'], 'npm run dev', '2026-11-12T18:00:00Z'],
  ['photo-sorter', 'Sorts a folder of photos by date and place.', ['Python'], 'python sort.py', '2026-11-10T12:00:00Z'],
  ['home-dashboard', 'A dashboard for the things around the house.', ['TypeScript', 'Next.js'], 'npm run dev', '2026-11-01T10:00:00Z'],
].map(([name, what, stack, run, at]) => ({
  local_key: `seed:repo:${name}`,
  kind: 'repo' as const,
  title: name as string,
  tagline: what as string,
  description: `${what} Lives in ~/code/${name}.`,
  body_md: `# ${name}\n\n${what}\n\n## What it does\n\n- Feature one\n- Feature two\n- Feature three\n\n## How to run it\n\n\`\`\`\n${run}\n\`\`\``,
  cover_url: null,
  meta: { local_path: `~/code/${name}`, stack: stack as string[], run_command: run as string, last_commit_at: at as string },
  match_keys: matchKeysFor({ github_full_name: `example/${String(name)}` }),
}))

const mcps: MineItemInput[] = [
  ['files', 'Claude Code', 'Reads and writes files in folders you allow.'],
  ['web-search', 'Claude Code', 'Searches the web and returns the top results.'],
  ['memory', 'example-plugin', 'Remembers facts about you across sessions.'],
].map(([name, group, what]) => ({
  local_key: `seed:mcp:${name}`,
  kind: 'mcp' as const,
  title: name,
  tagline: what,
  description: what,
  body_md: `## ${name}\n\n${what}`,
  cover_url: null,
  meta: { group },
  match_keys: matchKeysFor({ mcp_name: name }),
}))

const saved: NewItem[] = [
  {
    kind: 'skill',
    title: 'Diagram sketcher',
    tagline: 'Turns a prompt into a hand-drawn diagram',
    description: 'A Claude skill that writes diagram files from a plain description, so architecture sketches and flows come out looking hand-drawn.',
    body_md: '## What it does\n\nWrites diagram files from a description.\n\n## Why you saved it\n\nSeen in a short video.',
    cover_url: null,
    source_url: 'https://example.com/skills/diagram-sketcher',
    source_platform: 'web',
    tags: ['diagrams', 'docs'],
    meta: { install_prompt: 'Install the diagram-sketcher skill from its repo into ~/.claude/skills and confirm it loads.' },
    match_keys: matchKeysFor({ skill_name: 'diagram-sketcher' }),
  },
  {
    kind: 'repo',
    title: 'example/ui-kit',
    tagline: 'Copy-paste React components you own',
    description: 'Plain components you copy into your app and change as you like.',
    cover_url: null,
    source_url: 'https://github.com/example/ui-kit',
    source_platform: 'github',
    tags: ['react', 'ui'],
    meta: { install_prompt: 'Add example/ui-kit to my current project.', stack: ['TypeScript', 'React'] },
    match_keys: matchKeysFor({ source_url: 'https://github.com/example/ui-kit' }),
  },
  {
    kind: 'mcp',
    title: 'Docs lookup',
    tagline: 'Up-to-date library docs inside Claude',
    description: 'An MCP server that pulls current documentation for a library into the prompt.',
    cover_url: null,
    source_url: 'https://example.com/mcp/docs-lookup',
    source_platform: 'web',
    tags: ['docs'],
    meta: { install_prompt: 'Add the docs-lookup MCP server to Claude Code.' },
    match_keys: matchKeysFor({ source_url: 'https://example.com/mcp/docs-lookup', mcp_name: 'docs-lookup' }),
  },
  ...(
    [
      ['Studio landing page', 'https://example.com/studio', 'Near-black page with thin hairlines and one accent colour.', ['#08090a', '#f7f8f8', '#5e6ad2']],
      ['Bakery homepage', 'https://example.org/bakery', 'Warm cream background, a serif headline and big photos.', ['#fff8ef', '#3b2a1a', '#d98c4a']],
    ] as const
  ).map(
    ([title, url, notes, palette]): NewItem => ({
      kind: 'website',
      title,
      tagline: notes,
      description: `${title}. ${notes}`,
      cover_url: null,
      source_url: url,
      source_platform: 'web',
      tags: ['landing page'],
      meta: { palette: [...palette], fonts: ['Inter'], layout_notes: notes },
      match_keys: matchKeysFor({ source_url: url }),
    }),
  ),
  ...(
    [
      ['Colour ribbon', 'A fluid gradient ribbon, warm to cool.', ['#ff7a59', '#ffb36b', '#c86dd7']],
      ['Blue glow', 'A soft blue glow on black.', ['#000000', '#0099ff']],
    ] as const
  ).map(
    ([title, what, palette]): NewItem => ({
      kind: 'image',
      title,
      tagline: what,
      description: what,
      cover_url: null,
      cover_alt: what,
      source_url: null,
      source_platform: 'other',
      tags: ['reference'],
      meta: { palette: [...palette], layout_notes: what },
      match_keys: [],
    }),
  ),
]

async function main() {
  const db = await getDb()
  if (process.argv.includes('--reset')) {
    for (const t of ['items', 'jobs', 'messages']) await db.query(`DELETE FROM ${t}`)
    console.log('reset items, jobs, messages')
  }
  let n = 0
  for (const m of [...mine, ...repos, ...mcps]) {
    await insertItem('mine', { ...m, cover_url: m.cover_url, local_key: m.local_key })
    n++
  }
  for (const s of saved) {
    await insertItem('saved', s)
    n++
  }
  console.log(`seeded ${n} items`)
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e)
    process.exit(1)
  },
)
