---
name: colour-levels
description: Give each area of an app its own shade in every theme, worked out by one formula from the theme's background, text and accent. Use when themes look flat or uniform, when areas are hard to tell apart, when asked for colour (color) levels, planes, surfaces, elevation or visual hierarchy, when adding themes or a dark mode, or when dark mode is lost on changing the theme.
---

# Colour levels

Give every area of the app a level, with what people came to read on the lightest one. One formula works out the levels for every theme, so no theme's panels are picked by hand.

Beside this file:

- `levels.mjs`: the formula in JavaScript, with no dependencies. Copy it into the app, or port it.
- `levels-tests.json`: what the formula must give, for nine themes. Each entry has `theme`, `dark` and `levels`.

## The levels

| Level | What goes there | Lightness, light mode | Dark mode |
|---|---|---|---|
| `raised` | Menus, dialogs, flyouts | +0.030 | +0.075 |
| `paper` | What people came for: the page, cards, the conversation | +0.015 | +0.045 |
| `desk` | The space around it: tools, buttons | −0.028 | 0 |
| `rail` | Lists for getting around: sidebar, contents | −0.055 | −0.036 |
| `chrome` | The frame: top bar, title bar | −0.085 | −0.068 |

The steps are added to the background's lightness in OKLab. `rail` and `chrome` also turn in hue. `field` is where people type, and comes from the theme.

Text has three strengths: `ink` for headings and reading, `muted` for labels and small buttons, `accent` for where you are and the main action.

## Steps

1. **Look first.** Find where the app sets its themes, its dark mode and its colours, including colours drawn by code (canvas, charts, icons). Take a screenshot of two themes.
2. **Give each area a level.** Use only the levels the app has areas for. Tell the user your list in a few lines, then carry on.
3. **Split the app into areas** if it's one box with everything inside. Each area needs a background of its own.
4. **Add the formula.** On the web, use `levels.mjs` as it is. Elsewhere, port it. Write a test that reads `levels-tests.json` and checks that `levels(inMode(theme, dark), dark)` gives `levels`, allowing 1 per colour channel for rounding.
5. **Turn the app's themes into its input.** Keep each theme's own background, text and accent. `complete({ background, ink, accent })` fills in whatever is missing.
6. **Replace hard-coded colours** with level names. On the web, `toCss` gives variables such as `--rail-hover`. Leave colours with a meaning, such as error red, and check their contrast on the new levels.
7. **Separate theme and dark mode** (below).
8. **Check** (below), then show the user screenshots of several themes in both modes.

## Theme and dark mode are two settings

- Changing the theme never changes the mode, and changing the mode never changes the theme. Save them separately.
- Every theme works in both modes. If a light and a dark theme were designed as a pair, use the partner. Otherwise use `inMode`.
- In the theme menu, show only the current mode's half of a pair.
- Keep the user's saved choices when you change how they're stored.

## Rules

- `paper` is lighter than everything except `raised`, in both modes. Each step back is darker.
- Two areas that touch have different levels, or a `line` between them.
- No exceptions for one theme. If one looks wrong, change the formula and look at all of them again. If you change the formula, the test values no longer apply, so tell the user.
- Work text colours out last, against every level, `field` and the three pointer colours.
- Turn the hue for a second colour. Don't mix in the accent: opposite colours make grey and brown.

## Check

For every theme, in both modes:

- `lowestContrast(...)` is 4.5 or more.
- From `paper` back to `desk`, `rail` and `chrome`, each is at least 0.02 darker in OKLab.
- Grey themes give only greys.
- With dark mode on, changing the theme keeps it on. With it off, it stays off. Both survive a restart.

Then look at the real app, not only the numbers:

- Can you tell the areas apart at a glance, and is the content what you see first?
- Did a top or bottom area cover the window's rounded corners?
- Does the top bar shrink or cut its text in a small window?
- Do dots, icons and charts still use an old background?
- If the app has a "no background" option, turn the levels off there and put `paper` tightly behind the words.

**One limit:** a mid grey background has no text colour that passes on every level. If users can pick any colour, show them the lowest contrast, or move their background lighter or darker first.
