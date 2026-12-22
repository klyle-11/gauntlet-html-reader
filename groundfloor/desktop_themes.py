"""Colour themes for the desktop panel.

"Green" is Ground Floor's own look. The rest come from the CS Learning hub's reader. Four accents differ from the
hub's because the panel uses them for small text and needs at least 4.5:1 on the background: Selenized Light,
Triple-M, Sun Sound and Periwinkle (panel). Sun Sound is held at its hot pink here rather than changing over time.

Dark mode follows the chosen theme: a theme with a partner uses it, and any other gets a version of its own colours.

No theme lists its panels' colours. `look` works them out from the theme's background, accent and ink, after the hub's
planes: what is read is the lightest, and the desk, the map and the header each sit further back.
"""

from colorsys import hls_to_rgb, rgb_to_hls
from functools import cache
from math import atan2, cos, degrees, hypot, radians, sin
from typing import NamedTuple


class Theme(NamedTuple):
    name: str
    group: str
    dark: bool
    background: str
    field: str
    ink: str
    muted: str
    line: str
    hover: str
    accent: str
    press: str  # the main button while pointed at
    press_ink: str


DEFAULT = "green"

THEMES = {
    "green": Theme("Green", "Ground Floor", False, "#f8faf6", "#ffffff", "#192d2b", "#506663", "#d3deda", "#dceee6", "#116a52", "#208769", "#f8faf6"),
    "green-dark": Theme("Green dark", "Ground Floor", True, "#182224", "#222f32", "#eaf0ef", "#afc2c3", "#354549", "#324843", "#82e3bc", "#abf0d4", "#182224"),
    "plain": Theme("Plain", "Reader themes", False, "#fdfcf7", "#ffffff", "#1d1b16", "#6f6a5f", "#ddd8ca", "#f4f1e8", "#8c2f1b", "#1d163e", "#ffffff"),
    "selenized": Theme("Selenized Light", "Reader themes", False, "#fbf3db", "#fffaea", "#3a4d53", "#53676d", "#d5cdb6", "#ece3cc", "#006fce", "#1d163e", "#ffffff"),
    "lime": Theme("Pale Lime", "Reader themes", False, "#eff9e9", "#f9fdf5", "#4d3c1f", "#7b6535", "#c6dbbb", "#e1f0d9", "#8f6a14", "#1d163e", "#ffffff"),
    "sky": Theme("Pale Sky", "Reader themes", False, "#f1f6f9", "#fcfdfe", "#4d3c1f", "#7b6535", "#cbd9e3", "#e4edf3", "#8f6a14", "#1d163e", "#ffffff"),
    "lime-dark": Theme("Lime Night", "Reader themes", True, "#17290f", "#0c1907", "#ecdfc2", "#b9a878", "#2f4a22", "#11210b", "#dcb24e", "#ecdfc2", "#17290f"),
    "sky-dark": Theme("Sky Night", "Reader themes", True, "#12283a", "#0a1926", "#ecdfc2", "#b9a878", "#274761", "#0e2031", "#dcb24e", "#ecdfc2", "#12283a"),
    "eva": Theme("Eva Night", "Reader themes", True, "#1b2540", "#121930", "#b7c5d3", "#8391a2", "#344160", "#161e36", "#cf68e1", "#1d163e", "#ffffff"),
    "triple-m": Theme("Triple-M", "Reader themes", True, "#1d163e", "#150f31", "#fffffc", "#b3abd8", "#3e3372", "#271e54", "#ff8fc7", "#fffffc", "#1d163e"),
    "sun-sound": Theme("Sun Sound", "Reader themes", False, "#ff69b4", "#ff96ca", "#1b0612", "#4a1030", "#c44f8a", "#ef62a9", "#1b0612", "#1b0612", "#fffdf7"),
    "periwinkle": Theme("Periwinkle", "Reader themes", False, "#e8e4f7", "#f0edf8", "#1c163c", "#49426d", "#cfc9e4", "#dcd8ee", "#1c163c", "#1d163e", "#ffffff"),
    "mahogany": Theme("Mahogany", "Reader themes", True, "#281c17", "#18110e", "#e6e3e0", "#b0a69f", "#524039", "#32251f", "#c8ccd2", "#0047ab", "#f2f3f5"),
    "panel-light": Theme("Light", "Panel themes", False, "#ffffff", "#ffffff", "#1a1a1a", "#666666", "#e0e0e0", "#f5f5f5", "#2563eb", "#fc0fc0", "#000000"),
    "panel-periwinkle": Theme("Periwinkle (panel)", "Panel themes", False, "#f0f2ff", "#f9faff", "#2d2d4a", "#5a5a7a", "#d5d9f1", "#e4e8fc", "#5a5ddc", "#ff5f1f", "#000000"),
    "panel-gold": Theme("Gold", "Panel themes", False, "#fffcf5", "#fffefb", "#3d3020", "#6a5a40", "#ece3d1", "#faf1de", "#8a6914", "#002fa7", "#fff6e0"),
    "panel-mint": Theme("Mint", "Panel themes", False, "#f2fcf8", "#fafefc", "#1e3a32", "#4a6a60", "#c5e3d8", "#e0f2eb", "#0e7490", "#e4007c", "#ffffff"),
    "panel-rose": Theme("Rose", "Panel themes", False, "#fff5f7", "#fffbfc", "#4a1f2e", "#7a4a5a", "#f1d3dc", "#fae8ec", "#b0336a", "#00d47e", "#000000"),
    "panel-dark": Theme("Dark", "Panel themes", True, "#17171a", "#101012", "#ececf0", "#a0a0aa", "#515153", "#2e2e31", "#60a5fa", "#ff36a3", "#000000"),
    "panel-midnight": Theme("Midnight", "Panel themes", True, "#0f1327", "#0a0e1b", "#e4e8ff", "#9aa4d8", "#29325d", "#191f3c", "#818cf8", "#fff600", "#0f1428"),
    "panel-forest": Theme("Forest", "Panel themes", True, "#111d17", "#0c1410", "#e2f2e6", "#94b8a0", "#2e4837", "#1d2e24", "#7dd3c0", "#ff4433", "#000000"),
    "panel-mocha": Theme("Mocha", "Panel themes", True, "#231b17", "#181310", "#f2e6da", "#b8a08a", "#513f2f", "#352921", "#e0a870", "#00b4ff", "#000000"),
    "quiet": Theme("Quiet paper", "For reading comfort", False, "#f4efe4", "#faf7f0", "#2e2a24", "#5b5347", "#d8cfbf", "#ebe4d6", "#6b4426", "#1d163e", "#ffffff"),
    "cream": Theme("Cream", "For reading comfort", False, "#fbf3dc", "#fffaea", "#2b2618", "#5a503b", "#e2d5ae", "#f1e6c6", "#7a4810", "#1d163e", "#ffffff"),
    "rosetint": Theme("Rose tint", "For reading comfort", False, "#fbeff0", "#fff8f9", "#3a2328", "#664a50", "#e7cdd2", "#f2e0e3", "#862b46", "#1d163e", "#ffffff"),
    "dim": Theme("Dim", "For reading comfort", True, "#1f2124", "#18191c", "#d9d5cc", "#a8a399", "#3a3f45", "#272a2f", "#e2bd82", "#d9d5cc", "#1f2124"),
    "greyscale": Theme("Greyscale", "For reading comfort", False, "#fafafa", "#ffffff", "#1a1a1a", "#545454", "#d4d4d4", "#eeeeee", "#1a1a1a", "#000000", "#ffffff"),
    "greyscale-dark": Theme("Greyscale dark", "For reading comfort", True, "#1c1c1c", "#141414", "#e0e0e0", "#a8a8a8", "#3a3a3a", "#262626", "#e0e0e0", "#e0e0e0", "#1c1c1c"),
    "sepia": Theme("Sepia", "More", False, "#f3e9d2", "#faf3e2", "#3b2f1e", "#5a4830", "#d6c49f", "#e9dcc0", "#7a3e12", "#1d163e", "#ffffff"),
    "sage": Theme("Sage", "More", False, "#eef2ea", "#f8faf6", "#1f2a20", "#475748", "#c9d4c3", "#e1e8dc", "#2f5d3a", "#1d163e", "#ffffff"),
    "snow": Theme("Snow", "More", False, "#ffffff", "#ffffff", "#15181d", "#4b5361", "#dde1e7", "#f2f4f7", "#1d4fb8", "#1d163e", "#ffffff"),
    "slate": Theme("Slate", "More", True, "#1e2530", "#18202a", "#dde3ea", "#a7b2bf", "#36435a", "#263040", "#8fb8ff", "#dde3ea", "#1e2530"),
    "dusk": Theme("Dusk", "More", True, "#251e2b", "#1e1823", "#e8dfe9", "#b6a9b9", "#43384b", "#2f2636", "#f0b6d8", "#e8dfe9", "#251e2b"),
    "black": Theme("Black", "More", True, "#000000", "#0a0a0a", "#d8d8d8", "#a0a0a0", "#2c2c2c", "#121212", "#ffb86b", "#d8d8d8", "#000000"),
}

