# Dusk: the shared kit

Everything a page builder needs from Stage 1 of the Dusk redesign. The design spec is
`docs/superpowers/specs/2026-11-13-dusk-redesign-design.md`; this file is how to use what was
built from it. Nothing here needs you to talk to the Foundation builder.

- [Start here](#start-here)
- [Tokens](#tokens)
- [Utility classes](#utility-classes)
- [Primitives](#primitives)
- [The painting: DuskArt](#the-painting-duskart)
- [Motion](#motion)
- [Sending a message into the chat](#sending-a-message-into-the-chat)
- [The shell, and what it expects of a page](#the-shell-and-what-it-expects-of-a-page)
- [The bridge, and one trap](#the-bridge-and-one-trap)

## Start here

```tsx
import { Button, PageHeader, Tag } from '@/components/ui'
import { DuskArt } from '@/components/art/DuskArt'
import { Copy } from 'lucide-react'

export default function SavedImages() {
  return (
    <>
      <DuskArt variant="band" />
      <div className="wrap wrap--wide">
        <PageHeader
          crumbs={[{ label: 'Saved', href: '/saved' }, { label: 'Images' }]}
          title="Images"
          dim="12 references"
          sub="Reference images, palettes and textures, alone or in sets."
          actions={<Button variant="ghost" icon={Copy}>Copy all for Claude</Button>}
        />
        {/* your page */}
      </div>
    </>
  )
}
```

Three rules that save the most time:

1. Put the page in a `.wrap` (1200px, reading pages) or `.wrap wrap--wide` (1344px, image-led
   lists). A page with no `.wrap` anywhere is treated as not migrated and gets default padding.
2. Put `<DuskArt>` straight in the page, outside the wrap. It pins itself behind the top bar
   and behind your content. Your content needs no `position` or `z-index` to sit above it.
3. Icons are Lucide at 16px, stroke 1.5. A bare `<Search />` already gets that size and stroke
   from `base.css`; `ICON` (`{ size: 16, strokeWidth: 1.5 }`) is exported for places that need
   the props.

## Tokens

Defined in `styles/tokens.css`. Use these names; never a raw colour that a token covers.

| Token | Value | Use |
|---|---|---|
| `--bg` | `#050608` | the page |
| `--surface` | `#0b0d12` | a plain tile (with a 1px `--line-2` border) |
| `--surface-2` | `#11141b` | a tile one step up (hover, nested) |
| `--ink` | `#f3f4f6` | text |
| `--ink-2` | 66% of ink | secondary text; also the text colour over the painting or on glass |
| `--ink-3` | 44% of ink | meta text, 12.5px and up, on `--bg` only. Never body copy, never over the painting |
| `--ink-dim` | 50% of ink | the second tone of a two-tone headline; placeholders |
| `--line` / `--line-2` | 11% / 7% white | hairlines |
| `--fill-1` to `--fill-5` | 2.5%, 4.5%, 7%, 10%, 14% white | translucent fills: a tile on glass (`--fill-2`), hover (`--fill-3`), a key cap or button cell (`--fill-4`), the active segment (`--fill-5`) |
| `--backing` | `rgb(8 10 16 / 0.4)` | dark backing for a small control over the painting |
| `--lit` / `--lit-soft` | `#f0893c` / 16% | the one lit colour: "new", "today", live status. Nothing else |
| `--ok` / `--danger` | `#5fd08f` / `#f0705e` | status |
| `--icon` / `--icon-faint` | `#b3b5bc` / `#7c7f88` | icons |
| `--solid` / `--on-solid` | `#fff` / `#07080b` | the solid button and its ink |
| `--glass-bg`, `--glass-line`, `--glass-blur`, `--glass-shadow` | see file | glass (use the `.glass` class or `<Glass>`) |
| `--scrim` | `rgb(2 3 6 / 0.62)` | behind a modal surface |
| `--focus` / `--selection` | 60% ink / 30% lit | the focus ring and text selection (already applied globally) |
| `--r` / `--r-lg` | 2px / 4px | controls, thumbnails, tags / panels |
| `--font` / `--mono` | Geist / Geist Mono | mono is for code, paths, install prompts and hex values only |
| `--bar-h` | 64px (on a phone: the 52px header plus the top safe-area inset) | the top bar's height: use it for sticky offsets (`top: var(--bar-h)`) |
| `--wrap` / `--wrap-wide` / `--gutter` | 1200px / 1344px / `clamp(20px, 4vw, 48px)` | page widths and side padding |
| `--chat-w` / `--tabbar-h` / `--mhead-h` | 380px / 64px / 52px | the chat panel, the phone's tab bar, the phone's header |
| `--z-bar` / `--z-menu` / `--z-scrim` / `--z-chat` | 40 / 45 / 60 / 65 | layers. A page should not need a z-index above 10 |
| `--t-fast` / `--t` / `--t-slow` | 140ms / 220ms / 360ms | feedback / state change / layout or overlay (all 0 under reduced motion) |
| `--ease-out` / `--ease-io` | `cubic-bezier(0.16, 1, 0.3, 1)` / `cubic-bezier(0.45, 0, 0.1, 1)` | easing |

On a phone (`max-width: 767px`) `--glass-blur` drops to 18px by itself.

## Utility classes

In `styles/ui.css` and `styles/shell.css`.

| Class | What it gives |
|---|---|
| `.wrap`, `.wrap--wide` | the centred page width with gutters (see above) |
| `.t-hero` | the Home greeting: `clamp(40px, 5.3vw, 76px)`, weight 300, -0.04em, 1.03 |
| `.t-page` | page title: `clamp(34px, 3.7vw, 52px)`, 300, -0.04em, 1.08 |
| `.t-section` | section title: `clamp(26px, 2.8vw, 40px)`, 300, -0.035em, 1.1 |
| `.t-sub` / `.t-card` | subhead 20px / card title 17px, weight 400, -0.01em, 1.25 |
| `.t-body` / `.t-read` | 14px / 15px reading text |
| `.t-meta` | 12.5px in `--ink-3` |
| `.t-count` | a big count: weight 300, -0.03em, tabular numbers (set the size yourself, 30 to 64px) |
| `.dim` | the second tone of a two-tone headline: `<h2 className="t-section">Saved <span className="dim">for later.</span></h2>` |
| `.tnum` | tabular numbers |
| `.mono` | Geist Mono, for code, paths and hex values |
| `.glass`, `.glass--dense`, `.glass--flat` | a glass panel; denser fill for something that floats over anything; no drop shadow |
| `.thumb` | an image: block, cover, 2px radius, hairline inside its edge |
| `.link` | a quiet text link with a trailing glyph that nudges on hover |
| `.rule` | a 1px hairline (`<hr className="rule" />`) |
| `.sr-only` | visually hidden, still read out |

Keyframes available everywhere: `rise` (fade up 6px), `fade`, `spin`.

## Primitives

All exported from `@/components/ui`. Each file carries a doc comment with the same information.
Unless marked "client", a primitive has no `'use client'` and works in Server and Client
Components alike. Pass icons to `Button` as components (`icon={Copy}`); pass them to the others
as elements (`icon={<Search />}`).

### Button

The signature: a white rectangle with a dark square cell holding one glyph.

| Prop | Type | Default | Notes |
|---|---|---|---|
| `variant` | `'solid' \| 'ghost' \| 'quiet' \| 'icon' \| 'danger'` | `'solid'` | solid: white, dark cell (one per view). ghost: hairline, pale cell. quiet: text and a glyph, no box. icon: 32px square. danger: ghost in the danger colour |
| `size` | `'md' \| 'lg'` | `'md'` | 36px / 48px. `lg` is for the Home hero only. Both become at least 44px on touch |
| `icon` | `LucideIcon \| null` | `ArrowUpRight` (quiet: `ArrowRight`) | the cell's glyph; `null` for none |
| `iconSide` | `'start' \| 'end'` | `'end'` | quiet only |
| `swapIcon`, `swapped` | `LucideIcon`, `boolean` | | the glyph crossfades to `swapIcon` while `swapped` (Copy to Check for 1.6s: `MS.copied`) |
| `nudge` | `'diag' \| 'right' \| 'none'` | from the icon | how the glyph moves on hover |
| `busy` | `boolean` | | shows the running dot, blocks clicks, sets `aria-busy` |
| `tone` | `'danger'` | | quiet only: "Remove" |
| `on` | `boolean` | | icon only: drawn switched on |
| `block` | `boolean` | | fills the row |
| `href` | `string` | | makes it a link: a vault path uses the router, anything else opens in a new tab. Also `scroll`, `prefetch` |
| `ref`, `className`, and every `<button>` or `<a>` attribute | | | `type` defaults to `'button'` |

```tsx
<Button icon={Plus} onClick={add}>Add to vault</Button>
<Button variant="ghost" href="/saved" icon={ArrowRight}>All saved</Button>
<Button variant="ghost" icon={Copy} swapIcon={Check} swapped={copied} onClick={copy}>Copy for Claude</Button>
<Button variant="quiet" icon={Plus} iconSide="start">Add to a set</Button>
<Button variant="quiet" tone="danger" icon={Trash2} iconSide="start">Remove</Button>
<Button variant="icon" icon={X} aria-label="Close" onClick={close} />
<Button size="lg">Save link</Button>
```

An icon button must have an `aria-label`. To size a button for one place, set `--btn-h` on it.

### Tag

A label, tech chip or tag.

| Prop | Type | Default | Notes |
|---|---|---|---|
| `children` | node | | the text |
| `count` | `number` | | shown after the text, quieter |
| `href`, `scroll` | `string`, `boolean` | | makes it a link |
| `onClick` | handler | | makes it a toggle button |
| `pressed` | `boolean` | | the active filter |
| `size` | `'sm' \| 'md'` | `'sm'` | 26px / 30px (filter rows) |
| `tone` | `'line' \| 'fill' \| 'lit'` | `'line'` | fill: dark backing, for over the painting. lit: "new" and "today" only |
| `icon` | node | | a 13px glyph before the text |
| `onRemove`, `removeLabel` | handler, `string` | | adds a small remove button (plain tags only) |
| `title`, `className` | | | |

```tsx
<Tag>TypeScript</Tag>
<Tag href="/saved/images?label=UI" scroll={false} count={2} pressed size="md" tone="fill">UI</Tag>
<Tag tone="lit">New today</Tag>
<Tag onRemove={() => drop(label)} removeLabel={`Remove ${label}`}>{label}</Tag>
```

### Segmented

One choice out of a few; the active segment sits on a lighter step. Scrolls sideways when long.

| Prop | Type | Notes |
|---|---|---|
| `items` | `SegmentedItem[]` | `{ value, label, count?, icon?, iconOnly?, href? }` |
| `value` | `string` | the `value` that is on |
| `onChange` | `(value) => void` | for button items (needs a Client Component parent) |
| `label` | `string` | names the group for screen readers (required) |
| `scroll` | `boolean` | with `href` items: scroll to the top on change. Default false |
| `className` | | |

```tsx
// In a Server Component: the choice lives in the URL
<Segmented label="Filter by label" value={active ?? ''} items={[
  { value: '', label: 'All', count: 12, href: '/saved/images' },
  { value: 'UI', label: 'UI', count: 2, href: '/saved/images?label=UI' },
]} />

// In a Client Component: a grid / list toggle
<Segmented label="View" value={view} onChange={setView} items={[
  { value: 'grid', label: 'Grid', icon: <LayoutGrid />, iconOnly: true },
  { value: 'list', label: 'List', icon: <List />, iconOnly: true },
]} />
```

### Select (client)

A "Sort / Newest first" trigger that opens a short list on glass. Keyboard: arrows, Home, End,
a first letter, Enter, Escape.

| Prop | Type | Default | Notes |
|---|---|---|---|
| `label` | `string` | | the quiet word before the value; also names the list |
| `value` | `string` | | |
| `options` | `SelectOption[]` | | `{ value, label, href? }`. With `href` the option is a link |
| `onChange` | `(value) => void` | | |
| `align` | `'start' \| 'end'` | `'start'` | which edge of the trigger the list lines up with |
| `scroll` | `boolean` | `false` | with `href` options |
| `className` | | | |

```tsx
<Select label="Sort" value={sort} align="end" options={[
  { value: 'new', label: 'Newest first', href: '?sort=new' },
  { value: 'old', label: 'Oldest first', href: '?sort=old' },
]} />
```

It is a Client Component, so from a Server Component give it plain data (`href` options), not
an `onChange`.

### Field

A text input in a hairline box.

| Prop | Type | Default | Notes |
|---|---|---|---|
| `label` | node | | visible label above. Without it, pass `aria-label` |
| `hint` / `error` | node | | a line under the box; `error` replaces the hint and marks the input invalid |
| `icon` | node | | a 16px glyph at the start |
| `trailing` | node | | at the end: `<Keys>`, a small button |
| `size` | `'md' \| 'lg'` | `'md'` | 36px / 48px (44px minimum on touch) |
| `multiline` | `boolean` | | renders a `<textarea>` |
| `className` | | | on the outer wrapper |
| `ref` and every `<input>` / `<textarea>` attribute | | | |

```tsx
<Field icon={<Search />} placeholder="Search the vault" aria-label="Search the vault" trailing={<Keys keys={['Ctrl', 'K']} />} />
<Field label="Device name" hint="Shown on the Devices page." value={name} onChange={(e) => setName(e.target.value)} />
<Field label="Note" multiline value={note} onChange={(e) => setNote(e.target.value)} error={problem} />
```

### Glass

| Prop | Type | Notes |
|---|---|---|
| `as` | element type | default `div` |
| `dense` | `boolean` | a more opaque fill, for a panel that can float over images or text |
| `flat` | `boolean` | no drop shadow |
| `className`, `children`, `ref`, any HTML attribute | | |

```tsx
<Glass as="section" className="hero-panel">...</Glass>
```

Glass is only for something over the painting or floating above the page. Do not nest glass in
glass: an element inside a `backdrop-filter` parent cannot blur the page behind the parent. If
a blurred bar needs a blurred menu inside it, put the bar's blur on a `::before` (see
`.bar::before` in `shell.css`). No more than two glass surfaces should animate at once.

### Kbd and Keys

```tsx
<Kbd>Esc</Kbd>
<Keys keys={['Ctrl', 'K']} />
```

`Kbd`: `children`, `className`. `Keys`: `keys: string[]`, `className`.

### Palette

| Prop | Type | Default | Notes |
|---|---|---|---|
| `colors` | `string[] \| null` | | anything that is not a plain hex colour is dropped; renders nothing if none is left |
| `variant` | `'dots' \| 'bars'` | `'dots'` | 10px squares under a tile / wide swatches (viewer, item page) |
| `hex` | `boolean` | | bars only: the hex value under each swatch |
| `max` | `number` | 6 | |
| `className` | | | |

```tsx
<Palette colors={item.meta.palette} />
<Palette colors={item.meta.palette} variant="bars" hex />
```

### KindHead

A kind's icon, name and count.

| Prop | Type | Default | Notes |
|---|---|---|---|
| `kind` | `Kind` | | icon and plural name come from `KIND_ICON` and `KIND_LABEL` |
| `icon`, `name` | node | | override them (the Notebook is not a kind) |
| `count` | `number \| string` | | right-aligned. `0` draws the whole head quietly |
| `size` | `'md' \| 'sm'` | `'md'` | 15px name with a 28px light count (tiles) / 14px name with a 12.5px count (rows) |
| `as` | `'div' \| 'h2' \| 'h3' \| 'span'` | `'div'` | |
| `className` | | | |

```tsx
<KindHead kind="image" count={12} as="h3" />
<KindHead icon={<NotebookPen />} name="Notebook" />
```

`KIND_ICON` and `NOTEBOOK_ICON` are in `@/components/shell/nav-icons`.

### PageHeader and Crumbs

| Prop | Type | Notes |
|---|---|---|
| `crumbs` | `Crumb[]` (`{ label, href? }`) or a node | the last crumb is the current page |
| `title` | node | first tone |
| `dim` | node | second tone: "12 references", "for later.", "on this computer." |
| `sub` | node | the one-line description |
| `actions` | node | buttons on the right, on the title's baseline |
| `className` | | |

It carries its own space: 26px above (under the bar) and 26px below. `Crumbs` is exported on
its own for detail pages: `<Crumbs items={[{ label: 'Saved', href: '/saved' }, { label: 'Images', href: '/saved/images' }, { label: item.title }]} />`.

`PageHeader` and `EmptyState` in `@/components/items/bits` are thin wrappers over these with
the old props (`over` instead of `crumbs`), so pages that still import from there already have
the new look. Import from `@/components/ui` in new code.

### EmptyState

| Prop | Type | Notes |
|---|---|---|
| `icon` | node | a 16px glyph |
| `title` | node | |
| `children` | node | one or two plain sentences: what the page is for, what to do |
| `action` | `{ href, label }` or a node | the one thing to do next |
| `className` | | |

```tsx
<EmptyState icon={<Bookmark />} title="Nothing saved yet" action={{ href: '/chat', label: 'Open the chat' }}>
  Send a link in the chat and it lands here.
</EmptyState>
```

### Dot

| Prop | Type | Default | Notes |
|---|---|---|---|
| `tone` | `'idle' \| 'lit' \| 'ok' \| 'danger' \| 'ink'` | `'idle'` | lit: "new", "today", live status only |
| `pulse` | `boolean` | | the one loop on the site: a job is running. Stops while the tab is hidden and under reduced motion |
| `size` | `number` | 6 | px |
| `label` | `string` | | read out; without it the dot is decoration |
| `className` | | | |

```tsx
<Dot tone="ok" size={7} label="helper online" />
```

### usePopover (client)

The open state, outside-click, Escape and arrow-key handling behind `Select` and the nav menus,
exported in case a page needs a third popover of the same kind. See `Select.tsx` for the
wiring. Mark each item with the `POP_ITEM` attribute. The shared look is `.ui-pop`,
`.ui-pop__list`, `.ui-pop__item`, `.ui-pop__end`, `.ui-pop__rule`.

## The painting: DuskArt

`import { DuskArt } from '@/components/art/DuskArt'` (client). A seeded, deterministic canvas
painting in three stacked layers. It is the only hero art; a saved image is never decoration.

| Prop | Type | Default | Notes |
|---|---|---|---|
| `variant` | `'hero' \| 'band' \| 'foot' \| 'auth'` | `'hero'` | see below |
| `height` | `number` | per variant | px |
| `horizon` | `number` | per variant | y of the horizon, px from the top |
| `glowX` | `number` | per variant | x of the last light, px from the left edge |
| `layers` | `number` | per variant | ridge layers, back to front, 1 to 6 |
| `liftScale` | `number` | per variant | how high the flanking peaks rise |
| `seed` | `number` | per variant | |
| `width` | `number` | the container's | paint at a fixed width instead |
| `onReady` | `() => void` | | called when the layers are painted (again after a repaint on resize) |
| `className`, `style` | | | on the wrapper |

| Variant | Size | Pinned | For |
|---|---|---|---|
| `hero` | 1120px tall, horizon at 562px, six ridges | top | the still form of Home's painting (Home itself uses `LivingDusk`, below) |
| `band` | 400px tall, a far ridge at about 300px, fading out from about 170px | top | behind the header of Saved, Mine, each kind page, Search |
| `foot` | 960px tall, horizon at 640px, darker | bottom | the second painting that closes Home |
| `auth` | fills its container, horizon at 62% | all four sides | sign-in, enrol, not found |

**The living painting.** `import { LivingDusk } from '@/components/art/LivingDusk'` (client) is the
`hero` painting with parts that move: drifting clouds, twinkling stars and a shooting star, a
breathing last light, mist in the valleys, and a lean with the mouse. It is for Home's hero only
and takes `onReady` like `DuskArt`. It carries the same classes, but `.dusk-art__sky`,
`.dusk-art__far` and `.dusk-art__near` are groups there, not single canvases: move the groups
(transform and opacity only), and leave what is inside them alone. Both components paint with
`components/art/paint.ts`; the living one's arithmetic is in `living.ts` (tested in
`tests/living.test.ts`), and `tests/e2e/living-check.ts` checks it in a real browser. Its
settings are the default look (`LIVING`); tune them with the dials at `/?dials=1` on a local
dev server.

How it places itself: `position: absolute; z-index: -1`, full width. Dropped straight into a
page it pins to the page area (`.main`), which starts at the very top of the window, so the
painting runs up behind the glass top bar. Inside a `position: relative` box it pins to that
box instead. Because it sits at `z-index: -1`, a box between it and `.main` that paints its own
background must also have `isolation: isolate`, or the background covers the painting. Outside
the shell (the sign-in pages) give the container `position: relative; isolation: isolate` and
a height.

It measures its container, paints off screen in a few short steps (about 30ms of script; the
page stays responsive), then fades in over a night-sky gradient. It respects the device pixel
ratio up to 2 and is `aria-hidden`. When its container narrows (the chat docks, the window
shrinks) it keeps the same picture and shows the middle, so nothing repaints or jumps; when
the container outgrows the picture it repaints, debounced. Below 1000px wide it paints at
1000px and shows the middle, so a phone gets the open horizon rather than a squeezed range.

To animate it (Home only), target the canvases and move them with transforms and opacity only:

```
.dusk-art                      the wrapper; gets data-ready when painted
  .dusk-art__stack             holds the three canvases (it owns the fade-in: leave its opacity alone)
    canvas.dusk-art__sky   [data-layer="sky"]    gradient, stars, glow, cloud streaks
    canvas.dusk-art__far   [data-layer="far"]    the lit ridges near the horizon, with haze
    canvas.dusk-art__near  [data-layer="near"]   the dark ridges in front
```

`DUSK_LAYERS` (`['sky', 'far', 'near']`) is exported. The wrapper's own `::after` (and
`::before` on `foot`) is the fade into the page; a layer moved up a few percent never shows
its lower edge because of it.

## Motion

Two libraries, one job each: `motion` for interface motion, `gsap` for the Home hero only. CSS
transitions for hover, press and focus.

### tokens.ts

`import { DUR, MS, EASE, EASE_CSS, EASE_GSAP, T, SPRING, prefersReducedMotion } from '@/components/motion'`

| Export | What |
|---|---|
| `DUR` | seconds: `fast` 0.14, `base` 0.22, `slow` 0.36, `focal` 0.8, `page` 0.16, `reduced` 0.12 |
| `MS` | the same in ms, plus `copied` 1600, `hoverOpen` 90, `hoverClose` 180 |
| `EASE` | cubic-bezier points for Motion: `out`, `io` |
| `EASE_CSS` | the same as CSS strings |
| `EASE_GSAP` | the names `registerGsap()` gives them: `'dusk.out'`, `'dusk.io'` |
| `T` | Motion transitions: `fast`, `base`, `slow`, `exit` (140ms), `exitSlow` (220ms). Exits are faster than entrances |
| `SPRING` | the only spring, for the shared image transition: no visible bounce |
| `prefersReducedMotion()` | client-only check |

```tsx
<motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0, transition: T.base }} exit={{ opacity: 0, transition: T.exit }} />
<motion.img layoutId={`shot-${id}`} transition={SPRING} />
```

### MotionProvider

Already mounted once, in the root layout: do not add another. It gives every `motion`
component `reducedMotion="user"` (transforms and layout animations off, opacity and colour
kept) and a default transition of 220ms ease-out, so a `motion` element with no `transition`
is already on-system. It also sets `data-tab-hidden` on `<html>` while the tab is hidden.

### PageFade

Already wraps the page content in the shell: the new page fades in over 160ms on a route
change. Not on first load, and not when only the query string changes, so a viewer opened with
`?view=` does not fade the page. It renders `<div class="page">`. Nothing to do in a page.

### GSAP (Home only)

```tsx
'use client'
import { registerGsap, gsap, ScrollTrigger, SplitText, useGSAP } from '@/components/motion/gsap'

registerGsap()

export function Hero() {
  const scope = useRef<HTMLDivElement>(null)
  useGSAP(() => {
    const mm = gsap.matchMedia()
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.from('.dusk-art__far', { yPercent: 3, duration: 0.8 })
    })
    return () => mm.revert()
  }, { scope })
  return <div ref={scope}>...</div>
}
```

`registerGsap()` registers `useGSAP`, ScrollTrigger, SplitText and CustomEase once, in the
browser only, names the two easings (`'dusk.out'`, `'dusk.io'`) and makes `'dusk.out'` at
220ms the default tween. Call it at module scope of the Home client component. Import GSAP
only from `@/components/motion/gsap`: it is kept out of the `@/components/motion` barrel on
purpose so the shell never bundles it.

## Sending a message into the chat

```tsx
'use client'
import { sendToChat, openChat } from '@/components/chat/bus'

function onSubmit(e: React.FormEvent) {
  e.preventDefault()
  sendToChat(value)   // sends it and opens the chat
  setValue('')
}
```

`sendToChat(text)` sends the text as if he had typed it in the chat (a link is filed, `note:`
goes to the Notebook, anything else is a question) and shows the chat: docked at 1280px and
up, slid over below that, the `/chat` page on a phone. `openChat()` only shows it. Both are
plain functions, safe in any event handler, and do nothing outside the signed-in shell. They
do not report back; the chat shows its own errors.

Inside the shell, `useVaultChat()` from `@/components/chat/ChatProvider` gives the shared chat
state (`snap`, `sending`, `error`, `busy`) if a page wants to show that a job is running.

## The shell, and what it expects of a page

- The top bar is fixed and 64px (`--bar-h`). The page area (`<main class="main">`) starts at
  the top of the window and pads the bar's height off its content, so content begins under the
  bar and a painting can run behind it. Sticky things use `top: var(--bar-h)`.
- With the chat docked (1280px and up) the page area is `--chat-w` narrower: about 1060px at
  1440. Layouts must hold from 768px to 1920px and at that width. `.main` is a container named
  `main`: `@container main (max-width: 900px) { ... }` follows the page area rather than the
  window, which is what you want with the chat open.
- Below 1024px the Notebook link moves into the Saved menu and the search field becomes an
  icon. Below 768px the top bar gives way to a slim header and the glass tab bar; the page
  area pads the tab bar's height (plus the safe-area inset) off its foot.
- Ctrl K (Cmd K) goes to Search from anywhere, as before. The Search page's input must keep
  `id="search-box"`.
- Markup the end-to-end smoke test relies on: `.dock` (the chat panel, `[data-drawer]` when
  slid over), `.dock .chat`, `.bubble`, `.step[data-state]`, `button[aria-label="Hide the
  chat"]`, `main[inert]` while the drawer is open, `.phead__actions`. The old `.dock__rail` and
  `.chat-fab` are gone: the chat is opened and closed by `.bar__add`.

## The bridge

Until Stage 3, three things keep un-migrated pages working. All three are marked in the CSS
and are deleted together.

1. **Old token names** (`--page`, `--card`, `--text`, `--brass`, `--serif`, `--r-md` ...) are
   aliased to Dusk values at the foot of `tokens.css`. Do not use them in new code.
2. **Old classes** (`.btn`, `.chip`, `.input`, `.field`, `.over`, `.ring`, `.copy-glyph`) are
   kept at the foot of `base.css`. Use the primitives instead.
3. **Default padding** for a page with no `.wrap` (`.page:not(:has(.wrap))` in `shell.css`).

One name changed meaning: `--ink-2` and `--ink-3` were faint fills before Dusk and are text
colours now. The five old rules that painted a background with them now read `--fill-2` /
`--fill-3`, so there is nothing to work around: use `--ink-2` / `--ink-3` for text and
`--fill-1` to `--fill-5` for fills.
