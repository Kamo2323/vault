# Vault

A website on your own computer that keeps everything you have installed for your coding agent and everything you save for later: skills, repos, MCP servers, websites, images, videos, reels, X posts and a notebook. You paste a link, your coding agent researches it and files it with a screenshot, a palette and a write-up.

![Maximilian's vault, home page](docs/home.jpg)

Paste this into Claude Code or Codex:

```
Set up my vault: clone github.com/Kamo2323/vault and follow SETUP.md
```

![Setting up a fresh vault, then the finished site](docs/setup.gif)

## What you get

- **Mine** lists what is installed on your computer: your skills, your repos (local folders and GitHub) and your MCP servers. The helper keeps it in step every 10 minutes. For each repo and each skill you wrote, it sends the README or skill file to your agent CLI, which writes a one-page summary. The first import takes about 10 minutes, longer with many repos.
- **Saved** holds what you came across and kept: skills, repos, MCP servers, websites, images, videos, reels and X posts, plus one notebook page. Every item has an image, a headline, a one-line summary and its source. Websites and images also get their colour palette, fonts and a note on why they look good.
- A chat box on every page. Paste a link to save it, write `note: ...` to add a line to the notebook, or ask a question about your vault.
- "Copy for Claude" on every item and list, which copies it as Markdown for your agent.
- The Dusk design from Maximilian's own vault. Every copy looks the same. Only the name changes.

## How setup works

Your agent clones the repo and asks you five questions in the chat:

1. What should the vault be called? The default is "[your name]'s Vault".
2. What do you want to store? A tick list of the kinds, plus Maximilian's catalog and two skills from it. Unticked kinds are hidden.
3. Import the skills and MCP servers already installed on this computer into Mine?
4. Do you want to put it online now, and where?
5. Paste 1 to 3 links to save as your first items. You can skip this one.

Then it installs everything, starts the site and the helper, makes them start when you sign in, connects the vault to your agent with an MCP server and a `vault` skill, and opens the site. It takes about five minutes. Setup asks for no accounts and no API keys.

## What it needs

Required:

- macOS or Windows. Linux may work but is not tested.
- Node 22 or newer, and Git.
- Claude Code or Codex, signed in. Claude Code also works with an `ANTHROPIC_API_KEY`. The helper researches links with `claude -p`, or with `codex exec` when Claude Code is not installed.

Optional, each one adds a feature and setup tells you which are missing:

- Google Chrome: screenshots of saved websites.
- The GitHub CLI `gh`, signed in: your GitHub repos in Mine.
- `python3` with `yt-dlp`, and `ffmpeg`: poster frames for saved videos.

Reels are saved as links. The helper does not download or transcribe them.

## How your agent uses it

Setup registers the vault's MCP server with Claude Code (`claude mcp add --scope user`) and with Codex (`~/.codex/config.toml`). Restart your agent once, then it has six tools:

| Tool | What it does |
|---|---|
| `search_vault` | Searches Mine and Saved |
| `list_vault` | Lists one kind, for example your saved MCP servers |
| `get_vault_item` | Reads one item's full write-up |
| `design_references` | Returns saved websites, images and videos with palettes, fonts and image links |
| `read_notebook` | Reads your notebook |
| `add_to_vault` | Saves a link for the helper to research |

Setup also installs a `vault` skill into `~/.claude/skills` and `~/.codex/skills`, written for your vault's name. It tells your agent when to reach for these tools, for example to pull design references before UI work. Type `/vault` to call it. If you already have a skill called `vault`, setup leaves it alone.

Things to ask your agent:

- "Find a design reference in my vault for a pricing page and use its palette."
- "Which MCP servers have I saved but not installed?"
- "Save https://github.com/modelcontextprotocol/servers to my vault."

## Where it runs

The site and the helper run on your computer and start when you sign in. Your data stays in the repo folder, in `.data/`. The site has no sign-in and opens only on this computer, at http://localhost:3000.

The helper only runs while your computer is on. Links you save while it is off wait in the queue and get researched when it is back.

## Put it online

Set up passkey sign-in first. An online vault without it would be open to anyone. Until sign-in is on, the site refuses every request that does not come from your own computer.

Tell your agent:

```
Add passkey sign-in to my vault
```

Then tell it where to host the vault. The tested path is Vercel for the site, Neon for the database and Vercel Blob for images. All three have free plans. The helper keeps running on your computer and works for the online site. [SETUP.md](SETUP.md#put-the-vault-online) has the steps your agent follows.

## Update

```
Tell your agent: update my vault
```

It pulls the latest code, installs, rebuilds, updates the database and restarts the site and the helper. Your settings and data stay.

## Remove

```
Tell your agent: remove my vault
```

It stops the site and the helper, removes autostart, the MCP registration and the skills setup installed, and asks before it deletes your data.

## Maximilian's catalog

Maximilian keeps his own vault and picked his favourite saves as a starter set: 7 websites, 128 images in 14 sets, 22 videos and 2 skills, most of them design references. Setup offers it as the last line of question 2. The catalog holds links and write-ups only. When you load it, the helper takes fresh screenshots of the websites on your computer and loads the images from their original addresses. Links that no longer work are skipped. Each item shows a small "From Maximilian's Vault" credit that links to [his X profile](https://x.com/SnooptyX).

To load it later: `node scripts/vault.mjs catalog`.

The two skills in the catalog are other people's work, and setup offers to install them into your skills folder when you load the catalog:

- [Impeccable](https://github.com/pbakaus/impeccable) by Paul Bakaus, under the [Apache 2.0 licence](https://github.com/pbakaus/impeccable/blob/main/LICENSE). It designs, critiques, audits, polishes and animates web and native app frontends.
- [Stageshow](https://github.com/benjitaylor/skills/tree/main/stageshow) by Benji Taylor, under the [MIT licence](https://github.com/benjitaylor/skills/blob/main/stageshow/LICENSE). It builds faux product UI: app windows, dashboards, phones and animated cursor demos in React and plain CSS.

Setup downloads each one from its author's GitHub repo at a fixed commit. This repo holds no copy of their files. If a skill with the same name is already in your skills folder, setup skips it.

## How it works

```mermaid
flowchart LR
  browser[Your browser] --> site["Site (Next.js)<br/>localhost:3000"]
  site --- db[("PGlite database<br/>and files in .data/")]
  helper[Helper] -- "claims jobs, files items,<br/>syncs Mine" --> site
  helper -- "claude -p or codex exec" --> cli[Your agent CLI]
  helper -- "Chrome, gh, yt-dlp" --> web((The web))
  agent[Claude Code or Codex] -- "MCP server: vault" --> site
```

- The site (`web/`) shows the vault and keeps a queue of jobs.
- The helper (`helper/`) runs on your computer. It takes a job, fetches the page, takes a screenshot, runs your agent CLI with web search to write the summary, and files the item. It also scans your skills, repos and MCP servers every 10 minutes.
- The MCP server (`mcp/`) lets Claude Code and Codex read and add to the vault.
- `scripts/vault.mjs` sets it all up and runs it.

## License

MIT. See [LICENSE](LICENSE).
