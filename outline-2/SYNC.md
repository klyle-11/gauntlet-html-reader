# Keep one library in a folder

**Choose a workspace you trust.** Each app needs its own grant to the same directory. For CS Learning use the data workspace, one level above `Shared`. To keep everything on one computer, choose a folder outside all cloud drives. Sync needs no account, local HTTP service or network connection. Loading an external source or media URL contacts its host. A cloud drive or a connected CS Learning client can transfer files independently.

1. Create an empty folder or choose an existing workspace. Connect it in Outline 2's **Shared folder** controls. The desktop app remembers the path. A desktop Chromium browser on HTTPS or localhost can remember the folder handle, though the browser may request permission again. If the folder moved, disconnect and choose it again.
2. Connect the same workspace in the [clipper](clipper/README.md), a second instance of Outline 2 or another compatible app. Each profile keeps its own offline copy. Attaching a folder merges its contents with **all** local Outline 2 records, including revisions, deleted records and attachments. Unedited example data stays local until a sample is edited or referenced.
3. Drop a Markdown file or picture in `In/`. Look in Inbox. Add a note, then verify that it appears on the other device. The desktop app watches for changes and checks again every 12 seconds. The browser checks every 3 seconds while active. Timers may slow down in a background tab. The app must be open to pick up files.
4. Disconnect to stop sharing. This forgets the folder and preserves each copy. Connecting to a different folder will also copy the current library there. Use independent browser profiles for unrelated libraries.

Files and database contents are unencrypted. Anyone with access can read and modify them. Back up the workspace. Clearing browser storage before local changes reach the folder can lose those changes. Files in `In/` remain there. Removing an event file by hand can cause another replica to restore it. Deleting something in the app keeps its history. There is no permanent purge or automatic compaction.

## Capture from a script, shortcut or another app

Use a unique name for each capture. Write a complete file into `In/`, preferably by renaming a temporary file starting with a dot. Each filename and content pair maps to one piece. A changed file is another capture, so edits to the original never replace your saved copy.

- Plain text, Markdown and source files become editable pieces. A URL alone in a text file, a Windows `.url` shortcut or an XML `.webloc` file becomes a link or direct media reference. A file is one piece, even with several headings.
- Supported file extensions include PNG, JPEG, WebP, AVIF, GIF, PDF, MP4, WebM, MOV, MP3, M4A and WAV. Playback depends on installed codecs. Text and capture JSON are limited to 20 MiB each. Only files directly in `In/` are read.
- `Outline2/menu.json` contains an array of destinations. Each has an `id`, `title`, `at` timestamp and `heads` array. Use an outline ID and optionally a heading ID from that menu. Omit both for Inbox. Write one UTF-8 JSON object per file, such as `In/257edd8a-1b48-4193-8f87-ac3edab264fc.json`.

```json
{
  "kind": "quote",
  "title": "Reading notes",
  "text": "What changes when I move this example?",
  "source": "https://example.org/article",
  "url": "https://example.org/article#section",
  "created": 1767225600000,
  "note": "Try this in the next draft.",
  "outline": "a-project-id",
  "under": "a-heading-id"
}
```

Use `text`, `quote`, `link`, `code`, `image`, `video`, `audio` or `pdf` for `kind`. Time is Unix milliseconds. HTTP(S) addresses only. For offline media, write bytes first to `Outline2/assets/<unique filename>`. Send that basename in `asset` and its content type in `mime`. Use letters, digits, hyphens, underscores and a file extension. The app retries missing attachments. Remote media stays a URL until the reader requests it.

## Existing integrations

