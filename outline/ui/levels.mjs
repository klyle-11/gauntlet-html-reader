// Colour levels. A theme is { dark, background, field, ink, muted, line, accent, press, pressInk }, all '#rrggbb'
// except `dark`, which says which mode it was made for.

// Lightness of each level against the theme's background, in OKLab.
const STEPS = {
  light: { raised: .03, paper: .015, desk: -.028, rail: -.055, chrome: -.085 },
  dark: { raised: .075, paper: .045, desk: 0, rail: -.036, chrome: -.068 },
};

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const toHex = (channels) => '#' + channels.map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, '0')).join('');
const toLinear = (c) => (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
const fromLinear = (c) => (c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055);

/** WCAG contrast, from 1 to 21. */
function contrast(a, b) {
  const light = (hex) => { const [r, g, b] = rgb(hex).map(toLinear); return .2126 * r + .7152 * g + .0722 * b; };
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
  return (high + .05) / (low + .05);
}

/** '#rrggbb' to [lightness, a, b]. a and b together are the hue (their angle) and its strength (their length). */
function oklab(hex) {
  const [r, g, b] = rgb(hex).map(toLinear);
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
  const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
  const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [.2104542553 * l + .793617785 * m - .0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + .4505937099 * s,
    .0259040371 * l + .7827717662 * m - .808675766 * s];
}

/** The nearest colour a screen can show, giving up colourfulness before lightness. */
function fromOklab(light, a, b) {
  light = Math.min(1, Math.max(0, light));
  for (;;) {
    const l = (light + .3963377774 * a + .2158037573 * b) ** 3;
    const m = (light - .1055613458 * a - .0638541728 * b) ** 3;
    const s = (light - .0894841775 * a - 1.291485548 * b) ** 3;
    const channels = [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s,
      -.0041960863 * l - .7034186147 * m + 1.707614701 * s];
    if (channels.every((c) => c >= -.0005 && c <= 1.0005) || Math.hypot(a, b) < .001)
      return toHex(channels.map((c) => fromLinear(Math.min(1, Math.max(0, c)))));
    a *= .95;
    b *= .95;
  }
}

function mix(from, to, part) {
  const end = oklab(to);
  return fromOklab(...oklab(from).map((x, i) => x + (end[i] - x) * part));
}

/** The colour, moved darker (or lighter, in dark mode) until it can be read on every one of the backgrounds. */
function readable(colour, backgrounds, dark, least = 4.6) {
  let [light, a, b] = oklab(colour);
  while (Math.min(...backgrounds.map((on) => contrast(colour, on))) < least && light > 0 && light < 1) {
    light += dark ? .01 : -.01;
    colour = fromOklab(light, a, b);
  }
  return colour;
}

/** The hues of the rail and the chrome: the background's, turned part of the way round the wheel. */
function hues(a, b, accentA, accentB) {
  const degrees = (y, x) => Math.atan2(y, x) * 180 / Math.PI;
  const at = (angle, amount) => [amount * Math.cos(angle * Math.PI / 180), amount * Math.sin(angle * Math.PI / 180)];
  const pull = Math.hypot(accentA, accentB);
  let strength = Math.hypot(a, b), hue = degrees(b, a), turn = 0;
  if (strength < .004) {   // no colour of its own, so a trace of the accent's
    strength = Math.min(.012, pull / 4);
    hue = degrees(accentB, accentA);
  } else {
    const targets = [...(pull > .03 ? [degrees(accentB, accentA)] : []), 240, 310];
    const turns = targets.map((target) => (((target - hue + 180) % 360) + 360) % 360 - 180);
    turn = turns.find((t) => Math.abs(t) > 34);   // no hue is within 34 of both blue and violet
    const most = 60 * Math.min(1, .06 / strength);   // a strong colour changes character sooner
    turn = Math.max(-most, Math.min(most, turn));
    strength = Math.max(strength, .012);
  }
  return { rail: at(hue + turn, strength * .75), chrome: at(hue + turn / 3, Math.max(strength, Math.min(strength * 1.2, .06))) };
}

/** Every colour the app uses. The theme must already be in this mode: levels(inMode(theme, dark), dark). */
function levels(theme, dark) {
  let [light, a, b] = oklab(theme.background);
  if (dark) light = Math.max(light, .19);   // so black has something darker to put behind it
  const turned = hues(a, b, ...oklab(theme.accent).slice(1));
  const out = {};
  for (const [name, step] of Object.entries(STEPS[dark ? 'dark' : 'light'])) out[name] = fromOklab(light + step, ...(turned[name] ?? [a, b]));

  // A strong background has no room for the accent under dark words, so there the pointer lightens instead.
  const roomy = contrast(theme.ink, theme.background) > 9 || Math.hypot(a, b) < .06;
  const under = (level) => (roomy ? mix(level, theme.accent, .13) : mix(level, out.raised, .5));
  Object.assign(out, { hover: under(out.desk), railHover: under(out.rail), chromeHover: under(out.chrome), field: theme.field });

  const backgrounds = Object.values(out);
  for (const name of ['ink', 'muted', 'accent']) out[name] = readable(theme[name], backgrounds, dark);
  out.line = fromOklab(light + (dark ? .16 : -.15), ...oklab(theme.line).slice(1));
  out.press = theme.press;         // the main button under the pointer
  out.pressInk = theme.pressInk;
  return out;
}

function toHls(hex) {
  const [r, g, b] = rgb(hex), high = Math.max(r, g, b), low = Math.min(r, g, b), range = high - low, light = (high + low) / 2;
  if (!range) return [0, light, 0];
  const saturation = light <= .5 ? range / (high + low) : range / (2 - high - low);
  const hue = r === high ? (g - b) / range : g === high ? 2 + (b - r) / range : 4 + (r - g) / range;
  return [((hue / 6) % 1 + 1) % 1, light, saturation];
}

function fromHls(hue, light, saturation) {
  const top = light <= .5 ? light * (1 + saturation) : light + saturation - light * saturation, bottom = 2 * light - top;
  return toHex([hue + 1 / 3, hue, hue - 1 / 3].map((h) => {
    h = ((h % 1) + 1) % 1;
    return h < 1 / 6 ? bottom + (top - bottom) * h * 6 : h < .5 ? top : h < 2 / 3 ? bottom + (top - bottom) * (2 / 3 - h) * 6 : bottom;
  }));
}

/** The theme in light or dark mode. If it was designed with a partner for the other mode, use that instead of this. */
function inMode(theme, dark) {
  if (theme.dark === dark) return theme;
  // The background carries a theme's colour. A near-white or near-black one has too little, so its accent does.
  const chroma = Math.max(...rgb(theme.background)) - Math.min(...rgb(theme.background));
  const hue = toHls(chroma >= .03 ? theme.background : theme.accent)[0], strong = Math.min(.5, .25 + chroma);
  const steps = dark ? [.12, .08, .91, .70, .29] : [.95, .98, .13, .33, .82];
  const [background, field, ink, muted, line] = steps.map((step) => fromHls(hue, step, strong));
  let [accentHue, light, saturation] = toHls(theme.accent), { accent, press, pressInk } = theme;
  while (contrast(accent, background) < 5) {
    light += dark ? .01 : -.01;
    accent = fromHls(accentHue, light, saturation);
  }
  if (contrast(press, background) < 2) [press, pressInk] = [ink, background];
  return { dark, background, field, ink, muted, line, accent, press, pressInk };
}

/** A whole theme from a background, text and accent. Anything else you give is kept. */
function complete(colours) {
  const { background, ink } = colours, [light, a, b] = oklab(background);
  const dark = colours.dark ?? contrast(background, '#ffffff') > contrast(background, '#000000');
  return { dark, field: fromOklab(light + (dark ? -.04 : .03), a, b), muted: mix(ink, background, .3), line: background,
    press: ink, pressInk: background, ...colours };
}

/** '--rail-hover: #...;' and so on. */
const toCss = (colours) => Object.entries(colours).map(([name, value]) => `--${name.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}: ${value};`).join('\n');

/** The hardest text to read: { ratio, text, on }. */
function lowestContrast(colours) {
  const on = ['raised', 'paper', 'desk', 'rail', 'chrome', 'field', 'hover', 'railHover', 'chromeHover'];
  return ['ink', 'muted', 'accent'].flatMap((text) => on.map((level) => ({ ratio: contrast(colours[text], colours[level]), text, on: level })))
    .reduce((low, x) => (x.ratio < low.ratio ? x : low));
}

export { levels, inMode, complete, toCss, lowestContrast, contrast, oklab, fromOklab };
