# The Gauntlet XI — Interfaces From Scratch

## Start here

A short research guide for re-learning how to build interfaces by hand, in two parts. Part One has five modules on the pieces of a page. Part Two has two small ones on whole sites that live in a single HTML file, like the workbook you're reading.

**You do all implementation yourself.** This file gives you the questions, the order, the choices and the proof.

### What you build

One site, all the way through: **the Corner Library**, an imaginary neighbourhood library. Every piece you asked about has a natural place in it.

```
┌──────────────────────────────────────────────┐
│ header: logo · nav ▾ · search · menu button  │ M91, M93
├───────────┬──────────────────────────────────┤
│ sidebar   │ hero: big picture, one sentence  │ M92
│ filters   ├──────────────────────────────────┤
│           │ carousel: new this week  ◀ ▶     │ M93
│ M91, M94  ├──────────────────────────────────┤
│           │ cards · gallery                  │ M92
│           ├──────────────────────────────────┤
│           │ form: suggest a book             │ M94
├───────────┴──────────────────────────────────┤
│ footer                                       │ M91
└──────────────────────────────────────────────┘
```

| Module | Built with | What's in it |
|---|---|---|
| [M91](#m91) (M) The Frame | HTML, CSS, a little TypeScript | Flex, grid, header, footer, sidebar, sticky, locked frame, no nested scrolls |
| [M92](#m92) (S) Pictures and Surfaces | HTML and CSS | Hero, cards, gallery, framing images, SVG, icons, backgrounds |
| [M93](#m93) (M) Things That Open and Move | Plain TypeScript | Nav menus, flyouts, scrolling flyouts, carousel, animation |
| [M94](#m94) (M) Inputs, Then React | React and TypeScript | Inputs and their pitfalls, then M93's pieces again as components |
| [M105](#m105) (S) Levels of Colour | CSS and a little TypeScript | Giving each area its own shade, in every theme, light and dark |
| [M95](#m95) (S) One File That Remembers | One HTML file, plain JavaScript | Saving, reloading, exporting, sharing |
| [M96](#m96) (S) A Little React in the Page | One HTML file, one React part | Replacing one piece, and knowing when not to |

M105 was added later, so its number is out of order. Do it after M91, or whenever your page starts to look flat.

Plain first, React second, on purpose. Once you've built a flyout by hand, you can tell which parts of a React flyout are React and which are just the browser.

### How to work through it

- **One sitting is one research box, or one step of a slow walk.** Then stop.
- **When the timer ends, write one sentence that answers the question.** Anything else gets one line in the parking lot.
- **Ugly is finished.** Use grey boxes and one font until a module's "Enough for now" line is true. Colours and spacing are for afterwards, with a timer.
- You can stop after any module and still have a working page.

### Research plan at a glance

Twenty boxes, just over eight and a half hours of reading in total.

| Module | Question | Minutes |
|---|---|---|
| M91 | When do I want flex, and when grid? | 25 |
| M91 | Why does my scrolling area refuse to scroll? | 25 |
| M91 | What does "sticky" stick to? | 25 |
| M91 | How can a piece respond to its own space? | 25 |
| M92 | How do I fit any picture into any frame? | 25 |
| M92 | How does the browser choose which image file to load? | 25 |
| M92 | How does an SVG scale, and take my colour? | 25 |
| M93 | Popover or dialog, and what holds it in place? | 45 (deep) |
| M93 | What is a carousel, underneath? | 25 |
| M93 | What can I animate cheaply, and what can CSS now do alone? | 25 |
| M94 | Who owns an input's value? | 25 |
| M94 | When does React throw my state away? | 25 |
| M94 | How much checking can the browser do for me? | 25 |
| M105 | Why don't equal steps look equal? | 25 |
| M105 | How much of this can CSS do alone? | 25 |
| M105 | What does 4.5:1 actually measure? | 25 |
| M95 | Where does a page opened from disk keep its data? | 25 |
| M95 | How can a page save a real file? | 25 |
| M96 | How do React and a plain page share one screen? | 25 |
| M96 | How does a build become one file? | 25 |

### The one habit for new CSS

Browsers now add features every month, so "can I use it?" is a question you'll ask a lot. Answer it the same way each time:

1. Look the feature up on MDN, and read its **Baseline** label.
2. **Baseline** means current versions of all the main browsers have it. Use it, but check who has older ones.
3. **Not Baseline** means use it only as an extra. Turn it off, and the page must still work.

[What's current](#whats-current-in-interfaces-december-2026) has the state of every feature mentioned here.

# Part One — The pieces of a page

Build these in order. M91 is the one to be patient with, because almost every "why is my page doing that?" comes back to it.

<a id="m91"></a>
## M91 — The Frame · flex, grid, sticky & exactly one scrollbar · (M)

> **Story.** As someone building a site, I want a frame where the header stays put and only the content scrolls, so that nothing important ever slides off the screen.
>
> **MVP.** A header, sidebar, content area and footer. The header never leaves the screen, and only one thing scrolls up and down.
>
> **Acceptance criteria.**
> - With very long content, the header stays visible and there's exactly one vertical scrollbar.
> - With very short content, the footer still sits at the bottom.
> - A link to a section lands with its heading visible, not hidden under the header.
> - At phone width nothing scrolls sideways, and the sidebar moves out of the way.
> - You can reach and scroll the content using only the keyboard.
> - In the locked frame, the footer touches the bottom edge of the window at every size, and the page itself can't be moved.
> - In a small window, every button is either on screen or inside a box you can scroll to it.

### Ground Floor — Two ways to keep a header on screen

*Read this before the Briefing. It assumes you've written HTML and CSS before, even if you've forgotten most of it. Use a blank page with grey boxes.*

#### GF.1 — The picture first

```
A. THE PAGE SCROLLS                 B. THE FRAME IS LOCKED
┌ window ──────────┐                ┌ window ──────────┐
│ header (sticky)  │ ← sticks       │ header           │ ← never moves
│ content       ▒  │                ├──────────────────┤
│ content       █  │                │ content       ▒  │
│ content       ▒  │                │ content       █  │ ← only this
└───────────────▒──┘                │ content       ▒  │   scrolls
  the whole page moves              └──────────────────┘
```

Websites are usually A. Apps, like a mail program, are usually B. Both are right answers to different questions.

#### GF.2 — Flex and grid in one line each

**Flex** lays things out along one line, and lets their content decide sizes. **Grid** draws the rows and columns first, then places things in them.

**Look up:** `display: flex`, `flex: 1`, `gap`; `display: grid`, `grid-template-columns`, `fr`.

**Do:** make a header with a logo on the left and links on the right, using flex. Then make a sidebar next to content, using grid.

#### GF.3 — Build B, the obvious way

**Do:** make a box the height of the window. Put a header in it, then a wrapper, and inside the wrapper a sidebar and a content area with `overflow: auto`. Fill the content with fifty paragraphs.

#### GF.4 — Run it and observe

**Notice and leave alone:**

1. **Scroll.** Does the content scroll, or does the whole page grow? If the page grew, you've met M91's first trap.
2. **Put `overflow: hidden` on the parent of a sticky header.** Does it still stick? That's the second trap.
3. **Give the content one very long word or a wide table.** What happens to the width of the page? That's the first hint.
4. **Make the window very short, about 380 pixels.** Is the footer still there? Can you still get to the last link in the sidebar? That's the fourth trap.

#### GF.5 — Hand-off: what's yours in M91

| Ground Floor left this… | M91 asks you to… |
|---|---|
| A frame that may grow with its content | One that can't |
| Several places that could scroll | Exactly one, chosen by you |
| A frame that fits the window you happen to have | One that fits however someone stretches it |
| A layout for your screen | One that also works on a phone |

#### GF.6 — Check yourself before moving on

- In A, what scrolls? In B, what scrolls?
- Which of flex and grid would you use for a row of buttons, and why?

### Briefing

**Every scroll belongs to one box.** When a page misbehaves, first ask: *which box is scrolling, and which one did I want?*

A box scrolls only if two things are true: it's allowed to (`overflow: auto`), and something stops it from growing. People remember the first and forget the second. If nothing limits the height, the box just gets as tall as its content, and the page scrolls instead.

"Never nest scrolls" is a good rule with a more exact version: **never put one up-and-down scroller inside another in the normal page.** A sideways carousel is a different direction. An open flyout sits on top of the page, so for that moment it's the only thing scrolling.

Two panes *side by side* may each scroll, like a mail program's list and message. In version B, a sidebar taller than the window needs its own scrolling, or its last links are lost.

**Locking the page is a promise.** While the page can scroll, anything that doesn't fit is only out of sight, and people can scroll to it. Lock the page and that rescue is gone: whatever doesn't fit is *lost*. So every box in a locked frame needs one of two jobs:

| Job | Which boxes | In a small window |
|---|---|---|
| **Keep your size** | Header, footer, toolbars | Never shrinks, never leaves |
| **Give way** | The content, and any pane | Gets smaller, and scrolls what no longer fits |

A box with neither job is the one that will push your footer off the screen.

### The trap

1. **The missing `min-height: 0`.** Flex and grid children refuse, by default, to become smaller than what's inside them. A scrolling box usually works when it's a direct child of the frame, then breaks when you add a wrapper around it. The limit has to pass through *every* box on the way down.
2. **An ancestor with `overflow: hidden`.** A sticky element sticks to its nearest ancestor that can scroll, and `hidden` counts, even though nobody can see it scroll. `overflow: clip` doesn't count.
3. **`100vh` on a phone.** The browser's own bars slide in and out, so `100vh` can be taller than what's visible.
4. **Locked, and cut off.** The page no longer scrolls, so it looks fixed. But in a short window the last few buttons are below the edge, with no way to reach them. It's easy to miss, because your own window is tall. Minimum heights add up: three boxes that each insist on 200 pixels need 600.
5. **`overflow: hidden` hides the scrollbar, not the scrolling.** The browser can still move a `hidden` box, for example when Tab reaches a button below the edge. The header slides away, and there's no scrollbar to bring it back. `clip` stops the movement, but then that button can't be seen at all. So `clip` is the lock, never the cure: the box inside still has to scroll.

You can watch the fifth trap happen. We put a button below the edge of a 400-pixel window, then focused it:

| The frame | The content | Header | The button |
|---|---|---|---|
| `hidden` | Doesn't scroll | Pushed 591 pixels off the top | Visible |
| `clip` | Doesn't scroll | Stays | Out of reach |
| `clip` | Scrolls | Stays | Visible |

*Tested in Chromium, December 2026.*

### The feature

- Version A and version B of the frame, both working, with the same content.
- A sticky header, and a sidebar that also sticks in version A.
- A footer that stays down when there's little content.
- A tiny "scroll finder": a few lines of TypeScript that list every box on the page that can currently scroll up and down.
- A "lost and found" check: a few more lines that try to break version B at many window sizes, and name whatever is out of reach.

### Decision map

1. **Page scroll or locked frame** for the Corner Library?
   *Forcing:* what does each do to a phone's address bar, to the back button's memory of where you were, and to printing?
2. **Flex or grid** for the outer frame?
   *Forcing:* add a third row. Which version did you have to think about?
3. **Where does the sidebar go on a phone?** Above the content · into a flyout (M93) · along the bottom.
4. **Media queries or container queries** for the cards?
   *Forcing:* the same card appears in the wide area and in the narrow sidebar.
5. **What holds the locked frame to the window?** `height: 100vh` · `height: 100dvh` · `position: fixed` with `inset: 0`.
   *Forcing:* try to move the page on purpose: Tab to the last button, then run `scrollTo(0, 9999)` in the console. Which ones can still be moved?
6. **What gives way when the window is short *and* narrow?** Each pane keeps its own scrolling · the panes stack, and the whole middle becomes the one scroller.
   *Forcing:* at 320 by 380, how many lines of each pane can you still read?

### Research targets

- **When do I want flex, and when grid? — 25 min.**
  Start with MDN's [Basic concepts of flexbox](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Flexible_box_layout/Basic_concepts), and keep the [CSS-Tricks flexbox guide](https://css-tricks.com/snippets/css/a-guide-to-flexbox/) open as a picture reference.
  **Done when:** you've built the header with both and can say which felt natural.
- **Why does my scrolling area refuse to scroll? — 25 min.**
  Read about `auto` on MDN's [`min-height`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/min-height) page, then return to GF.3.
  **Done when:** you can break and fix it on purpose, by changing one line on the right box.
- **What does "sticky" stick to? — 25 min.**
  Read the sticky part of MDN's [`position`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/position). Also look up `scroll-padding-top`.
  **Done when:** you can name three reasons a sticky header might not stick.
- **How can a piece respond to its own space? — 25 min.**
  Look up *container queries*, `minmax()` with `auto-fit`, and *subgrid* on MDN.
  **Done when:** a row of cards changes its column count with no media query.

### Out of scope

CSS frameworks, design systems, right-to-left layouts, printing. → parking lot.

### Measure ritual

Run your scroll finder in each case.

| | Boxes that scroll up and down | Header visible at the bottom of the content? |
|---|---|---|
| Version A, long content | must be **1** (the page) | |
| Version B, long content | must be **1** (the content) | |
| Version B, short content | must be **0** | |
| Version B, phone width | | |

**Enough for now:** the first three rows are right. Write the date and stop.

**Second sitting: lost and found.** Run your check on version B, on every screen the site has.

| Window | Footer on the bottom edge | Page can't be moved | Buttons out of reach |
|---|---|---|---|
| 320 × 380 (tiny) | | | must be **0** |
| 420 × 860 (phone) | | | must be **0** |
| 2000 × 380 (wide and short) | | | must be **0** |
| 1160 × 820 (laptop) | | | must be **0** |
| 2560 × 1300 (big screen) | | | must be **0** |

Add one size just above and one just below each of your media queries. That's where layouts break.

**Then break it on purpose.** Take `min-height: 0` off the *wrapper* around the scrolling boxes and run it again. (Taking it off a box that scrolls changes nothing. Why?) If the check still passes, it isn't checking anything yet.

### Hint ladder

<details><summary>The page scrolls sideways and I can't see why</summary>

**Orient:** one thing is wider than the screen, and it's pushing its parents.

**Approach:** outline everything in red (`* { outline: 1px solid red }`) and look for the box that sticks out. Then ask the `min-height` question again, but for width.

</details>

<details><summary>The whole page grows instead of the content scrolling</summary>

**Orient:** a box in the chain has no limit.

**Approach:** start at the outermost box and walk inwards. At each one, ask: "what stops this from being taller?"

**Near-spoiler (after two attempts):** every flex or grid child between the frame and the scrolling box needs `min-height: 0`. In grid, `minmax(0, 1fr)` does the same job for a row.

</details>

<details><summary>My footer leaves the screen when the window is short</summary>

**Orient:** something above it refuses to get smaller. The footer is only being pushed.

**Approach:** give every box in the frame one of the two jobs from the Briefing. Then add up the minimum heights of the ones that keep their size. Is the total more than your window?

**Near-spoiler (after two attempts):** the header and footer get `flex: none`. The middle gets `flex: 1`, `min-height: 0` and its own scrolling. If the middle's own minimums still don't fit, use a `max-height` media query to turn it into one single scroller.

</details>

<details><summary>How can a script tell that a button is out of reach?</summary>

**Orient:** being below the edge is fine if something can scroll it into view. So there are two questions, not one.

**Approach:** compare the button's `getBoundingClientRect()` with the space between header and footer. If it's outside, walk up through its parents. Your scroll finder already knows how to recognise a box that scrolls.

</details>

<details><summary>My sticky sidebar in a grid doesn't stick</summary>

**Orient:** it can only move within its parent's space. How tall is the sidebar box itself?

**Approach:** grid stretches items to the full height of the row, so there's no room left to slide in. Look up `align-self`.

</details>

### The slow walk

1. Header, content and footer in version A. **Check:** short content, footer at the bottom.
2. Make the header sticky. **Check:** jump to a section link.
3. Write the scroll finder.
4. Build version B without a sidebar. **Check:** one scroller.
5. Add the wrapper and sidebar. **Check:** still one scroller.
6. Phone width. **Check:** nothing moves sideways.
7. Lock version B. **Check:** Tab to the last button. The header hasn't moved.
8. Write the lost and found check. **Check:** it fails when you break the frame on purpose.
9. Drag the window to its smallest, on every screen. **Check:** the footer stays, and nothing is lost.
10. Choose A or B, and write one sentence on why.

### Prove it — the three rooms

- **Interview:** explain why `overflow: auto` alone doesn't make a box scroll.
- **Design review:** someone fixes a double scrollbar with `overflow: hidden` on the body. Say what else they may have just broken.
- **Design review, again:** "I locked the page, so nothing can go off screen now." Say what they still have to check, and at which window size.
- **Meetup:** "I can tell you which box on this page is scrolling, and why."

**Reach-back:** M15 for magazine-like grids.

---

<a id="m92"></a>
## M92 — Pictures and Surfaces · images, SVG, cards, hero & backgrounds · (S)

> **Story.** As someone with photos in every shape, I want them to sit well in the frames I designed, so that nobody sees squashed faces or empty bars.
>
> **MVP.** A hero, a row of cards and a gallery that look right with tall, wide and tiny pictures.
>
> **Acceptance criteria.**
> - The same six awkward pictures work in all three places, with nothing stretched.
> - You chose what each frame does with a picture that doesn't fit, and can name it.
> - Nothing jumps while the pictures load.
> - Icons follow the colour of the text beside them.
> - Text over the hero is readable on its lightest and its darkest picture.

### Ground Floor — A picture and a frame

*Read this before the Briefing. It assumes M91's grid. Collect six pictures first: very wide, very tall, square, tiny, mostly white, mostly dark.*

#### GF.1 — The picture first

```
picture          frame              what can happen
┌────────┐       ┌────┐    cover    fills the frame, edges are cut off
│  wide  │   →   │    │    contain  all of it shows, with empty bars
└────────┘       │    │    fill     stretched, faces go wrong
                 └────┘
```

#### GF.2 — Try all three

**Look up:** `object-fit`, `object-position` and `aspect-ratio`.

**Do:** make one 3:4 frame and put each of your six pictures in it, three times.

#### GF.3 — An icon you can recolour

**Look up:** inline `<svg>`, `viewBox`, and `currentColor`.

**Do:** draw a plus sign from two lines. Put it in a button, and change only the button's text colour.

#### GF.4 — Run it and observe

**Notice and leave alone:**

1. **Which picture lost something important when it was cut?** That's the first decision.
2. **Put an image straight into a flex row with a fixed height.** Did it stretch? That's the first trap.
3. **Slow the network in DevTools and reload.** Did the text jump? That's the second trap.
4. **Load the same icon through `<img src="icon.svg">`.** Does the colour trick still work? That's the third research target.

#### GF.5 — Hand-off: what's yours in M92

| Ground Floor left this… | M92 asks you to… |
|---|---|
| Three ways to fit | A choice for each kind of frame |
| One big file for every screen | The right size for each screen |
| One icon | A small set that all behave the same |

#### GF.6 — Check yourself before moving on

- If the picture and the frame have different shapes, what are the only things that can give way?

### Briefing

**When a picture and its frame have different shapes, something has to give.** There's no setting that avoids it. There are only choices about *what* gives:

| What gives | How | Good for |
|---|---|---|
| The edges of the picture | `cover`, plus `object-position` to protect the important part | Hero, cards, avatars |
| The space around it | `contain`, on a background that looks intended | Logos, book covers, artwork |
| The empty bars themselves | `contain`, over a blurred copy of the same picture | Mixed photos in one fixed frame |
| The frame's shape | Let the picture keep its own ratio | Articles, a one-column gallery |
| The frame's width | Same height for a whole row, widths follow the pictures | Photo galleries |
| The picture itself | A different crop for small screens, with `<picture>` | A hero that must work on a phone |

So "without letterboxing" means picking any row but the second.

### The trap

1. **Images as direct flex children.** Flex stretches its children, and an image is a child. Put it in a frame, and style the frame.
2. **No size in the HTML.** Without `width` and `height`, the browser can't reserve the space, and the page jumps as pictures arrive.
3. **Loading the hero lazily.** `loading="lazy"` is for pictures further down. On the first thing people see, it makes the page slower.
4. **A background image that means something.** Screen readers can't find it and it has no `alt`. If it matters, make it an `<img>`.

### The feature

- A hero with text over a picture.
- A card whose whole surface can be clicked, but which contains one real link.
- A gallery in two versions: an even grid, and rows that follow the pictures' shapes.
- Six SVG icons from one shared pattern.
- Two backgrounds with no image files: one gradient and one repeating pattern, like this workbook's dots.

### Decision map

1. **Which row of the table** for the hero, the cards and the gallery? One sentence each.
2. **How do icons get into the page?** Pasted inline · one shared sprite with `<use>` · separate files.
   *Forcing:* which can change colour, and which is only downloaded once?
3. **How do you keep hero text readable?** A dark layer over the picture · a solid panel · choosing calmer pictures.
   *Forcing:* the library's staff will change the picture without asking you.

### Research targets

- **How do I fit any picture into any frame? — 25 min.**
  Read MDN's [`object-fit`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/object-fit) and [Understanding aspect ratios](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Box_sizing/Aspect_ratios).
  **Done when:** you've built three rows of the table with your six pictures.
- **How does the browser choose which image file to load? — 25 min.**
  Read MDN's [Using responsive images](https://developer.mozilla.org/en-US/docs/Web/HTML/Guides/Responsive_images).
  **Done when:** you can say when `srcset` is enough, and when you need `<picture>`.
- **How does an SVG scale, and take my colour? — 25 min.**
  Look up `viewBox`, `preserveAspectRatio` and `currentColor` on MDN.
  **Done when:** you can say which SVG setting plays the part of `object-fit`.

### Out of scope

Drawing illustrations, video backgrounds, image CDNs, WebGL. → parking lot.

### Measure ritual

Load the page with DevTools' network set to slow.

**Numbers:** stretched pictures (must be **0**), layout shift reported by Lighthouse, and total kilobytes of images at phone width.

**Enough for now:** nothing stretched, nothing jumps. Write the date and stop.

### Hint ladder

<details><summary>There's a thin gap under my image</summary>

**Orient:** an image sits in a line of text by default, like a letter.

**Approach:** what does a line of text leave room for below the letters? Look up `display: block`, or `vertical-align`.

</details>

<details><summary>My cards have different heights and the buttons don't line up</summary>

**Orient:** each card lays out its own inside, without knowing about the others.

**Approach:** there are two ways. Either push the button down inside each card, or let the cards share the same rows. Look up `subgrid` for the second.

</details>

### The slow walk

1. One frame, one ratio, six pictures.
2. The card. **Check:** very long title, no picture, tiny picture.
3. The hero. **Check:** your lightest picture.
4. The even gallery, then the row gallery.
5. Icons.
6. Sizes and `srcset`. **Check:** reload at phone width and see which file arrived.
7. The two backgrounds.

### Prove it — the three rooms

- **Interview:** a photo is wide and the frame is tall. Name four things you could do, and what each one costs.
- **Design review:** the design shows perfect square photos. Ask the question it's hiding.
- **Meetup:** "I tested the layout with the worst photos I could find."

**Reach-backs:** M28, for a full-screen gallery · M56, for the visual identity.

---

<a id="m93"></a>
## M93 — Things That Open and Move · nav, flyouts, carousel & animation · (M)

> **Story.** As a visitor, I want menus and panels that open, scroll and close the way I expect, so that I never feel stuck.
>
> **MVP.** A nav dropdown, a flyout panel long enough to scroll, and a carousel, all in plain TypeScript.
>
> **Acceptance criteria.**
> - Escape closes whatever is open, and the keyboard returns to the button that opened it.
> - While the flyout is open, scrolling to its end doesn't start moving the page behind it.
> - The dropdown is never cut off by the header or the edge of the window.
> - The carousel works by touch, by mouse and by keyboard, and still works with your script turned off.
> - With "reduce motion" turned on, nothing slides.

### Ground Floor — What the browser already does

*Read this before the Briefing. It assumes M91's frame. It does not assume you know the newer HTML features. A lot of what used to need a library is now built in.*

#### GF.1 — The picture first

```
             ┌──────────────── TOP LAYER ────────────────┐
             │  popover (menu)        dialog (flyout)    │
             └───────────────────────────────────────────┘
                    ▲ above everything, never cut off
   ┌─────────────────────── your page ──────────────────────────┐
   │ header                                                     │
   │ content                                                    │
   └────────────────────────────────────────────────────────────┘
```

#### GF.2 — A menu with no JavaScript

**Look up:** the `popover` attribute and `popovertarget`.

**Do:** make a button that opens a small box. Press Escape. Click outside. Write down what you got for free.

#### GF.3 — A panel that blocks the page

**Look up:** `<dialog>` and `showModal()`.

**Do:** open one, then press Tab several times. Where does the focus go?

#### GF.4 — A row that slides

**Look up:** `overflow-x: auto`, `scroll-snap-type` and `scroll-snap-align`.

**Do:** put eight cards in a row and make them snap into place.

#### GF.5 — Run it and observe

**Notice and leave alone:**

1. **Fill the panel with a long list, scroll to its end, and keep scrolling.** Did the page behind it move? That's the second decision.
2. **Make an old-style flyout with `position: fixed`, inside a header that has `backdrop-filter: blur(4px)`.** What does it fill, the window or the header? That's M93's first trap.
3. **Try to use your sliding row with only a keyboard.** That's the second research target.

#### GF.6 — Hand-off: what's yours in M93

| Ground Floor left this… | M93 asks you to… |
|---|---|
| A box that opens somewhere | One that stays attached to its button |
| A panel that appears | One that slides in, and can scroll |
| A row you can swipe | A carousel with buttons and a sense of place |

#### GF.7 — Check yourself before moving on

- Which of popover and dialog should block the rest of the page?
- What did Escape do in each, without any code from you?

### Briefing

Everything that opens answers the same four questions:

1. **What's on top?** Popovers and modal dialogs go in the browser's *top layer*, above everything, so `z-index` battles are over.
2. **Where's the keyboard?** It should move in when the thing opens, and go back when it closes.
3. **What closes it?** Escape, clicking outside, a visible button.
4. **What scrolls?** The panel, not the page behind it.

A carousel is much simpler than it looks. It's a row that scrolls sideways and snaps. Buttons just scroll it for you. Start from the scrolling row and it works by touch from the first minute.

### The trap

1. **`position: fixed` that isn't fixed to the window.** An ancestor with `transform`, `filter` or `backdrop-filter` captures it, and a blurred header is the usual culprit. The top layer escapes this.
2. **The surprise second scrollbar.** Setting `overflow-x: auto` turns the other direction into `auto` as well. A carousel with a slightly tall shadow or focus ring then scrolls up and down by a few pixels.
3. **A carousel that moves by itself.** People lose their place. If it must, it needs a pause button, and has to stop when someone hovers or focuses it.
4. **A menu that only opens on hover.** Phones don't hover.

### The feature

- A nav with one dropdown, placed under its button.
- A flyout from the side: fixed header, scrolling middle, fixed footer. It's M91's version B again, in a smaller box. Try it in a short window too: its footer buttons have to stay in reach.
- A carousel with previous and next buttons that know when they've reached the end.
- An opening *and* a closing animation for the flyout.
- One effect tied to scrolling, such as a header that shrinks or a progress bar.

### Decision map

1. **Popover or modal dialog** for each: the nav dropdown, the phone menu, the filter panel.
   *Forcing:* should someone be able to use the page while it's open?
2. **How do you keep the page behind from scrolling?** `overscroll-behavior` on the panel · stopping the page from scrolling while it's open.
   *Forcing:* which one makes the page jump sideways when its scrollbar vanishes? Look up `scrollbar-gutter`.
3. **What runs each animation?** CSS alone · a view transition · JavaScript.
   *Forcing:* what does each do if someone closes the panel while it's still opening?
4. **Does this need to be a carousel?**
   *Forcing:* what would people miss if it were a plain grid of the first four?

### Research targets

- **Popover or dialog, and what holds it in place? — 45 min (deep).**
  Read MDN's [Using the Popover API](https://developer.mozilla.org/en-US/docs/Web/API/Popover_API/Using), then [Using CSS anchor positioning](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Anchor_positioning/Using).
  **Done when:** your dropdown sits under its button and flips when there's no room, with no measuring in JavaScript.
- **What is a carousel, underneath? — 25 min.**
  Read MDN's [scroll snap guide](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Scroll_snap), then the W3C's [carousel pattern](https://www.w3.org/WAI/ARIA/apg/patterns/carousel/).
  **Done when:** you can list what the buttons, the keyboard and a screen reader each need.
- **What can I animate cheaply, and what can CSS now do alone? — 25 min.**
  Read web.dev's [animations guide](https://web.dev/articles/animations-guide), then look up `@starting-style`, `prefers-reduced-motion`, and WebKit's [guide to scroll-driven animations](https://webkit.org/blog/17101/a-guide-to-scroll-driven-animations-with-just-css/).
  **Done when:** you can say why moving with `transform` is smoother than changing `left` or `height`.

### Out of scope

Drag and drop, multi-level mega menus, animation libraries, infinite carousels. → parking lot.

### Measure ritual

Do each with the keyboard only, then on a phone.

| | Opens | Closes with Escape | Focus returns | Page behind stays still |
|---|---|---|---|---|
| Nav dropdown | | | | not needed |
| Flyout | | | | |

**Number:** up-and-down scrollers found by M91's scroll finder while the flyout is open. Which one do you expect to be moving?

**Enough for now:** every cell in the flyout row is yes. Write the date and stop.

### Hint ladder

<details><summary>It animates open, but vanishes instantly when closing</summary>

**Orient:** when it closes, it stops being displayed at once. There's nothing left to animate.

**Approach:** look up `transition-behavior: allow-discrete`, and the `overlay` property for things in the top layer.

</details>

<details><summary>The middle of my flyout doesn't scroll</summary>

**Orient:** you've already solved this one.

**Approach:** it's M91's first trap, in a smaller frame. Walk the chain of boxes again.

</details>

<details><summary>My next button scrolls by the wrong amount</summary>

**Orient:** are you counting pixels, or pointing at a card?

**Approach:** ask the next card to bring itself into view, rather than calculating how far away it is. Check that it doesn't also scroll the page.

</details>

### The slow walk

1. The dropdown, as a popover. **Check:** Escape, outside click, phone.
2. Attach it to its button. **Check:** a very narrow window.
3. The flyout, as a dialog, with no animation. **Check:** keyboard only.
4. Make it scroll inside. **Check:** the page behind stays still.
5. The carousel as a plain snapping row, then add buttons.
6. Animate the flyout both ways. **Check:** with reduced motion on.
7. The one scroll effect. **Check:** in a browser without it, the page still works.

### Prove it — the three rooms

- **Interview:** what does the browser give you with `<dialog>` that a `<div>` doesn't?
- **Design review:** someone adds `z-index: 99999`. Explain what they're really fighting.
- **Meetup:** "My menu, flyout and carousel have no library in them."

**Reach-back:** M17, for motion at a higher level.

---

<a id="m94"></a>
## M94 — Inputs, Then React · forms, state & components · (M)

> **Story.** As a visitor, I want forms that don't fight me while I type, and as a developer, I want the pieces I built by hand as components I can reuse.
>
> **MVP.** The "suggest a book" form in React and TypeScript, plus M93's flyout and carousel as components.
>
> **Acceptance criteria.**
> - Typing never loses focus, never moves the cursor and never drops a letter.
> - Errors appear after someone has had a chance to finish, and say how to fix the problem.
> - Every input has a visible label, and works with autofill and a phone keyboard.
> - Submitting twice quickly sends the form once.
> - The flyout and carousel behave exactly as they did in M93.

### Ground Floor — One input, two owners

*Read this before the Briefing. It assumes M93, and that you've used React at some point. Start a project with Vite's `react-ts` template.*

#### GF.1 — The picture first

```
UNCONTROLLED                      CONTROLLED
the browser keeps the text        React keeps the text

 you type ─▶ input                 you type ─▶ onChange ─▶ state
               │                                             │
 on submit ────┴─▶ you read it     input ◀── value ──────────┘
```

#### GF.2 — Build both

**Look up:** `defaultValue`, `value` and `onChange` in React; `FormData`.

**Do:** make one input of each kind, and show what was typed when a button is pressed.

#### GF.3 — Type the props

**Look up:** how to describe a component's props in TypeScript, and how to accept everything a normal `<button>` accepts.

**Do:** make a `Card` component whose title is required and whose picture is optional.

#### GF.4 — Run it and observe

**Notice and leave alone:**

1. **Start the controlled input's state as `undefined`, then type.** Read the warning. That's the first research target.
2. **Move a small `Field` component *inside* the form component, then type two letters.** What happened to the cursor? That's M94's first trap.
3. **Make a list of inputs keyed by their position, type in the first, then delete it.** Where did your text go? That's the second research target.

#### GF.5 — Hand-off: what's yours in M94

| Ground Floor left this… | M94 asks you to… |
|---|---|
| Two ways to hold text | A reason to pick one |
| No errors at all | Errors at the right moment |
| Components made of boxes | Your real flyout and carousel, reused |

#### GF.6 — Check yourself before moving on

- In a controlled input, what happens if `onChange` does nothing?

### Briefing

React's job is narrow: **given this state, the screen should look like this.** It doesn't replace HTML or CSS. Your M91 frame and M92 cards move over almost unchanged.

The parts that need care are the ones where the browser *also* remembers something: the text in an input, what has focus, how far a box has scrolled, whether a dialog is open. For each of those, decide who's in charge, React or the browser. Bugs come from having two bosses.

### The trap

1. **Defining a component inside another component.** React sees a brand-new component each time, throws the old one away, and your input loses focus after every letter.
2. **`type="number"` for things that aren't amounts.** Phone numbers, postcodes and card numbers lose leading zeros and gain little arrows. Use text with `inputmode`.
3. **Complaining too early.** An empty email field isn't wrong yet. `:user-invalid` waits until the person has had a go. `:invalid` doesn't.
4. **Small text in inputs.** Below 16 pixels, iPhones zoom the whole page when someone taps in.
5. **An Effect for everything.** If a value can be worked out from what you already have, work it out. Don't store it and keep it in step.

### The feature

- A form with text, email, a long note, a choice, a checkbox, and a search box that filters the cards.
- Labels, hints and errors that a screen reader connects to the right input.
- `Flyout` and `Carousel` components with typed props, wrapping what you built in M93.
- Filters in the sidebar that control the card grid.

### Decision map

1. **Controlled or uncontrolled,** for the form and for the search box.
   *Forcing:* which one needs to know about every letter?
2. **Where does the filter state live?** In the sidebar · in the page above both · in the web address.
   *Forcing:* someone sends a friend a link to "poetry, available now".
3. **Who decides if the flyout is open?** React's state · the dialog itself.
   *Forcing:* the person pressed Escape. Who knows?
4. **When to show an error.** While typing · on leaving the field · on submit.

### Research targets

- **Who owns an input's value? — 25 min.**
  Read React's [`<input>`](https://react.dev/reference/react-dom/components/input) page, especially its troubleshooting section.
  **Done when:** you can explain the warning from GF.4.
- **When does React throw my state away? — 25 min.**
  Read [Preserving and Resetting State](https://react.dev/learn/preserving-and-resetting-state). Keep [You Might Not Need an Effect](https://react.dev/learn/you-might-not-need-an-effect) for a second sitting.
  **Done when:** you can use `key` once to keep state, and once to reset it on purpose.
- **How much checking can the browser do for me? — 25 min.**
  Read MDN's [Client-side form validation](https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Forms/Form_validation).
  **Done when:** your form refuses a bad email with no JavaScript, and you can say why a server must check again.

### Out of scope

Form libraries, state libraries, Next.js, server components, testing tools. → parking lot.

### Measure ritual

Fill in the form three times: keyboard only, with autofill, and on a phone.

**Numbers:** times you lost focus or a letter (must be **0**), fields autofill missed, and submissions recorded after a fast double click (must be **1**).

**Enough for now:** those two numbers are right. Write the date and stop.

### Hint ladder

<details><summary>The cursor jumps to the end while I type</summary>

**Orient:** you're changing the text between the keypress and the screen.

**Approach:** are you formatting as they type, such as adding spaces or capitals? Try doing it when they leave the field.

</details>

<details><summary>Pressing Enter submits too early for some languages</summary>

**Orient:** in Japanese or Chinese, for example, Enter can mean "accept this word".

**Approach:** look up `isComposing`, and whether a real `<form>` would have handled Enter for you.

</details>

<details><summary>React thinks the flyout is open, but it's closed</summary>

**Orient:** the browser closed it, and nobody told React.

**Approach:** what event does a dialog send when it closes for any reason? Update your state from that, and not only from your own button.

</details>

### The slow walk

1. Move the frame, cards and hero into components. **Check:** they look the same as before.
2. The form with no React state at all: labels, types, `required`, autofill names.
3. Errors after the first try.
4. The search box. **Check:** type fast.
5. The `Flyout`. **Check:** M93's table again.
6. The `Carousel`.
7. The filters, stored where you decided.

### Prove it — the three rooms

- **Interview:** explain controlled and uncontrolled inputs, and give a good use for each.
- **Design review:** someone disables the submit button until everything is valid. Say who that leaves stuck.
- **Meetup:** "I built the flyout twice, and the React one is mostly the same code."

**Reach-back:** M43, for building a tiny React-like system yourself.

---

<a id="m105"></a>
## M105 — Levels of Colour · themes, OKLab & one formula · (S)

> **Story.** As someone who looks at one app all day, I want each area to have its own shade, so that I can tell where I am without reading a label.
>
> **MVP.** The Corner Library in four themes, light and dark, where the header, sidebar, page and content are all different shades. You chose three colours per theme, and a function worked out the rest.
>
> **Acceptance criteria.**
> - Blur your eyes at any theme and you can still point to the header, the sidebar and the content.
> - What people came to read is the lightest area, in light mode and in dark mode.
> - Adding a fifth theme takes one line, and you change nothing else.
> - All text passes 4.5:1 on every area it appears on, including under the pointer.
> - With dark mode on, changing the theme keeps it on. With it off, it stays off.

### Ground Floor — One colour isn't enough

*Read this before the Briefing. It assumes M91's frame, with its header, sidebar and content, and that you've used a CSS variable.*

#### GF.1 — The picture first

```
everything one colour          each area on its own level

┌──────────────────┐           ┌──────────────────┐
│ header           │           │▓▓▓▓▓ header ▓▓▓▓▓│  furthest back
│                  │           ├─────┬────────────┤
│ list   content   │           │▒▒▒▒▒│░┌────────┐░│
│                  │           │▒list│░│content │░│  lightest, so nearest
│                  │           │▒▒▒▒▒│░└────────┘░│
└──────────────────┘           └─────┴────────────┘
```

#### GF.2 — Build the flat one, then lift it

**Look up:** CSS custom properties, if they're rusty.

**Do:** give your whole frame one cream background. Take a screenshot. Then make four variables, one each for header, sidebar, page and content, and pick four creams by eye. Take another.

#### GF.3 — Now do it for dark blue

**Do:** same page, dark blue background. Pick four more by eye, and time yourself.

#### GF.4 — Run it and observe

**Notice and leave alone:**

1. **Which area does your eye land on first, in each screenshot?** That's what levels are for.
2. **How long did the second theme take?** Multiply it by thirty themes. That's why there's a formula.
3. **Did the same change in number look like the same change in shade, on cream and on blue?** That's the first research target.
4. **Is the small grey text still readable on your darkest area?** That's the second trap.

#### GF.5 — Hand-off: what's yours in M105

| Ground Floor left this… | M105 asks you to… |
|---|---|
| Four shades picked by eye | One function that works for any theme |
| Two themes | Four themes, each in light and dark |
| Text you hoped was readable | Text a test has checked on every area |

#### GF.6 — Check yourself before moving on

- In dark mode, should the thing you read be lighter or darker than what's around it?

### Briefing

**Lighter looks nearer, darker looks further back.** That's enough to build a whole hierarchy, with no boxes or labels. Give each area a level:

| Level | What sits there | In the Corner Library |
|---|---|---|
| Raised | What floats for a moment | Menus, the flyout |
| Paper | What people came for | Cards, the book's page |
| Desk | The space around it | The page background |
| Rail | Lists for getting around | The sidebar |
| Chrome | The frame | The header |

The levels are the same in every theme. Only the starting colour changes. So a theme is **three colours**, a background, a text colour and an accent, and everything else is worked out from those.

A step in lightness does most of the work. A small turn in **hue** does the rest: a warm page with a slightly cooler sidebar looks like two places, even when the shades are close.

This is the idea behind Ground Floor's panel. The CS Learning hub picks its levels by hand for each theme. Ground Floor turned them into one formula that serves all 34 of its themes.

### The trap

1. **Taking steps in hex or HSL.** The same step is obvious in one colour and invisible in another. Take them in a space where equal steps look equal.
2. **Checking text on the background only.** The header is darker, so text that passed on the page can fail there. The colour under the pointer can fail too.
3. **Mixing in the opposite colour to get a second hue.** Yellow mixed with blue makes grey, and your sidebar looks dead. Turn the hue instead.
4. **Fixing one theme by hand.** The moment one theme has an exception, the next theme needs one too. Change the function, then look at all of them.
5. **Tying dark mode to the theme.** If choosing a theme also flips light and dark, people lose a setting they chose on purpose.

### The feature

- A function that takes a theme and a mode, and returns every colour the page uses.
- Four themes: a warm light one, a cold dark one, pure black, and one very strong colour.
- A theme menu and a separate dark mode switch. Both are remembered.
- One test page that shows every theme in both modes at once.
- A test that finds the lowest text contrast anywhere.

### Decision map

One sentence each.

1. **How many levels does this page need?** Three · four · five.
   *Forcing:* which two areas would someone mix up if they matched?
2. **Where does the sidebar's hue come from?** The background's own hue · turned towards the accent · turned towards blue.
   *Forcing:* what happens when the accent and the background are the same hue?
3. **What should dark Cream look like?** A partner theme you design · a version worked out from its colours · no dark version.
4. **When a text colour fails, what moves?** The text · the area behind it · the theme's own colour.
   *Forcing:* which of these can the function do without asking you?

### Research targets

- **Why don't equal steps look equal? — 25 min.**
  Read the opening of Björn Ottosson's [post on Oklab](https://bottosson.github.io/posts/oklab/), then MDN's [`oklch()`](https://developer.mozilla.org/en-US/docs/Web/CSS/color_value/oklch).
  **Try:** five steps of 5% lightness on cream, blue and pink. Do it in `hsl()`, then in `oklch()`.
  **Done when:** you can point at the step that vanished in one and not the other.
- **How much of this can CSS do alone? — 25 min.**
  Read MDN's [Using relative colors](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_colors/Relative_colors).
  **Try:** make your four levels from one variable, with no JavaScript.
  **Done when:** you can name the one part of your function that CSS can't do.
- **What does 4.5:1 actually measure? — 25 min.**
  Read W3C's [Understanding contrast (minimum)](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html).
  **Done when:** you can say which text is allowed less, and find the worst pair on your own page.

### Out of scope

Brand palettes, colour pickers, moving colour (that's M101), gradients, a theme editor. → parking lot.

### Measure ritual

Open your test page, with every theme in both modes.

**Numbers:** lowest text contrast (must be **4.5 or more**), themes with an exception (must be **0**), and lines needed to add a theme (aim for **1**).

**Enough for now:** you can tell the areas apart in all eight, and the lowest contrast passes. Colour can be adjusted forever, so write the date and stop.

### Hint ladder

<details><summary>My levels look fine on cream and vanish on black</summary>

**Orient:** what is darker than black?

**Approach:** something has to move up to make room. Decide what the darkest *page* you allow is, and measure the steps from there.

**Near-spoiler (after two attempts):** Ground Floor never starts a dark theme below 0.19 lightness in OKLab. The header then has somewhere to go.

</details>

<details><summary>The strong colour won't take readable text</summary>

**Orient:** a colour in the middle is far from both black and white, but not very far from either.

**Approach:** the text can only go as far as black. After that, the areas have to come closer together or get lighter. Which of your colours is making the darkest area?

</details>

<details><summary>My dark mode switch and theme menu fight each other</summary>

**Orient:** count how many things you save. Is it one or two?

**Approach:** write down what each control is allowed to change. If a control's list has two things on it, that's the bug.

</details>

### The slow walk

1. Four variables, one theme, by eye. That's the Ground Floor.
2. A function that returns those four from one background. **Check:** cream looks like it did.
3. The dark blue theme. **Check:** you changed no numbers for it.
4. Text and accent, tested on every level. **Check:** your lowest contrast.
5. The hue turn for the sidebar and header.
6. Pure black, then the strong colour. **Check:** go back and look at the first two again.
7. The other mode for each theme, and two separate saved settings. **Check:** dark on, change theme three times, reload.
8. Colours under the pointer.

When you've finished, or if you're stuck after two honest tries, open [the colour levels guide](../guides/colour-levels.html). It has Ground Floor's whole formula, with code and test values. It's written for coding agents, so you can also hand it to one when another app needs this. **It's the answer sheet**, so try yours first.

### Prove it — the three rooms

- **Interview:** a design has thirty themes and every one looks flat. Explain how you'd fix all of them with one change.
- **Design review:** "Can we make just the pink one a bit different?" Say what that costs.
- **Meetup:** show the flat screenshot and the levelled one, with the same three colours behind both.

**Reach-backs:** M91, for the frame these levels sit on · M101, for making the colour move · M56, for a visual identity.

# Part Two — Whole sites in one file

A one-pager is a complete site in a single `.html` file: structure, style, script and pictures. You can email it, put it on a memory stick, or open it with no internet. This workbook's **Export HTML** button makes one, so press it and look inside before you start.

You can do this part any time after M92. The two modules are small, and stopping after M95 is a perfectly good ending.

<a id="m95"></a>
## M95 — One File That Remembers · a one-page site that saves · (S)

> **Story.** As someone who makes small sites, I want one HTML file that works anywhere and remembers what people did in it, so that I don't need a server for every idea.
>
> **MVP.** A one-page reading list: add a book, tick it, write a note, close the browser, and find it all still there.
>
> **Acceptance criteria.**
> - It's one file. Turn the internet off, open it from disk, and it looks and works the same.
> - Everything survives a full close and reopen.
> - You can export the data to a file, clear everything, and import it back.
> - Old saved data still opens after you change the shape of it.
> - Someone's note containing `</script>` breaks nothing.

### Ground Floor — State, screen, storage

*Read this before the Briefing. It assumes M91 and M92, and a little JavaScript. No tools and no build step: one file and a text editor.*

#### GF.1 — The picture first

```
        ┌──────────────── one .html file ───────────────┐
 click ─┼─▶ change the STATE ─▶ draw the SCREEN again   │
        │         │                                     │
        │         └──▶ save a copy to STORAGE           │
        └───────────────────────────────────────────────┘
 on open:  STORAGE ─▶ STATE ─▶ SCREEN
```

Always go in that direction. The screen is never where the truth lives.

#### GF.2 — The smallest version

**Look up:** `localStorage.setItem` and `getItem`; `JSON.stringify` and `JSON.parse`.

**Do:** a page with one checkbox that remembers itself.

#### GF.3 — Everything inside

**Look up:** `<style>`, `<script>`, inline SVG, and `data:` addresses for pictures.

**Do:** move your checkbox page's style, script and one small picture into the file.

#### GF.4 — Run it and observe

**Notice and leave alone:**

1. **Save two different one-pagers on your disk, both using the key `data`.** Open one, then the other. Whose data do you see? That's M95's first trap.
2. **Rename or move the file, then open it.** Is the data still there? Try a second browser too. That's the first research target.
3. **Split your script into a second file with `<script type="module" src="…">`, and open the page from disk.** Read the error. That's why one file is easier.

#### GF.5 — Hand-off: what's yours in M95

| Ground Floor left this… | M95 asks you to… |
|---|---|
| One checkbox | A list you can add to, edit and delete from |
| Data only this browser has | A file the person can keep |
| A shape you'll change next week | A version number, so old data still opens |

#### GF.6 — Check yourself before moving on

- If the screen and the storage disagree, which one is right?

### Briefing

You need no framework for this. Three small functions do the work: `load`, `save` and `draw`. Every action changes the state, then calls the other two.

There are four places a one-pager can keep things, and they suit different jobs:

| Place | Lasts | Good for |
|---|---|---|
| `localStorage` | Until cleared, in this browser only | Most one-pagers |
| The address, after `#` | As long as the link | Sharing a view or a filter |
| A file the person exports | As long as they keep it | Backups, moving between devices |
| Inside the HTML itself | As long as the file | "Save a copy of this page with my notes in it" |

The last one is unusual and lovely: the page writes a new copy of itself with the data already inside.

### The trap

1. **A vague storage key.** In Chrome, all pages opened from disk can share one storage. Start every key with the page's own name.
2. **Trusting saved data.** It might be from an older version, half-written, or edited by hand. If reading it fails, keep the broken copy and start fresh. Don't crash.
3. **Drawing people's text with `innerHTML`.** One `<` in a note and your page breaks, or worse. Use `textContent`.
4. **Putting data inside a `<script>` tag as it is.** The first `</script>` in someone's note ends the tag early.
5. **Promising it's safe forever.** Browser storage can be cleared at any moment. The export button is the promise.

### The feature

- The reading list: add, edit, tick, delete, and undo the last delete.
- Load, save and draw, with a version number in the saved data.
- Export and import as a file.
- A quiet line that says "Saved" when it's true, and says so when it isn't.
- **Extra:** a "save a copy with my notes" button.

### Decision map

1. **Save on every change, or shortly after typing stops?**
   *Forcing:* the tab is closed one second after the last letter.
2. **What does import do?** Replace everything · add to what's there.
   *Forcing:* someone imports the same file twice.
3. **How do you draw?** Redraw the whole list · change only the row.
   *Forcing:* the person is typing in a row when it's redrawn. You've seen this in M94.

### Research targets

- **Where does a page opened from disk keep its data? — 25 min.**
  Read the notes about `file:` on MDN's [`localStorage`](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage) page, then compare them with what you saw in GF.4.
  **Done when:** you can say what's guaranteed (very little), and what you'll do about it.
- **How can a page save a real file? — 25 min.**
  Look up `Blob`, `URL.createObjectURL` and the `download` attribute. Then skim Chrome's [File System Access](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access) page.
  **Done when:** export works in every browser, and you know which ones could also save back to the same file.

### Out of scope

Accounts, syncing between devices, installing as an app (that's M84), large files. → parking lot.

### Measure ritual

Add twenty books, one with the note `</script><b>hello`. Close the browser fully, and reopen.

**Numbers:** books missing (must be **0**), books missing after export, clear and import (must be **0**), and the size of the file in kilobytes.

**Enough for now:** both zeros are zero. Write the date and stop.

### Hint ladder

<details><summary>My clicks stop working after I redraw</summary>

**Orient:** you attached the click to something that no longer exists.

**Approach:** listen on the list itself, which stays, and ask which row the click came from. Look up *event delegation*.

</details>

<details><summary>The self-saving copy opens blank</summary>

**Orient:** open the copy in a text editor. Is your data in there, and is it still in one piece?

**Approach:** put the data in its own `<script type="application/json">`, and make sure no `<` survives inside it as a plain character.

</details>

### The slow walk

1. State and draw, with no saving. **Check:** change the state in the console and draw.
2. Add, tick and delete.
3. Save and load. **Check:** full close.
4. Break the saved data by hand. **Check:** the page still opens.
5. Export and import.
6. Change the shape, raise the version. **Check:** your old data.
7. Put everything inside the file. **Check:** internet off, different folder.

### Prove it — the three rooms

- **Interview:** what happens, in order, between a click and "Saved"?
- **Design review:** someone wants to add React, a build and a server for a five-item list. Ask what for.
- **Meetup:** "The whole site is one file. Here, I'll email it to you."

**Reach-backs:** M85, for storage that must not lose anything · M39, for why `innerHTML` is dangerous.

---

<a id="m96"></a>
## M96 — A Little React in the Page · one island, one file · (S)

> **Story.** As someone with a working one-pager, I want to replace only the complicated part with React, so that I get its help without rebuilding everything.
>
> **MVP.** M95's page with one part, the filterable list, done in React. It's still one file, and still uses the same saved data.
>
> **Acceptance criteria.**
> - The header, hero and footer are still plain HTML.
> - Data saved by the M95 version opens in this one.
> - A plain button outside React and the React list always agree.
> - The build produces one HTML file that opens from disk.
> - You wrote down the size before and after.

### Ground Floor — An island

*Read this before the Briefing. It assumes M94 and M95.*

#### GF.1 — The picture first

```
┌ your page: plain HTML ───────────────────────┐
│ header                                       │
│ ┌ <div id="list"> ── React's from here in ─┐ │
│ │  search · filters · rows                 │ │
│ └──────────────────────────────────────────┘ │
│ footer · plain "clear all" button            │
└──────────────────┬───────────────────────────┘
                   ▼
        one small store: state + load + save
```

#### GF.2 — Put React in a box

**Look up:** `createRoot`.

**Do:** render "hello" into one empty `<div>` on an otherwise plain page.

#### GF.3 — Run it and observe

**Notice and leave alone:**

1. **From the console, change something inside React's `<div>`, then make React update.** Who won? That's M96's trap.
2. **Build the project and look in `dist`.** How many files are there, and does it open from disk? That's the second research target.

#### GF.4 — Hand-off: what's yours in M96

| Ground Floor left this… | M96 asks you to… |
|---|---|
| "Hello" in a box | A real list with your saved data |
| Two worlds that ignore each other | One store that both listen to |
| Several built files | One |

#### GF.5 — Check yourself before moving on

- Which parts of your page never change after loading? Do they need React?

### Briefing

React doesn't have to own a page. It can own one `<div>`, and that's often called an **island**. The rule is simple: React owns everything inside its box, and never touches anything outside.

Whatever both sides need goes in neither. Put it in a small store of your own: M95's state, `load` and `save`, plus a way to say "tell me when this changes".

### The trap

**Two hands in the same box.** If your plain script edits something inside React's `<div>`, React will undo it, or break. Change the store, and let React redraw.

### The feature

- M95's page with the list as one React component.
- The store, used by the React list and by a plain "clear all" button.
- A build that ends in one file.
- A two-line note: what React made easier, and what it cost.

### Decision map

1. **Which part deserves React?** The one with the most states that affect each other.
   *Forcing:* if you can't name two such states, does anything?
2. **How does React hear about changes?** Its own state, copied · subscribing to your store.
   *Forcing:* the plain "clear all" button is pressed.
3. **React, a smaller relative such as Preact, or nothing?**
   *Forcing:* decide after you have the two sizes.

### Research targets

- **How do React and a plain page share one screen? — 25 min.**
  Read [`createRoot`](https://react.dev/reference/react-dom/client/createRoot), then [`useSyncExternalStore`](https://react.dev/reference/react/useSyncExternalStore).
  **Done when:** you can explain what "subscribe" and "snapshot" mean for your store.
- **How does a build become one file? — 25 min.**
  Read the README of [`vite-plugin-singlefile`](https://github.com/richardtallent/vite-plugin-singlefile), and Vite's note on [opening builds from disk](https://vite.dev/guide/troubleshooting).
  **Done when:** your page opens from disk with a double click.

### Out of scope

Several islands, server rendering, Astro and similar tools, publishing online. → parking lot.

### Measure ritual

| | M95, plain | M96, with React |
|---|---|---|
| File size, KB | | |
| Lines you wrote for the list | | |
| Opens from disk? | | |

**Enough for now:** the table is filled in, and you've written which one you'd choose next time. Write the date and stop.

### Hint ladder

<details><summary>React keeps re-rendering forever once I use my store</summary>

**Orient:** React asks "is this the same as last time?" What does your store answer?

**Approach:** if you build a new object or array each time you're asked, the answer is always "no". Return the same one until something really changes.

</details>

### The slow walk

1. Move M95's state, load and save into a store with "subscribe". **Check:** the plain page still works.
2. Put an empty React island where the list was.
3. Draw the list from the store. **Check:** your old data appears.
4. Send changes to the store. **Check:** the plain button and the list agree.
5. Build to one file. **Check:** internet off, open from disk.
6. Fill in the table.

### Prove it — the three rooms

- **Interview:** why does the store sit outside React?
- **Design review:** someone proposes rewriting the whole page in React. Show them your table.
- **Meetup:** "It's one HTML file, and only the hard part is React."

**Reach-back:** M43, if you'd like to know what React is doing inside its box.

# What's current in interfaces, December 2026

Look here when a tutorial and your browser disagree. This part changes monthly, so check MDN before relying on a row.

**Now in all the main browsers. Learn these first.**

| Feature | What it replaces | Where it stands |
|---|---|---|
| Popover, and `command` buttons | Scripts for menus and opening dialogs | `command` completed its rollout with [Safari 26.2](https://www.infoq.com/news/2026/01/html-invoker-commands) |
| Anchor positioning | Measuring in JavaScript to place a menu | New in all of them [this year](https://web.dev/blog/web-platform-01-2026) |
| Scroll-driven animations | Scroll listeners | Complete since [Firefox 159, October 2026](https://web.dev/blog/web-platform-10-2026) |
| View transitions within a page | Hand-made "before and after" animation | [In all of them](https://web.dev/blog/interop-2026) |
| `contrast-color()` | Choosing black or white text yourself. It can't pick any other colour | Complete since [April 2026](https://web.dev/blog/baseline-digest-apr-2026) |
| `field-sizing: content` | Scripts for growing text boxes | Complete since [June 2026](https://web.dev/blog/web-platform-06-2026) |

**Not everywhere yet. Use only as an extra.**

| Feature | What it does | Where it stands |
|---|---|---|
| Restyled `<select>` | A real select you can design | Chrome, and [Safari since 27.0](https://webkit.org/blog/18325/webkit-features-for-safari-27-0/). Check Firefox. Others show the normal one |
| `closedby` on dialogs | Click outside to close | Chrome and Firefox, and [Safari 27.3](https://webkit.org/blog/18661/webkit-features-for-safari-27-3/), which is brand new |
| Grid lanes (masonry) | Pinterest-style columns | [Safari 26.4](https://gridlanes.webkit.org/). Our test in Chromium 159 didn't have it |
| "Is it stuck?" queries | Restyle a header once it sticks | [Chrome only](https://caniuse.com/wf-container-scroll-state-queries) at last check |
| CSS-made carousel buttons and dots | Carousel controls with no script | [Chrome](https://developer.chrome.com/blog/carousels-with-css) at last check |
| Animating to `height: auto` | Smooth accordions | [Chrome](https://developer.chrome.com/docs/css-ui/animate-to-height-auto) at last check. Others just jump open |
| Saving back to the same file | A page that edits a file on disk | Chrome and Edge. Not [Firefox or Safari](https://caniuse.com/mdn-api_window_showsavefilepicker) |

**React and tools.** React is at 19.3, which made [`<ViewTransition>`](https://react.dev/blog/2026/09/09/react-19-3) stable. `<Activity>`, which hides a part of the page without losing its state, arrived in 19.2. Vite is at 8 and TypeScript at 7. None of these change what you learn here.

# The awkward visitor drill

This is the whole volume in one sitting. Run it on your finished page.

1. Paste in fifty paragraphs. **The header stays, and one thing scrolls.**
2. Swap in your worst photos. **Nothing is stretched.**
3. Put the mouse away. Open the menu, the flyout and the carousel. **You never get lost.**
4. Open the flyout and scroll past its end. **The page behind stays still.**
5. Type quickly into the form, use autofill, then submit twice. **One submission, no lost letters.**
6. Make the window as narrow as a phone. **Nothing moves sideways.**
7. Turn on reduced motion. **Nothing slides.**
8. Turn dark mode on, then change the theme three times. **It stays dark, and you can still tell the areas apart.**
9. Turn the internet off, and open your one-pager from disk. **Everything you saved is there.**

Then answer these without notes:

- Which box scrolls, and what stops it from growing?
- In the smallest window, what gives way, and can you still reach every button?
- What gives way when a picture doesn't fit?
- Which parts did React help with, and which did the browser already do?

If the drill passes and you can answer those, you can build interfaces from scratch.
