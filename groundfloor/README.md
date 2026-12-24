# Outline

Outline is a small window that stays on top of your other programs while you study. It holds your notes, links and pictures under the headings of what you're reading, and shares them with the CS Learning hub through a folder on your computer. For a Gauntlet it also gives you the practice: one task at a time, with your progress kept. Keep your own terminal for compiling, running, debugging and investigating.

It was called Ground Floor until 23 December 2026. The launchers are now `outline.command` and `outline.cmd`. Your progress and notes are where they were, in `~/.groundfloor`.

## Launch on Mac or Windows

If you have a built application, open **Outline** directly. To run from source, use Python 3.9–3.15 and a writable copy of this folder. The launcher creates a private `.venv` and installs PySide6 Essentials for the desktop or Textual for `--tui`. Future launches reuse that setup.

On Mac, double-click **outline.command** or run this from the extracted folder:

```sh
./outline.command
```

On Windows, double-click **outline.cmd** or run this in PowerShell from the extracted folder:

```powershell
.\outline.cmd
```

On first launch Outline looks for the curriculum around it and offers **Choose volume…** when it finds one. Otherwise choose **Open file** for a Gauntlet Markdown file, HTML page or site ZIP, or **Open folder** for a site or collection of volumes. You can also pass a path as the first argument. Outline remembers the volume. Pass `--quick` for one short question.

## Staying in sync with the curriculum

**Finding volumes.** Outline checks its own folder, then each folder above it up to your home folder, and uses the first curriculum it finds: a built site (`vol-*.html`), module pages such as `VII-M82.html`, or `*Gauntlet*.md` files, in the folder itself or in its `site` or `docs` subfolder. A built site wins over Markdown in the same place. In this repository that means `site/`, so run `npm run build` once. **Choose volume…** in **•••** reads the list fresh each time, so new volumes appear by themselves. If the volume you had open has been moved or deleted, the one with the same title nearby opens instead.

**Following changes.** While the desktop panel is open it checks the current volume every two seconds and loads edits once the files stop changing, so a site rebuild is picked up when it finishes. Editing a volume in `docs/` still needs `npm run build` when you're following the site.

- A task you've started answering doesn't change under you. The update loads after you submit or defer it.
- If the files can't be read, the last good copy stays open.
- Progress stays with its activity IDs. Adding or reordering items within a section can renumber the ones after it, just as it does between launches.

The top line of **•••** shows what is being followed and whether an update is waiting. The terminal interfaces find volumes the same way but read them only at launch.

## Desktop controls

