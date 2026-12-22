# The Gauntlet VII — Soft Light: Moving Colour, Ripples and Texture

## A short research guide in three small modules: a background that drifts, ripples softly, and looks just real enough

It isolates one kind of UI: the background itself. Nothing here belongs to a particular app, and nothing is assumed to be built. You start from an empty HTML file.

The usual rule applies: **you do all implementation yourself.** This file gives you the questions, the order, the choices and the proof.

### The look, taken apart

It feels like one effect. It is three, stacked, and you can learn them one at a time:

```
  3  TEXTURE    small imperfections      "is that a real surface?"    M103
  2  RIPPLE     soft light and shadow    "something is moving"        M102
  1  COLOUR     one slow, huge gradient  "the room is warm"           M101
```

| Module | The question it answers | What you have at the end |
|---|---|---|
| [M101](#m101) (S) | How does colour move so slowly you barely notice? | A full-page colour that drifts |
| [M102](#m102) (M) | How does flat colour look like folded cloth or water? | A soft ripple over the colour |
| [M103](#m103) (S) | Why does it look rendered, and not like a plain blur? | A texture you chose on purpose |

### What you build

One page, used in all three modules: **the Swatch**. It has a background that fills the window, one card with a paragraph of text on it, and a few sliders. That's all it ever has.

### How to work through it

- **One sitting is one research box, or one step of a slow walk.** Then stop.
- **Change one knob at a time.** Two at once, and you won't know which one did it.
- **Keep a look log.** One screenshot and one sentence per experiment: "slower, and it feels calmer". That log is the real result of this guide.
- You can stop after any module and still have a background worth keeping.

### Research plan at a glance

Seven boxes, just under three hours in total, and one optional box.

| Module | Question | Minutes |
|---|---|---|
| M101 | How can CSS animate a colour? | 25 |
| M101 | Why do some colours turn grey on the way to each other? | 25 |
| M102 | What happens when I add waves together? | 25 |
| M102 | How does a slope become light and shadow? | 25 |
| M102 | How do I draw small and stretch it? | 25 |
| M103 | Why can I see steps in a smooth gradient? | 25 |
| M103 | Grain or dither: which one is the look I want? | 25 |
| M103 | *Optional:* what does noise do that waves can't? | 25 |

### Words worth knowing

These are the words to search with.

| You'd say | Search for |
|---|---|
| Zoomed-in gradient | colour interpolation, mesh gradient, aurora gradient |
| Ripple, folds, cloth | sum of sines, height field, slope shading |
| Semi-pixelated | low-resolution canvas, upscaling, bilinear, nearest neighbour |
| Grainy, printed | film grain, noise texture, dithering |
| Stripes in a gradient | colour banding, quantization |

---

<a id="m101"></a>
# M101 — The Zoomed-In Gradient · CSS colour and slow animation · (S)

> **Story.** As someone sitting with a page for an hour, I want its colour to drift like evening light, so that it feels alive without asking for my attention.
>
> **MVP.** The Swatch's background moves through a few colours, slowly, forever.
>
> **Acceptance criteria.**
> - You can't catch it moving, but two screenshots a minute apart are different.
> - No colour on the way looks grey or muddy, unless you chose that.
> - The loop has no jump where it starts again.
> - The card's text is readable at every colour it passes through.
> - With "reduce motion" turned on, it holds still on a colour you like.

## Ground Floor — Two ways to zoom in

*Read this before the Briefing. It assumes you've written a CSS gradient and one `@keyframes` animation.*

### GF.1 — The picture first

Picture a long strip of colour, and a window that shows you a piece of it:

```
the strip    pink ──── coral ──── orange ──── amber ──── pink

zoomed out   [ pink ── coral ── orange ── amber ]     an obvious gradient
zoomed in              [ coral ─ or ]                 a gentle lean
all the way               [▪]                         one colour, which changes
                                                      as the strip slides past
```

### GF.2 — Try all three

**Look up:** `linear-gradient`, `background-size` and `background-position`.

**Do:** make one gradient of four colours. Show it at `100%`, then `400%`, then `2000%` of the window. Take a screenshot of each.

### GF.3 — Make it slide

**Do:** move the `400%` one with `@keyframes`. Try the same trip in 5 seconds, 30 seconds and 3 minutes.

### GF.4 — Run it and observe

**Notice and leave alone:**

1. **At which zoom did it stop looking like "a gradient"?** That's your first decision.
2. **At which speed did you stop watching it?** Write the number down.
3. **Did any version show stripes?** Leave them. They're all of M103.

### GF.5 — Hand-off: what's yours in M101

| Ground Floor left this… | M101 asks you to… |
|---|---|
| A strip that slides | One colour that changes, with no strip at all |
| Whatever colours you typed | Colours that stay clean on the way |
| Text you happened to be able to read | Text you checked at the worst colour |

### GF.6 — Check yourself before moving on

- If you zoom in all the way, what is left of the gradient: a change across space, or a change over time?

## Briefing

**The most zoomed-in gradient isn't a gradient on the screen at all.** The whole page is one flat colour, and that colour travels. Every panel shows the same colour at the same moment, which is why it feels like light in a room and not like a picture behind the page.

That gives you two different tools. A change across **space** has a direction, and the eye finds it. A change over **time** has none, so it can be strong and still go unnoticed, as long as it's slow.

## The trap

1. **Animating a plain CSS variable.** The browser doesn't know that `--colour` holds a colour, so it can't find the values in between. It jumps.
2. **Judging it at full speed.** You can't debug a three-minute loop by watching it. Give yourself a speed slider first.
3. **Checking the text once.** You check it on pink, and it fails on amber two minutes later.

## The feature

- One colour that travels through three to six stops and back to the first.
- A speed slider, including "stopped".
- A zoom slider or switch: one flat colour, or a gentle lean across the page.
- A card whose text passes at every stop.

## Decision map

One sentence each.

1. **Space, time or both?** One flat colour that changes · a lean that slides · a lean whose two ends change.
2. **How far apart are your colours?** Neighbours, like pink and orange, or strangers, like pink and green.
   *Forcing:* what is halfway between them?
3. **How long is one loop?** Use the number from GF.4, not a guess.

## Research targets

- **How can CSS animate a colour? — 25 min.**
  Read MDN's [`@property`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@property) and web.dev's [@property article](https://web.dev/blog/at-property-baseline), which has a gradient example.
  **Try:** animate the same variable with and without registering it.
  **Done when:** you can say what `syntax: '<color>'` tells the browser that it didn't know before.
- **Why do some colours turn grey on the way to each other? — 25 min.**
  Read Josh Comeau's [Make Beautiful Gradients](https://www.joshwcomeau.com/css/make-beautiful-gradients/). Then find `in oklch` and `in oklab` in MDN's [colour interpolation](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/color-interpolation-method).
  **Try:** yellow to blue, three ways, stacked on top of each other.
  **Done when:** you can point at the grey part and explain it.

## Out of scope

Mesh gradient tools, colour pickers, theme systems, matching a brand. → parking lot.

## Measure ritual

Leave it open beside you for ten minutes of other work.

**Numbers:** times you looked at it because it moved (aim for **0**), the loop's length in seconds, and the lowest text contrast at any stop.

**Enough for now:** it's a flat colour that drifts and you can read the card. Write the date and stop.

## Hint ladder

<details><summary>It snaps from colour to colour</summary>

**Orient:** something doesn't know it's looking at a colour.

**Approach:** compare your variable with the one in web.dev's example. What was declared before it was animated?

</details>

<details><summary>It works, but it doesn't have the glow I remember</summary>

**Orient:** slow and warm are separate choices. Fix the speed, then change only the colours.

**Approach:** choose colours that sit next to each other on the wheel and are all fairly bright. The middle then has nowhere to go grey.

**Near-spoiler (after two attempts):** the look this guide is based on goes through six stops, from hot pink to orange and back, in 180 seconds. The whole page is one colour at a time.

</details>

## The slow walk

1. The Swatch: a flat background and the card.
2. Two colours, fast, back and forth. **Check:** it glides and doesn't snap.
3. Your real colours, and the speed slider.
4. Slow it down until you stop noticing. **Check:** two screenshots, a minute apart.
5. Stop at each colour and check the text.
6. Reduce motion.

## Prove it — the three rooms

- **Interview:** why can't a browser animate an ordinary custom property smoothly, and what changes that?
- **Design review:** "Why is the background moving?" Answer in one sentence, without the word "cool".
- **Meetup:** show the three zoom levels side by side.

**Reach-backs:** M92, for backgrounds with no image files · M93, for what is cheap to animate.

---

<a id="m102"></a>
# M102 — The Soft Ripple · waves, slope and light on a small canvas · (M)

> **Story.** As someone reading, I want the page to look like cloth moving in slow air, so that a flat screen feels like a surface.
>
> **MVP.** Soft bands of light and shadow drift over M101's colour.
>
> **Acceptance criteria.**
> - It looks like folds in one surface, not like stripes sliding past.
> - You can't point to where the pattern repeats.
> - Three sliders work: strength, width of the folds, and speed.
> - Clicks and text selection still reach the card underneath.
> - It stops drawing when the tab is hidden, and holds still with "reduce motion" on.

## Ground Floor — From a wave to a shadow

*Read this before the Briefing. It assumes a `for` loop and a little JavaScript. It does not assume canvas, shaders or any maths past "sine goes up and down".*

### GF.1 — The picture first

```
height     ╭──╮      ╭──╮        a wave, seen from the side
          ╱    ╲    ╱    ╲
       ──╯      ╲──╯      ╲──

slope     up  flat down flat     how steep it is at each point
           ↓         ↓
light    bright     dark         a lamp on the left lights one side only
```

You never draw the height. You draw **which way the surface is facing**.

### GF.2 — One wave as grey

**Look up:** canvas `createImageData` and `putImageData`, and how four numbers make one pixel.

**Do:** on a small canvas, give each column a grey value from `Math.sin(x)`. You should get plain stripes.

### GF.3 — Two waves

**Do:** add a second wave with a different width. Then a third. Keep the total between 0 and 1.

### GF.4 — Run it and observe

**Notice and leave alone:**

1. **How many waves did it take before it stopped looking like stripes?** That's the first research target.
2. **Every fold is perfectly upright.** What could make a fold bend on its way down?
3. **Make the canvas small and stretch it with CSS.** What happened to the edges? That's the third target, and a clue for M103.

### GF.5 — Hand-off: what's yours in M102

| Ground Floor left this… | M102 asks you to… |
|---|---|
| Grey stripes | Light and shadow over a colour that still shows through |
| Straight folds | Folds that bend and sway |
| A still picture | Slow movement that costs almost nothing |

### GF.6 — Check yourself before moving on

- At the very top of a wave, is the slope steep or flat? So is that spot bright, dark or neither?

## Briefing

**Softness comes from three restraints, not from a blur.**

| Restraint | What it does |
|---|---|
| **Wide** | Folds hundreds of pixels across have no edge to notice |
| **Faint** | A shadow is black at a few percent, never a dark colour |
| **Slow** | Each wave has its own long, unrelated timing, so nothing lines up twice |

Break any one of them and it turns into an effect. That makes them your three sliders.

You'll also meet a different thing called a ripple: rings that spread from where you click. It's the same idea, with distance from a point in place of distance across the page. Do the folds first.

## The trap

1. **Drawing the height instead of the slope.** They look alike at first glance. Height is a fog that's brighter in places. Slope puts the light on one side of every fold and brings out the narrow ones.
2. **Tidy numbers.** Waves of 200, 400 and 800 pixels line up again and again, and the eye finds the pattern.
3. **Drawing every pixel, sixty times a second.** The folds are huge and slow. They need neither.
4. **The invisible lid.** A canvas over the page catches every click until you tell it not to.

## The feature

- One see-through canvas over the Swatch, drawing only black and white at low strength.
- Three or four waves, each with its own width, bend and speed.
- Sliders for strength, width and speed.
- A "new ripple" button that picks new random starting points.

## Decision map

1. **Canvas or shader?** Plain 2D canvas · a WebGL fragment shader.
   *Forcing:* which one can you debug with `console.log` tonight? The maths is the same, so moving later is cheap.
2. **What moves?** The folds travel · they sway in place · both.
3. **Above or below the text?** Above, the light falls on the words too. Below, the text stays perfectly clean.
4. **How many frames a second does slow need?** Try 60, 30, 10 and 5 before you answer.

## Research targets

- **What happens when I add waves together? — 25 min.**
  Read the wave part of The Book of Shaders' [Shaping functions](https://thebookofshaders.com/05/), then the opening of [Fractal Brownian Motion](https://thebookofshaders.com/13/), up to where noise begins. The code is GLSL, but you're reading for the idea.
  **Try:** widths that divide evenly, then widths that don't.
  **Done when:** you can say what amplitude, frequency and phase each change in your picture.
- **How does a slope become light and shadow? — 25 min.**
  Read sections 1.2.1 and 1.2.2 of NVIDIA's [water simulation chapter](https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-1-effective-water-simulation-physical-models). Skip any formula that slows you down. You want one idea: the slope of a sum is the sum of the slopes.
  **Try:** draw the height, then the slope, side by side.
  **Done when:** you can point at a fold and say where the lamp is.
- **How do I draw small and stretch it? — 25 min.**
  Read MDN's [Pixel manipulation with canvas](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Pixel_manipulation_with_canvas), including the part about zooming and smoothing.
  **Try:** the same ripple at full size, a quarter, a twelfth and a fortieth.
  **Done when:** you know the smallest canvas that still looks like cloth.

## Out of scope

Real cloth or water physics, 3D, Three.js, reacting to the mouse, click rings. → parking lot. Click rings are a good second visit.

## Measure ritual

Put a page of real text on the card and read it with the ripple on.

**Numbers:** points drawn per frame, time to draw one frame in DevTools' Performance panel, and the highest strength at which you forget it's there.

**Enough for now:** it looks like one surface and you can read over it. Write the date and stop.

## Hint ladder

<details><summary>It looks like a zebra</summary>

**Orient:** there are too few waves, they're too strong, or you're drawing height.

**Approach:** drop the strength to almost nothing first. If it still reads as stripes, shift each wave sideways a little as you go down the page. That shift can be a wave too.

</details>

<details><summary>It looks like plastic, not cloth</summary>

**Orient:** the change from light to dark is too quick.

**Approach:** make the widest wave the strongest and the narrowest the weakest. Then make everything wider than feels sensible.

</details>

<details><summary>I want to know what the original does</summary>

**Orient:** get your own version moving first. You'll learn more from the differences than from the numbers.

**Approach:** compare the three restraints one at a time: how wide, how faint, how slow.

**Near-spoiler (after two attempts):** four waves, about 190, 300, 520 and 820 pixels wide, each swaying over one and a half to four minutes. It draws the slope, with shadows and lights at about 8% strength. The canvas has one point for every 12 pixels of the page, is drawn ten times a second, and is smoothed by the browser as it stretches.

</details>

## The slow walk

1. One wave as grey, full size, not moving.
2. Slope instead of height. **Check:** you can tell where the lamp is.
3. Three or four waves with untidy widths. **Check:** no repeat you can point to.
4. Black and white at low strength, over M101's colour.
5. Make it move, then make it slow.
6. Shrink the canvas. **Check:** at what size did you first notice?
7. Sliders, then clicks passing through, hidden tab and reduce motion.

## Prove it — the three rooms

- **Interview:** you have a height at every point. How do you get a shadow out of it, without 3D?
- **Design review:** someone asks for the ripple "a bit stronger". Show what it does to the text before you answer.
- **Meetup:** switch between height and slope, live, and ask people where the lamp is.

**Reach-back:** M93, for reduce motion and cheap animation.

---

<a id="m103"></a>
# M103 — Just Real Enough · banding, grain, dither and low resolution · (S)

> **Story.** As someone looking closely, I want the background to have a surface, so that it feels made and not like a default blur.
>
> **MVP.** The Swatch has one texture, chosen from four you tried, with a slider that goes to zero.
>
> **Acceptance criteria.**
> - You have the same view in four versions: smooth, low-resolution, grain and dither.
> - You can name what causes the texture in each one.
> - From arm's length you feel it more than you see it.
> - The card's text is as sharp as it was before.

## Ground Floor — Finding the steps

*Read this before the Briefing. It assumes M102's small canvas, or any gradient if you skipped it.*

### GF.1 — The picture first

```
what you asked for     ╱ a perfectly smooth ramp
                      ╱
what a screen has    ▁▂▃▄▅   a fixed number of steps

few steps, wide page         you see stripes        banding
the same steps, scattered    you see a surface      grain or dither
big soft blocks              you see "rendered"     low resolution, smoothed
```

### GF.2 — Make banding on purpose

**Do:** make a full-width gradient between two dark greys that are nearly the same, such as `#101014` and `#1c1c24`. Turn your screen's brightness up and look for the edges.

### GF.3 — Smooth or blocky

**Look up:** `image-rendering: pixelated`.

**Do:** take a tiny canvas with a soft gradient on it, stretch it across the page, and switch that one property on and off.

### GF.4 — Run it and observe

**Notice and leave alone:**

1. **How wide was one stripe in GF.2?** Roughly, it's the width of the page divided by the number of steps between your two colours.
2. **Was the blocky one more interesting or just broken?** Write down which.
3. **Is there a size where smooth and blocky both look good?** That's where "semi-pixelated" lives.

### GF.5 — Hand-off: what's yours in M103

| Ground Floor left this… | M103 asks you to… |
|---|---|
| Stripes by accident | Steps you hide, or keep on purpose |
| Smooth or blocky | A point between them that you chose |
| No noise | Two kinds, compared fairly |

### GF.6 — Check yourself before moving on

- A gradient goes from 16 to 28 in one channel. How many different values can that channel show?

## Briefing

**"Just real enough" is a small amount of the right mistake.** A perfect gradient looks like software. A real surface has irregularities, and you only need a hint of them.

There are four places the hint can come from:

| Source | What you see | Feels like |
|---|---|---|
| **Low resolution, smoothed** | Soft shapes with a faint grid inside | An early 3D render, a video still |
| **Too few steps** | Thin contour lines, like a map | Rendered, a little retro |
| **Grain** | Fine random speckle | Film, paper, plaster |
| **Dither** | A regular dot pattern | Print, old computers |

The first two can come free with M102: a small canvas is low resolution, and a very faint shadow only has a few strengths to choose from. So **part of the look you like may be a side effect**. Your job is to find which part, and then do it deliberately.

## The trap

1. **Adding grain to hide a problem you haven't looked at.** Turn everything else off first.
2. **Judging it zoomed in.** Texture is judged at arm's length, at 100% zoom.
3. **Trusting one screen.** Pixel size and brightness change it completely. Check your phone.
4. **Grain over the text.** Texture belongs to the background. On letters it's just dirt.

## The feature

- One switch with four positions: smooth, low-resolution, grain, dither.
- One amount slider, which goes to zero.
- All three layers together: colour, ripple, texture. Each can be turned off.

## Decision map

1. **Which source is the look?** Put your four screenshots side by side and choose one. Mixing comes later.
2. **Does the texture move?** Still, like paper · flickering, like film.
   *Forcing:* can you read beside it for ten minutes?
3. **Where do you make it?** In the canvas you already have · as an SVG filter · as a small repeating image.

## Research targets

- **Why can I see steps in a smooth gradient? — 25 min.**
  Read the opening of [How to (and how not to) fix color banding](https://blog.frost.kiwi/GLSL-noise-and-radial-gradient/) for the pictures and the reasons. Skip the shader code.
  **Try:** count the steps in your GF.2 gradient, then predict the stripe width before you measure it.
  **Done when:** you can explain how adding noise makes a gradient look smoother.
- **Grain or dither: which one is the look I want? — 25 min.**
  For grain, read CSS-Tricks' [Grainy Gradients](https://css-tricks.com/grainy-gradients/) and use its playground. For dither, look at the pictures in Codrops' [guide to Bayer dithering](https://tympanus.net/codrops/2025/07/30/interactive-webgl-backgrounds-a-quick-guide-to-bayer-dithering/). It uses WebGL, so skip the code.
  **Try:** the same background with each, at the lowest amount you can still notice.
  **Done when:** you've picked one and can say why in a sentence.
- **Optional: what does noise do that waves can't? — 25 min.**
  Read The Book of Shaders on [Noise](https://thebookofshaders.com/11/), then look at the pictures in Inigo Quilez's [Domain warping](https://iquilezles.org/articles/warp/).
  **Done when:** you can say whether your next ripple should be made of waves or noise.

## Out of scope

Writing your own noise function, WebGL post-processing, simulating real materials. → parking lot.

## Measure ritual

Show someone two versions, texture on and off, and ask which feels more like a real surface. Don't say what changed.

**Numbers:** the lowest amount you can still notice, the amount you kept, and the smallest canvas that still looks right.

**Enough for now:** you have four screenshots and one choice. Write the date and stop.

## Hint ladder

<details><summary>My grain looks like dirt</summary>

**Orient:** it's too strong, too large, or both.

**Approach:** halve the amount until you lose it, then go back one step. Then try speckles one real screen pixel wide.

</details>

<details><summary>I get contour lines in the ripple</summary>

**Orient:** a very faint shadow has very few strengths available. Count them: 8% of 255 is about 20.

**Approach:** decide whether you like them. If you don't, the answer is in the first research target.

**Near-spoiler (after two attempts):** add a tiny random amount to each point before it's rounded to a whole number. Then test it at full size too, because stretching a small canvas blurs that noise away.

</details>

## The slow walk

1. Everything off but the colour. Screenshot.
2. The ripple at a very low resolution, blocky, then smoothed. Two screenshots.
3. Grain, with nothing else changed. Screenshot.
4. Dither, with nothing else changed. Screenshot.
5. Choose. Delete the others from the page, but keep the pictures.
6. All three layers together, each with a switch. **Check:** the text is still sharp.

## Prove it — the three rooms

- **Interview:** why does adding random noise to a gradient make it look smoother?
- **Design review:** turn each layer off in turn. If nobody misses one, remove it.
- **Meetup:** four screenshots, four causes. Let people guess which is which.

**Reach-back:** M92, for backgrounds and text over them.

---

# When you're done

You have one file with three layers and a log of small experiments. Answer these from the log:

1. **Which knob changed the feeling most?**
2. **Which part of the look was a side effect, and did you keep it?**
3. **What's the smallest version that still has the feeling?**

Then pick **one** line from your parking lot, or stop here.

One courtesy before you put this behind something people read: movement that starts by itself and goes on for more than five seconds beside other content needs [a way to pause it](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide). Your speed slider already goes to "stopped". For a single switch, look up [`prefers-reduced-motion`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion).
