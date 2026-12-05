---
name: Vault
description: Dusk. A private vault of skills, repos, links and images, seen in the hour after sunset.
colors:
  bg: "#050608"
  surface: "#0b0d12"
  surface-2: "#11141b"
  ink: "#f3f4f6"
  ink-2: "rgb(243 244 246 / 0.66)"
  ink-3: "rgb(243 244 246 / 0.44)"
  ink-dim: "rgb(243 244 246 / 0.5)"
  line: "rgb(255 255 255 / 0.11)"
  line-2: "rgb(255 255 255 / 0.07)"
  fill-1: "rgb(255 255 255 / 0.025)"
  fill-2: "rgb(255 255 255 / 0.045)"
  fill-3: "rgb(255 255 255 / 0.07)"
  fill-4: "rgb(255 255 255 / 0.1)"
  fill-5: "rgb(255 255 255 / 0.14)"
  lit: "#f0893c"
  lit-soft: "rgb(240 137 60 / 0.16)"
  ok: "#5fd08f"
  danger: "#f0705e"
  icon: "#b3b5bc"
  icon-faint: "#7c7f88"
  solid: "#ffffff"
  on-solid: "#07080b"
typography:
  hero:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "clamp(40px, 5.3vw, 76px)"
    fontWeight: 300
    lineHeight: 1.03
    letterSpacing: "-0.04em"
  page:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "clamp(34px, 3.7vw, 52px)"
    fontWeight: 300
    lineHeight: 1.08
    letterSpacing: "-0.04em"
  section:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "clamp(26px, 2.8vw, 40px)"
    fontWeight: 300
    lineHeight: 1.1
    letterSpacing: "-0.035em"
  sub:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 400
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  card:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  read:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.6
  meta:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 400
    lineHeight: 1.4
  mono:
    fontFamily: "Geist Mono, ui-monospace, Consolas, monospace"
    fontSize: "12.5px"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  r: "2px"
  r-lg: "4px"
spacing:
  gutter: "clamp(20px, 4vw, 48px)"
  bar-h: "64px"
  wrap: "1200px"
  wrap-wide: "1344px"
  chat-w: "380px"
  tabbar-h: "64px"
components:
  button-solid:
    backgroundColor: "{colors.solid}"
    textColor: "{colors.on-solid}"
    rounded: "{rounded.r}"
    height: "36px"
  button-solid-large:
    backgroundColor: "{colors.solid}"
    textColor: "{colors.on-solid}"
    rounded: "{rounded.r}"
    height: "48px"
  button-ghost:
    backgroundColor: "{colors.fill-2}"
    textColor: "{colors.ink}"
    rounded: "{rounded.r}"
    height: "36px"
  button-icon:
    backgroundColor: "{colors.fill-2}"
    textColor: "{colors.icon}"
    rounded: "{rounded.r}"
    size: "32px"
  tag:
    backgroundColor: "transparent"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.r}"
  tile:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.r-lg}"
---

# The vault: Dusk

The tokens above are the ones in `web/src/styles/tokens.css`; if the two ever disagree, the CSS is right and this
file is stale. Product truth is in `PRODUCT.md`. How each UI component is used, with props and
examples, is in `web/src/components/ui/README.md`.

## Overview

