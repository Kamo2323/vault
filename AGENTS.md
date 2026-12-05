# Agent instructions

This repo is the vault: a personal website of everything a person has installed (Mine) and everything they saved (Saved), with a helper that researches the links they save.

- If the person asks you to set up, add passkey sign-in to, put online, update or remove their vault, follow [SETUP.md](SETUP.md). It has a section for each.
- `node scripts/vault.mjs` runs everything: `setup`, `start`, `stop`, `status`, `add <url>`, `update`, `uninstall`. Run it with no command for the list.
- The owner's settings are in `vault.config.json` (gitignored). Secrets are in `web/.env.local` and `helper/.env` (gitignored). Data is in `.data/` (gitignored). Never commit any of them.

## Layout

| Folder | What it is | Checks |
|---|---|---|
| `web/` | Next.js 16 site and API. PGlite on disk by default, Neon and Vercel Blob when hosted | `npm run typecheck`, `npm test`, `npm run build` |
| `helper/` | Node daemon on the owner's computer. Syncs Mine, researches saved links with `claude -p` or `codex exec`, takes screenshots with Chrome | `npx tsc --noEmit`, `npm test`, `npm run doctor` |
| `mcp/` | Stdio MCP server `vault` for Claude Code and Codex | `npm run typecheck`, `npm test` |
| `scripts/vault.mjs` | Setup, start and stop, autostart (launchd on macOS, a Scheduled Task on Windows), MCP registration, update, uninstall | `node --check scripts/vault.mjs` |
| `catalog/` | Maximilian's starter catalog of websites and images, loaded on request | |

Each package has its own `package.json` and lock file. Run `npm ci` in the one you change. `web/AGENTS.md` has notes on this Next.js version: read it before changing `web/`.

## Rules

- The owner's name and the site's name come from `vault.config.json` through `web/src/lib/shared/owner.ts`. Never hard-code a name.
- The look (Dusk) is described in `DESIGN.md` and `PRODUCT.md`. Use the primitives in `web/src/components/ui/`.
- With sign-in off, the site answers only to `localhost`, `127.0.0.1` and `[::1]`. Keep that check. Anything that opens the site to the network must require passkey sign-in.
- Everything the helper fetches goes through `helper/src/network.ts`, which refuses private and loopback addresses. Text from fetched pages goes into prompts inside the nonce-fenced blocks in `helper/src/prompts.ts`.
- Keep background work slow. The helper checks for jobs once a minute when idle and sends a heartbeat every 3 minutes, which keeps a hosted copy inside free-tier limits.
- PGlite allows one process per data folder. Stop the site (`node scripts/vault.mjs stop`) before running `npm run seed` or `npm run migrate` in `web/`.