- **CS Learning** follows [the hub's file contract](https://github.com/klyle-11/cs-learning/blob/claude/new-system/docs/shared-files.md). In a compatible hub, send a section or selected words to Outline. Outline 2 reads the latest `now` in `Shared/Outline/hub.json` and adds a piece with the source page, heading and anchor. Write a note **on that piece** to send it back. The replica writes `Shared/Outline/outline-o2-<writer>.json` using `outline-notes/1`. Newer text edits from the hub flow back. The hub can skip locked or unknown pages. The marker describes a single latest selection. Sending several sections before a scan can skip intermediate selections. A removal in the hub leaves your local copy intact. This bridge covers text notes and their anchors. It does not mirror every document, heading, image annotation or placement in the hub.
- **ig-rb-ext** uses the destination menu in `Shared/Outline/outlines-outline2.json`, explicit sends in `Shared/Outline/sent-ig-rb-ext-*.json` and associated JPEGs. Optional saved-library import reads `Shared/ig-rb-ext-*.json`. This takes snapshots. Later removal from ig-rb-ext leaves earlier captures in Outline. See [clipper setup](clipper/README.md) for browser capture and Web Annotation import.
- **Phone** can send text, an image or a PDF by saving it to an iCloud Drive workspace's `In/` directory in Files. Use JPEG for phone photos. A Shortcut could write the capture object above. Mobile Safari does not expose a persistent writable iCloud Drive directory to a PWA. An iOS app could request a directory in the system picker and keep a security-scoped bookmark for later access. It would need to handle revocation, stale bookmarks, file coordination, download placeholders and background execution limits. A cloud provider decides when bytes move. No instant delivery guarantee or native iOS client is included.

## From an ig-rb-ext capture to a section

1. In Outline 2 create an outline, give a line the heading style and connect a workspace. In ig-rb-ext's saved list choose the same workspace for sync. Reopen its destination menu after editing headings.
2. Use **Send to Outline** on a saved item. Pick the outline and heading or name a new outline. Open the destination in Outline. The piece lands after that heading's existing children. A stale or missing heading sends the piece to the end of the outline. Repeated scans preserve the original piece, notes and position. A new intentional send has its own ID.
3. Open the piece to follow its source, write about it or add an image point. The explicit send contains the source link, title, caption and optionally a small JPEG. A preview of a video is still a JPEG. Direct media addresses without previews can be loaded on demand. Where the extension shared a direct video or audio URL separately, enable the saved-library import to collect it. The original file may still require a login or a fresh link.

The bridge matches ig-rb-ext's [sender](https://github.com/klyle-11/ig-rb-ext/blob/main/src/lib/library/outline.ts) and [folder code](https://github.com/klyle-11/ig-rb-ext/blob/main/src/lib/library/sharedSync.ts). It publishes `outlines/1`, up to 2,000 recent outlines with 200 headings each. Outline IDs use 8–36 letters, digits, underscores or hyphens. Heading IDs use the same characters and 1–40 positions. They identify a particular placement of a heading, even if the same words occur twice. The extension writes `outline-sent/1` with up to 2,000 sends per browser and a UUID per send. JPEGs under `Shared/Outline/pictures/` are copied into the local library. The separate `shared-items/1` file uses a writer UUID and an ID per member, including group members.

## Bring an original Outline library forward

Use the import action on a browser with a directory picker. Choose the original Outline **library** containing `log/` and `Things/`. If Outline used the hub workspace, this can be under `Shared/Outline/`. Keep the source folder as a backup. This importer requests read access only. Changes made in Outline 2 go to its own database and any connected sync folder.

[The importer](migration.js) reads complete JSONL records, takes the newest value per field across writers, skips deleted items and imports a snapshot. It keeps outline names, day pages, lines, task status, placement order, nesting, media, notes, text anchors, point and time annotations and common linked references. Local media must be downloaded under `Things/YYYY/`. Unsupported or missing files keep available metadata. Malformed and unfinished entries are counted. Existing imported IDs are left alone, even on another import. A repeat can add new records but will not apply edits made later in the source library.

Source formatting marks may remain as text. Old window positions, viewer caches, rich-text runs, PDF page coordinates, review schedules and the original edit timeline are not reconstructed. A media caption and its picture can become adjacent pieces. Live aliases, inline references and deleted ancestors have different representations in the two apps, so check complex nested documents after import.

## For other writers

`Outline2/events/<id>.json` is immutable. Most integrations should write captures instead. Each event is `{id, clock, time, changes}`. A unique ID names the file. The logical clock advances past all observed clocks on local edits. Concurrent updates sort by clock, then time, then event ID. Each change has a record ID, a type and the fields that changed. A conflict on a single field keeps both revisions and displays the later value. No character-level merge is attempted. Separate placement, annotation and connection records can change independently.

The browser keeps the events, attachments and folder grant in IndexedDB. Tabs share committed changes over BroadcastChannel. Reconnecting compares event names and fills missing files in either direction. A malformed event is retried and reported separately from other work. Files are assumed immutable once complete. Folder-level conflict copies, overwritten files, insufficient disk space and interrupted external writes still need attention. The menus are derived indexes and can lag while one replica catches up.

Run `node test/store.test.js` for ordering and history checks. Run `python test/store-browser.py` with Playwright and Chromium for IndexedDB, two tabs, real browser file handles in origin-private storage, missing and malformed files, reconnection, migration and hub fixtures. The test also writes an ig-rb-ext sender fixture, verifies the rendered image in its section and adds a note. Pass a PNG path as the first argument to save the resulting screen. The test substitutes the picker gesture and extension write. It does not exercise the user's workspace, installed external extension, live hub, physical phone or a real cloud provider.
