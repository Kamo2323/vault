# Vault helper

The helper runs on your own computer (macOS, Windows or Linux, Node 24). It picks up
links you send to the vault, researches them with Claude Code or Codex, and every ten
minutes syncs "Mine" (your installed skills, MCP servers and git repositories) into
the site. Install inside this folder with `npm ci` and fill in `.env` using
`.env.example`. Keep the machine token private.

```
npm run doctor     # what is installed and which research CLI will be used
npm start          # run the helper
npm run setup-code
npm run sync
npm run add -- https://github.com/excalidraw/excalidraw
npm test
npx tsc --noEmit
```

`doctor` prints one line per tool and exits 1 only when neither Claude Code nor Codex
is installed. Owner name, vault name and `importMine` come from `vault.config.json` at
the repo root (`VAULT_CONFIG` overrides the path). With `importMine: false` the helper
never syncs Mine.

## Research CLI

`RESEARCH_CLI=claude|codex` picks one. Left empty, the helper uses Claude Code when it
is installed, else Codex, else jobs fail with "Install Claude Code or Codex".

- Claude Code (`claude -p`) runs with hooks off, user settings ignored, an empty strict
  MCP config, `--tools` limiting the tool set and `--permission-mode dontAsk`. Visual
  jobs may Read only their own job folder. Explicit denials cover the helper's `.env`,
  `.data` and `src`, the repo's `web/.env*` and `.data`, and `~/.ssh`, `~/.aws`,
  `~/.claude`, `~/.claude.json`, `~/.codex`, `~/.config` and `~/.gnupg`. A subscription
  login or `ANTHROPIC_API_KEY` both work.
- Codex (`codex exec`) runs ephemeral with a read-only sandbox, no user config or
  rules, and its shell, code, sub-agent, plugin, app, browser, hook and memory features
  turned off. Web search is on only for jobs that research the web. Instead of a Read
  tool, a visual job's screenshots are attached to the prompt as images. The JSON schema
  is converted to OpenAI's strict form.

Untrusted page text always travels inside nonce-fenced data blocks. Prompts go over
stdin when long (Claude) or always (Codex).

## Optional tools

Each missing tool logs one line and skips its feature:

- `gh` missing or logged out: Mine skips your GitHub repository list, and GitHub links
  use the public GitHub API.
- Google Chrome missing: websites are filed from research alone, without screenshots.
- `python3` with `yt-dlp` missing: video pages are filed as links without details or a
  poster. YouTube and Vimeo still embed.
- `ffmpeg` missing: direct video files are filed without a poster.

Reels (Instagram, TikTok, YouTube Shorts) are saved as links with the page's title,
description and thumbnail plus a short research run. Nothing is downloaded or
transcribed.

## Mine sync

Scanners read `~/.claude/skills`, `~/.claude/plugins/installed_plugins.json`,
`~/.claude.json`, the git repositories directly inside each `REPO_ROOTS` folder, and
`gh repo list`. A source that does not exist scans as empty; one that exists but
cannot be read stops the sync. A kind whose count drops by more than half is not
posted. Last successful counts live in `.data/sync-state.json`.

## Processes and limits

Jobs have a ten-minute watchdog; websites also have an overall deadline. On macOS and
Linux every killable child starts its own process group, and a timeout kills the whole
group (`taskkill /T` on Windows). Public-URL checks guard classification, every
download redirect and every website request. Downloads are capped at 8 MB; uploads and
JSON bodies stay below 4 MB. Every child process gets an environment without the
helper token.

Usage is appended to `.data/usage.jsonl`. `.work/` holds temporary job files. Both
folders are ignored by git. Scripts under `tests/manual/` are excluded from the unit
suite and spend real usage; run them deliberately.
