# The Gauntlet IX — Server Off: Keep It, Then Catch Up

## A short research guide in three small modules: the app still opens, what you had is still there, and it re-syncs when the server comes back

This volume continues the numbering from *The Gauntlet VIII*. It is small on purpose, and isolates one feature:

> **You stop the server. The app still opens in the browser, or as an installed app, with everything you had. You keep working. The server starts again, and both sides end up the same.**

It is a guide for researching and learning, so the research targets are the main event. Each one is a single question with a time limit and a clear point to stop. The usual rule applies: **you do all implementation yourself.** This file gives you the questions, the order, the choices and the proof.

### The whole feature on one page

```
              SERVER ON                 SERVER OFF                 SERVER BACK
              ─────────                 ──────────                 ───────────
the app       loads from server         M84  opens from a          loads from server
              + a copy is kept               kept copy             again

your data     arrives from server       M85  read from this        M86  both sides
              + a copy is kept               device; changes            exchange what
                                             are kept and               they missed
                                             put in a waiting
                                             list
```

Three groups of features, one module each:

| Module | The question it answers | What you have at the end |
|---|---|---|
| [M84](#m84) (S) | Why does the page load at all with no server? | An app that opens after a full close, with the server stopped |
| [M85](#m85) (S) | Where does my stuff live, and what happens to new changes? | Data and changes that survive a reload, with a waiting list |
| [M86](#m86) (M) | How do both sides agree again? | A re-sync that loses nothing and doubles nothing |

There is also one optional branch, for when the internet itself is the missing part:

| Module | The question it answers | What you have at the end |
|---|---|---|
| [M104](#m104) (M) | Which other networks could carry this, and how do I measure them? | Your app syncing with no internet, and a filled-in test sheet |

Its lookup tables are on [the network shelf](#network-shelf): networks, materials, open source projects and boards. M104 was added after Volume XII, so its number is out of order.

### What you build on

One deliberately boring app, used in every module: **a packing list**. Items have a name and a tick. A small server keeps the list in a file or a small database, with one page and a few routes. Use whatever language you like. If the app is boring, everything you learn is about the feature.

Do M84 to M86 in order. Stopping after any one of them still leaves you with something that works.

### Research plan at a glance

Nine boxes for the main three modules, about four and a half hours of reading. The optional M104 adds five more, about two and a half hours. **When the box ends, stop**, write one sentence that answers the question, and go and build. Anything interesting that doesn't answer it gets one line in the parking lot.

| Module | Question | Minutes |
|---|---|---|
| M84 | When does a service worker take over a page, and when does it update? | 45 |
| M84 | What can "the server is off" look like to a request? | 25 |
| M84 | What is an origin, and what belongs to it? | 25 |
| M85 | When is an IndexedDB write really saved? | 25 |
| M85 | When may a browser delete what I stored? | 25 |
| M85 | What is an outbox? | 25 |
| M86 | How do I find out the server is back? | 25 |
| M86 | What makes a request safe to send twice? | 25 |
| M86 | Both sides changed: what are my options? | 45 |
| M104 | Is one small computer enough, and what runs out first? | 25 |
| M104 | Which networks work without the internet, and who can reach them? | 25 |
| M104 | How do I measure distance, speed, loss, capacity and security? | 45 |
| M104 | Which materials help a signal, and which stop it? | 25 |
| M104 | Which open source projects and boards fit, and what may I transmit? | 25 |

### Already covered elsewhere

The Reading Room builds these ideas into a much larger project, and M45 and Volume VI's M70 go deeper on merging and storage. You don't need any of them first. The reach-backs say where to go when you want more.

### How to stop the server

You will do this many times, so make it one command. There are three different "offs", and they don't behave the same:

1. **Stopped:** the process has ended, and connections are refused.
2. **Hanging:** the server accepts the connection and never answers.
3. **Answering with an error:** something in front of it, or the server itself, replies `502` or `503`.

The DevTools "Offline" checkbox is a fourth thing again. It is handy, but it is not proof that your app survives a stopped server.

---

<a id="m84"></a>
# M84 — It Still Opens · service worker, app shell & install · (S)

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

1. **Stop the server and reload, then quit the browser and open the page again.** Did both work? That's M84's first trap.
2. **Put a server that always answers `502` on the same port and reload.** Kept copy or error? That's the second trap.
3. **Edit the HTML with the server on, then reload twice.** When did the edit appear? That's the third decision.
4. **Visit at `localhost`, then open `127.0.0.1` with the server off.** What happened? That's the third research target.

### GF.5 — Hand-off: what's yours in M84

| Ground Floor left this… | M84 asks you to… |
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

M85 and M86 apply to all three.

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

Your data (that's M85), keeping large media, push notifications, app stores. → parking lot.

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

<a id="m85"></a>
# M85 — It's Still There · IndexedDB, saved states & a waiting list · (S)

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

*Read this before the Briefing. It assumes M84's app that opens without a server. It does not assume you've used IndexedDB. Try these on a throwaway list first.*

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

1. **Find the line where your code says "saved".** Had the transaction completed? That's M85's first trap.
2. **Write to two stores in two separate transactions, and kill the tab in between.** What do you have? That's the second trap.
3. **Add an item, tick it, then rename it, all with the server off.** Is that three things to send, or one? That's the second decision.
4. **Call `navigator.storage.persisted()`.** What did it say? That's the second research target.

### GF.5 — Hand-off: what's yours in M85

| Ground Floor left this… | M85 asks you to… |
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

Sending anything (that's M86), encryption, large files, undo history. → parking lot.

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

<a id="m86"></a>
# M86 — Catch Up · detecting the server, safe retries & merging changes · (M)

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

*Read this before the Briefing. It assumes M85's outbox. It does not assume you've written any kind of sync. Two browser profiles make good stand-ins for two devices.*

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

1. **`navigator.onLine` with the server stopped.** Was it any use? That's M86's first decision.
2. **Your count after the lost reply.** That's the first trap, and the second decision.
3. **Your renamed and ticked item.** Does one side have to lose? That's the third decision.
4. **Delete an item in one profile while the other still has it.** After an exchange, how does the server know it was deleted, and not just new on the other side? That's the fourth decision.

### GF.6 — Hand-off: what's yours in M86

| Ground Floor left this… | M86 asks you to… |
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

<a id="m104"></a>
# M104 — Another Way Across · a Pi server, other networks & measuring a link · (M)

> **Story.** As someone whose app can already wait for its server, I want to know which networks could carry its changes when there is no internet, so that I choose one from measurements and not from the number on the box.
>
> **MVP.** One small server on a network with no internet, one outbox delivered across it, and one filled-in test sheet for that link.
>
> **Acceptance criteria.**
> - With the internet unplugged, a second device still opens the packing list and syncs.
> - The test sheet has numbers for distance, speed, delay, loss and capacity, each with the conditions it was measured in.
> - You can say who is able to receive the signal, and who is able to read it.
> - You can name one job this link is good for, and one it can't do.

## Ground Floor — The internet is one network among several

*Read this before the Briefing. It assumes M86's re-sync. It does not assume a Raspberry Pi or any radio: a laptop as the server, a phone, and a home router with its internet cable unplugged are enough. It's an optional branch, so skip it if you only wanted M84 to M86.*

### GF.1 — The picture first

```
your app + outbox            the same changes, whichever way they travel
      │
      ├── home network, no internet ─────── a building       fast
      ├── long-range Wi-Fi or a mesh ────── a neighbourhood  medium
      ├── small radio messages (LoRa) ───── a town, maybe    very slow
      ├── satellite messages ────────────── almost anywhere  tiny
      └── a USB stick in a pocket ───────── wherever you go  slow to start, huge
```

### GF.2 — No internet, still a network

**Look up:** the difference between a *LAN* and the internet; private IP addresses; and mDNS (`something.local`).

**Do:** unplug the internet from your router and leave the router on. Open the packing list from a phone, using the server's address.

### GF.3 — Your first link measurement

**Look up:** `ping`, `iperf3`, and what *RSSI* and *SNR* mean.

**Do:** run `iperf3` between two devices next to the router, then again two rooms away. Write down speed, `ping` time and signal strength for both.

### GF.4 — Run it and observe

**Notice and leave alone:**

1. **The speed next to the router against the speed on its box.** How far apart are they? That's M104's first trap.
2. **Two rooms away: what changed most, speed, delay or loss?** That's the third research target.
3. **How many bytes is one entry in your outbox?** Count them after it's turned into JSON. That's the second decision.
4. **Who else could receive what you just sent?** Someone in the next flat? That's the third decision.

### GF.5 — Hand-off: what's yours in M104

| Ground Floor left this… | M104 asks you to… |
|---|---|
| A router with no internet | A network you chose, and the reason |
| Two quick speed tests | A test sheet that someone else could repeat |
| An outbox that assumes a fast link | A size budget for each kind of link |
| "It's encrypted, I think" | A line for who can receive, read, fake and block |

### GF.6 — Check yourself before moving on

- Can two devices talk through your router with no internet? What carries it?
- What's the difference between a signal that is weak and one that is noisy?
- How long would your outbox take at 1,000 bits per second?

## Briefing

**Is a Raspberry Pi enough to run a server on the internet? Yes, for a personal or small-group app.** In [one review](https://www.cnx-software.com/2023/11/05/raspberry-pi-5-review-raspberry-pi-os-bookworm-benchmarks-power-consumption/), a Pi 5 moved about 940 Mbit/s over its network cable and used 3 to 4 W when idle. Other things run out first:

- **Your home upload speed.** At 20 Mbit/s, a 2 MB page can be delivered in full about once a second, whatever computer sends it.
- **The storage.** The same review's memory card wrote about 19 MB/s, against about 411 MB/s for a USB SSD.
- **One of everything.** One power supply, one disk and one connection.

Getting people to it safely from outside is M88's subject, and looking after it is M90's.

**"Alternative networks" is three different things,** and they are easy to mix up:

1. **A different way to carry bits:** cable, fibre, Wi-Fi, LoRa, satellite.
2. **Software that makes a network out of those:** Meshtastic, Reticulum, a Wi-Fi mesh.
3. **A private network on top of the internet:** WireGuard or Tailscale. These stop when your internet stops.

**A network only reaches people who have joined it.** Anyone can open a website. A LoRa mesh reaches only people with a matching radio, settings and key.

The [network shelf](#network-shelf) has the tables: what each network can do, which materials help or block it, and which boards and projects exist. Use it to look things up, and don't read it from top to bottom.

## The trap

1. **Believing the number on the box.** Advertised speed and range are best cases. A record made from a tower says little about your street.
2. **Buying the radio first.** The job picks the network, the network picks the software, and the software picks the board.
3. **Thinking hard to find means private.** Anyone in range can receive a radio signal. Only encryption stops them reading it.

## The feature

- A server on a network that has no internet, and the packing list syncing across it.
- One repeatable link test: same places, same sizes, same number of tries.
- A size budget: what may cross a slow link, and what has to wait for a fast one.
- A short note for each network you considered: reach, speed, cost, rules, and why you did or didn't pick it.

## Decision map

1. **Which job is this network for?** Everyone in one building · two buildings that can see each other · short messages across a town · anywhere on Earth.
   *Forcing:* write down the distance, the bytes per day and the longest acceptable wait before you look at any product.
2. **What crosses a slow link?** Everything · only the outbox · only short alerts.
   *Forcing:* use your real entry size, and work out how long ten entries would take.
3. **Where does the encryption happen?** In the radio system · in your app · in both.
   *Forcing:* who holds the shared key, and what can one lost device read?
4. **Which board?** Use what you have · a ready-made board · a board plus your own parts · your own PCB.
   *Forcing:* what does your own PCB give you that a ready-made one can't?

## Research targets

- **Is one small computer enough, and what runs out first? — 25 min.**
  Read the network and storage parts of the [Pi 5 review](https://www.cnx-software.com/2023/11/05/raspberry-pi-5-review-raspberry-pi-os-bookworm-benchmarks-power-consumption/), then measure your own upload speed.
  **Done when:** you can say how many page loads per second your connection allows, and what fails if one part breaks.
- **Which networks work without the internet, and who can reach them? — 25 min.**
  Use the first table on the [network shelf](#network-shelf), then [What is Reticulum?](https://reticulum.network/manual/whatis.html) and [Meshtastic's radio settings](https://meshtastic.org/docs/overview/radio-settings).
  **Done when:** you have crossed out every network that can't do your job, with one reason each.
- **How do I measure distance, speed, loss, capacity and security? — 45 min (deep).**
  Look up *link budget*, *goodput* and *packet loss*, then use the test sheet on the [network shelf](#network-shelf).
  **Done when:** you have filled in one row from a real test, and can explain why goodput is lower than the advertised rate.
- **Which materials help a signal, and which stop it? — 25 min.**
  Use the materials tables, then test one wall of your own.
  **Done when:** you can predict which of two walls will hurt more, and then check it.
- **Which open source projects and boards fit, and what am I allowed to transmit? — 25 min.**
  Pick one project from the shelf and open its own hardware list. Then find your country's rules for that radio band.
  **Done when:** you have one project, one board that its list supports, and one sentence about the rules.

## Out of scope

Designing a PCB or an antenna, amateur radio exams, a public service for strangers, sending large files over LoRa. → parking lot.

## Measure ritual

Choose three spots: beside the server, the place you actually need, and one step beyond that. At each, send the same 200-byte message 50 times.

| Spot | Distance and what's in between | Delivered out of 50 | Typical delay | Slowest | Signal (RSSI / SNR) | Useful bits per second |
|---|---|---|---|---|---|---|
| Beside it | | | | | | |
| Where I need it | | | | | | |
| One step further | | | | | | |

Add the date, the weather, the height of both ends, and the settings. **A result without its conditions can't be compared with anything.**

## Hint ladder

<details><summary>The phone can't find the server when the internet is unplugged</summary>

**Orient:** did the phone stay on that Wi-Fi, and is it asking for a name or an address?

**Approach:** phones often leave a Wi-Fi with no internet. Turn mobile data off for the test. Try the server's numeric address before its name, because an outside name may need the internet to be looked up.

**Near-spoiler (after two attempts):** plain `http://` on a home address is not a secure context, so M84's service worker won't run there. The page and the sync can still be tested. The offline part needs HTTPS that the phone trusts.

</details>

<details><summary>The signal is strong, but messages still get lost</summary>

**Orient:** strong compared with what?

**Approach:** compare SNR and not only RSSI. A loud room makes a loud voice hard to follow. Then check whether something else is sending at the same time, including your own relays.

</details>

<details><summary>It's much slower than the data rate says</summary>

**Orient:** what else has to be sent besides your message?

**Approach:** count headers, confirmations, repeats and waiting for a turn. In a mesh, each relay also sends the message again over the same air.

</details>

## The slow walk

1. Write the job in one line: how far, how much, how often, how late is too late.
2. Run the packing list on a network with no internet. **Check:** a second device syncs.
3. Measure the outbox in bytes.
4. Fill in the test sheet for the network you already have.
5. Cross out networks on the shelf that can't do the job. **Check:** each one has a reason.
6. Slow your test link down to the speed of the best remaining one, and sync again. **Check:** nothing is lost, only late.
7. Decide whether to buy anything. "No" is a good result.

## Prove it — the three rooms

- **Interview:** explain why a radio that reaches 10 km may still be the wrong choice for sending a photo.
- **Design review:** someone wants LoRa "because it's private". Say what it hides and what it doesn't.
- **Meetup:** "I unplugged the internet and my app kept syncing. Here are the numbers."

**Reach-backs:** M88, for being reached from the internet · M90, for looking after the box · M48, for Reticulum by hand · M54, for a Meshtastic console · RR08, for sending notes over LoRa.

---

<a id="source-shelf-volume-ix"></a>
# What's current, December 2026

Look here when a tutorial and your browser disagree. Support changes, so check the link before relying on a row.

| Topic | Where it stands |
|---|---|
| Service worker static routing (rules that skip the worker's own code) | In Chrome since 123 and Safari since 27, not in Firefox. [Support](https://caniuse.com/wf-service-workers-static-routes). An optimisation, so leave it until M84 works |
| Background Sync (finish sending after the page closes) | Chromium browsers only. [Support](https://caniuse.com/wf-background-sync). It reacts to the network returning, which isn't the same as your server returning |
| IndexedDB durability | Chrome's default has been "relaxed" since 121, like Firefox and Safari. [Details](https://developer.chrome.com/blog/indexeddb-durability-mode-now-defaults-to-relaxed/) |
| Safari's seven-day rule | With cross-site tracking prevention on, script-created data is deleted after seven days of browser use without interacting with the site. [Details](https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) |
| SQLite in the browser | Works on the browser's private file system, with several modes that differ in how they handle more than one tab. [Options](https://sqlite.org/wasm/doc/trunk/persistence.md) |
| Hosted page talking to a server on your own machine or network | Chrome asks the user for permission, split into local network and loopback since 145. [Guide](https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access) |
| `Idempotency-Key` header | Still an IETF draft (version 09, November 2026). [Draft](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/) |

**If you look at sync libraries,** ask each one the same question first: *does it accept changes while the server is off, and keep them through a restart?* The answers differ. [TanStack DB](https://tanstack.com/db/latest/docs/guides/offline-transactions) has a stored outbox for this. [Zero](https://zero.rocicorp.dev/docs/offline) keeps reads working, but refuses writes once it counts as disconnected, and explains why. For an overview, see [The Architecture of Local-First Web Development](https://smashingmagazine.com/2026/05/architecture-local-first-web-development/) (May 2026).

---

<a id="closing-test-volume-ix"></a>
# The server-off drill

This is M84 to M86 in one sitting. Run it when M86 is done, and again whenever you add this feature to a real app.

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

---

<a id="network-shelf"></a>
# The network shelf

A place to look things up for M104, checked in December 2026. Ranges are labelled by where they come from, because a claim, a record and a test on your street are three different things.

## Networks, side by side

| Network | Who can reach it | Distance | Speed | What it's good for |
|---|---|---|---|---|
| Home network with no internet | Anyone on your Wi-Fi or cable | A building | Up to about 940 Mbit/s measured on gigabit cable | The first thing to try |
| Fibre between buildings | Whoever is plugged in | 5 km at 1 Gbit/s, 10 km or more at 10 Gbit/s ([standard limits](https://foa.org/tech/Linkspec.htm)) | 1–10 Gbit/s and up | Permanent links |
| Point-to-point Wi-Fi or 60 GHz | The two ends | About 1.5 km claimed for [one 60 GHz pair](https://mikrotik.com/product/wireless_wire_nray), now discontinued | About 1 Gbit/s on that pair | Two roofs that can see each other |
| Wi-Fi mesh (LibreMesh, AREDN, community networks) | Anyone near a node | Grows with every node | Falls with every relay | A neighbourhood |
| Wi-Fi HaLow | Devices with a HaLow radio | Up to 1 km claimed for the [older chip](https://www.cnx-software.com/2025/01/14/morse-micro-mm8108-wifi-halow-soc-supports-up-to-43-33-mbps-transfer-rate-improves-range-and-power-efficiency/) | 1–15 Mbit/s [reported for OpenMANET](https://www.cnx-software.com/2026/09/16/openmanet-a-higher-bandwidth-meshtastic-alternative-leveraging-802-11ah-wifi-halow/) | Further than Wi-Fi, faster than LoRa |
| Bluetooth, Thread, Zigbee | Phones (Bluetooth), or matching devices | 196–345 m [measured outdoors](https://devzone.nordicsemi.com/nordic/nordic-blog/b/blog/posts/nrf52840-dk-range-testing-with-ble-zigbee-and-thread-protocols-at-0-4-and-8dbm-transmit-power-settings), 756 m in Bluetooth's long-range mode | Up to 1–2 Mbit/s, or 125 kbit/s at long range | Sensors, and phones nearby |
| ESP-NOW | ESP chips only | Test it yourself | About [214 kbit/s measured](https://docs.espressif.com/projects/espressif-esp-faq/en/latest/application-solution/esp-now.html) in the open | Small boards with no router |
| LoRa mesh (Meshtastic, MeshCore) | People with a matching radio and settings | A street or a town. The Meshtastic ground [record is 354 km](https://meshtastic.org/docs/overview/range-tests/), from towers in unusual weather | [0.34–21.9 kbit/s](https://meshtastic.org/docs/overview/radio-settings), shared by everyone in range | Short texts and sensor readings |
| Satellite messages | Your own service | Almost anywhere with open sky | [340 bytes out, 270 in](https://www.groundcontrol.com/product/rockblock-9603/) per message on a RockBLOCK 9603 | Alerts from remote places |
| A USB stick, carried | Whoever you hand it to | As far as you go | Huge once it arrives | Backups and large files |

**Reticulum** isn't in the list because it isn't a carrier. It runs over most of these, and needs only [a little more than 5 bits per second](https://reticulum.network/manual/whatis.html).

**To feel the difference,** here is 1 MB at the full rate, with nothing lost: about 0.01 seconds on gigabit cable, 1.6 seconds at 5 Mbit/s, and **about 2 hours** on Meshtastic's default LoRa setting (1.07 kbit/s). Real links are slower.

## How to measure each thing

| What | Measure it with | Write down | Easy mistake |
|---|---|---|---|
| Distance | A map, plus a delivery test at each spot | Where delivery drops below what you need | Recording the furthest single message that got through |
| Signal | RSSI and SNR from the radio or Wi-Fi tool | Both, at both ends | Looking at RSSI only |
| Speed | `iperf3` for IP networks. For LoRa, count useful bytes and divide by time | Goodput: useful data only | Quoting the advertised rate |
| Delay | `ping`, or send and wait for the reply | Typical and slowest | Reporting only the average |
| Reliability | 50 or more numbered messages | Delivered out of sent | Not counting repeats |
| Capacity | Add devices until delivery drops | Messages per hour, for everyone together | Testing with one sender |
| Power | A USB or wall meter | Idle and busy watts | Measuring only while idle |
| Security | The four questions below | One line for each | Writing only "encrypted" |

**Four security questions for any link:**

1. **Receive:** who can pick up the signal?
2. **Read:** who has the key, and is it shared by everyone?
3. **Fake:** can someone send a message as you?
4. **Block:** what happens if someone cuts or jams it?

Meshtastic is a good one to practise on. [Its own documentation](https://meshtastic.org/docs/about/overview/encryption/limitations/) says that anyone with a channel's key can send as any user on that channel, while direct messages use separate keys.

**Before going outside, do the sum.** A *link budget* adds up transmit power and antenna gains, subtracts the losses, and compares the result with the weakest signal the receiver can use. Through open air at 915 MHz, 1 km costs about 92 dB, and every doubling of the distance costs 6 dB more. Meshtastic lists 153 dB for its default setting, so on paper there is plenty to spare. In practice hills, walls and the curve of the Earth decide. That's why height usually helps more than power.

## Materials

**What carries the signal:**

| Material | Distance | Capacity | Security | Watch out for |
|---|---|---|---|---|
| Copper network cable | 100 m per run | 1–10 Gbit/s | Someone has to reach the cable | Lightning and ground differences between buildings |
| Glass fibre | Kilometres | The highest here | Hard to tap unnoticed, still encrypt | Sharp bends and dirty ends |
| Air, as radio | Metres to many kilometres | Low at long range, high at short | Anyone in range can receive it | Walls, hills, other transmitters |
| Air, as light | Needs a clear view | High | A narrow beam, still encrypt | Fog, and anything that moves |

**What stands in the way.** This is the loss inside the material for one pass, in decibels. Every 3 dB halves the signal's power.

| Material | 915 MHz (LoRa, HaLow) | 2.4 GHz (Wi-Fi, Bluetooth) | 5.5 GHz (fast Wi-Fi) |
|---|---|---|---|
| Plasterboard, 13 mm | 0.1 | 0.2 | 0.5 |
| Plain glass, 6 mm | under 0.1 | under 0.1 | 0.1 |
| Wood, 40 mm | 0.2 | 0.6 | 1.4 |
| Brick, 100 mm | 1.9 | 2.3 | 2.6 |
| Concrete, 200 mm | 6 | 13 | 25 |
| Metal sheet | Blocks it | Blocks it | Blocks it |

These are calculated from the material values in [ITU-R P.2040-4](https://www.itu.int/dms_pubrec/itu-r/rec/p/R-REC-P.2040-4-202509-I!!PDF-E.pdf), not measured. They leave out reflection at the surfaces, steel inside concrete and dampness, all of which usually make it worse. Use them to compare materials, then measure your own wall. The 915 MHz concrete and brick values sit just below the range the ITU table covers.

**Three rules that follow:**

- Lower frequencies get through walls better, but carry less.
- Glass with a thin metal coating, common in newer windows, behaves more like metal than like glass.
- Never put an antenna inside a metal box. Use plastic, or bring the antenna outside.

## Open source projects

| Project | What it gives you | Starts with |
|---|---|---|
| [Meshtastic](https://meshtastic.org/docs/getting-started/) | Text and sensor mesh over LoRa, with phone apps | Two supported boards |
| [MeshCore](https://github.com/meshcore-dev/MeshCore) | LoRa mesh with separate repeater and room-server roles (MIT licence) | Two supported boards |
| [Reticulum](https://github.com/markqvist/Reticulum) | An encrypted network over almost any carrier | Two computers and no radio |
| [LibreMesh](https://gitlab.com/libremesh) on [OpenWrt](https://openwrt.org/supported_devices) | Neighbourhood Wi-Fi mesh | Supported routers |
| [AREDN](https://github.com/aredn/aredn) | Fast mesh on amateur radio bands | An amateur licence and supported radios |
| [OpenMANET](https://www.cnx-software.com/2026/09/16/openmanet-a-higher-bandwidth-meshtastic-alternative-leveraging-802-11ah-wifi-halow/) | Mesh over Wi-Fi HaLow | A Raspberry Pi and a HaLow radio |
| [Meshtastic Site Planner](https://meshtastic.org/docs/software/site-planner/) | A coverage forecast on a map | A browser |

## Boards and controllers

Hardware comes in layers: a **radio chip**, a **module** with the chip on it, a **board** that adds a controller and USB, and finally **your own PCB**. Start with a board.

| You want to… | Look at | Controller | Notes |
|---|---|---|---|
| Run the server | Raspberry Pi 4 or 5, or an old laptop | A full Linux computer | A Pi 5 with 2 GB was [$77.50 in October 2026](https://www.omgubuntu.co.uk/2026/10/raspberry-pi-2gb-costs-how-much-now/amp), after several rises |
| Try LoRa cheaply | Heltec LoRa32, LilyGO T-Beam or T3S3 | ESP32 family | Wi-Fi and Bluetooth built in, uses more power |
| Run LoRa from a battery or solar | RAK4631, Heltec T114, LilyGO T-Echo | nRF52840 | Uses much less power, no Wi-Fi |
| Add LoRa to a Pi | A LoRa board made for the Pi, with [Meshtastic for Linux](https://meshtastic.org/docs/hardware/devices/linux-native-hardware) | The Pi itself | Check that the exact board is listed |
| Give Reticulum a radio | A board from the [RNode list](https://reticulum.network/manual/hardware.html) | ESP32 or nRF52 | Several of the LoRa boards above also work |
| Get more speed over distance | A HaLow kit, or a pair of directional Wi-Fi radios | A Pi or a router | Costs more than LoRa |
| Build a Wi-Fi mesh | A router supported by OpenWrt, such as the [OpenWrt One](https://sfconservancy.org/activities/openwrt-one.html) | The router | Check the exact model and version |
| Send from anywhere | [RockBLOCK 9603](https://www.groundcontrol.com/product/rockblock-9603/) | Any board with a serial port | Paid by the month and by the message |
| Check an antenna | A NanoVNA | Its own | Shows whether the antenna suits your frequency |

**Two buying mistakes to avoid.** A radio made for 868 MHz and one made for 915 MHz are for different regions. And a LoRaWAN *concentrator* is a gateway part, not a Meshtastic or RNode radio.

**If you do want your own PCB,** start by reading an existing open design in [KiCad](https://www.kicad.org/), use a ready-made radio module, and leave the antenna circuit to that module.

## Rules to check first

These depend on your country, so treat them as examples and look up your own.

- **Europe, 868 MHz:** many parts of the band limit a device to [1% of the time](https://www.thethingsnetwork.org/docs/lorawan/regional-limitations-of-rf-use/), and some to 0.1% or 10%.
- **United States, 915 MHz:** the same page gives a limit of 400 ms per LoRaWAN transmission.
- **Amateur radio, United States:** [the rules](https://www.ecfr.gov/current/title-47/chapter-I/subchapter-D/part-97/subpart-B/section-97.113) restrict messages encoded to hide their meaning, and business use. So don't plan to carry private data over AREDN.
- **Any radio:** attach the antenna before you transmit. Sending without one can damage the radio.