- Click the steps icon in the menu bar or system tray for the current task, panel visibility, placement, appearance and Quit. The app uses accessory mode on macOS and a tool window on Windows. Closing the panel saves your draft and hides it. If no tray is available, closing exits.
- **The window is the text.** Under it a strip says what the text is: the stack you're working with or the task's name, then the kind of task, the module, how far along it is and the gauntlet.
- **Point at the panel** and its controls fade in, in the space over the text that is always kept for them: **Full**, **Map**, the three layouts, **•••** and **×** at the top right, and one line to write in with **Next**, which take the strip's whole place. They fade away when the pointer leaves. The text never moves for them.
- Drag the strip, or the dots at the left of the controls, to move the always-on-top panel, including pulling it away from a screen edge. The three layout buttons select floating, full-height left or full-height right. Drag the bottom-right corner to resize the floating panel.
- **Full** shows the whole module on one page, each section with your notes under it. Click it again for one task at a time. What you write goes under the section you're reading, which the strip names. Clicking in a section, or selecting words in it, chooses it. Outline remembers the mode and the place.
- **The map** under the task lists every gauntlet Outline can find, its modules and their sections. A filled dot is done, a part-filled one is under way, and the current section is in bold. Point at any row to see what's in it in a flyout beside the panel, which stays open while the pointer is on it. Click a gauntlet or module to open or close it, and a section to work on it. A section with nothing left to do opens to read again, and **← Task** returns to your place.
- **Drag the divider** to share the height between the task and the map. Drag it to the bottom, or click **Map**, to hide the map. It is closed at first, and Outline remembers both.
- **Notes** opens the outline of the section you're on, with the selected words to write about if there are any. **← Practice** goes back to the task. **••• → Notes** shows this gauntlet's notes and answers under the sections they belong to. They also appear in the map's flyout.
- **••• → Export notes…** saves the notes and answers from every gauntlet as one JSON file. See [Exporting notes](#exporting-notes).
- **•••** opens volume, notes and session controls, including **Choose volume…**. **No background** removes the panel fill and puts a tight background behind the words instead, in one colour for text and others for headings, quotes, code and links. **Fade when unfocused** lowers opacity to 48% while you work elsewhere. The buttons beside the box (**Hint**, **Reference**, **Checks**, **Notes**) are here too.
- Outline starts in light mode. Toggle **Dark mode** in **•••** or the tray, press **Cmd/Ctrl+T**, or launch with `--light` or `--dark`. Outline remembers the choice across launches and shares it with the terminal interfaces.
- **••• → Theme** (also in the tray) has the green default and the CS Learning hub's 32 themes. **Dark mode** (**Cmd/Ctrl+T**) switches the chosen theme between its light and dark versions: a partner theme where there is one (Pale Lime and Lime Night), otherwise a version made from its own colours. Changing the theme never changes the mode, so picking Midnight with dark mode off shows a light Midnight. The menu lists only the current mode's half of a pair. The terminal interfaces share only light or dark.
- Every theme sets its areas apart: the gauntlet's words are on the lightest one, then the desk with your answer, the map, and the header furthest back. The map and header also shift in hue. `look` in `desktop_themes.py` works these out from the theme's background, accent and text, and keeps text at 4.5:1 or better on all of them, so a new theme needs only a line in `THEMES`.
- **••• → Font** switches between Space Grotesk, which comes with the app, and your system's font.
- Hold **Cmd** on Mac or **Ctrl** on Windows and Linux to send clicks through the panel. Release to interact with Outline again. Turn this off in **•••** or the tray. The panel checks the modifier while visible and does not record keystrokes. On Wayland, the compositor may restrict positioning, global modifiers and click-through.
- **To write**, click the line that appears, or just start typing. It opens into a full box. The box closes when the pointer leaves it empty, on **Escape**, or when you go to another app. What you typed is kept, and the line shows the end of it.
- **Next** names the section or task it goes to. **Cmd/Ctrl+S** does the same. When you've answered a question it says **Submit**, and compares your answer first. Something to read is done when you go on from it, and so is practical work once its checks are met (**Checks**, then `c 1` in the command field). Anything else stays open with its draft, and comes round again. **Cmd/Ctrl+Q** quits the app.

### Writing under a heading

**On one thing.** Click any paragraph, heading or list item of a gauntlet, or a line of an outline. A small box opens beside it for a note, a link or a picture, and **Enter** adds it to that one (**Shift+Enter** is a new line). **Paste link** puts in what you copied, and **To an outline…** sends the paragraph itself to one of your outlines. Select words first and it is on those words. You can also drop a link or a picture straight on a paragraph. What you add shows right under it. **Escape** closes the box and keeps what you had typed.

A practice question isn't on the hub's page, so a note on one shows in the hub under its section.

**On the whole section.** Open it from the hub, or click **Notes** in Outline. Then:

- Start typing, or click the line that appears, and click **Add** (**Ctrl+Enter**, or **Cmd+Enter** on a Mac). What you've typed and not added is still there after a restart.
- Drag a link or a picture onto the page, or onto any section of the map. A search result keeps its title. You can also paste them into the box. Pictures are copied into the hub's folder, so connect to the hub first.
- Under each note are **Edit**, **Delete** and where the note is now.

Outline shows a web address before it opens it, and never loads anything from the web itself.

### Your own outlines

**Outlines** (point at the panel, or **•••**) opens the library: every outline here and in the hub, the latest changed first. Point at it and type to find an outline, or a line in one. **New outline** makes one.

In an outline, what you type or drop goes after the chosen line, or under a chosen heading. A line that begins with `#` is a heading, an address is a link, and a dropped picture is kept in the hub's folder.

- Drag a line to move it, with everything under it. Drop it on a line to put it under that line.
- <kbd>Tab</kbd> and <kbd>Shift</kbd>+<kbd>Tab</kbd> move it in and out, <kbd>Alt</kbd>+<kbd>↑</kbd>/<kbd>↓</kbd> up and down. <kbd>Enter</kbd> or a double click edits a line, opens a link, or shows a picture large. <kbd>Delete</kbd> takes a line out and <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>Z</kbd> puts it back. <kbd>Esc</kbd> lets go of the line.
- Right-click a line for all of these, and for **To another outline…**.
- **Pictures** shows an outline's pictures and links as a gallery. In the library it shows those of every outline.
- **To an outline…** under any note copies it into one.

They are the same outlines as in the hub's Writings: with the folder shared (below), a change in either shows up in the other, and changes made in both at once are brought together line by line. Files of the hub show as the small pictures it makes of them. What is behind a lock there shows as a locked line. Other apps can send things to an outline too (`sent-*.json`): `outlines.py` holds the rules, `desktop_outlines.py` the pages, and the format is under "Outlines" in the hub's `docs/shared-files.md`. Your own copy is `outlines.json`, beside your progress.

### Syncing with the CS Learning hub

**••• → Sync with the hub…**, then choose the folder. With the hub on this computer, that is the folder it reads your documents from (`data`, unless you gave it another). With the hub on another computer, it is the folder you chose in the hub's settings, open in a browser here, under **Syncing and devices → Folder on this computer**. In the hub, press **→ Outline** over a Gauntlet, press any heading, or press **Alt+O**. That section opens in Outline, on the words you had selected if there were any. What you write appears in the hub on the same heading or words, usually within a second. An edit or a deletion on either side reaches the other, and the later edit wins.

- **Outline has to be running.** The hub doesn't start it. What was sent in the last 12 hours opens when Outline starts.
- **The hub takes notes in while its page is open**, on any of its devices. Until then a note says *Waiting for the hub*.
- **The word at the right of the strip** (a small ✓, number or **!** beside **Next** while you point at the panel) says how syncing is going: *Synced*, *2 waiting*, *1 to check*, *Sync paused* or *Sync failed*. Click it for the details, **Sync now**, **Pause** and **Disconnect**. A read or write that fails is tried again by itself, after 1.5, 4, 10 and 25 seconds, then every minute.
- **To check** lists notes the hub couldn't place, because it doesn't have that page or it's locked, and notes you deleted there. **Send again** puts one back.
- Practice answers stay in Outline unless you choose **Send them too**.

It works through files in `Shared/Outline` in the workspace, and nothing goes over a network. Outline writes only its own two files and the `pictures` folder. The hub writes `hub.json`, and `hub-outlines.json` for your own outlines. The format is in `docs/shared-files.md` in the hub's repository, and `hubsync.py` is this side of it. Keep the workspace out of iCloud, OneDrive and Dropbox if you don't want these files copied elsewhere.

### Exporting notes

You don't need this when Outline is connected to the hub. The export is the hub's one import format, a Hypothesis JSON file. In the hub's settings choose **import from Hypothesis…** and pick the file. Each note lands as a highlight on the passage it is about: the words you selected, the question you answered, or the section's heading.

The hub finds a page by the address in its "Saved from" comment. `npm run build` writes one into every workbook page, so the hub's copy of a module must come from a build that has them (22 December 2026 or later), including pages saved with **Export HTML**. The address is a name for the page, not a live site. Importing the same file twice adds nothing twice. A note deleted here after an import stays in the hub.

To run from a shell, including on Linux with a desktop session, use the following commands from this directory.

```sh
python -m pip install -r requirements-desktop.txt
python groundfloor.py --desktop
python groundfloor.py --desktop examples/services.md --manifest examples/services.exercises.json
```

Quit the desktop app before running another session against the same progress file. The app allows one desktop instance per `GROUNDFLOOR_HOME`.

### Build a standalone desktop app

Run these commands on each target OS in a clean virtual environment.

```sh
python -m pip install -r requirements-desktop.txt pyinstaller==6.22.3
python -m PyInstaller Outline.spec
```

On macOS open `dist/Outline.app`. Its `LSUIElement` setting keeps the app out of the Dock. On Windows or Linux keep the entire `dist/Outline` directory together and open the executable inside. These local builds are unsigned.

### Terminal interfaces

Use `--tui` or `--plain` with either source launcher. Running `python groundfloor.py` without a display flag still uses plain mode.

Python 3.8+ is sufficient for plain mode. The full-screen interface requires Python 3.9+ and the Textual version pinned in this package. For a direct launch:

```sh
python -m pip install -r requirements-tui.txt
python groundfloor.py path/to/volume.md --tui
python groundfloor.py --tui
```

Markdown volumes, complete HTML sites, site ZIPs and individual HTML pages are supported. Full-site imports retain their existing volume titles and activity IDs. Standalone pages have their own progress records; keep using your original volume import to continue existing volume progress.

Try the included exercise without a curriculum download:

```sh
python groundfloor.py examples/services.md --manifest examples/services.exercises.json --project ./lab/greeter --tui
```

The example begins with recall, a prediction, and one lab observation. The implementation that follows assumes a lab VM with systemd.

## Sessions

```sh
python groundfloor.py --tui
python groundfloor.py --tui --quick
python groundfloor.py --tui --review
python groundfloor.py --one
```

Open Outline to resume the exact prompt or feedback screen, even if you left it blank. Otherwise, it opens the next task in curriculum order and stays in the active Ground Floor while it has work ready. After a save, **Done for now** is the default. Choose **One more** to reveal a single next task. In plain mode, press Enter to stop or type `y` to see one more. Use `--one` to stop after the first task without the extra choice.

Use `--quick` for a short recall question or lookup from the current module, even when a build is in progress. One sentence is enough for a Ground Floor lookup or a check-yourself question. Where the source has separate lookup items, each answer saves as you go and the next launch can pick up at the next item. A quiz with an authored answer still lets you compare your response.

Use `--review` for one earlier task at a time or `--coding` to prioritize practical tasks. Use `--balanced` to restore curriculum order. That ordering preference is remembered per volume. The legacy time flags are optional. You can stop after any encounter.

The terminal uses Textual's light theme on first launch. **Ctrl+T**, `--dark`, and `--light` save an explicit preference. The curriculum sidebar opens with **Ctrl+B** when the terminal is at least 100 columns wide.

### Space Grotesk in VSCodium

Install Space Grotesk on your computer and set the font in VSCodium's user `settings.json`. VSCodium applies the terminal font to Outline.

```json
{
  "terminal.integrated.fontFamily": "Space Grotesk, monospace"
}
```

Space Grotesk is proportional. If characters overlap or the terminal grid looks uneven, use the monospaced Space Mono for `terminal.integrated.fontFamily` and set `editor.fontFamily` to Space Grotesk.

## Practical controls

In plain mode, type commands at the prompt. In Textual, type them into the separate **Practice command** field and press Enter. Your notes/output box stays separate.

| Command | Action |
| --- | --- |
| `?` | Show the practical commands (F5 in Textual) |
| `h` / `r` | Hint / reference in plain mode (F1 / F2 in Textual) |
| `d` | Show manifest objectives, or generate a small general plan |
| `d 1.2` | Split an unfinished leaf objective into smaller actions |
| `x` | Confirm the current objective and its listed criteria; move to the next |
| `c 1` | Toggle acceptance criterion 1 after checking it in the lab |
| `v` | Verification guidance and acceptance checklist |
| `b` | Show investigation choices |
| `b 1` … `b 5` | Starting, syntax, errors, concepts, or concentration guidance |
| `n TEXT` | Save a note |
| `e RESULTS` | Save test results or output |
| `next TEXT` | Leave a concrete next action for the next session |
| `p` | Original assignment |
| `t` | Elapsed session time |
| `k` | Defer in plain mode |
| `s` | Save and exit |

In plain mode, paste output directly; each line is saved immediately. A blank Enter submits the task for verification. To preserve a line that resembles a command, prefix it with `e `. In Textual, paste multiline output into the notes box and press **Ctrl+S** to submit. Enter in that box inserts a newline. Press Tab to move from the notes box to the practice command field. Focus the task pane with Shift+Tab from the notes box to scroll it with the keyboard.

Practical work stays open until all assignment criteria and decomposed objectives are checked and actual results have been recorded. These are manual confirmations; Outline does not inspect or run your code. You can leave the same objective open across any number of sessions. Use `next TEXT` before saving to make restarting easier.

Practical completion ratings describe verified work with help or independently. Hints, references and investigation guidance mark the attempt as assisted. Reading and explanations do not count as verified practical skill demonstrations. Practical reviews ask you to reconstruct the work, then test a changed requirement or related failure, using a fresh checklist.

## Full-screen keys

- **Ctrl+S**: submit notes/output; **Ctrl+Q**: save and exit.
- **F1**: graduated hint. **F2**: reference or check. **F3**: notebook. **F4**: defer and keep your draft.
- **F5**: practical controls; **F6**: blocked choices; **F7**: decomposition; **F8**: verification.
- **Ctrl+T**: switch theme. **Ctrl+B**: toggle the curriculum sidebar.
- **1, 2, 3**: choose a rating when the rating buttons appear.
- **K**: show one more after saving. **Q** or **Enter**: stop from the save confirmation.

## Exercise manifests

Use `--activities` to list stable activity IDs. An optional JSON manifest overlays metadata on those activities, preserving their progress IDs:

```json
{
  "version": 1,
  "activities": {
    "M1.gf-1-a-small-program-supervi.execute.1": {
      "kind": "implementation",
      "criteria": ["The program prints the current time every five seconds."],
      "skills": ["Shell scripting"],
      "hints": ["Find the smallest observable result first."],
      "encounters": [
        {
          "id": "predict-first-output",
          "kind": "prediction",
          "prompt": "What should the first line of output contain?",
          "reference": "A timestamp."
        }
      ],
      "steps": [
        {
          "title": "Make the program repeat",
          "prompt": "Work on the repeating behavior in your lab terminal.",
          "criteria": ["Observe at least two timestamps."],
          "steps": [{"title": "Print one timestamp"}]
        }
      ]
    }
  }
}
```

Use actual IDs from your curriculum; the included `examples/services.exercises.json` is a working example. Supported engineering kinds are `implementation`, `modification`, `debugging`, `prediction`, `test_writing`, `reconstruction`, `integration` and `code_reading`. Existing activity kinds are preserved. Metadata can also override `title`, `prompt` and `reference`. Steps may nest up to eight levels. A parent containing substeps is complete when its leaf objectives are complete; put observable checks on the leaf objectives.

Add `encounters` when a larger activity needs authored prompts. Give each encounter an ID that stays stable within the parent, a `kind`, and one actionable `prompt`. Use optional `title`, `hints`, `reference`, `multiline`, and at most one item in `criteria`. Use the reference for authored feedback after the learner attempts the prompt. Encounters save independently and lead into the original activity, which keeps its own completion criteria. Reuse IDs when editing wording for the same encounter; use a new ID for different work.

While working on an authored encounter, press **F5** or type `:p` in plain mode to see the original assignment.

The manifest path is remembered per volume. Without one, contracts and “Done when” text become acceptance criteria where available; slow-walk `Check:` labels are also recognized. Tasks without explicit contracts use a general verification criterion. `d` supplies a general plan when no authored steps exist; it does not infer language-specific implementation instructions. If exercise requirements change, previous checkmarks and decomposition are reset while notes and results are retained.

Metadata stays in the curriculum/manifest. Learner checks, decomposition, evidence, blockers and next actions stay in the progress file. `--project DIR` associates a module with a directory without creating, reading or managing its source files.

## Reports and persistence

| Option | Purpose |
| --- | --- |
| `--status` | Current progress, next activity and saved practical context |
| `--modules` / `--module M82` | List modules / choose one |
| `--activities` | List current module activities and IDs |
| `--skills` | Verified practical history for skills named in manifests |
| `--notebook` / `--export notes.json` | Print answers and notes / save the open volume's for the CS Learning hub |

Progress remains in `~/.groundfloor/state.json` (`%USERPROFILE%\.groundfloor` on Windows). Existing activity IDs and completion records are preserved. The active prompt, feedback and encounter progress are saved alongside drafts and notebook entries. Writes use a temporary file and atomic replacement. The desktop saves drafts after a short typing pause and when hidden. Textual saves drafts periodically and on exit. Commands, submitted answers and checkpoints save immediately.

For project-local progress, set `GROUNDFLOOR_HOME` to an absolute `.groundfloor` directory before launching. No shell commands are executed from learner input and nothing is sent to a server. Outline contains no editor, terminal emulator, debugger, automatic test runner or AI integration.

## Validation

```sh
python -m unittest discover -s tests -v
```

The standard-library tests cover persistence, old activity IDs and records, both supplied HTML pages, nested decomposition, completion gates, scheduling, review isolation and plain mode. With Textual installed, the same command also runs headless interface tests for command entry, verification and save/resume. With PySide6 Essentials installed, the suite also exercises the panel and tray actions offscreen. Test the actual tray, edge placement, opacity and modifier-click behavior on a desktop before distributing a build.
