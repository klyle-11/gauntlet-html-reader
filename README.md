# Gauntlet HTML

A local tool that parses the Gauntlet markdown volumes into an interactive HTML workbook, so each module can be worked through in the browser alongside your own code, notes and decisions.

It is entirely web-based: a Node build step writes a static HTML site (about 2 MB, with no framework and no client-side build). That site is the export. Open `site/index.html` from disk, serve it, or copy the folder anywhere.

## Quick start

```sh
npm install          # markdown-it only; the rest are dev tools
npm run build        # docs/ → site/  (or: npm run build -- --out ../my-export)
npm run serve        # http://127.0.0.1:4317/  (optional; file:// works too)
npm test             # module counts, section mapping, link integrity
npm run report       # sections that fell through to "extra"
```

Requires Node 22.18 or newer, which runs the TypeScript sources directly.

## Source documents (`docs/`)

| Volume | File | Module IDs | Notes |
|---|---|---|---|
| I & II | `0 The_Gauntlet_Complete.md` | M1–M46 | Gauntlets I and II combined, in volume order. This is the content source |
| I & II | `The_Gauntlet_By_Stack.md` | M1–M46 | The same I + II content in a different order (grouped by stack). Only its grouping is used, as a second index |
| III | `The_Gauntlet_III.md` | M47–M59 | Systems, networks, clients & craft |
| IV | `The_Gauntlet_IV_Microsoft_Enterprise_Developer.md` | M60–M71 | Uses a different section schema |
| V | `local_first_reader_build_guide_v0_1 (1).md` | RR01–RR13 | "The Reading Room Gauntlet" (ch. 33) sits inside a 34-chapter build guide |
| VI | `THE_GAUNTLET_V.md` | M60–M77 ⚠️ | Marginalia. It was written after V, so it is volume VI. Its own title says "IV", and its IDs collide with volume IV |
| VII | `The_Gauntlet_VII_Soft_Light.md` | M101–M103 | Soft Light: a short research guide to moving background colour, soft ripples and texture. Three small modules. It took this position after XII was written, so its numbers follow XII's |
| VIII | `The_Gauntlet_VIII_Floating_Window.md` | M83 | The Floating Window: an always-on-top overlay for desktop or browser. One short module, six research stops |
| IX | `The_Gauntlet_IX_Server_Off.md` | M84–M86, M104 | Server Off: a short research guide to keeping an app working while its server is stopped, then re-syncing. Three small modules, plus an optional one (M104) on networks beyond the internet, with lookup tables. M104 was added after XII, so its number is out of order |
| X | `The_Gauntlet_X_Your_Own_Server.md` | M87–M90 | Your Own Server: a short research guide to servers, networking, WireGuard, home hardware and looking after other people's data. Four modules |
| XI | `The_Gauntlet_XI_Interfaces.md` | M91–M96, M105 | Interfaces From Scratch: layout, images, flyouts, carousels, inputs, React and levels of colour (five modules), then one-page HTML sites (two). M105 was added after the rest, so its number is out of order |
| XII | `The_Gauntlet_XII_Databases.md` | M97–M100 | Databases, Plain and Simple: SQL and CRUD, ACID, connecting from five languages, and NoSQL. Four modules |
| PHP | `PHP_and_WordPress_for_Durable_Client_Work.md` | — | A book: its chapters are reading pages. `"label"` in `volumes.json` replaces the "Volume …" eyebrow |
| PHP | `The_Gauntlet_PHP_Steward.md` | M78–M82 | Steward: PHP & WordPress for the sites you keep. Five modules, at the end of the PHP section (`"append"` in `volumes.json`). It used to be volume VII, and its keys stay `VII-M78` to `VII-M82` so saved work and links still work |

The volume number comes from build order, not from the filename or the title inside the file. The parser has to assign volume numbers from a manifest (see below) and must not trust either one.

## Goals

1. **Parse**: split each volume into modules and each module into normalized sections (Story, Ground Floor, Briefing, Trap, Feature, Decision map, Research, Fence, Measure, Hints, Slow walk, Prove it).
2. **Render**: produce one page per module, plus volume and stack indexes. Keep the prose faithful to the source.
3. **Interact**, with everything saved locally:
   - a code editor per module, saved as real files on disk
   - a DSA note per decision-map item (chosen option, reasons, one rejected alternative)
   - research timeboxes with a 25/45-minute timer and a "done when" checkbox
   - progressive hint ladders: Orient → Approach → Near-spoiler, with the near-spoiler gated behind logged attempts
   - acceptance criteria as checkboxes
   - a measure-ritual log for recording numbers, plus a parking lot
