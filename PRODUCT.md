# The vault: product truth

Kept for design work (the impeccable skill reads it). Facts only. Visual decisions live in
`DESIGN.md`.

## What it is

A private, single-owner web app that runs on the owner's computer. The owner's name and the
site's name come from `vault.config.json`. By default it has no sign-in and answers only on
that computer. Passkey sign-in can be turned on, and must be on before the vault goes online.

It has two separate worlds that must never read as one list:

- **Mine**: what is installed on the owner's computer. Skills (their own and plugin ones,
  grouped by where they come from), repos (local folders and GitHub merged) and MCP servers.
  The helper scans the computer and syncs this every 10 minutes.
- **Saved**: things the owner came across and has not installed. Skills, repos, MCP servers,
  websites, images, videos, reels, X posts and one notebook page. Every saved item has an
  image, a plain headline, a one-line description and a source. Skills, repos and MCP servers
  carry a "Copy install prompt". Websites and images carry a palette, fonts and a note on why
  they look good. Images can be grouped into sets. Items can have labels (for example "Web
  design", "UI") and lists filter by label.

The owner picks which kinds the vault stores. Unticked kinds are hidden from the menus and
Home.

The owner pastes a link and an agent files it. The "Add to vault" chat takes a link, the
helper researches it with the owner's coding agent CLI (Claude Code or Codex), checks whether
the vault already has it, and files it with an image and a write-up. The chat shows the
agent's steps as they tick off, then the filed card. `note: ...` in the chat adds a line to
the notebook. The owner can also ask the chat questions about the vault.

"Copy for Claude" is everywhere: it copies an item or a whole list as Markdown to paste into a
coding agent. The vault's MCP server gives Claude Code and Codex the same data directly.

## Who and where

- One person who saves landing pages, product UIs, tools and posts as references, and cares
  how things look.
- Opened daily at a desk. Routine actions must be fast: find a thing, copy its prompt, save a
  link.
- Images matter most in Saved: the visual bank is browsed with big images.

## Surface modes (impeccable)

- Almost every page is **Operate**: lists, detail pages, search, the notebook editor.
- **Home** is Operate with one authored moment, the painting.

## Voice

Plain British English, second person where it speaks to the owner ("Good evening, Ana.").
Sentence case. No em dashes. Controls name their action ("Copy install prompt", "Add to
vault", "Copy for Claude").

## Constraints that design must respect

- Private data: nothing in the UI may call out to third parties beyond what already does.
- Server data, API routes, the helper and the MCP server are not part of a redesign.
- The phone layout is a first-class target (bottom tab bar, full-screen chat page).
- Sign-in, when on, is passkeys only. No passwords anywhere.
- Icons: Lucide, one size and stroke. Text wordmark, no invented logo mark in the UI.