A private vault with two worlds: **Mine** (what is installed on the owner's computer) and
**Saved** (what they came across and kept). The look is the hour after sunset: a cool near-black page, one painted
dusk sky over mountains, frosted glass where something floats over the painting, large light
headlines in two tones, squared shapes, and a single lit colour (the orange of the horizon)
kept for "new", "today" and live status.

The direction was chosen by Maximilian, who made the original vault, from three mock-ups, and
it is the same for every copy. Dark only: there is no light theme. It is a tool the owner uses
every day, so outside Home the interface is quiet and
fast; Home is the one cinematic page.

## Colors

- **Page and surfaces.** `bg` is the page. `surface` is a plain tile on the page, `surface-2`
  one step up (a hovered tile, a code block). Nothing is pure black or pure white except the
  solid button.
- **Text.** `ink` for titles and primary text; `ink-2` for body and secondary text; `ink-3`
  for meta text (dates, counts) at 12.5px and up, on `bg` only. Over the painting or on glass,
  meta text uses `ink-2`. `ink-dim` is the second tone of a two-tone headline and the
  placeholder colour.
- **Fills.** `fill-1` to `fill-5` are translucent whites, faintest to strongest: a tile on
  glass, a hover, a key cap or button cell, the active segment.
- **Lit.** `lit` is used sparingly and only for status: the dot in the hero pill, the last bar
  of the 14-day chart when something came in today, a "New today" tag, a job that is running.
  It is never a button colour, never a link colour, never decoration.
- **Status.** `ok` (saved, connected) and `danger` (remove, errors). Danger actions are quiet
  text until confirmed.
- **The solid button** is white (`solid`) with dark ink (`on-solid`) and a dark square cell.
  It is the only white surface, so there is at most one per view.

## Typography

One family, Geist, with Geist Mono for paths, code, hex values and key caps. No serif.

- Headlines (`hero`, `page`, `section`) are weight 300 with tight tracking, and are written in
  **two tones**: the subject in `ink`, the rest of the line in `ink-dim` ("Saved for later.",
  "Skills 12 installed", "Mine on this computer."). The second tone carries the count or the
  qualifier; it is not a subtitle.
- `sub` (20px) for section subheads inside a page, `card` (17px) for card and tile titles,
  `body` (14px) for interface text, `read` (15px, line height 1.6) for reading columns (item
  write-ups, the notebook, the iPhone guide), `meta` (12.5px) for dates, sources and counts.
- Counts in tiles are light (300) numerals. Numbers that change roll; they never flash.
- Sentence case everywhere. British English. No em dashes in interface copy.

## Layout

- **Shell.** A 64px glass top bar: wordmark, Home, Mine (menu), Saved (menu), Notebook, a
  search field with Ctrl K, Devices, and the solid "Add to vault" button that opens the chat.
  There is no sidebar. The chat is closed by default; at 1280px and up it docks at 380px on
  the right, below that it slides over as a modal drawer. Below 768px the bar becomes a slim
  header and a glass tab bar (Home, Saved, Mine, Search, Add), and the chat is its own page.
- **Wraps.** Content sits in `.wrap` (1200px) or `.wrap wrap--wide` (1344px, for walls of
  images, websites and videos), with a fluid gutter. Reading pages (notebook, devices, the
  guide) use a 760px column.
- **List header.** Every list page opens the same way: breadcrumb, two-tone title with the
  count, one line of description, "Copy all for Claude" as a ghost button on the right, over a
  short painted band that fades into the page. Detail pages and reading pages have no band.
- **Grids.** Wide cards in two columns (skills, repos, MCP servers), screenshot cards in three
  (websites, videos), compact tiles in three (the owner's own skills), a wall at true aspect ratios in
  four, three, two, one columns (images), a two-column masonry (X posts). Every grid steps
  down to one column on a phone.
- **Item page.** The media leads; then breadcrumb, title, one line, tags and the action row;
  then a reading column with a right-hand column (palette, fonts, labels, note, details) from
  1100px, stacked below that.
- Layout follows the page area, not the window: with the chat docked the page is narrower, so
  breakpoints that matter are container queries on `main`.

## Elevation & Depth

Depth comes from three things only, in this order: the painting behind, glass over it, and
hairlines. There are no drop shadows on cards.

- **The painting** (`DuskArt`): three stacked canvases (sky, far ridge, near ridge), painted
  once from a seed and only ever transformed. Variants: `hero`, `band` (list headers),
  `foot` (the foot of Home), `auth` (sign-in, not found).
- **The living painting** (`LivingDusk`, Home's hero only): the same `hero` painting from the
  same painter and seed, so at rest it is the same picture, with some parts kept out of the
  bake so they can move (see Motion). It is the one painting that is alive; every other one
  is still.
- **Glass**: `background` a vertical gradient from `rgb(18 19 30 / 0.36)` to
  `rgb(8 9 14 / 0.8)`, `backdrop-filter: blur(30px) saturate(1.6)` (18px on phones), a
  `rgb(255 255 255 / 0.14)` hairline, and an inset top highlight. Glass is used only where
  something sits over the painting or floats over the page: the top bar, menus, the hero
  panel, the image viewer, the chat panel, the notebook toolbar, the sign-in card, the select
  bar. A tile on the plain page is `surface` with a hairline, never glass.
- **Hairlines**: `line` for a visible edge, `line-2` for a quiet one. A selected or open thing
  gets a white frame (the open image on the wall, a ticked tile), not a glow.

## Shapes

Squared. `r` (2px) for buttons, tags, fields, thumbnails and images; `r-lg` (4px) for tiles,
cards and panels. Nothing is pill-shaped or circular except status dots. The signature shape
is the **button with a square cell**: a label, then a square holding the arrow or glyph, in the
opposite tone.

## Components

All in `web/src/components/ui/` (styles in `web/src/styles/ui.css`).

- **Button**: `solid` (white, dark cell: the one primary action of a view), `ghost` (faint
  fill, hairline: secondary actions), `quiet` (text only), `icon` (a 32px or 36px square),
  `danger` (the ghost shape with red text; a destructive action confirms in place with "Remove / Keep"). Heights 36px and 48px
  (`lg`); 44px on touch. Pressing moves it 1px; the cell's glyph nudges on hover. A copy
  button swaps its glyph to a tick for 1.6 seconds and its label does not move.
- **Tag**: a squared label with an optional count; `lit` variant for "New today"; removable
  variant in the label editor.
- **Segmented**: the label and source filters; the active segment is a `fill-4` block; scrolls
  sideways when long. Driven by the URL.
- **Select**, **Field** (label row, hint, error in `danger`, optional leading glyph and
  trailing key caps), **Kbd / Keys**, **Palette** (colour squares; bars with hex values on
  item pages and in the viewer), **Dot** (status; the only thing that pulses, and it stops
  when the tab is hidden).
- **Glass**: the frosted panel, with `dense` and `flat` options.
- **PageHeader / Crumbs / KindHead / EmptyState**: the shared page furniture. An empty state
  says what the page is for and offers one action.
- **Cards** (`web/src/components/items/cards.tsx`): `SavedCard`, `RepoCard`, `WebsiteShot`,
  `ImageShot`, `GroupCard`, `VideoCard`, `ReelCard`, `PostCard`, `KindTile`. Items without an
  image get a generated cover: a cool night field seeded from the item, with the kind's glyph.
- **Image viewer** (`web/src/components/images/`): a glass panel that opens above the wall, in
  the page; its state is in the URL (`?view=`), so Back closes it.

### Motion

Two libraries, one job each: `motion/react` for interface motion (the shared image
transition, layout re-flow, presence), GSAP with `@gsap/react` for Home only. CSS transitions
for hover, press and focus. The living painting uses neither: its drifts are the browser's
own animations (Web Animations on transform and opacity, which run off the main thread), and
its stars are a small canvas with its own loop. Values come from `web/src/components/motion/tokens.ts` and the CSS
tokens: 140ms feedback, 220ms state change, 360ms layout or overlay; easing
`cubic-bezier(0.16, 1, 0.3, 1)`; a spring with no visible bounce for the shared image only.

- **Home, once per browser session:** dusk falls. The sky fades up, the ridges rise, the
  greeting comes up line by line from behind a mask, the panel arrives and its counts roll up.
  About 1.7 seconds, never blocks input. On scroll the three layers of the painting drift at
  different rates (desktop only).
- **Home, all the time: the painting is alive.** Maximilian asked for it as the last design
  step of the original vault and tuned it himself. The clouds drift sideways in two depths, the stars
  twinkle and a shooting star crosses every ten seconds or so, the last light on the horizon
  swells and settles, faint mist slides through the valleys, and on a desktop the layers lean
  a few px with the mouse. The settings are `LIVING` in `web/src/components/art/LivingDusk.tsx`;
  to retune, open Home as `/?dials=1` on a local dev server. It stops when the hero is
  scrolled out of view or the tab is hidden.
- **Everywhere else:** a 160ms fade of the page content on navigation (the bar never moves),
  menus and panels open from where they were triggered, a thumbnail grows into the viewer.
- **Reduced motion:** fades of 120ms and instant state changes only; the living painting
  holds still (the plain painting, no mist). Phones get fades, no scroll drift, and the
  living painting without its mist (mist would drift behind the glass panel). Content is
  visible without scripts.

## Do's and Don'ts

- Do keep one solid white button per view; everything else is ghost or quiet.
- Do write headlines in two tones, with the count or qualifier as the second tone.
- Do use the lit orange only for status and "today".
- Do put glass only over the painting or on floating panels; plain tiles are `surface`.
- Do keep copy plain: sentence case, British English, the owner's name from `vault.config.json`.
- Don't add a serif, a second accent colour, gradients on text, or rounded pills.
- Don't put cards inside cards, or shadows under tiles.
- Don't animate anything but transform and opacity; no bounce, no loops except the job dot and
  the living painting on Home, no letter-by-letter text, no loading screens, no scroll-jacking.
- Don't animate more than two blurred surfaces at once, and never repaint the painting (the
  small star canvas of the living painting is the one thing that is redrawn).
- Don't bring any other painting to life, or add motion to this one, without asking the owner: the
  living painting is one deliberate exception, not a licence.
- Don't hand-build a button, tag, field or select: use the primitives.
