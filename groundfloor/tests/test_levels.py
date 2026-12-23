"""The guide and skill for other apps show this app's colours.

After changing the formula, change the code in the guide to match and run this with UPDATE_GUIDE=1. That writes the
test values, and copies both into the skill."""

import json
import os
from pathlib import Path
import re
import unittest

from desktop_themes import PAIRS, THEMES, look

ROOT = Path(__file__).resolve().parents[2]
GUIDE = ROOT / "guides" / "colour-levels.html"
SKILL = ROOT / ".claude" / "skills" / "colour-levels"
EXPORTS = "levels, inMode, complete, toCss, lowestContrast, contrast, oklab"
SHOWN = ["green", "green-dark", "cream", "triple-m", "sun-sound", "panel-midnight", "mahogany", "black", "greyscale"]


def camel(names):
    return {re.sub(r"_(.)", lambda m: m[1].upper(), k): v for k, v in names.items()}


def cases():
    for key in SHOWN:
        theme = camel(THEMES[key]._asdict())
        name = theme.pop("name")
        for unused in ("group", "hover"):
            theme.pop(unused)
        # A theme with a partner shows that in the other mode, so there is nothing to work out.
        for dark in ([THEMES[key].dark] if key in PAIRS else [False, True]):
            yield {"name": name, "theme": theme, "dark": dark, "levels": camel(look(key, dark)._asdict())}


@unittest.skipUnless(GUIDE.exists(), "the guide isn't beside this copy of the app")
class GuideTests(unittest.TestCase):
    def test_guide_shows_the_colours_this_app_uses(self):
        rows = "[\n" + ",\n".join(json.dumps(c) for c in cases()) + "\n]"
        html = GUIDE.read_text(encoding="utf-8")
        found = re.search(r'(<script id="levels-tests" type="application/json">\n)(.*?)(\n</script>)', html, re.S)
        if os.environ.get("UPDATE_GUIDE"):
            html = html[:found.start(2)] + rows + html[found.end(2):]
            GUIDE.write_text(html, encoding="utf-8")
        code = re.search(r'<script id="levels-code">\n(.*?)</script>', html, re.S)[1]
        for name, text in (("levels.mjs", f"{code}\nexport {{ {EXPORTS} }};\n"), ("levels-tests.json", rows + "\n")):
            if os.environ.get("UPDATE_GUIDE"):
                (SKILL / name).write_text(text, encoding="utf-8")
            self.assertEqual((SKILL / name).read_text(encoding="utf-8"), text, "run again with UPDATE_GUIDE=1")
        shown = re.search(r'type="application/json">\n(.*?)\n</script>', html, re.S)[1]
        self.assertEqual(json.loads(shown), json.loads(rows), "run again with UPDATE_GUIDE=1, and match its code")


if __name__ == "__main__":
    unittest.main()