PAIRS = {"green": "green-dark", "lime": "lime-dark", "sky": "sky-dark",
         "panel-light": "panel-dark", "greyscale": "greyscale-dark"}
PAIRS.update({dark: light for light, dark in PAIRS.items()})


def rgb(colour):
    return [int(colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]


def contrast(a, b):
    def light(colour):
        r, g, b = (c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb(colour))
        return 0.2126 * r + 0.7152 * g + 0.0722 * b

    low, high = sorted((light(a), light(b)))
    return (high + 0.05) / (low + 0.05)


def shade(hue, lightness, saturation):
    return "#" + "".join(f"{round(c * 255):02x}" for c in hls_to_rgb(hue, lightness, saturation))


def chroma(colour):
    return max(rgb(colour)) - min(rgb(colour))


@cache
def variant(key, dark):
    """The theme's colours in light or dark mode."""
    theme = THEMES[key]
    if theme.dark == dark:
        return theme
    if key in PAIRS:
        return THEMES[PAIRS[key]]
    # The background carries a theme's colour. A near-white or near-black one has too little, so its accent does.
    tinted = chroma(theme.background) >= 0.03
    hue = rgb_to_hls(*rgb(theme.background if tinted else theme.accent))[0]
    strong = min(0.5, 0.25 + chroma(theme.background))
    steps = (0.12, 0.08, 0.91, 0.70, 0.29, 0.19) if dark else (0.95, 0.98, 0.13, 0.33, 0.82, 0.89)
    background, field, ink, muted, line, hover = (shade(hue, step, strong) for step in steps)

    accent_hue, lightness, saturation = rgb_to_hls(*rgb(theme.accent))
    accent = theme.accent
    while contrast(accent, background) < 5:
        lightness += 0.01 if dark else -0.01
        accent = shade(accent_hue, lightness, saturation)
    press, press_ink = theme.press, theme.press_ink
    if contrast(press, background) < 2:
        press, press_ink = ink, background
    return Theme(theme.name, theme.group, dark, background, field, ink, muted, line, hover, accent, press, press_ink)


# Lightness of each plane against the theme's background, in OKLab, where a step looks the same size in every hue.
STEPS = {
    False: {"raised": .03, "paper": .015, "desk": -.028, "rail": -.055, "chrome": -.085},
    True: {"raised": .075, "paper": .045, "desk": 0, "rail": -.036, "chrome": -.068},
}


class Look(NamedTuple):
    chrome: str   # the header
    rail: str     # the map
    desk: str     # around the task: its tools, answer and buttons
    paper: str    # the gauntlet's own words
    raised: str   # what floats: the flyout and menus
    field: str
    line: str
    hover: str
    rail_hover: str
    chrome_hover: str
    ink: str
    muted: str
    accent: str
    press: str
    press_ink: str


def oklab(colour):
    r, g, b = (c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb(colour))
    l = (0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b) ** (1 / 3)
    m = (0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b) ** (1 / 3)
    s = (0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b) ** (1 / 3)
    return (0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s)


def from_oklab(light, a, b):
    """The nearest colour a screen can show, giving up colourfulness before lightness."""
    light = min(1, max(0, light))
    while True:
        l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3
        m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3
        s = (light - 0.0894841775 * a - 1.2914855480 * b) ** 3
        channels = (4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
                    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
                    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s)
        if all(-0.0005 <= c <= 1.0005 for c in channels) or hypot(a, b) < 0.001:
            break
        a, b = a * .95, b * .95
    channels = (min(1, max(0, c)) for c in channels)
    return "#" + "".join(f"{round(255 * (c * 12.92 if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055)):02x}"
                         for c in channels)


def mix(a, b, part):
    return from_oklab(*(x + (y - x) * part for x, y in zip(oklab(a), oklab(b))))


def readable(colour, planes, dark, least=4.6):
    """The colour, moved away from the planes until it can be read on every one of them."""
    light, a, b = oklab(colour)
    while min(contrast(colour, plane) for plane in planes) < least and 0 < light < 1:
        light += .01 if dark else -.01
        colour = from_oklab(light, a, b)
    return colour


def hues(a, b, accent_a, accent_b):
    """The map's and the header's colour: the background's, turned part of the way round the wheel.

    They turn towards the accent, or, when that is nearly the same hue, towards blue, or violet if it is blue already.
    Turning keeps them related to the theme, where mixing opposite hues would leave them grey or brown.
    """
    strength, hue = hypot(a, b), degrees(atan2(b, a))
    if strength < .004:   # no colour of its own, so a trace of the accent's
        strength, hue = min(.012, hypot(accent_a, accent_b) / 4), degrees(atan2(accent_b, accent_a))
        turn = 0
    else:
        targets = [degrees(atan2(accent_b, accent_a))] if hypot(accent_a, accent_b) > .03 else []
        turns = [(target - hue + 180) % 360 - 180 for target in (*targets, 240, 310)]
        turn = next(t for t in turns if abs(t) > 34)   # no hue is within 34 of both blue and violet
        most = 60 * min(1, .06 / strength)   # a strong colour changes character sooner
        turn = max(-most, min(most, turn))
        strength = max(strength, .012)

    def at(angle, amount):
        return amount * cos(radians(angle)), amount * sin(radians(angle))

    return {"rail": at(hue + turn, strength * .75), "chrome": at(hue + turn / 3, max(strength, min(strength * 1.2, .06)))}


@cache
def look(key, dark):
    """Every colour the panel uses, for any theme."""
    theme = variant(key, dark)
    light, a, b = oklab(theme.background)
    if dark:
        light = max(light, .19)   # so black has something darker to put behind it
    turned = hues(a, b, *oklab(theme.accent)[1:])
    planes = {name: from_oklab(light + step, *turned.get(name, (a, b))) for name, step in STEPS[dark].items()}

    # A strong background has no room for the accent under dark words, so there the pointer lightens instead.
    over = theme.accent if contrast(theme.ink, theme.background) > 9 or hypot(a, b) < .06 else planes["raised"]
    hovers = {name: mix(planes[plane], over, .13 if over == theme.accent else .5)
              for name, plane in (("hover", "desk"), ("rail_hover", "rail"), ("chrome_hover", "chrome"))}
    field = theme.field
    under = [*planes.values(), *hovers.values(), field]
    edge = light + (.16 if dark else -.15)
    return Look(**planes, **hovers, field=field, line=from_oklab(edge, *oklab(theme.line)[1:]),
                ink=readable(theme.ink, under, dark), muted=readable(theme.muted, under, dark),
                accent=readable(theme.accent, under, dark), press=theme.press, press_ink=theme.press_ink)
