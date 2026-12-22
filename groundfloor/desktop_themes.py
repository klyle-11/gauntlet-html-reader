"""Colour themes for the desktop panel.

"Green" is Ground Floor's own look. The rest come from the CS Learning hub's reader. Four accents differ from the
hub's because the panel uses them for small text and needs at least 4.5:1 on the background: Selenized Light,
Triple-M, Sun Sound and Periwinkle (panel). Sun Sound is held at its hot pink here rather than changing over time.

Dark mode follows the chosen theme: a theme with a partner uses it, and any other gets a version of its own colours.
"""

from colorsys import hls_to_rgb, rgb_to_hls
from functools import cache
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