4. **Re-parse safely**: editing a source `.md` and rebuilding must never lose your work. Work is keyed by a stable module key, not by position.

## Stack

- **Build** (`src/build.ts`, `src/parser/`, `src/render/`): TypeScript run directly by Node, using `markdown-it` (`html: true` for the `<details>` hint blocks) plus a fence-aware splitter driven by `volumes.json`. Each module and each reading page becomes its own flat `.html` file.
- **Client** (`src/client/app.js`, `app.css`): one dependency-free script that adds the widgets on top of the rendered prose. If an extractor finds nothing, the page still reads correctly.
- **Look**: two skins. *Dots* (the default, `src/client/dots.css`) is indigo navy and off-white only, with a plain polka-dot page background and the content on solid panels above it. *Classic* is the original look. The dot button in the top bar switches skins and ◐ switches light and dark; both are remembered per browser.
- **Export HTML**: the top bar's button saves the page as one file with no scripts, so it also works where scripts are blocked, as in cs-learning's hub. Its ◐ switch, checkboxes, text fields and hint ladders are plain HTML and CSS (`:has()`); controls that need a script are left out. Nothing changed in an exported page is saved across a reload.
- **Diagrams**: `mermaid` fences render as diagrams. Mermaid is loaded from a CDN only on the pages that use it, or from `node_modules/mermaid` if you install it (`npm i -D mermaid`) for fully offline use. With neither available, the source is shown instead.
- **Persistence**: always `localStorage`. In Chromium browsers (Chrome, Edge, Arc) you can also pick a **workspace folder** on the home page. Each module is then written as `<folder>/<moduleKey>/notes.json` plus your code files as real files, and on load the newer copy wins. Any browser can **export or import** all work as one JSON file, and each module can download its notes as Markdown.

### Why not Tauri or Electron

Nothing here needs a native shell. The File System Access API covers "real files on disk", and the output is plain HTML. If you later want a desktop window, Tauri can point `frontendDist` at `site/` without changes. The only extra work would be swapping the folder-picker storage for Tauri's fs plugin.

## What the widgets do

| Where | Widget |
|---|---|
| Acceptance criteria, slow walk, prove it | checkboxes |
| Decision map | a DSA note per item: chosen option, reasons, rejected alternative, why not |
| Research targets | a timer button for each `N min` it finds, plus "done when met". The timer follows you across pages, chimes when time is up, and logs the session |
| Hint ladder | rungs reveal one at a time, and the near-spoiler stays locked until you log the attempts it asks for |
| Measure ritual | a dated log of numbers |
| Workspace (bottom of each module) | code files, a parking lot, your own checklist, and notes whose source text changed |

Widget state is keyed by module key plus a hash of the item's text, not by position, so re-parsing after reordering a source never moves a note. If an item's text is edited, its old note is shown under "Notes on text that changed" rather than dropped.

## Layout

```
docs/                  source markdown (read-only input)
guides/                finished HTML pages for coding agents, copied into site/
volumes.json           manifest: file → volume number, title, ID prefix, heading level, expected count; `address` names each page for notes imported into the CS Learning hub
src/parser/            split → normalize → modules, reading pages, stack groups
src/render/            markdown-it setup (heading ids, cross-references, anchor rewriting) and page templates
src/client/            app.js + app.css, copied into site/assets/
src/build.ts           writes site/
src/serve.ts           tiny static server for site/
test/                  node:test suite
site/                  build output (gitignored)
workspace/             suggested workspace folder (gitignored or committed, your call)
```

## Module keys

Keys are `<volume>-<id>`, and stay the same if a module moves to another volume (`"keyPrefix"` in `volumes.json`). For example `I-M1`, `IV-M60`, `V-RR04` and `VI-M60`. The bare `M60` is ambiguous, so it is never used as a key.

## Other pages

- `guides/colour-levels.html`: how to give each area of an app its own shade in every theme, with one formula. It's written for coding agents adding this to another app, and has the code and test values. The formula is Ground Floor's (`look` in `groundfloor/desktop_themes.py`), and tests on both sides keep them the same. After changing the formula, change the guide's code to match and run `UPDATE_GUIDE=1 python3 -m unittest discover -s tests -p test_levels.py` in `groundfloor/`.
- `.claude/skills/colour-levels/`: the same thing as a Claude Code skill, `/colour-levels`. It works in this repository as it is. To have it in every project on your computer, run `mkdir -p ~/.claude/skills && cp -R .claude/skills/colour-levels ~/.claude/skills/`. The command above updates its files too.
- `ui/pip-paper.html`: a standalone site for a fictional notebook shop, in two colors (indigo navy `#1d1633` and off-white `#fffffc`), built around polka dots. It's not part of the workbook build; open the file directly.
