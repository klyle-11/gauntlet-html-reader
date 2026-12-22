# The Gauntlet VIII — Server Off: Keep It, Then Catch Up

## A short research guide in three small modules: the app still opens, what you had is still there, and it re-syncs when the server comes back

This volume continues the numbering from *The Gauntlet VII*, and it is much smaller. It isolates one feature:

> **You stop the server. The app still opens in the browser, or as an installed app, with everything you had. You keep working. The server starts again, and both sides end up the same.**

It is a guide for researching and learning, so the research targets are the main event. Each one is a single question with a time limit and a clear point to stop. The usual rule applies: **you do all implementation yourself.** This file gives you the questions, the order, the choices and the proof.

### The whole feature on one page

```
              SERVER ON                 SERVER OFF                 SERVER BACK
              ─────────                 ──────────                 ───────────
the app       loads from server         M83  opens from a          loads from server
              + a copy is kept               kept copy             again

your data     arrives from server       M84  read from this        M85  both sides
              + a copy is kept               device; changes            exchange what
                                             are kept and               they missed
                                             put in a waiting
                                             list
```

Three groups of features, one module each:

| Module | The question it answers | What you have at the end |
|---|---|---|
| [M83](#m83) (S) | Why does the page load at all with no server? | An app that opens after a full close, with the server stopped |
| [M84](#m84) (S) | Where does my stuff live, and what happens to new changes? | Data and changes that survive a reload, with a waiting list |
| [M85](#m85) (M) | How do both sides agree again? | A re-sync that loses nothing and doubles nothing |

### What you build on

One deliberately boring app, used in all three modules: **a packing list**. Items have a name and a tick. A small server keeps the list in a file or a small database, with one page and a few routes. Use whatever language you like. If the app is boring, everything you learn is about the feature.

Do the modules in order. Stopping after any one of them still leaves you with something that works.

### Research plan at a glance

Nine boxes, about four and a half hours of reading in total. **When the box ends, stop**, write one sentence that answers the question, and go and build. Anything interesting that doesn't answer it gets one line in the parking lot.

| Module | Question | Minutes |
|---|---|---|
| M83 | When does a service worker take over a page, and when does it update? | 45 |
| M83 | What can "the server is off" look like to a request? | 25 |
| M83 | What is an origin, and what belongs to it? | 25 |
| M84 | When is an IndexedDB write really saved? | 25 |
| M84 | When may a browser delete what I stored? | 25 |
| M84 | What is an outbox? | 25 |
| M85 | How do I find out the server is back? | 25 |
| M85 | What makes a request safe to send twice? | 25 |
| M85 | Both sides changed: what are my options? | 45 |

### Already covered elsewhere

The Reading Room builds these ideas into a much larger project, and M45 and Volume VI's M70 go deeper on merging and storage. You don't need any of them first. The reach-backs say where to go when you want more.

### How to stop the server

You will do this many times, so make it one command. There are three different "offs", and they don't behave the same:

1. **Stopped:** the process has ended, and connections are refused.
2. **Hanging:** the server accepts the connection and never answers.
3. **Answering with an error:** something in front of it, or the server itself, replies `502` or `503`.

The DevTools "Offline" checkbox is a fourth thing again. It is handy, but it is not proof that your app survives a stopped server.

---

<a id="m83"></a>
# M83 — It Still Opens · service worker, app shell & install · (S)

> **Story.** As someone using the packing list, I want to open it while its server is off, so that a stopped server doesn't mean a blank error page.
>
> **MVP.** After one visit with the server on, the app opens with the server stopped, in a tab and as an installed app.
>
> **Acceptance criteria.**
> - Close the browser completely, stop the server, open the browser again: the app appears.
> - It also appears when the server hangs or answers `502`.
> - With the server back on, a changed page reaches the user without clearing anything by hand.
> - The page tells the user when it is ready to open without the server.

## Ground Floor — A copy of the page, and something to hand it over

*Read this before the Briefing. It assumes you can write a small web server and a page with a script. It does not assume you've written a service worker. Try these on a throwaway page first.*

### GF.1 — The picture first

```
page ──request──▶ SERVICE WORKER ──▶ server          (on)
                        │
                        └──────────▶ Cache Storage   (off: the kept copy)
```

A service worker is a script the browser keeps for your site. It can answer the page's requests itself.

### GF.2 — See it fail first

**Do:** open your packing list, stop the server, and reload. Write down exactly what the browser shows. Now start it again.

### GF.3 — The smallest service worker

**Look up:** `navigator.serviceWorker.register`; the `install`, `activate` and `fetch` events; `caches.open`; and DevTools' Application panel.

**Do:** on the throwaway page, keep a copy of one HTML file at install and answer with it when the network fails.

### GF.4 — Run it and observe

**Notice and leave alone:**

1. **Stop the server and reload, then quit the browser and open the page again.** Did both work? That's M83's first trap.
2. **Put a server that always answers `502` on the same port and reload.** Kept copy or error? That's the second trap.
3. **Edit the HTML with the server on, then reload twice.** When did the edit appear? That's the third decision.
4. **Visit at `localhost`, then open `127.0.0.1` with the server off.** What happened? That's the third research target.

### GF.5 — Hand-off: what's yours in M83

| Ground Floor left this… | M83 asks you to… |
|---|---|
| One HTML file kept | Every file the app needs to start, or a failed install |
| A fallback when the network fails | A fallback for all three "offs" |
| Updates that arrive somehow | A way for new versions to arrive that you chose |
| You knowing it's ready | The page telling the user it's ready |

### GF.6 — Check yourself before moving on

- Which files does your app need before it can show anything?
- What's the difference between the Cache Storage and the browser's ordinary HTTP cache?
- Which event is the right moment to keep the files?

## Briefing

An app that survives a stopped server has two separate problems: opening, and having data. This module is only about opening. The files that make the app start (HTML, scripts, styles, icons) are often called the **app shell**.

It depends a little on where the app runs:

| Where it runs | Where the shell comes from when the server is off |
|---|---|
| Browser tab | A service worker's kept copy |
| Installed web app (PWA) | The same service worker. Installing adds an icon and a window, not offline support |
| Packaged app (Electron, Tauri, Capacitor) that ships its own pages | The files are inside the app, so most of this module is already done for you |

M84 and M85 apply to all three.

## The trap

1. **Testing with the tab still open.** A page that is already open looks fine with the server off. The test is a full close and reopen.
2. **Only handling "refused".** To `fetch`, a `502` is still an answer, and a server that hangs is just slow. Neither one triggers the code you wrote for "the network failed".

## The feature

- A service worker that keeps the whole shell, or fails its install.
- An answer for all three "offs", including a limit on how long to wait.
- A web app manifest, so it can be installed.
- A small "ready to open without the server" line that is only shown when it's true.

## Decision map

1. **Which comes first?** Kept copy first · server first · kept copy now, refresh behind it.
   *Forcing:* which one shows an old page while the server is on, and which one makes people wait while it's off?
2. **How long to wait** for a server that hangs before using the kept copy.
3. **How a new version arrives.** On the next full open · at once · when the user presses "Update".
   *Forcing:* two tabs are open on the old version. What happens to them?

## Research targets

- **When does a service worker take over a page, and when does it update? — 45 min (deep).**
  Start with [The service worker lifecycle](https://web.dev/articles/service-worker-lifecycle?hl=en), then [Using Service Workers](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers).
  **Done when:** you can explain "installed", "waiting" and "active" using your own two reloads from GF.4.
- **What can "the server is off" look like to a request? — 25 min.**
  Mostly an experiment. Try `fetch` against a stopped, a hanging and a `502` server.
  **Done when:** you have a three-row table: does `fetch` throw, what is `response.ok`, and how long did it take?
- **What is an origin, and what belongs to it? — 25 min.**
  Look up *origin* and *secure context* on MDN.
  **Done when:** you can say why `localhost:5000`, `127.0.0.1:5000` and `localhost:5001` are three separate apps to the browser, and why a phone opening `http://192.168.…` gets no service worker.

## Out of scope

Your data (that's M84), keeping large media, push notifications, app stores. → parking lot.

## Measure ritual

Fill in this grid after a full close and reopen each time.

| Server is… | Opens in a tab? | Opens installed? | Seconds until visible |
|---|---|---|---|
| Stopped | | | |
| Hanging | | | |
| Answering `502` | | | |

## Hint ladder

<details><summary>It works on reload but not after closing the browser</summary>

**Orient:** is the service worker answering that first request, or was the page simply still in memory?

**Approach:** look in the Application panel for an *activated* worker and for the exact address you open. Compare the address with what's in the cache, character by character.

</details>

<details><summary>With a 502 I still see the error page</summary>

**Orient:** which branch of your code ran?

**Approach:** `fetch` only rejects when no response arrived. Decide which responses count as "the server is there", and treat the rest as off.

</details>

## The slow walk

1. List every file the app needs to start.
2. Keep them at install. **Check:** rename one so it's missing, and confirm the install fails.
3. Answer page loads for a stopped server. **Check:** full close, then reopen.
4. Add the waiting limit and the error answers. **Check:** all three rows of the grid.
5. Decide how updates arrive, then ship a visible change and watch it land.
6. Add the manifest, install it, and add the "ready" line.

## Prove it — the three rooms

- **Interview:** explain what happens, request by request, when the app opens with its server stopped.
- **Design review:** someone says "it's a PWA, so it works offline". Say what installing does and doesn't give you.
- **Meetup:** "I killed the server, rebooted my laptop, and the app still opened."

**Reach-backs:** RR05, for the same idea inside the Reading Room · M77 in Volume VI, for shipping small bundles.

---

<a id="m84"></a>
# M84 — It's Still There · IndexedDB, saved states & a waiting list · (S)

> **Story.** As someone using the packing list, I want to see my items and keep changing them while the server is off, so that nothing I do depends on it being there.
>
> **MVP.** The list is read from this device. Every change is saved on this device first, and is also put in a waiting list for the server.
>
> **Acceptance criteria.**
> - With the server off, items can be added, ticked, renamed and deleted.
> - All of that is still there after a full close and reopen.
> - The user can tell "saved on this device" from "on the server too".
> - Killing the tab halfway never leaves a change without its waiting-list entry, or the other way round.

## Ground Floor — A database inside the browser

*Read this before the Briefing. It assumes M83's app that opens without a server. It does not assume you've used IndexedDB. Try these on a throwaway list first.*

### GF.1 — The picture first

```
you tick an item
      │
      ▼
ONE TRANSACTION ─┬─ items        what the screen shows
                 └─ waiting      what the server hasn't confirmed yet
      │
      ▼
"Saved on this device"           ← the server isn't involved yet
```

### GF.2 — Three places to put things

**Look up:** `localStorage`, Cache Storage and IndexedDB, with one line on what each is meant for. Note that a service worker can't use `localStorage`.

### GF.3 — One store, one transaction

**Look up:** `indexedDB.open` and `onupgradeneeded`; `readwrite` transactions; the transaction's `complete` event; and the small `idb` wrapper library.

**Do:** save three names, reload with the server off, and show them.

### GF.4 — Run it and observe

**Notice and leave alone:**

1. **Find the line where your code says "saved".** Had the transaction completed? That's M84's first trap.
2. **Write to two stores in two separate transactions, and kill the tab in between.** What do you have? That's the second trap.
3. **Add an item, tick it, then rename it, all with the server off.** Is that three things to send, or one? That's the second decision.
4. **Call `navigator.storage.persisted()`.** What did it say? That's the second research target.

### GF.5 — Hand-off: what's yours in M84

| Ground Floor left this… | M84 asks you to… |
|---|---|
| Three names in one store | The real list, read from the device every time |
| "Saved", said too early | Honest states for saved here, waiting, and failed |
| Two transactions that can disagree | One transaction for the change and its waiting entry |
| A new item with no server to number it | An id made on the device |

### GF.6 — Check yourself before moving on

- Which event tells you a transaction has finished?
- Where would you keep a page's HTML, and where would you keep an item?
- If the server normally hands out ids, what does a new item use while it's off?

## Briefing

The change that makes everything else easy is this: **the screen reads from the device, always.** The server stops being where the app gets its data, and becomes something the device exchanges data with.

Changes the server hasn't confirmed go in a waiting list, usually called an **outbox**. It has to live in the database, because a list in memory disappears with the tab.

Kept in the browser is not the same as backed up. The user can clear it, and browsers may delete it when space runs low. Find out how that works before promising anything.

## The trap

1. **Saying "saved" too early.** Starting a write is not finishing it.
2. **Saving the change and the waiting entry separately.** One day the tab dies between them, and that change never reaches the server.
3. **Two code paths.** "If online, call the server, otherwise save locally" gives you two apps to debug. Save locally every time.

## The feature

- Items and the outbox in IndexedDB, written in one transaction.
- Ids made on the device.
- A visible state for each change: saved here, on the server too, or failed.
- A request for persistent storage, and a plain message when saving fails.
- An "Export" button that downloads the list as a file.

## Decision map

1. **Where the list lives.** IndexedDB · SQLite in the browser · `localStorage`.
   *Forcing:* which of them can save an item and its outbox entry together?
2. **What an outbox entry holds.** The action ("tick item 7") · the whole item as it is now.
   *Forcing:* what happens to each when the same item is changed five times?
3. **What the user sees.** A mark on every item · one line for the whole app · only problems.

## Research targets

- **When is an IndexedDB write really saved? — 25 min.**
  Start with MDN's *Using IndexedDB*, then [Chrome's note on relaxed durability](https://developer.chrome.com/blog/indexeddb-durability-mode-now-defaults-to-relaxed/).
  **Done when:** you can name the event you wait for, and say what a crashed tab and a power cut could each still cost you.
- **When may a browser delete what I stored? — 25 min.**
  Read [Storage quotas and eviction criteria](https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria).
  **Done when:** you know what `persist()` changes, what Safari does after seven days of browser use without a visit, and whether part of your data can be deleted on its own.
- **What is an outbox? — 25 min.**
  Search for *outbox pattern offline first*, and skim [TanStack DB's offline transactions](https://tanstack.com/db/latest/docs/guides/offline-transactions) as one real example.
  **Done when:** you can draw the life of one entry, from the moment it's made to the moment it's removed.

## Out of scope

Sending anything (that's M85), encryption, large files, undo history. → parking lot.

## Measure ritual

With the server off, make ten changes, kill the tab during the last one, and reopen.

**Numbers:** changes shown as saved, changes still there, and outbox entries. The first two must match, and every change must have its entry.

## Hint ladder

<details><summary>"The transaction has finished" before my second write</summary>

**Orient:** what did you wait for between the two writes?

**Approach:** a transaction closes itself when it has nothing left to do. Finish any other waiting (a `fetch`, a timer) before you open it.

</details>

<details><summary>I don't know when to remove an outbox entry</summary>

**Orient:** what does the device know at the moment it sends the request?

**Approach:** list the ways a request can end. In which of them are you *sure* the server has the change? Leave the entry alone in all the others.

</details>

## The slow walk

1. Make the screen read from IndexedDB only. **Check:** unplug the server, and nothing on the screen changes.
2. Fill it from the server when the server is there.
3. Make ids on the device.
4. Save each change and its outbox entry in one transaction. **Check:** the kill test.
5. Show the states.
6. Ask for persistent storage, and add the export.

## Prove it — the three rooms

- **Interview:** trace one tick from the tap to "saved on this device", and name every point where it could be lost.
- **Design review:** a teammate keeps the waiting list in a JavaScript array. Show them when it disappears.
- **Meetup:** "My app doesn't have an offline mode. It works the same way all the time."

**Reach-backs:** M26, for simple saving · M70 in Volume VI, for history and crash testing in depth.

---

<a id="m85"></a>
# M85 — Catch Up · detecting the server, safe retries & merging changes · (M)

> **Story.** As someone who used the packing list while its server was off, I want it to catch up on its own when the server returns, so that every device shows the same list and nothing I did is lost or doubled.
>
> **MVP.** The app notices that the server is back, sends its outbox, fetches what it missed, and both sides match.
>
> **Acceptance criteria.**
> - Start the server again with the app open: it catches up without a reload.
> - Start the server while the app is closed: it catches up the next time it's opened.
> - If the server saves a change but its reply is lost, the change still exists exactly once.
> - Two devices change different items while the server is off: both changes survive.
> - An item deleted on one device doesn't come back from the other.

## Ground Floor — Asking twice, safely

*Read this before the Briefing. It assumes M84's outbox. It does not assume you've written any kind of sync. Two browser profiles make good stand-ins for two devices.*

### GF.1 — The picture first

```
device                                   server
  │── are you there? ─────────────────────▶│
  │◀───────────────────────────── yes ─────│
  │── my outbox ──────────────────────────▶│  apply each change once
  │◀──────────── "I have these ones" ──────│
  │   remove only those                    │
  │── what changed since I last asked? ───▶│
  │◀──────────── changes and deletions ────│
  │   merge them into the device's copy    │
```

### GF.2 — Is it there?

**Look up:** `navigator.onLine` and its caveats on [MDN](https://developer.mozilla.org/docs/Web/API/Navigator/onLine).

**Do:** stop only your server, leave the Wi-Fi on, and print `navigator.onLine`.

### GF.3 — The lost reply

**Do:** make the server save an item and then drop the connection without replying. Send the same item again. Count the items.

### GF.4 — Two copies

**Do:** open the list in two browser profiles and stop the server. Rename an item in one, tick the same item in the other, and write down what you'd *want* the result to be.

### GF.5 — Run it and observe

**Notice and leave alone:**

1. **`navigator.onLine` with the server stopped.** Was it any use? That's M85's first decision.
2. **Your count after the lost reply.** That's the first trap, and the second decision.
3. **Your renamed and ticked item.** Does one side have to lose? That's the third decision.
4. **Delete an item in one profile while the other still has it.** After an exchange, how does the server know it was deleted, and not just new on the other side? That's the fourth decision.

### GF.6 — Hand-off: what's yours in M85

| Ground Floor left this… | M85 asks you to… |
|---|---|
| A flag that says "online" | A way to know that *your* server is back |
| An item saved twice | Changes that are safe to send again |
| One wish, written on paper | A merge rule you can say in one sentence |
| A deletion nobody remembers | Deletions that travel like any other change |

### GF.7 — Check yourself before moving on

- What did `navigator.onLine` say with your server stopped, and why?
- After a request fails, what do you know about whether the server did the work?
- Why can't a deletion simply be an item that's missing?

## Briefing

Re-syncing is four small jobs: **notice, send, fetch, merge.** Build and test them one at a time.

The hardest idea is that a failed request tells you very little. The server may never have seen it, or it may have done the work and lost its reply. You can't find out which, so you make sending it again harmless.

The second idea is that "both sides changed" needs a rule, and picking the rule is a product decision. For a packing list, a simple one may be fine. Say it out loud, then make the code match it.

## The trap

1. **Removing from the outbox when you send.** Remove an entry when the server confirms it, and not before.
2. **Trusting one signal that the server is back.** The network may have been fine all along, so an "online" event may never fire.
3. **Replacing the device's copy with the server's.** If anything is still waiting in the outbox, you just erased it from the screen.

## The feature

- A check that your server is really there, with growing pauses between tries.
- Sending the outbox in order, and removing only what's confirmed.
- A server that applies each change once, however often it arrives.
- Fetching what changed since last time, deletions included.
- A merge rule, written as one sentence in the README.
- A line for the user: "3 changes waiting", "Catching up", "Up to date".

## Decision map

1. **What tells you the server is back?** A small request every so often · trying whenever the app is opened or focused · a connection the server holds open · several of these together.
   *Forcing:* the app has been in the background for two days. Which one notices first?
2. **What makes a change safe to repeat?** An id on each change that the server remembers · requests that set a value and don't add to it.
   *Forcing:* what does each do for "add an item", and for "add 1 to the count"?
3. **When both sides changed the same item.** Latest change wins · merge field by field · keep both and ask.
   *Forcing:* use your rename and tick from GF.4. And whose clock decides "latest"?
4. **How a deletion travels.** A "deleted" mark that is kept · a separate list of deleted ids.
   *Forcing:* a device returns after three months. Do you still have the mark?
5. **Build it or use a library.** Your own for this app · an existing sync library.
   *Forcing:* decide after your own version works, so you know what you'd be handing over.

## Research targets

- **How do I find out the server is back? — 25 min.**
  Compare a timed health check, the `visibilitychange` event, `EventSource`, and the Background Sync API ([browser support](https://caniuse.com/wf-background-sync)).
  **Done when:** you have picked a combination that works in every browser you care about, and can say what each part is for.
- **What makes a request safe to send twice? — 25 min.**
  Look up *idempotent* on MDN, then skim the introduction of the [Idempotency-Key draft](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/).
  **Done when:** you can explain your GF.3 result, and what the server has to remember to fix it.
- **Both sides changed: what are my options? — 45 min (deep).**
  Look up *last write wins*, *field-level merge*, *tombstone* and *CRDT*. For the ideas behind it all, skim [Local-first software](https://inkandswitch.com/essay/local-first/).
  **Done when:** you can write your packing list's rule in one sentence, and name one kind of app where that rule would be wrong.

## Out of scope

Live collaboration, syncing between devices with no server, accounts and permissions, writing a CRDT. → parking lot.

## Measure ritual

Use two profiles, with the server off. Make five changes in each, including one deletion and one item changed in both. Start the server, and make it drop its first reply.

**Numbers:** seconds until both match, changes lost (must be **0**), and changes doubled (must be **0**). For the item changed in both, does the result match your one-sentence rule?

## Hint ladder

<details><summary>It never notices that the server is back</summary>

**Orient:** what exactly are you waiting for, and who would send it?

**Approach:** the network never went away, so don't wait for the browser to tell you. Ask your own server. Also check what happens to your timer when the tab is in the background.

**Near-spoiler (after two attempts):** try when the app opens, when it becomes visible, and on a timer with growing pauses. If you use `EventSource`, test it against a `502` as well as a stopped server: it keeps retrying after a refused connection, but closes for good after an error status, so your code has to open a new one.

</details>

<details><summary>Items appear twice after a bad connection</summary>

**Orient:** does the server know it has seen this change before?

**Approach:** follow one change by its id through both attempts. Where was the id made, and does the second attempt carry the same one?

</details>

<details><summary>Deleted items come back</summary>

**Orient:** from the server's side, what is the difference between "deleted there" and "never had it"?

**Approach:** a missing item can't say why it's missing. Something has to be kept that does.

</details>

## The slow walk

1. Notice: show "server is here" or "server is off", and nothing more. **Check:** all three "offs" from the introduction.
2. Send one outbox entry and remove it when it's confirmed.
3. Make the server apply repeats once. **Check:** the lost reply.
4. Send the whole outbox. **Check:** stop the server halfway through.
5. Fetch what changed since last time, with the outbox empty.
6. Merge when the outbox isn't empty, using your rule. **Check:** the rename and the tick.
7. Add deletions. **Check:** nothing comes back.
8. Run the measure ritual.

## Prove it — the three rooms

- **Interview:** the reply to a save was lost. Explain what the device knows, what it does next, and why that is safe.
- **Design review:** someone suggests "just reload from the server when it's back". Show what that erases.
- **Meetup:** "I pulled the plug on the server in the middle of a sync, and both devices still ended up the same."

**Reach-backs:** RR06, for retries and lost replies · RR03, for merging as sets · M45, for CRDTs · M70 in Volume VI, for deletes and clocks.

---

<a id="source-shelf-volume-viii"></a>
# What's current, December 2026

Look here when a tutorial and your browser disagree. Support changes, so check the link before relying on a row.

| Topic | Where it stands |
|---|---|
| Service worker static routing (rules that skip the worker's own code) | In Chrome since 123 and Safari since 27, not in Firefox. [Support](https://caniuse.com/wf-service-workers-static-routes). An optimisation, so leave it until M83 works |
| Background Sync (finish sending after the page closes) | Chromium browsers only. [Support](https://caniuse.com/wf-background-sync). It reacts to the network returning, which isn't the same as your server returning |
| IndexedDB durability | Chrome's default has been "relaxed" since 121, like Firefox and Safari. [Details](https://developer.chrome.com/blog/indexeddb-durability-mode-now-defaults-to-relaxed/) |
| Safari's seven-day rule | With cross-site tracking prevention on, script-created data is deleted after seven days of browser use without interacting with the site. [Details](https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) |
| SQLite in the browser | Works on the browser's private file system, with several modes that differ in how they handle more than one tab. [Options](https://sqlite.org/wasm/doc/trunk/persistence.md) |
| Hosted page talking to a server on your own machine or network | Chrome asks the user for permission, split into local network and loopback since 145. [Guide](https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access) |
| `Idempotency-Key` header | Still an IETF draft (version 09, November 2026). [Draft](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/) |

**If you look at sync libraries,** ask each one the same question first: *does it accept changes while the server is off, and keep them through a restart?* The answers differ. [TanStack DB](https://tanstack.com/db/latest/docs/guides/offline-transactions) has a stored outbox for this. [Zero](https://zero.rocicorp.dev/docs/offline) keeps reads working, but refuses writes once it counts as disconnected, and explains why. For an overview, see [The Architecture of Local-First Web Development](https://smashingmagazine.com/2026/05/architecture-local-first-web-development/) (May 2026).

---

<a id="closing-test-volume-viii"></a>
# The server-off drill

This is the whole volume in one sitting. Run it when M85 is done, and again whenever you add this feature to a real app.

1. Open the app on two devices or profiles, with the server on.
2. Stop the server. Quit both browsers completely.
3. Open both again. **The app and the list are there.**
4. Change something on each: add, tick, rename and delete. Change one item on both.
5. Quit and reopen both once more. **Every change is still there.**
6. Start the server, and make it lose its first reply.
7. Wait. **Both devices match, nothing is missing, and nothing is doubled.**

Then answer these without notes:

- Which part made step 3 work, and which part made step 5 work?
- What did each device know, and not know, after the lost reply?
- What is your merge rule, in one sentence?
- What would it take to lose data in this app now?

If the drill passes and you can answer those, you know how to do this feature.
