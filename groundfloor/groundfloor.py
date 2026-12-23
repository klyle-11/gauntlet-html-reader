#!/usr/bin/env python3
"""groundfloor: a learning companion for any Gauntlet volume.

Point it at a Gauntlet volume (its markdown file) once. After that, type
`python groundfloor.py` and it hands you the next small thing to do, one
activity at a time: read, recall, research, execute, explain, verify.

    python groundfloor.py The_Gauntlet_XI_Three_Weeks_to_Temple.md
    python groundfloor.py                     # carry on where you left off
    python groundfloor.py --minutes 5         # a low-energy day
    python groundfloor.py --one               # exactly one activity
    python groundfloor.py --quick             # one short question or lookup
    python groundfloor.py --review            # only look back at earlier work
    python groundfloor.py --status            # where you are
    python groundfloor.py --modules           # every module and its progress
    python groundfloor.py --module M107       # work on this module next
    python groundfloor.py --notebook          # your answers and evidence
    python groundfloor.py --desktop           # the floating desktop app
    python groundfloor.py --tui               # the full-screen app (pip install -r requirements-tui.txt)
    python groundfloor.py --dark              # use dark mode

The plain mode needs nothing but Python 3.8+. Progress is saved after every
answer in ~/.groundfloor/state.json (GROUNDFLOOR_HOME moves it). Nothing you
type is ever run as a command, and nothing is sent anywhere.
"""

from __future__ import annotations

import argparse
import copy
import hashlib
import datetime as dt
import json
import os
import re
import shutil
import sys
import textwrap
import time
from dataclasses import dataclass, field, replace
from pathlib import Path

import notes

VERSION = "0.4.1"

# --------------------------------------------------------------------------
# Activities
# --------------------------------------------------------------------------

ENGINEERING = ("implementation", "modification", "debugging", "prediction",
               "test_writing", "reconstruction", "integration", "code_reading")
PRACTICAL = ENGINEERING + ("execute", "verify")
OBSERVABLE = tuple(kind for kind in PRACTICAL if kind not in ("prediction", "code_reading"))
KINDS = ("read", "recall", "research", "execute", "explain", "verify") + ENGINEERING
KIND_MIN = {"recall": 2, "research": 3, "execute": 7, "explain": 3, "verify": 3}
KIND_VERB = {
    "read": "Read",
    "recall": "Recall",
    "research": "Research",
    "execute": "Execute",
    "explain": "Explain",
    "verify": "Verify",
}
KIND_MIN.update({kind: 7 for kind in ENGINEERING})
KIND_VERB.update({kind: kind.replace("_", " ").title() for kind in ENGINEERING})
PRACTICE_RATINGS = {
    1: ("Still in progress", "keep this objective open"),
    2: ("Verified with help", "practice again tomorrow"),
    3: ("Verified independently", "schedule another practical challenge"),
}
RATINGS = {
    1: ("Still learning", "saved for an earlier review"),
    2: ("Understood with help", "a quick look back tomorrow"),
    3: ("Can explain it alone", "looked back at less and less often"),
}
READ_RATINGS = {
    1: ("Read it again later", "it comes back next session"),
    2: ("Mostly got it", ""),
    3: ("Got it", ""),
}
NO_KEY = (
    "There's no answer key here, on purpose. Compare with the module's text, "
    "then rate yourself honestly."
)


@dataclass
class Activity:
    id: str
    module: str
    module_title: str
    unit: str
    kind: str
    title: str
    prompt: str
    hints: list = field(default_factory=list)
    reference: str = ""
    minutes: int = 2
    multiline: bool = False
    after: str = ""          # only once this activity is done...
    delay_days: int = 0      # ...and this many days have passed

    criteria: list = field(default_factory=list)
    steps: list = field(default_factory=list)
    skills: list = field(default_factory=list)
    lookups: list = field(default_factory=list)
    ground_floor: str = ""
    encounters: list = field(default_factory=list)

    def review_prompt(self) -> str:
        if self.kind in PRACTICAL:
            return (f"Reconstruct the work in ‘{self.title}’ from memory in your lab. "
                    "Then change one requirement or investigate a related failure. "
                    "Predict the result, run your checks, and record actual output.\n\n"
                    "Original specification:\n\n" + self.prompt)
        return self.prompt


@dataclass
class Module:
    id: str
    title: str
    activities: list = field(default_factory=list)
    text: str = field(default="", compare=False)      # its Markdown, to find the words a note is about
    address: str = field(default="", compare=False)   # the page's own address, which the hub knows it by
    page: str = field(default="", compare=False)      # the page's file name, there and in the hub
    stack: str = field(default="", compare=False)     # what it is built with: "Java Spring Boot → React"


@dataclass
class Volume:
    title: str
    path: str
    modules: list = field(default_factory=list)
    manifest: str = field(default="", compare=False)
    state: tuple = field(default=(), compare=False)   # what the files looked like when read

    def activities(self):
        for m in self.modules:
            yield from m.activities

    def by_id(self):
        return {a.id: a for a in self.activities()}


# --------------------------------------------------------------------------
# Reading a Gauntlet volume
# --------------------------------------------------------------------------

HEAD = re.compile(r"^(#{1,6})\s+(.*?)\s*#*\s*$")
MODULE_HEAD = re.compile(r"^([A-Z]{1,3}-?\d+[a-z]?)\s+[—–-]\s+(.+)$")
BOLD_LABEL = re.compile(r"^\*\*([^*]{2,40}?):\*\*\s*(.*)$")
BULLET = re.compile(r"^[-*]\s+(.*)$")
NUMBERED = re.compile(r"^\d+[.)]\s+(.*)$")


def clean_markdown(text: str) -> str:
    """Remove the HTML a volume carries for its web build."""
    text = re.sub(r"<a id=\"[^\"]*\"></a>\s*", "", text)
    text = re.sub(r"<details>\s*<summary>(.*?)</summary>", r"**\1**", text)
    text = re.sub(r"</?details>", "", text)
    return text


def headings(lines):
    """(index, level, text) for each heading outside code fences."""
    out, fence = [], False
    for i, line in enumerate(lines):
        if line.lstrip().startswith("```"):
            fence = not fence
            continue
        if fence:
            continue
        m = HEAD.match(line)
        if m:
            out.append((i, len(m.group(1)), m.group(2).strip()))
    return out


def slug(s: str, n: int = 28) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")
    return s[:n].strip("-") or "x"


def blocks_of(text: str):
    """Paragraphs, lists, tables and code blocks, each kept whole."""
    out, cur, fence = [], [], False
    for line in text.split("\n"):
        if line.lstrip().startswith("```"):
            fence = not fence
            cur.append(line)
            continue
        if not fence and not line.strip():
            if cur:
                out.append("\n".join(cur))
                cur = []
            continue
        cur.append(line)
    if cur:
        out.append("\n".join(cur))
    return out


def chunks(text: str, words: int = 320):
    """Split a long passage into readable pieces at block boundaries."""
    out, cur, n = [], [], 0
    for b in blocks_of(text):
        w = len(b.split())
        if cur and n + w > words:
            out.append("\n\n".join(cur))
            cur, n = [], 0
        cur.append(b)
        n += w
    if cur:
        out.append("\n\n".join(cur))
    return out


def items_of(text: str, numbered_only: bool = False):
    """Top-level list items (bulleted or numbered), continuation lines kept."""
    out, cur, fence = [], None, False
    for line in text.split("\n"):
        if line.lstrip().startswith("```"):
            fence = not fence
        if not fence and not line.startswith((" ", "\t")):
            m = NUMBERED.match(line) or (None if numbered_only else BULLET.match(line))
            if m:
                if cur is not None:
                    out.append(cur.strip())
                cur = m.group(1)
                continue
            if line.strip() and cur is not None and not line.startswith((">", "|")):
                out.append(cur.strip())
                cur = None
                continue
        if cur is not None:
            cur += "\n" + line
    if cur is not None:
        out.append(cur.strip())
    return [i for i in out if i]


def labelled(text: str):
    """Split '**Build:** …', '**Contract:** …' blocks. Returns (intro, {label: text})."""
    intro, parts, cur = [], {}, None
    fence = False
    for line in text.split("\n"):
        if line.lstrip().startswith("```"):
            fence = not fence
        m = None if fence else BOLD_LABEL.match(line)
        if m:
            cur = m.group(1).strip().lower()
            parts[cur] = m.group(2)
            continue
        if cur is None:
            intro.append(line)
        else:
            parts[cur] += "\n" + line
    return "\n".join(intro).strip(), {k: v.strip() for k, v in parts.items()}


def lookup_items(body: str):
    """Keep authored lookup boundaries without dividing prose into guessed topics."""
    groups, current = [], None
    fence = False
    for line in body.splitlines():
        if line.lstrip().startswith("```"):
            fence = not fence
        match = None if fence else BOLD_LABEL.match(line)
        if match:
            label = match.group(1).strip().lower()
            current = None
            if label == "look up" or label.startswith("look up,"):
                current = [match.group(2)]
                groups.append(current)
        elif current is not None:
            current.append(line)

    lookups = []
    for group in groups:
        text = "\n".join(group).strip()
        if not text:
            continue
        items = items_of(text)
        # Split only when the list contains the whole block. Keep surrounding
        # instructions together with their context if they are outside the list.
        unmarked = []
        for line in text.splitlines():
            if line.strip():
                marker = NUMBERED.match(line) or BULLET.match(line)
                unmarked.append((marker.group(1) if marker else line).strip())
        item_lines = [line.strip() for item in items for line in item.splitlines() if line.strip()]
        lookups.extend(items if unmarked == item_lines else [text])
    return lookups


def split_nudges(text: str):
    """'first nudge: … Stronger: …' becomes two hints."""
    bits = re.split(r"(?i)\bstronger(?: nudge)?:\s*", text)
    out = []
    for b in bits:
        b = re.sub(r"(?i)^\s*first nudge:\s*", "", b).strip()
        if b:
            out.append(b[0].upper() + b[1:])
    return out


def head_and_rest(item: str):
    m = re.match(r"^\*\*(.+?)\*\*\s*(.*)$", item, re.S)
    if m:
        return m.group(1).strip().rstrip(":"), m.group(2).strip()
    first, _, rest = item.partition("\n")
    return first.strip(), rest.strip()


def read_minutes(text: str) -> int:
    return max(1, round(len(text.split()) / 180))


def contract_criteria(text):
    """Keep contract wording intact; never infer success from understanding."""
    return items_of(text) or [b for b in blocks_of(text) if b.strip()]


def load_manifest(vol, path):
    """Optional metadata overlay; existing activity IDs stay stable."""
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(data, dict) or data.get("version") != 1 or not isinstance(data.get("activities"), dict):
        raise ValueError("manifest needs version: 1 and an activities object")
    by_id = vol.by_id()

    def strings(value, name):
        if not isinstance(value, list) or any(not isinstance(x, str) or not x.strip() for x in value):
            raise ValueError(name + " must be a list of nonempty strings")
        return value

    def steps(value, depth=0):
        if depth > 8 or not isinstance(value, list):
            raise ValueError("steps must be a list, at most eight levels deep")
        for step in value:
            if not isinstance(step, dict) or not isinstance(step.get("title"), str) or not step["title"].strip():
                raise ValueError("each step needs a nonempty title")
            if not isinstance(step.get("prompt", ""), str):
                raise ValueError("step prompt must be text")
            strings(step.get("criteria", []), "step criteria")
            steps(step.get("steps", []), depth + 1)
        return value

    def normalize_encounters(value, aid):
        if not isinstance(value, list):
            raise ValueError("encounters must be a list for " + aid)
        fields = {"id", "kind", "prompt", "title", "hints", "reference", "multiline", "criteria"}
        seen, normalized = set(), []
        for entry in value:
            if not isinstance(entry, dict):
                raise ValueError("each encounter must be an object for " + aid)
            eid = entry.get("id")
            if not isinstance(eid, str) or not re.fullmatch(r"[a-z0-9]+(?:[-_][a-z0-9]+)*", eid):
                raise ValueError("each encounter needs a lowercase slug ID for " + aid)
            location = f"{aid}/{eid}"
            if eid in seen:
                raise ValueError("duplicate encounter ID: " + location)
            seen.add(eid)
            unknown = entry.keys() - fields
            if unknown:
                raise ValueError(f"unknown encounter fields for {location}: {', '.join(sorted(unknown))}")
            kind = entry.get("kind")
            if kind not in KINDS:
                raise ValueError("unknown encounter kind for " + location)
            prompt = entry.get("prompt")
            title = entry.get("title", KIND_VERB[kind])
            for name, text in (("prompt", prompt), ("title", title)):
                if not isinstance(text, str) or not text.strip():
                    raise ValueError(f"encounter {name} must be nonempty text for {location}")
            reference = entry.get("reference", "")
            if not isinstance(reference, str):
                raise ValueError("encounter reference must be text for " + location)
            multiline = entry.get("multiline", kind in PRACTICAL)
            if not isinstance(multiline, bool):
                raise ValueError("encounter multiline must be true or false for " + location)
            hints = strings(entry.get("hints", []), "encounter hints for " + location)
            criteria = strings(entry.get("criteria", []), "encounter criteria for " + location)
            if len(criteria) > 1:
                raise ValueError("an encounter can have at most one criterion for " + location)
            normalized.append(dict(id=eid, kind=kind, prompt=prompt, title=title, hints=hints,
                                   reference=reference, multiline=multiline, criteria=criteria))
        return normalized

    for aid, meta in data["activities"].items():
        if aid not in by_id:
            raise ValueError("unknown activity ID: " + aid + "; use --activities to find IDs")
        if not isinstance(meta, dict):
            raise ValueError("activity metadata must be an object")
        a = by_id[aid]
        if meta.get("kind", a.kind) not in KINDS:
            raise ValueError("unknown activity kind for " + aid)
        for name in ("title", "prompt", "reference", "kind"):
            if name in meta:
                if not isinstance(meta[name], str):
                    raise ValueError(name + " must be text")
                setattr(a, name, meta[name])
        for name in ("criteria", "hints", "skills"):
            if name in meta:
                setattr(a, name, strings(meta[name], name))
        if "prompt" in meta or a.kind != "research":
            a.lookups = []
        if "steps" in meta:
            a.steps = steps(meta["steps"])
        if "encounters" in meta:
            a.encounters = normalize_encounters(meta["encounters"], aid)
        if a.kind in PRACTICAL:
            a.multiline = True
    return vol


BLOCKERS = {
    "1": ("Not knowing where to start", "Name the smallest observable result. Use d to split this objective, then work only on the first part."),
    "2": ("Unfamiliar syntax", "Find one relevant syntax example in the language or API documentation. Try a tiny example in your lab, then return to this objective."),
    "3": ("Compilation or runtime error", "Capture the exact error. Find its first relevant line, reduce the failing input, and test one hypothesis at a time."),
    "4": ("Conceptual confusion", "Predict one input/output example. Consult the reference for that concept, then compare your prediction with a small experiment."),
    "5": ("Difficulty concentrating", "Choose one action that takes under five minutes. Write it as your next action. You can save now and return whenever you want."),
}

PRACTICE_COMMANDS = (
    "- `x` saves the current objective after you check its result.\n"
    "- `next TEXT` saves where to resume.\n"
    "- `n TEXT` saves a note. `e RESULTS` saves lab output.\n"
    "- `v` shows acceptance criteria. `c NUMBER` marks one checked.\n"
    "- `d` shows or creates smaller objectives. `d STEP` splits one.\n"
    "- `b` shows help for a blocker. `p` shows the original assignment.\n"
    "- `t` shows elapsed time. `s` saves and exits."
)


class Builder:
    """Turns one module's markdown into activities."""

    def __init__(self, mod_id: str, mod_title: str):
        self.m = Module(mod_id, mod_title)
        self.hint_ladder = []
        self.seen = {}

    def add(self, unit, kind, title, prompt, **kw):
        base = f"{self.m.id}.{slug(unit)}.{kind}"
        n = self.seen.get(base, 0) + 1
        self.seen[base] = n
        aid = f"{base}.{n}"
        minutes = kw.pop("minutes", None) or (read_minutes(prompt) if kind == "read" else KIND_MIN[kind])
        a = Activity(aid, self.m.id, self.m.title, unit, kind, title, prompt.strip(),
                     minutes=minutes, **kw)
        self.m.activities.append(a)
        return a

    # Ground Floor ---------------------------------------------------------

    def ground_step(self, unit: str, body: str):
        tl = unit.lower()
        intro, parts = labelled(body)
        if "check yourself" in tl:
            for q in items_of(body):
                self.add(unit, "recall", "Check yourself", q, reference=NO_KEY)
            return
        if "look these up" in tl or tl.endswith("look up"):
            items = items_of(body)
            for i in range(0, len(items), 2):
                pair = items[i:i + 2]
                self.add(unit, "research", "Look it up",
                         "Look these up and write two or three lines on each, in your own words:\n\n"
                         + "\n".join(f"- {p}" for p in pair),
                         reference=NO_KEY, multiline=True, minutes=4 * len(pair), lookups=pair)
            return
        if "hand-off" in tl or "handoff" in tl:
            self.add(unit, "read", unit, body)
            return
        if re.search(r"run it and (poke|observe|watch)|run and observe", tl):
            notices = []
            lines = body.split("\n")
            cut = len(lines)
            for i, line in enumerate(lines):
                if re.search(r"(?i)things to notice|notice and \*\*not\*\*", line):
                    cut = i
                    break
            run_part = "\n".join(lines[:cut]).strip()
            if cut < len(lines):
                notices = items_of("\n".join(lines[cut + 1:]), numbered_only=True)
            self.add(unit, "execute", "Run it and poke it",
                     run_part + "\n\nRun these on your box. Paste what you saw, especially anything that surprised you.",
                     multiline=True)
            for n in notices:
                head, rest = head_and_rest(n)
                self.add(unit, "explain", "What's going on here?",
                         f"{head}\n\nWhy does this happen? Explain it in your own words before you reveal anything. "
                         "Don't fix it yet.", reference=rest or NO_KEY)
            return
        doing = parts.get("build") or parts.get("do")
        if not doing and parts.get("done when") and intro:
            doing, intro = intro, ""
        if doing:
            if parts.get("look up"):
                self.add(unit, "research", "Before you build",
                         "Look these up first. One line each, in your own words:\n\n" + parts["look up"],
                         reference=NO_KEY, multiline=True, lookups=lookup_items(body))
            prompt = "**Build:** " + doing if parts.get("build") else "**Do:** " + doing if parts.get("do") else doing
            if intro:
                prompt = intro + "\n\n" + prompt
            if parts.get("contract"):
                prompt += "\n\n**The contract it must meet**\n\n" + parts["contract"]
            hints = []
            if parts.get("look up"):
                hints.append("Look up: " + parts["look up"])
            hints += split_nudges(parts.get("if stuck", ""))
            done = parts.get("done when", "")
            self.add(unit, "execute", unit, prompt + "\n\nWrite down what you did as you go: commands, choices, surprises.",
                     hints=hints, multiline=True,
                     reference=("**Done when:**\n\n" + done) if done else NO_KEY,
                     criteria=contract_criteria(parts.get("contract", "") + "\n\n" + done))
            if done:
                self.add(unit, "verify", "Show that it works",
                         "Run your checks and paste the output as evidence. What would convince someone else it works?",
                         hints=["The step's **Done when** says what the output should look like. "
                                "Reveal the reference to see it."],
                         reference=done, multiline=True, criteria=contract_criteria(done))
            if parts.get("why this step"):
                self.add(unit, "explain", "Why this step?",
                         f"Why does “{unit}” exist? What would go wrong without it? Answer before you peek.",
                         reference=parts["why this step"])
            return
        if parts.get("look up") and not doing:
            self.add(unit, "research", unit, "Look these up. One line each, in your own words:\n\n" + parts["look up"],
                     reference=NO_KEY, multiline=True, lookups=lookup_items(body))
            return
        for i, piece in enumerate(chunks(body)):
            self.add(unit, "read", unit if i == 0 else f"{unit} (continued)", piece)

    def ground_floor(self, title: str, body: str, sub: list):
        first_activity = len(self.m.activities)
        if not sub:
            self.ground_step(title, body)
        else:
            first = sub[0][0]
            intro = "\n".join(body.split("\n")[:first]).strip()
            if intro:
                self.add(title, "read", title, intro)
            for _, t, b in sub:
                self.ground_step(t, b)
        activities = self.m.activities[first_activity:]
        if activities:
            for activity in activities:
                activity.ground_floor = activities[0].id

    # Everything else in a module -----------------------------------------

    def section(self, title: str, body: str):
        tl = title.lower()
        if not body.strip():
            return
        if any(w in tl for w in ("out of scope", "fences", "table of contents", "reach-back", "ties")):
            return
        if "hint ladder" in tl or tl.startswith("hints"):
            self.hint_ladder.append(body)
            return
        if "trap" in tl:
            r = self.add(title, "read", f"{title}", body)
            self.add(title, "recall", "Remember the trap",
                     f"Without looking: what's the trap in {self.m.id}, and how do you stay out of it?",
                     reference=body, after=r.id, delay_days=1)
            return
        if "research" in tl:
            items = items_of(body) or [body]
            for it in items:
                head, rest = head_and_rest(it)
                self.add(title, "research", head[:70], it +
                         "\n\nWrite what you found, in your own words, and where you found it.",
                         reference=NO_KEY, multiline=True,
                         minutes=int(m.group(1)) if (m := re.search(r"(\d+)\s*min", it)) else 15)
            return
        if "decision" in tl:
            items = items_of(body, numbered_only=True) or [body]
            for it in items:
                head, _ = head_and_rest(it)
                self.add(title, "explain", "Make the call",
                         it + "\n\nWrite your choice and the reason for it. There's no right answer here, "
                              "only one you can defend.", reference=NO_KEY, multiline=True, minutes=5)
            return
        if "measure" in tl:
            self.add(title, "execute", title, body + "\n\nRecord the numbers here.", multiline=True)
            return
        if "slow walk" in tl or tl in ("build", "the build"):
            steps = items_of(body, numbered_only=True) or [body]
            hints = [h.strip() for h in self.hint_ladder]
            for i, st in enumerate(steps, 1):
                head, _ = head_and_rest(st)
                self.add(title, "execute", f"Step {i} of {len(steps)}", st +
                         "\n\nNote what you did and what the check showed.",
                         hints=hints, multiline=True, reference=NO_KEY,
                         criteria=contract_criteria(labelled("\n".join(line.lstrip() for line in st.splitlines()))[1].get("check", "")))
            return
        if "prove" in tl:
            items = items_of(body) or [body]
            for it in items:
                head, rest = head_and_rest(it)
                self.add(title, "explain", head[:60] or "Prove it",
                         it + "\n\nSay it out loud, then write the version you'd say.",
                         reference=NO_KEY, multiline=True, minutes=4)
            return
        if tl.startswith("review") or "check yourself" in tl:
            for q in items_of(body) or [body]:
                self.add(title, "recall", "Check yourself", q, reference=NO_KEY)
            return
        for i, piece in enumerate(chunks(body)):
            self.add(title, "read", title if i == 0 else f"{title} (continued)", piece)


SIZE = re.compile(r"\(?(?:(?:XS|S|M|L|XL|XXL)(?:[–-](?:S|M|L|XL))?|(?i:small|medium|large|extra large|"
                  r"medium to large|small to medium))\)?$")


def stack_line(heading, body):
    """A module's stack, from its heading or the bold line under it, without its size. As src/parser/split.ts does."""
    parts = heading.split(" · ")[1:]
    if not any(not SIZE.match(p.strip()) for p in parts):
        first = next((line.strip() for line in body if line.strip()), "")
        meta = re.fullmatch(r"\*\*([^*]+·[^*]+)\*\*", first)
        parts = [p for p in meta.group(1).split("·") if not re.search(r"blocks?$", p.strip())] if meta else []
    return " · ".join(re.sub(r"(?<!\w)([_*]+)(\S.*?)\1(?!\w)", r"\2", p.strip())
                      for p in parts if not SIZE.match(p.strip()))


def page_stack(html):
    m = re.search(r'<p class="stack">(.*?)</p>', html, re.S)
    return html_unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", m.group(1)))).strip() if m else ""


def parse_volume(path, text=None, title=None) -> Volume:
    if text is None:
        text = Path(path).read_text(encoding="utf-8", errors="replace")
    text = clean_markdown(text)
    lines = text.split("\n")
    hs = headings(lines)
    title = title or next((t for _, lv, t in hs if lv == 1), Path(str(path)).stem.replace("_", " "))
    vol = Volume(title, str(path))

    mods = [(i, lv, t) for (i, lv, t) in hs if MODULE_HEAD.match(t)]
    if mods:
        levels = {}
        for _, lv, _ in mods:
            levels[lv] = levels.get(lv, 0) + 1
        level = max(levels, key=lambda k: (levels[k], -k))
        mods = [h for h in mods if h[1] == level]
    else:  # a book: chapters, or whatever headings are most common at the top
        chap = [h for h in hs if re.match(r"(?i)chapter\b", h[2])]
        if chap:
            level = chap[0][1]
            mods = [h for h in hs if h[1] == level and re.match(r"(?i)chapter\b", h[2])]
        else:
            counts = {}
            for _, lv, _ in hs:
                counts[lv] = counts.get(lv, 0) + 1
            level = min((lv for lv, c in counts.items() if c >= 2), default=1)
            mods = [h for h in hs if h[1] == level]

    seen_ids = set()
    for n, (i, lv, t) in enumerate(mods):
        end = mods[n + 1][0] if n + 1 < len(mods) else len(lines)
        for (j, lv2, _) in hs:
            if i < j < end and lv2 < lv:
                end = j
                break
        mm = MODULE_HEAD.match(t)
        if mm:
            mid, mtitle = mm.group(1), mm.group(2)
        else:
            mid = f"C{n + 1}"
            mtitle = re.sub(r"(?i)^chapter\s+\S+\s*[—–:-]?\s*", "", t) or t
        mtitle = mtitle.split(" · ")[0].strip()
        if mid in seen_ids:
            mid = f"{mid}-{n + 1}"
        seen_ids.add(mid)
        b = Builder(mid, mtitle)
        body_lines = lines[i + 1:end]
        b.m.stack = stack_line(t, body_lines) if mm else ""
        sub = [(j - i - 1, l2, t2) for (j, l2, t2) in hs if i < j < end]
        secs = [s for s in sub if s[1] == lv + 1]
        pre = "\n".join(body_lines[:secs[0][0]] if secs else body_lines).strip()
        pre = re.sub(r"(?m)^---\s*$", "", pre).strip()
        if pre:
            for k, piece in enumerate(chunks(pre)):
                b.add("Story", "read", "What this module is for" if k == 0 else "What this module is for (continued)", piece)
        # gather hint ladders first, so the slow walk can offer them
        for k, (s0, _, st) in enumerate(secs):
            if "hint ladder" in st.lower() or st.lower().startswith("hints"):
                s1 = secs[k + 1][0] if k + 1 < len(secs) else len(body_lines)
                b.hint_ladder.append("\n".join(body_lines[s0 + 1:s1]).strip())
        for k, (s0, _, st) in enumerate(secs):
            s1 = secs[k + 1][0] if k + 1 < len(secs) else len(body_lines)
            sbody = "\n".join(body_lines[s0 + 1:s1])
            sbody = re.sub(r"(?m)^---\s*$", "", sbody).strip()
            stl = st.lower()
            if "hint ladder" in stl or stl.startswith("hints"):
                continue
            if stl.startswith("ground floor"):
                steps = [(x - s0 - 1, l3, t3) for (x, l3, t3) in sub if s0 < x < s1 and l3 == lv + 2]
                slines = sbody.split("\n")
                raw = "\n".join(body_lines[s0 + 1:s1]).split("\n")
                parts = []
                for q, (x, _, t3) in enumerate(steps):
                    y = steps[q + 1][0] if q + 1 < len(steps) else len(raw)
                    parts.append((x, t3, "\n".join(raw[x + 1:y]).strip()))
                b.ground_floor(re.sub(r"^Ground Floor\s*[—–-]\s*", "Ground Floor: ", st),
                               "\n".join(raw).strip() if not steps else "\n".join(raw),
                               parts)
                continue
            b.section(st, sbody)
        if b.m.activities:
            b.m.text = "\n".join(body_lines)
            vol.modules.append(b.m)
    return vol


# --------------------------------------------------------------------------
# Reading the built Gauntlet site (index.html, vol-XI.html, XI-M107.html, or its .zip)
# --------------------------------------------------------------------------

from html.parser import HTMLParser  # noqa: E402
import zipfile  # noqa: E402


class SiteFiles:
    """The site's pages, from a folder or straight out of gauntlet-site.zip."""

    def __init__(self, root: Path):
        self.root = root
        self.zip = None
        self.prefix = ""
        if root.suffix.lower() == ".zip":
            self.zip = zipfile.ZipFile(root)
            names = self.zip.namelist()
            vols = [n for n in names if re.search(r"(^|/)vol-[^/]+\.html$", n)]
            if vols:
                self.prefix = vols[0].rsplit("/", 1)[0] + "/" if "/" in vols[0] else ""

    def names(self):
        if self.zip:
            return [n[len(self.prefix):] for n in self.zip.namelist()
                    if n.startswith(self.prefix) and "/" not in n[len(self.prefix):]]
        return [p.name for p in self.root.iterdir() if p.is_file()]

    def has(self, name):
        return name in set(self.names())

    def read(self, name) -> str:
        if self.zip:
            return self.zip.read(self.prefix + name).decode("utf-8", "replace")
        return (self.root / name).read_text(encoding="utf-8", errors="replace")


class ToMarkdown(HTMLParser):
    """Just enough HTML to markdown for a Gauntlet page's <main>."""

    SKIP_TAGS = {"nav", "button", "script", "style", "form", "textarea", "select", "svg", "input"}
    SKIP_CLASSES = {"workspace", "pager", "crumbs", "chips", "chip", "vol-progress", "card-progress", "export-html"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out = []          # finished blocks
        self.buf = []          # current inline text
        self.skip = 0
        self.stack = []        # open tags (for skipping and lists)
        self.lists = []        # ["ul"|"ol", counter]
        self.pre = False
        self.quote = 0
        self.row = None
        self.rows = []
        self.title = ""
        self.stackline = ""
        self.in_main = False
        self.grab = None

    def flush(self, prefix=""):
        text = "".join(self.buf)
        self.buf = []
        if self.pre:
            return
        text = re.sub(r"[ \t\r\n]+", " ", text).strip()
        if not text:
            return
        if self.quote:
            text = "> " + text
        self.out.append(prefix + text)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        cls = set((a.get("class") or "").split())
        if tag == "main":
            self.in_main = True
            self.title = a.get("data-title") or self.title
        if not self.in_main:
            return
        if self.skip or tag in self.SKIP_TAGS or cls & self.SKIP_CLASSES:
            if tag not in ("br", "img", "input", "hr", "meta", "link"):
                self.skip += 1
                self.stack.append(("skip", tag))
            return
        if tag in ("br", "img", "hr", "meta", "link", "input"):
            if tag == "br":
                self.buf.append("\n" if self.pre else "  \n")
            return
        self.stack.append(("tag", tag))
        if tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
            self.flush()
            self.grab = tag
        elif tag == "p" and "stack" in cls:
            self.flush()
            self.grab = "stack"
        elif tag in ("p", "div", "section", "header", "summary", "details", "figure"):
            self.flush()
            if tag == "summary":
                self.buf.append("**")
        elif tag == "pre":
            self.flush()
            self.pre = True
            self.buf = []
        elif tag == "code" and not self.pre:
            self.buf.append("`")
        elif tag in ("strong", "b"):
            self.buf.append("**")
        elif tag in ("em", "i"):
            self.buf.append("*")
        elif tag in ("ul", "ol"):
            self.flush()
            self.lists.append([tag, 0])
        elif tag == "li":
            self.flush()
        elif tag == "blockquote":
            self.flush()
            self.quote += 1
        elif tag == "tr":
            self.row = []
        elif tag in ("td", "th"):
            self.buf = []

    def handle_endtag(self, tag):
        if not self.in_main:
            return
        if self.stack and self.stack[-1][0] == "skip":
            if self.stack[-1][1] == tag:
                self.stack.pop()
                self.skip -= 1
            return
        if self.skip:
            return
        while self.stack and self.stack[-1][1] != tag:
            self.stack.pop()
        if self.stack:
            self.stack.pop()
        if tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
            text = re.sub(r"\s+", " ", "".join(self.buf)).strip()
            self.buf = []
            self.grab = None
            if tag == "h1":
                if not self.title:
                    self.title = text
                return
            level = {"h2": 2}.get(tag, 3)
            self.out.append("")
            self.out.append("#" * level + " " + text)
            self.out.append("")
        elif self.grab == "stack" and tag == "p":
            self.stackline = re.sub(r"\s+", " ", "".join(self.buf)).strip()
            self.buf = []
            self.grab = None
        elif tag == "pre":
            code = "".join(self.buf).rstrip("\n")
            self.buf = []
            self.pre = False
            self.out += ["", "```", code, "```", ""]
        elif tag == "code" and not self.pre:
            self.buf.append("`")
        elif tag in ("strong", "b"):
            self.buf.append("**")
        elif tag in ("em", "i"):
            self.buf.append("*")
        elif tag == "summary":
            self.buf.append("**")
            self.flush()
        elif tag == "li":
            depth = len(self.lists) - 1
            kind = self.lists[-1] if self.lists else ["ul", 0]
            kind[1] += 1
            mark = f"{kind[1]}. " if kind[0] == "ol" else "- "
            text = "".join(self.buf)
            self.buf = []
            text = re.sub(r"[ \t\r]+", " ", text).strip()
            if text:
                lines = text.split("\n")
                self.out.append("  " * depth + mark + lines[0].strip())
                for more in lines[1:]:
                    if more.strip():
                        self.out.append("  " * depth + "   " + more.strip())
        elif tag in ("ul", "ol"):
            self.flush()
            if self.lists:
                self.lists.pop()
            if not self.lists:
                self.out.append("")
        elif tag == "blockquote":
            self.flush()
            self.quote = max(0, self.quote - 1)
            self.out.append("")
        elif tag in ("td", "th"):
            cell = re.sub(r"\s+", " ", "".join(self.buf)).strip().replace("|", "\\|")
            self.buf = []
            if self.row is not None:
                self.row.append(cell)
        elif tag == "tr":
            if self.row is not None:
                self.rows.append(self.row)
            self.row = None
        elif tag == "table":
            if self.rows:
                self.out.append("")
                self.out.append("| " + " | ".join(self.rows[0]) + " |")
                self.out.append("|" + "---|" * len(self.rows[0]))
                for r in self.rows[1:]:
                    self.out.append("| " + " | ".join(r) + " |")
                self.out.append("")
            self.rows = []
        elif tag in ("p", "div", "section", "header", "details", "figure"):
            self.flush()
            if tag in ("p", "section", "details"):
                self.out.append("")
        elif tag == "main":
            self.flush()
            self.in_main = False

    def handle_data(self, data):
        if not self.in_main or self.skip:
            return
        self.buf.append(data)

    def markdown(self):
        text = "\n".join(self.out)
        return re.sub(r"\n{3,}", "\n\n", text).strip()


def page_markdown(html: str):
    """(title, the page as markdown) for one page of the site."""
    p = ToMarkdown()
    p.feed(html)
    p.close()
    return p.title, p.markdown()


def site_volumes(files: SiteFiles):
    """[(vol-X.html, title)] in the order the site lists them."""
    out = []
    names = set(files.names())
    order = []
    if "index.html" in names:
        order = re.findall(r'href="(vol-[^"]+\.html)"', files.read("index.html"))
    for n in sorted(names):
        if n.startswith("vol-") and n.endswith(".html") and n not in order:
            order.append(n)
    seen = set()
    for n in order:
        if n in seen or n not in names:
            continue
        seen.add(n)
        m = re.search(r"<h1[^>]*>(.*?)</h1>", files.read(n), re.S)
        title = re.sub(r"<[^>]+>|\s+", " ", m.group(1)).strip() if m else n
        out.append((n, html_unescape(title)))
    return out


def html_unescape(s):
    import html
    return html.unescape(s)


def parse_site_volume(files: SiteFiles, vol_page: str, where: str) -> Volume:
    html = files.read(vol_page)
    m = re.search(r"<h1[^>]*>(.*?)</h1>", html, re.S)
    title = html_unescape(re.sub(r"<[^>]+>|\s+", " ", m.group(1)).strip()) if m else vol_page
    names = set(files.names())
    pages = []
    for href in re.findall(r'<li class="card"[^>]*>\s*<a href="([^"]+\.html)"', html):
        if href in names and href not in pages:
            pages.append(href)
    if not pages:  # a book: its reading pages are its chapters
        ul = re.search(r'<ul class="reading-list">(.*?)</ul>', html, re.S)
        for href in re.findall(r'href="([^"]+\.html)"', ul.group(1) if ul else ""):
            if href in names and href not in pages and href != "three-week-tracker.html":
                pages.append(href)
    parts, addresses, stacks, names = [], {}, {}, {}
    for n, page in enumerate(pages, 1):
        source = files.read(page)
        ptitle, md = page_markdown(source)
        mm = re.match(r"^([A-Z]{1,3}-?\d+[a-z]?)\s+[—–-]\s+", ptitle or "")
        if not mm:
            ptitle = f"C{n} — {ptitle or page}"
        name = mm.group(1) if mm else f"C{n}"
        addresses[name], stacks[name], names[name] = notes.saved_from(source), page_stack(source), page
        parts.append(f"# {ptitle}\n\n{md}\n")
    vol = parse_volume(where, "\n\n".join(parts), title)
    for m in vol.modules:
        m.address, m.stack, m.page = addresses.get(m.id, ""), stacks.get(m.id, ""), names.get(m.id, "")
    return vol


# --------------------------------------------------------------------------
# Progress, kept after every answer
# --------------------------------------------------------------------------

def home() -> Path:
    return Path(os.environ.get("GROUNDFLOOR_HOME") or Path.home() / ".groundfloor")


def today() -> dt.date:
    return dt.date.today()


def now_iso() -> str:
    return dt.datetime.now().isoformat(timespec="seconds")


class Store:
    def __init__(self):
        self.path = home() / "state.json"
        self.saves = 0   # how often it was saved, so that others can tell when to look again
        try:
            self.data = json.loads(self.path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            self.data = {}
        except (json.JSONDecodeError, OSError):
            bad = self.path.with_suffix(".unreadable.json")
            try:
                self.path.replace(bad)
                print(f"(Your progress file couldn't be read. It was kept as {bad}; starting fresh.)")
            except OSError:
                pass
            self.data = {}
        self.data.setdefault("volumes", {})

    def save(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.data, indent=1, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, self.path)
        self.saves += 1

    def volume(self, vol: Volume) -> dict:
        v = self.data["volumes"].setdefault(vol.title, {})
        v["path"] = vol.path
        for k, d in (("items", {}), ("sessions", []), ("notebook", []), ("drafts", {}), ("practice", {}), ("projects", {})):
            v.setdefault(k, d)
        v.setdefault("module", None)
        return v


class Engine:
    def __init__(self, vol: Volume, store: Store):
        self.vol, self.store = vol, store
        self.st = store.volume(vol)
        self.acts = list(vol.activities())
        self.by_id = vol.by_id()
        self.session = None
        self.coding = self.st.get("coding", False)

    def refresh(self, vol: Volume):
        """Swap in a newer reading of the same volume. Progress stays with its activity IDs."""
        volumes = self.store.data["volumes"]
        if vol.title not in volumes:  # retitled: progress is kept by title, so carry it over
            volumes[vol.title] = copy.deepcopy(self.st)
        self.vol, self.st = vol, self.store.volume(vol)
        self.acts = list(vol.activities())
        self.by_id = vol.by_id()
        self.store.data["last"] = vol.path
        self.store.save()

    # where things stand ---------------------------------------------------

    def item(self, aid):
        return self.st["items"].get(aid, {})

    def status(self, aid):
        return self.item(aid).get("status", "new")

    def done(self, aid):
        return self.status(aid) == "done"

    def eligible(self, a: Activity) -> bool:
        if not a.after:
            return True
        it = self.item(a.after)
        if it.get("status") != "done":
            return False
        when = dt.date.fromisoformat(it.get("done_on", today().isoformat()))
        return today() >= when + dt.timedelta(days=a.delay_days)

    def progress(self, acts=None) -> float:
        acts = self.acts if acts is None else acts
        return (sum(1 for a in acts if self.done(a.id)) / len(acts)) if acts else 0.0

    def module(self, mid):
        return next((m for m in self.vol.modules if m.id == mid), None)

    def current_module(self) -> Module:
        start = self.st.get("module")
        mods = self.vol.modules
        idx = next((i for i, m in enumerate(mods) if m.id == start), 0)
        for m in mods[idx:] + mods[:idx]:
            if any(not self.done(a.id) for a in m.activities):
                return m
        return mods[idx]

    def ordered(self):
        mods = self.vol.modules
        cur = self.current_module()
        idx = mods.index(cur)
        for m in mods[idx:] + mods[:idx]:
            yield from m.activities

    def units(self, mod: Module):
        """[(unit, marker)] with ✓ done, → under way, blank for not yet."""
        out, order = {}, []
        for a in mod.activities:
            if a.unit not in out:
                out[a.unit] = []
                order.append(a.unit)
            out[a.unit].append(a)
        res = []
        for u in order:
            acts = out[u]
            if all(self.done(a.id) for a in acts):
                mark = "done"
            elif any(self.status(a.id) != "new" for a in acts):
                mark = "now"
            else:
                mark = "todo"
            res.append((u, mark))
        # the first unfinished unit is where you are
        if not any(m == "now" for _, m in res):
            for k, (u, m) in enumerate(res):
                if m == "todo":
                    res[k] = (u, "now")
                    break
        return res

    def due_reviews(self):
        t = today().isoformat()
        out = []
        for a in self.acts:
            it = self.item(a.id)
            if a.kind != "read" and it.get("status") == "done" and it.get("due", "9999") <= t:
                out.append((it.get("due"), a))
        out.sort(key=lambda x: x[0])
        return [a for _, a in out]

    # choosing what's next -------------------------------------------------

    def plan(self, minutes=15, one=False, review=False, excluded=()):
        """The session's activities, as (activity, is_review)."""
        chosen, seen, total = [], set(), 0

        def take(a, rev=False):
            nonlocal total
            if a.id in seen:
                return
            seen.add(a.id)
            chosen.append((a, rev))
            total += a.minutes

        if review:
            due = [a for a in self.due_reviews() if a.id not in excluded]
            if not due:  # nothing due: look back at the oldest finished work
                done = [a for a in self.acts if a.id not in excluded and self.done(a.id) and a.kind != "read"]
                done.sort(key=lambda a: self.item(a.id).get("done_at", ""))
                due = done[:3]
            active = self.st.get("handoff", {})
            if active.get("review") and active.get("id") in self.by_id and active["id"] not in excluded:
                take(self.by_id[active["id"]], True)
            for a in due[: (1 if one else 6)]:
                take(a, True)
            return chosen[:1] if one else chosen

        active = self.st.get("handoff", {})
        aid = active.get("id")
        if aid in self.by_id and aid not in excluded and (active.get("review") or not self.done(aid)):
            take(self.by_id[aid], active.get("review", False))
        for aid in list(self.st["drafts"]):
            if aid in self.by_id and aid not in excluded and not self.done(aid):
                take(self.by_id[aid])
                break
        ordered = list(self.ordered())
        pending = [a for a in ordered if a.id not in excluded and not self.done(a.id) and self.eligible(a)]
        if self.coding:
            current = self.current_module()
            practical = [a for a in pending if a.module == current.id and a.kind in PRACTICAL]
            pending = practical + [a for a in pending if a not in practical]
        # Reserve one forward objective; a due practical review can then fit beside it.
        if not chosen and pending:
            take(pending[0])
        if not one and not any(is_review for _, is_review in chosen):
            for a in self.due_reviews()[:1]:
                if a.id not in seen and a.id not in excluded and (minutes == 0 or total + a.minutes <= minutes):
                    take(a, True)
        for a in pending:
            if a.id in seen:
                continue
            if one and chosen:
                break
            if chosen and minutes > 0 and total + a.minutes > minutes:
                break
            take(a)
        if one:
            chosen = chosen[:1]
        return chosen

    @staticmethod
    def focus_route(review, quick):
        return "review" if review else "quick" if quick else "forward"

    def focus_task(self, review=False, quick=False, excluded=()):
        route = self.focus_route(review, quick)
        if review:
            due = self.due_reviews()
            due_ids = {a.id for a in due}
            later = [a for a in self.acts if self.done(a.id) and a.kind != "read" and a.id not in due_ids]
            available = due + sorted(later, key=lambda a: self.item(a.id).get("done_at", ""))
        else:
            source = self.current_module().activities if quick else self.ordered()
            available = [a for a in source if not self.done(a.id) and self.eligible(a)
                         and (not quick or a.kind == "recall" or a.lookups)]
        by_id = {a.id: a for a in available}
        active = self.st.get("active_focus", {}).get(route)
        if active in by_id and active not in excluded:
            return by_id[active], review

        handoff = self.st.get("handoff", {})
        legacy = handoff.get("id") if not quick and bool(handoff.get("review")) == review else None
        if route == "forward":
            floor = self.st.get("focus_floor")
            local = self.current_module().id
            in_floor = [a for a in available if floor and a.ground_floor == floor]
            in_module = [a for a in available if a.module == local]
            if in_floor:
                available = in_floor
            elif legacy not in by_id or self.st.get("module"):
                available = in_module or available
            if self.coding:
                available.sort(key=lambda a: a.kind not in PRACTICAL)

        available = [a for a in available if a.id not in excluded]
        if not available:
            return None, False
        deferred = self.st.get("deferred_focus", {}).get(route, [])
        ready = [a for a in available if a.id not in deferred]
        if not ready:
            by_id = {a.id: a for a in available}
            return next(by_id[aid] for aid in deferred if aid in by_id), review
        drafts = self.st["drafts"]
        in_progress = self.st.get("lookup_answers", {})
        chosen = next((a for a in ready if a.id == legacy), None)
        if chosen is None and not review:
            chosen = next((a for a in ready if a.id in drafts or a.id in in_progress), None)
        return chosen or ready[0], review

    def activate_focus(self, a, review=False, quick=False):
        route = self.focus_route(review, quick)
        self.st.setdefault("active_focus", {})[route] = a.id
        handoff = self.st.get("handoff", {})
        if review and handoff.get("review") and handoff.get("id") == a.id:
            drafts = self.st["drafts"]
            key = "review:" + a.id
            if key not in drafts and a.id in drafts:
                drafts[key] = drafts.pop(a.id)
        if route == "forward":
            if a.ground_floor:
                self.st["focus_floor"] = a.ground_floor
            else:
                self.st.pop("focus_floor", None)
        if a.kind in PRACTICAL:
            self.practice(a, review)
            if route == "forward":
                self.st["handoff"] = {"id": a.id, "review": False, "at": now_iso()}
        self.store.save()

    def clear_focus(self, a, review=False, quick=False):
        """Update pointers in memory so completion can save them with the response."""
        route = self.focus_route(review, quick)
        active = self.st.get("active_focus", {})
        if active.get(route) == a.id:
            active.pop(route)
        deferred = self.st.get("deferred_focus", {}).get(route, [])
        if a.id in deferred:
            deferred.remove(a.id)
        handoff = self.st.get("handoff", {})
        if not quick and handoff.get("id") == a.id and bool(handoff.get("review")) == review:
            self.st.pop("handoff")

    def defer_focus(self, a, review=False, quick=False):
        route = self.focus_route(review, quick)
        self.clear_focus(a, review, quick)
        self.st.setdefault("deferred_focus", {}).setdefault(route, []).append(a.id)
        self.skip(a)

    def lookup_answers(self, a, review):
        key = "review:" + a.id if review else a.id
        return self.st.get("lookup_answers", {}).get(key, [])

    def lookup_prompt(self, a, review=False):
        answers = self.lookup_answers(a, review)
        if len(answers) < len(a.lookups):
            return a.lookups[len(answers)]
        return None

    def short_answer_task(self, a, review=False):
        return self.lookup_prompt(a, review) is not None or (
            a.kind == "recall" and a.reference in ("", NO_KEY))

    def submit_short_answer(self, a, answer, review=False, quick=False):
        """Save one lookup or recall answer without an extra rating screen."""
        if self.lookup_prompt(a, review) is None:
            self.record(a, answer, None, review, quick)
            return True
        answers = [*self.lookup_answers(a, review), answer]
        key = "review:" + a.id if review else a.id
        if len(answers) < len(a.lookups):
            self.st.setdefault("lookup_answers", {})[key] = answers
            self.clear_response(a, review)
            self.store.save()
            return False
        self.st.get("lookup_answers", {}).pop(key, None)
        self.record(a, "\n\n".join(answers), None, review, quick)
        return True

    def task_prompt(self, a, review=False):
        lookup = self.lookup_prompt(a, review)
        if lookup is not None:
            return f"{lookup}\n\nWrite one sentence about what you found."
        body = a.review_prompt() if review else a.prompt
        if a.kind == "recall":
            return body + "\n\nOne sentence is enough."
        if a.kind not in PRACTICAL:
            return body
        path, node = self.objective(a, review)
        if node:
            body = f"**Objective {path} · {node['title']}**"
            if node.get("prompt"):
                body += "\n\n" + node["prompt"]
            if node.get("criteria"):
                body += "\n\n" + node["criteria"][0]
        state = self.practice(a, review)
        if not node:
            if not review:
                body = body.partition("\n\n**The contract it must meet**\n\n")[0]
            for number, criterion in enumerate(self.criteria(a, review), 1):
                if not state["checks"].get(str(number)):
                    body += f"\n\n**Check next:** {criterion}\n\nUse `c {number}` after checking it."
                    break
        if state["notes"]:
            body += "\n\n**Last note:** " + state["notes"][-1]["text"]
        if state["next"]:
            body = "**Where you left off:** " + state["next"] + "\n\n" + body
        return body

    def encounter(self, a, review=False):
        """An authored step has its own response and completion under the parent ID."""
        if review:
            return None
        completed = self.st.get("encounters", {}).get(a.id, {})
        for spec in a.encounters:
            if spec["id"] not in completed:
                return replace(a, **{**spec, "id": a.id + "::" + spec["id"]},
                               steps=[], skills=[], lookups=[], encounters=[])
        return None

    def record_encounter(self, a, card, answer, rating=None):
        if self.encounter(a) != card:
            raise ValueError("This encounter has already advanced.")
        if card.kind != "read" and not answer.strip():
            raise ValueError("Record an attempt before continuing.")
        if card.kind in OBSERVABLE or card.criteria:
            if rating not in (2, 3) or not answer.strip():
                raise ValueError("Confirm the observation and record what happened.")
        key = card.id.rsplit("::", 1)[1]
        self.st.setdefault("encounters", {}).setdefault(a.id, {})[key] = {
            "at": now_iso(), "answer": answer, "rating": rating,
        }
        self.st["notebook"].append({
            "at": now_iso(), "id": card.id, "module": a.module, "unit": a.unit,
            "kind": card.kind, "title": card.title, "review": False, "prompt": card.prompt[:400],
            "answer": answer, "rating": rating, "verified_practice": False,
        })
        self.clear_response(card)
        if self.session is not None:
            self.session["done"].append(a.id)
        self.store.save()

    def encounter_prompt(self, card):
        prompt = card.prompt
        if card.criteria:
            prompt += "\n\n**What to check:** " + card.criteria[0]
        return prompt

    # recording ------------------------------------------------------------

    def practice(self, a, review=False):
        key = ("review:" if review else "") + a.id
        state = self.st["practice"].setdefault(key, {"checks": {}, "steps": [], "notes": [],
                                                        "blockers": [], "next": "", "evidence": ""})
        signature = hashlib.sha256(json.dumps([a.kind, a.prompt, a.criteria, a.steps],
                                               sort_keys=True).encode("utf-8")).hexdigest()
        if state.get("metadata", signature) != signature:
            state["checks"], state["steps"] = {}, []
        state["metadata"] = signature
        return state

    def activate(self, a, review=False):
        if a.kind in PRACTICAL:
            self.practice(a, review)
            self.st["handoff"] = {"id": a.id, "review": review, "at": now_iso()}
            self.store.save()

    def criteria(self, a, review=False):
        base = a.criteria or ["Run checks against the assignment contract and record actual results."]
        return base + (["Reconstruct from memory, then test a changed requirement or related failure."] if review else [])

    def step_nodes(self, a, review=False):
        def walk(nodes, prefix=""):
            for i, node in enumerate(nodes, 1):
                path = prefix + str(i)
                yield path, node
                yield from walk(node.get("steps", []), path + ".")
        state = self.practice(a, review)
        return list(walk(state["steps"] or a.steps))

    def objective(self, a, review=False):
        checks = self.practice(a, review)["checks"]
        for path, node in self.step_nodes(a, review):
            if node.get("steps"):
                continue
            if not checks.get("step:" + path):
                return path, node
        return None, None

    def ready(self, a, review=False, answer=""):
        state = self.practice(a, review)
        missing = [c for i, c in enumerate(self.criteria(a, review), 1) if not state["checks"].get(str(i))]
        missing += [node["title"] for path, node in self.step_nodes(a, review)
                    if not node.get("steps") and not state["checks"].get("step:" + path)]
        if not (answer.strip() or state["evidence"].strip()):
            missing.append("Record test results or terminal output with e TEXT.")
        return missing

    def practice_text(self, a, review=False):
        state = self.practice(a, review)
        lines = ["### Acceptance criteria (manual)"]
        for i, criterion in enumerate(self.criteria(a, review), 1):
            lines.append(f"- [{'x' if state['checks'].get(str(i)) else ' '}] {i}. {criterion}")
        path, node = self.objective(a, review)
        if node:
            lines += ["\n### Current objective · " + path, node["title"], node.get("prompt", "") ]
            lines += ["- " + c for c in node.get("criteria", [])]
        if state["next"]:
            lines.append("\nNext action: " + state["next"])
        project = self.st["projects"].get(a.module)
        if project:
            lines.append("\nProject: " + project)
        if state["blockers"]:
            lines.append("\nLast blocker: " + state["blockers"][-1]["reason"])
        if state["notes"]:
            lines.append("\nLast note: " + state["notes"][-1]["text"])
        if state["evidence"]:
            lines.append("\nRecorded results:\n\n```text\n" + state["evidence"] + "\n```")
        lines += ["\nCommands: c NUMBER · d [STEP] · x · b [1–5] · n TEXT · e RESULTS · next TEXT · p · v · t · s",
                  "x confirms the current objective and its listed criteria; Enter submits for verification. Hints, references and blocked guidance count as assisted practice."]
        return "\n\n".join(lines)

    def practice_command(self, a, text, review=False):
        """Shared by plain mode and Textual; no input is ever executed."""
        command, _, value = text.strip().partition(" ")
        command = command.lower().lstrip(":")
        state = self.practice(a, review)
        result = None
        if command == "v":
            result = "Run checks in your separate lab terminal. Toggle a criterion only after observing its result.\n\n" + self.practice_text(a, review)
        elif command == "?":
            return PRACTICE_COMMANDS
        elif command == "p":
            result = a.prompt
        elif command == "t":
            elapsed = (time.time() - self.session["t0"]) / 60 if self.session else 0
            result = f"Session time: {elapsed:.1f} min. Continue or save whenever you choose."
        elif command == "c":
            if value not in [str(i) for i in range(1, len(self.criteria(a, review)) + 1)]:
                return "Use c NUMBER from the acceptance list."
            state["checks"][value] = not state["checks"].get(value, False)
            result = "Criterion checked." if state["checks"][value] else "Criterion unchecked."
        elif command == "d":
            if not state["steps"]:
                # Copy metadata, so learner decomposition never mutates the manifest.
                state["steps"] = json.loads(json.dumps(a.steps))
            if value:
                node = dict(self.step_nodes(a, review)).get(value)
                if node is None:
                    return "Unknown step. Use d to see the objectives."
                if node.get("steps"):
                    return "This step already has smaller objectives."
                if state["checks"].get("step:" + value):
                    return "This step is already complete."
                node["steps"] = [{"title": "Identify one observable result for: " + node["title"]},
                                 {"title": "Make the smallest change toward that result"},
                                 {"title": "Check that result against this objective's criteria", "criteria": node.get("criteria", [])}]
            elif not state["steps"]:
                state["steps"] = [{"title": "Identify the smallest observable part of the assignment"},
                                  {"title": "Implement that part in your editor"},
                                  {"title": "Add the remaining requirements one at a time"},
                                  {"title": "Run checks for every acceptance criterion"}]
            result = "Objectives:\n" + "\n".join(
                f"[{'x' if state['checks'].get('step:' + path) else ' '}] {path}. {node['title']}"
                for path, node in self.step_nodes(a, review)) + "\n\n" + self.practice_text(a, review)
        elif command == "x":
            path, node = self.objective(a, review)
            if path:
                state["checks"]["step:" + path] = True
            if self.objective(a, review)[0]:
                result = "Checkpoint saved. Work on the current objective when you're ready."
            else:
                result = "No objectives left. Use v to check the assignment criteria."
        elif command == "b":
            if value not in BLOCKERS:
                return "What's preventing progress? Use b NUMBER:\n" + "\n".join(k + ". " + v[0] for k, v in BLOCKERS.items())
            reason, action = BLOCKERS[value]
            state["blockers"].append({"at": now_iso(), "reason": reason})
            state["guided"] = True
            result = action
        elif command in ("n", "e", "next"):
            if not value.strip():
                return {"n": "Use n TEXT to save a note.", "e": "Use e RESULTS to record checks or pasted output.",
                        "next": "Use next TEXT to leave your next action."}[command]
            if command == "n":
                state["notes"].append({"at": now_iso(), "text": value})
            elif command == "e":
                state["evidence"] += ("\n" if state["evidence"] else "") + value
            else:
                state["next"] = value
            result = "Saved."
        if result is not None:
            self.store.save()
        return result

    def start_session(self, minutes):
        self.session = {"start": now_iso(), "planned": minutes, "done": [], "t0": time.time()}

    def end_session(self):
        s = self.session
        if not s:
            return
        s["minutes"] = round((time.time() - s.pop("t0")) / 60, 1)
        s["end"] = now_iso()
        if s["done"] or self.st.get("handoff"):
            self.st["sessions"].append(s)
        self.session = None
        self.store.save()

    def hint_used(self, a: Activity, level: int, review=None):
        it = self.st["items"].setdefault(a.id, {})
        it["hints"] = max(it.get("hints", 0), level)
        handoff = self.st.get("handoff", {})
        if a.kind in PRACTICAL:
            self.practice(a, handoff.get("review", False) if review is None else review)["guided"] = True
        self.store.save()

    def ref_used(self, a: Activity, review=None):
        self.st["items"].setdefault(a.id, {})["reference"] = True
        if a.kind in PRACTICAL:
            if review is None:
                review = self.st.get("handoff", {}).get("review", False)
            self.practice(a, review)["guided"] = True
        self.store.save()

    def save_draft(self, a: Activity, text: str, review=False, feedback=False):
        key = "review:" + a.id if review else a.id
        if text.strip():
            self.st["drafts"][key] = text
        else:
            self.st["drafts"].pop(key, None)
        if feedback:
            self.st.setdefault("feedback", {})[key] = True
        self.store.save()

    def draft(self, a: Activity, review=False) -> str:
        key = "review:" + a.id if review else a.id
        return self.st["drafts"].get(key, "")

    def awaiting_feedback(self, a, review=False):
        key = "review:" + a.id if review else a.id
        return self.st.get("feedback", {}).get(key, False)

    def clear_response(self, a, review=False, keep_draft=False):
        key = "review:" + a.id if review else a.id
        self.st.get("feedback", {}).pop(key, None)
        if not keep_draft:
            self.st["drafts"].pop(key, None)

    def skip(self, a: Activity):
        it = self.st["items"].setdefault(a.id, {})
        it["skipped"] = it.get("skipped", 0) + 1
        self.store.save()

    def record(self, a: Activity, answer: str, rating, review=False, quick=False):
        assessed = rating is not None
        rating = 2 if rating is None else rating
        if a.kind in PRACTICAL and rating == 3 and self.practice(a, review).get("guided"):
            rating = 2
        if a.kind in PRACTICAL and rating > 1:
            missing = self.ready(a, review, answer)
            if missing:
                raise ValueError("Still open: " + "; ".join(missing))
        it = self.st["items"].setdefault(a.id, {})
        it["seen"] = it.get("seen", 0) + 1
        it["rating"] = rating if assessed else None
        it["last"] = now_iso()
        prev = it.get("interval", 0)
        complete = rating > 1 or a.kind not in PRACTICAL + ("read",)
        if not complete:
            it["status"] = "done" if review else "learning"
            it["interval"] = 0
            it["due"] = today().isoformat()
        else:
            if it.get("status") != "done":
                it["done_at"] = now_iso()
                it["done_on"] = today().isoformat()
            it["status"] = "done"
            if a.kind == "read":
                it["interval"] = 0
                it["due"] = "9999-12-31"
            else:
                iv = 1 if rating < 3 else (3 if prev < 3 else min(180, round(prev * 2.5)))
                it["interval"] = iv
                it["due"] = (today() + dt.timedelta(days=iv)).isoformat()
        if not complete:
            key = "review:" + a.id if review else a.id
            self.st["drafts"][key] = answer
        self.clear_response(a, review, keep_draft=not complete)
        if complete:
            self.clear_focus(a, review, quick)
        practice_snapshot = None
        if a.kind in PRACTICAL:
            state = self.practice(a, review)
            practice_snapshot = json.loads(json.dumps(state))
            answer = "\n\n".join(x for x in (answer, state["evidence"]) if x.strip())
            if rating > 1:
                if review:
                    self.st["practice"].pop("review:" + a.id, None)
        if answer.strip() or a.kind != "read":
            self.st["notebook"].append({
                "at": now_iso(), "id": a.id, "module": a.module, "unit": a.unit,
                "kind": a.kind, "title": a.title, "review": review,
                "prompt": (a.review_prompt() if review else a.prompt)[:400],
                "answer": answer, "rating": rating if assessed else None,
                "verified_practice": a.kind in PRACTICAL and rating > 1,
                "practice": practice_snapshot,
            })
        if self.session is not None:
            self.session["done"].append(a.id)
        self.store.save()

    def set_module(self, mid):
        active = self.st.get("active_focus", {}).get("forward") or self.st.get("focus_floor")
        focused = self.by_id.get(active)
        if self.current_module().id != mid or (focused and focused.module != mid):
            self.st.get("active_focus", {}).pop("forward", None)
            self.st.pop("focus_floor", None)
        self.st["module"] = mid
        self.store.save()

    # words for people -----------------------------------------------------

    def last_session_line(self) -> str:
        if not self.st["sessions"]:
            return ""
        s = self.st["sessions"][-1]
        when = dt.datetime.fromisoformat(s["start"])
        n = len(s["done"])
        last = self.by_id.get(s["done"][-1]) if s["done"] else None
        day = when.strftime("%a %b %d").replace(" 0", " ")
        tail = f", last “{last.unit}”" if last else ""
        return f"Last time ({day}): {n} activit{'y' if n == 1 else 'ies'} in {s.get('minutes', 0):g} min{tail}."

    def session_number(self) -> int:
        return len(self.st["sessions"]) + 1


class FocusPrompt:
    """One active task, including any authored encounter, shared by both interactive UIs."""

    def __init__(self, engine, activity, review, quick, excluded):
        self.engine, self.activity = engine, activity
        self.review, self.quick, self.excluded = review, quick, excluded
        engine.activate_focus(activity, review, quick)
        self.card = engine.encounter(activity, review)
        self.shown = self.card or activity
        self.practical = not self.card and activity.kind in PRACTICAL
        self.observe = bool(self.card.criteria or self.card.kind in OBSERVABLE) if self.card else self.practical
        self.compare = self.shown.reference not in ("", NO_KEY)
        self.short = not self.card and engine.short_answer_task(activity, review)
        self.hint_level = engine.practice(activity, review).get("hint_level", 0) if self.practical else 0

    def body(self):
        if self.card:
            return self.engine.encounter_prompt(self.card)
        return self.engine.task_prompt(self.activity, self.review)

    def hint(self):
        if not self.shown.hints:
            raise ValueError("No hints for this one.")
        if self.hint_level < len(self.shown.hints):
            self.hint_level += 1
            if self.practical:
                self.engine.practice(self.activity, self.review)["hint_level"] = self.hint_level
            self.engine.hint_used(self.activity, self.hint_level, self.review)
        return f"Hint {self.hint_level} of {len(self.shown.hints)}", self.shown.hints[self.hint_level - 1]

    def reference(self, answering):
        if answering and (self.card or self.activity.kind == "recall") and self.compare:
            raise ValueError("Submit an attempt to compare with the reference.")
        if self.card and self.card.criteria and (answering or not self.compare):
            return "What to check", self.card.criteria[0]
        if self.practical and not self.compare:
            return "Practice", self.engine.practice_command(self.activity, "v", self.review)
        self.engine.ref_used(self.activity, self.review)
        return "Reference", self.shown.reference or NO_KEY

    def submit(self, answer):
        """Return a completion message, or None when a rating is still needed."""
        e, a, rev = self.engine, self.activity, self.review
        if self.card:
            if (self.card.kind != "read" or self.observe or self.compare) and not answer.strip():
                raise ValueError("Record an attempt before continuing.")
            if not self.observe and not self.compare:
                e.record_encounter(a, self.card, answer)
                return "Encounter saved."
        elif self.short:
            if not answer.strip():
                raise ValueError("Write one sentence before saving.")
            done = e.submit_short_answer(a, answer, rev, self.quick)
            if rev and done:
                self.excluded.add(a.id)
            return "Progress saved." if done else "One lookup saved."
        elif a.kind == "read":
            e.record(a, answer, 3, rev, self.quick)
            return "Progress saved."
        elif a.kind == "recall" and not answer.strip():
            raise ValueError("Record an attempt before continuing.")
        elif self.practical:
            missing = e.ready(a, rev, answer)
            if missing:
                e.save_draft(a, answer, rev)
                raise ValueError("Still open: " + missing[0])
        e.save_draft(self.shown, answer, rev, feedback=True)
        return None

    def feedback(self):
        scale = PRACTICE_RATINGS if self.practical else RATINGS
        if self.card and self.observe:
            check = self.card.criteria[0] if self.card.criteria else "Check your recorded result."
            if self.compare:
                check += "\n\n**Compare with**\n\n" + self.shown.reference
            scale = {1: ("Still open", ""), 2: ("Observed with help", ""), 3: ("Observed", "")}
            return scale, "Confirm what you observed", check
        if self.compare:
            return scale, f"Compare with · {self.shown.title}", self.shown.reference
        return scale, "", ""

    def rate(self, answer, n):
        e, a, rev = self.engine, self.activity, self.review
        if self.card:
            if n == 1 and self.observe:
                e.clear_response(self.card, keep_draft=True)
                e.store.save()
                return "Observation saved. This encounter is still open."
            e.record_encounter(a, self.card, answer, n)
            return "Encounter saved."
        e.record(a, answer, n, rev, self.quick)
        if self.practical and n == 1:
            return "Objective saved and still open. Return whenever you choose."
        if rev:
            self.excluded.add(a.id)
        return "Progress saved."


# --------------------------------------------------------------------------
# Looking at the terminal
# --------------------------------------------------------------------------

class Ink:
    """Terminal colours for light and dark backgrounds."""

    LIGHT = {"accent": "38;5;25", "ok": "38;5;28", "warn": "38;5;130", "muted": "38;5;243",
             "code": "38;5;90", "kind": "38;5;24"}
    DARK = {"accent": "38;5;108", "ok": "38;5;114", "warn": "38;5;214", "muted": "38;5;245",
            "code": "38;5;151", "kind": "38;5;108"}
    BASIC_LIGHT = {"accent": "34", "ok": "32", "warn": "33", "muted": "2", "code": "35", "kind": "34"}
    BASIC_DARK = {"accent": "32", "ok": "92", "warn": "93", "muted": "2", "code": "32", "kind": "32"}

    def __init__(self, dark=False):
        self.on = sys.stdout.isatty() and not os.environ.get("NO_COLOR")
        rich = ("256" in os.environ.get("TERM", "") or os.environ.get("WT_SESSION")
                or os.environ.get("COLORTERM") or os.name == "nt")
        if dark:
            self.p = self.DARK if rich else self.BASIC_DARK
        else:
            self.p = self.LIGHT if rich else self.BASIC_LIGHT
        enc = (getattr(sys.stdout, "encoding", "") or "").lower()
        self.utf = "utf" in enc
        self.arrow = "❯" if self.utf else ">"

    def __call__(self, name, s):
        if not self.on:
            return s
        code = {"bold": "1", "dim": "2"}.get(name) or self.p.get(name, "0")
        return f"\033[{code}m{s}\033[0m"

    def width(self):
        return max(40, min(100, shutil.get_terminal_size((88, 24)).columns) - 2)

    def md(self, text: str) -> str:
        """Markdown, made readable in a terminal: code kept as is, the rest wrapped."""
        w = self.width()
        out, fence = [], False
        for raw in text.split("\n"):
            if raw.lstrip().startswith("```"):
                fence = not fence
                continue
            if fence or raw.startswith(("    ", "\t", "|")):
                out.append(self("code", raw) if fence else raw)
                continue
            line = raw
            hm = HEAD.match(line)
            if hm:
                out.append(self("bold", hm.group(2)))
                continue
            indent = first = ""
            lm = re.match(r"^(\s*(?:[-*]|\d+[.)])\s+)", line)
            if lm:
                indent = " " * len(lm.group(1))
            if line.strip() == ">":
                out.append("")
                continue
            if line.startswith("> "):
                line = line[2:]
                indent = first = "  "
            wrapped = textwrap.wrap(line, width=w, initial_indent=first, subsequent_indent=indent) or [""]
            for wl in wrapped:
                out.append(self.inline(wl))
        return "\n".join(out)

    def inline(self, s: str) -> str:
        s = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", s)
        s = re.sub(r"\*\*(.+?)\*\*", lambda m: self("bold", m.group(1)), s)
        s = re.sub(r"`([^`]+)`", lambda m: self("code", m.group(1)), s)
        s = re.sub(r"(?<!\w)\*([^*]+)\*(?!\w)", r"\1", s)
        return s


def bar(frac: float, n: int = 20, utf=True) -> str:
    full = round(frac * n)
    return ("█" * full + "░" * (n - full)) if utf else ("#" * full + "-" * (n - full))


MARKS = {"done": "[✓]", "now": "[→]", "todo": "[ ]"}
MARKS_ASCII = {"done": "[x]", "now": "[>]", "todo": "[ ]"}


# --------------------------------------------------------------------------
# Plain mode: one activity at a time, in any terminal
# --------------------------------------------------------------------------

class Plain:
    def __init__(self, eng: Engine, ink: Ink):
        self.e, self.k = eng, ink

    def p(self, s=""):
        print(s)

    def ask(self, prompt):
        try:
            return input(prompt)
        except EOFError:
            raise KeyboardInterrupt

    def header(self):
        k, e = self.k, self.e
        mod = e.current_module()
        self.p()
        self.p(k("bold", "GROUND FLOOR — Learning console") + k("muted", f"   {e.vol.title}"))
        self.p(k("muted", f"{mod.id} — {mod.title}"))
        self.p()

    def answer(self, a: Activity, short=False, review=False, parent=None):
        """Returns (text, action) where action is 'answer', 'save' or 'skip'."""
        k = self.k
        hint_level = 0
        draft = self.e.draft(a, review)
        if draft:
            self.p(k("muted", "You'd started this. What you wrote so far:"))
            self.p(draft)
        if a.multiline and not short:
            self.p(k("muted", "Type or paste. Finish with a line holding only a dot ( . )."))
        lines = [draft] if draft else []
        while True:
            line = self.ask(k("accent", k.arrow) + " ")
            cmd = line.strip().lower()
            if parent and cmd == ":p":
                self.p(k.md(parent.prompt))
                continue
            if short and cmd not in (":h", ":r"):
                if cmd == ":s":
                    return "\n".join(lines), "save"
                if cmd == ":k":
                    return "\n".join(lines), "skip"
                if cmd:
                    return line, "answer"
                self.p("Write one sentence, or type :s to stop.")
                continue
            if cmd in ("h", "?h", ":h"):
                if hint_level < len(a.hints):
                    hint_level += 1
                    self.e.hint_used(a, hint_level, review)
                    self.p(k("warn", f"Hint {hint_level} of {len(a.hints)}:"))
                    self.p(k.md(a.hints[hint_level - 1]))
                else:
                    self.p(k("muted", "No more hints. [r] shows the reference."))
                continue
            if cmd in ("r", ":r"):
                if (parent or a.kind in ("recall", "prediction")) and a.reference not in ("", NO_KEY):
                    self.p("Submit an attempt to compare with the reference.")
                    continue
                self.e.ref_used(a, review)
                self.p(k("warn", "Reference:"))
                self.p(k.md(a.reference or NO_KEY))
                continue
            if cmd in ("s", ":s", "q", ":q"):
                return "\n".join(lines).strip(), "save"
            if cmd in ("k", ":k"):
                return "\n".join(lines).strip(), "skip"
            if not a.multiline:
                return line, "answer"
            if line.strip() == ".":
                return "\n".join(lines).strip(), "answer"
            lines.append(line)
            self.e.save_draft(a, "\n".join(lines), review)

    def run_practice(self, a, review=False):
        e, k = self.e, self.k
        if not review and e.st.get("handoff", {}).get("id") != a.id:
            e.activate(a)
        draft = e.draft(a, review)
        if e.awaiting_feedback(a, review) and not e.ready(a, review, draft):
            return self.finish_practice(a, review, draft)
        if draft:
            self.p("Saved notes/output:\n" + draft)
        self.p("Work in your lab terminal. [?] commands · [v] checklist · [s] save & exit")
        while True:
            line = self.ask(k("accent", k.arrow) + " ")
            cmd = line.strip().lower()
            if cmd in ("s", "q", ":s", ":q"):
                next_action = self.ask("Next action (Enter keeps the existing one): ").strip()
                if next_action:
                    e.practice_command(a, "next " + next_action, review)
                return "save"
            if cmd in ("k", ":k"):
                return "skip"
            if cmd in ("h", "r"):
                if cmd == "r":
                    e.ref_used(a, review)
                    self.p(k.md(a.reference or NO_KEY))
                else:
                    state = e.practice(a, review)
                    n = state.get("hint_level", 0)
                    if n < len(a.hints):
                        state["hint_level"] = n + 1
                        e.hint_used(a, n + 1, review)
                        self.p(k.md(a.hints[n]))
                    else:
                        self.p("No more hints. Use b for investigation guidance.")
                continue
            response = e.practice_command(a, line, review)
            if response is not None:
                self.p(k.md(response))
                if cmd == "x":
                    self.p(k.md(e.task_prompt(a, review)))
                continue
            if cmd == "":
                missing = e.ready(a, review, draft)
                if missing:
                    self.p("Still open: " + missing[0] + "\nUse v to see the checklist.")
                    continue
                return self.finish_practice(a, review, draft)
            # Paste raw output without a special command; save each line immediately.
            draft = "\n".join(x for x in (draft, line) if x)
            e.save_draft(a, draft, review)

    def finish_practice(self, a, review, draft):
        self.e.save_draft(a, draft, review, feedback=True)
        rating = self.rate(a)
        if rating is None:
            return "save"
        self.e.record(a, draft, rating, review)
        self.p(self.k("ok", "Checkpoint saved."))
        return "done" if rating > 1 else "save"

    def rate(self, a: Activity, observation=False):
        k = self.k
        if observation or a.kind in OBSERVABLE:
            scale = PRACTICE_RATINGS
        else:
            scale = READ_RATINGS if a.kind == "read" else RATINGS
        self.p()
        self.p(k("bold", "How did the checks go?" if scale is PRACTICE_RATINGS
                 else "How well did you understand this?" if a.kind != "read" else "How did that land?"))
        for n, (label, what) in scale.items():
            self.p(f"  {k('accent', str(n))}  {label}" + (k("muted", f"  · {what}") if what else ""))
        while True:
            r = self.ask(k("accent", k.arrow) + " ").strip()
            if r in ("1", "2", "3"):
                return int(r)
            if r.lower() in ("s", "q"):
                return None

    def run_encounter(self, parent, card):
        e = self.e
        observation = bool(card.criteria) or card.kind in OBSERVABLE
        compare = card.reference not in ("", NO_KEY)
        if e.awaiting_feedback(card):
            note = e.draft(card)
        else:
            if card.kind == "read" and not (observation or compare):
                self.p("Enter marks this excerpt read. :s saves and exits. :k defers. :p shows the assignment.")
                note = self.ask("").strip()
                while note == ":p":
                    self.p(self.k.md(parent.prompt))
                    note = self.ask("").strip()
                action = {":s": "save", ":k": "skip"}.get(note, "answer")
            else:
                self.p("Record what you observed." if observation else "One sentence is enough.")
                self.p(":s saves and exits. :k defers. :h shows a hint. :p shows the assignment.")
                note, action = self.answer(card, short=not card.multiline, parent=parent)
            if action != "answer":
                return action
            if (card.kind != "read" or observation or compare) and not note.strip():
                self.p("Record an attempt before continuing.")
                return "save"
        if observation or compare:
            e.save_draft(card, note, feedback=True)
            if compare:
                self.p(self.k.md(card.reference))
            rating = self.rate(card, observation)
            if rating is None:
                return "save"
            if observation and rating == 1:
                e.clear_response(card, keep_draft=True)
                e.store.save()
                return "save"
        else:
            rating = None
        e.record_encounter(parent, card, note, rating)
        return "encounter"

    def run_activity(self, a: Activity, review: bool, quick=False) -> str:
        k = self.k
        card = self.e.encounter(a, review)
        shown = card or a
        label = "LOOKING BACK" if review else "CURRENT TASK"
        self.p(k("muted", f"{label} · {KIND_VERB[shown.kind].upper()} · {a.module} · {a.unit}"))
        self.p()
        self.p(k("bold", shown.title))
        self.p()
        self.p(k.md(self.e.encounter_prompt(card) if card else self.e.task_prompt(a, review)))
        self.p()
        if card:
            return self.run_encounter(a, card)
        if a.kind in PRACTICAL:
            return self.run_practice(a, review)
        if a.kind == "read":
            self.p(k("muted", "[Enter] got it   [a] read it again later   [s] save & exit   [k] skip"))
            r = self.ask(k("accent", k.arrow) + " ").strip().lower()
            if r == "s":
                return "save"
            if r == "k":
                return "skip"
            self.e.record(a, "", 1 if r == "a" else 3, review, quick)
            self.p(k("ok", "Saved.") + "\n")
            return "done"
        else:
            if self.e.short_answer_task(a, review):
                self.p(k("muted", "Enter saves one sentence. :s saves and exits. :k skips for now."))
                note, action = self.answer(a, short=True, review=review)
                if action != "answer":
                    self.e.save_draft(a, note, review)
                    return action
                return "done" if self.e.submit_short_answer(a, note, review, quick) else "partial"
            keys = []
            if a.hints:
                keys.append(f"[h] hint ({len(a.hints)})")
            keys += ["[r] reference", "[k] skip", "[s] save & exit"]
            self.p(k("muted", "   ".join(keys)))
            if self.e.awaiting_feedback(a, review):
                note, action = self.e.draft(a, review), "answer"
            else:
                note, action = self.answer(a, review=review)
            if action == "save":
                self.e.save_draft(a, note, review)
                return "save"
            if action == "skip":
                self.e.save_draft(a, note, review)
                return "skip"
            if a.kind == "recall" and not note.strip():
                self.p("Record an attempt before continuing.")
                return "save"
            self.e.save_draft(a, note, review, feedback=True)
            if a.reference and a.reference != NO_KEY:
                self.p()
                self.p(k("warn", "Compare with:"))
                self.p(k.md(a.reference))
        r = self.rate(a)
        if r is None:
            return "save"
        self.e.record(a, note, r, review, quick)
        self.p(k("ok", "Saved.") + "\n")
        return "done"

    def session(self, minutes, one=False, review=False, quick=False):
        e, k = self.e, self.k
        e.start_session(minutes)
        excluded = set()
        try:
            a, rev = e.focus_task(review, quick)
            if a is None:
                self.p("No short question or lookup is ready in this module." if quick else "No task is ready.")
                return
            self.header()
            while a is not None:
                e.activate_focus(a, rev, quick)
                result = self.run_activity(a, rev, quick)
                if result == "save":
                    self.p(k("ok", "Saved. Same place next time."))
                    return
                if result == "skip" or review and result == "done":
                    excluded.add(a.id)
                if result == "skip":
                    e.defer_focus(a, rev, quick)
                self.p("Skipped for now." if result == "skip" else
                       "One lookup saved." if result == "partial" else
                       "Encounter saved." if result == "encounter" else "Progress saved.")
                if one or not e.focus_task(review, quick, excluded)[0]:
                    return
                if self.ask("Show one more? [y/N] ").strip().lower() != "y":
                    return
                a, rev = e.focus_task(review, quick, excluded)
        except KeyboardInterrupt:
            self.p("\n" + k("ok", "Saved. Same place next time."))
        finally:
            e.end_session()


# --------------------------------------------------------------------------
# Reports
# --------------------------------------------------------------------------

def print_skills(e):
    print("PRACTICAL SKILL RECORD · verified practice only")
    names = sorted({skill for a in e.acts for skill in a.skills})
    if not names:
        print("No skill metadata yet. Add skills to an exercise manifest.")
    for skill in names:
        ids = {a.id for a in e.acts if skill in a.skills and a.kind in PRACTICAL}
        entries = [n for n in e.st["notebook"] if n["id"] in ids and n.get("verified_practice")
                   and (n.get("rating") or 0) > 1]
        independent = sum(n["rating"] == 3 for n in entries)
        label = ("Independent" if independent else "Repeatedly demonstrated" if len(entries) > 1
                 else "Guided practice" if entries else "Not demonstrated")
        print(f"{skill}: {label} ({len(entries)} verified activities)")


def print_status(e: Engine, k: Ink):
    mod = e.current_module()
    print(k("bold", e.vol.title))
    print(f"Whole volume  {k('accent', bar(e.progress(), 24, k.utf))} {round(e.progress() * 100)}%"
          f"   ({sum(1 for a in e.acts if e.done(a.id))} of {len(e.acts)} activities)")
    print(f"{mod.id:<12}  {k('accent', bar(e.progress(mod.activities), 24, k.utf))} "
          f"{round(e.progress(mod.activities) * 100)}%   {mod.title}")
    marks = MARKS if k.utf else MARKS_ASCII
    for u, m in e.units(mod):
        print("   " + marks[m] + " " + u)
    due = len(e.due_reviews())
    if due:
        print(k("muted", f"{due} earlier task{'s' if due != 1 else ''} available with --review."))
    s = e.st["sessions"]
    if s:
        mins = sum(x.get("minutes", 0) for x in s)
        print(k("muted", f"{len(s)} session{'s' if len(s) != 1 else ''}, {mins:g} minutes in all. {e.last_session_line()}"))
    a, review = e.focus_task()
    if a:
        if a.kind in PRACTICAL and e.st.get("handoff", {}).get("id") == a.id:
            print(k.md(e.practice_text(a, review)))
        task = e.encounter(a, review) or a
        print(k("bold", "Next: ") + f"{a.unit} · {KIND_VERB[task.kind]} · “{task.title}”")


def print_modules(e: Engine, k: Ink):
    cur = e.current_module().id
    for m in e.vol.modules:
        f = e.progress(m.activities)
        mark = k("accent", "→") if m.id == cur else " "
        print(f"{mark} {m.id:<8} {bar(f, 12, k.utf)} {round(f * 100):>3}%  {m.title}  "
              + k("muted", f"({len(m.activities)})"))


def notebook_md(e: Engine) -> str:
    out = [f"# Lab notebook · {e.vol.title}", ""]
    for n in e.st["notebook"]:
        scale = READ_RATINGS if n["kind"] == "read" else PRACTICE_RATINGS if n["kind"] in PRACTICAL else RATINGS
        label = scale.get(n["rating"], ("", ""))[0]
        out.append(f"## {n['at'].replace('T', ' ')} · {n['module']} · {n['unit']}")
        out.append(f"*{KIND_VERB[n['kind']]}{' (looking back)' if n.get('review') else ''} · {n['title']} · {label}*")
        out.append("")
        if n["answer"].strip():
            ans = n["answer"]
            out.append("```" + "\n" + ans + "\n" + "```" if n["kind"] in ("execute", "verify") else ans)
        else:
            out.append("_(no words)_")
        out.append("")
    for n in e.st.get("annotations", []):
        out += [f"## {n['at'][:19].replace('T', ' ')} · {n['module']} · {n['unit']}", f"> {n['exact']}", "", n["text"], ""]
    return "\n".join(out)


# --------------------------------------------------------------------------
# Choosing a volume
# --------------------------------------------------------------------------

def pick(options, what):
    for i, (_, label) in enumerate(options, 1):
        print(f"{i:>3}  {label}")
    choice = input(f"Which {what}? ").strip()
    try:
        return options[int(choice) - 1][0]
    except (ValueError, IndexError):
        sys.exit(f"No {what} chosen.")


MODULE_PAGE = re.compile(r"^[A-Za-z]+-[A-Z]{1,3}-?\d+[a-z]?\.html?$")


def app_folder() -> Path:
    return Path(sys.executable if getattr(sys, "frozen", False) else __file__).resolve().parent


def markdown_title(path: Path) -> str:
    with path.open(encoding="utf-8", errors="replace") as lines:
        return next((m.group(2) for m in map(HEAD.match, lines) if m and len(m.group(1)) == 1), path.stem)


def volumes_in(root: Path):
    """[(where, title)] in a built site (folder or zip), or a folder of module pages and volumes."""
    try:
        files = SiteFiles(root)
        found = [(f"{root}::{page}", title) for page, title in site_volumes(files)]
        if found or files.zip:
            return found
        pages = [(str(root / n), n) for n in sorted(files.names()) if MODULE_PAGE.match(n)]
        return pages + [(str(p), markdown_title(p)) for p in sorted(root.glob("*Gauntlet*.md"))]
    except (OSError, zipfile.BadZipFile):
        return []


def library(store: Store):
    """The curriculum around the app, nearest folder first, then volumes beside the last one opened."""
    here = app_folder()
    around = [d for d in (here, *here.parents) if d != d.parent]
    if Path.home() in around:
        around = around[:around.index(Path.home()) + 1]
    folders = (f for d in around for f in (d, d / "site", d / "docs"))
    found = next(filter(None, map(volumes_in, folders)), [])
    last = store.data.get("last")
    if last:
        root = Path(last.rsplit("::", 1)[0]) if "::" in last else Path(last).parent
        titles = {title for _, title in found}
        found = found + [v for v in volumes_in(root) if v[1] not in titles]
    return found


def source_state(where):
    """Changes whenever the source's files do. None if it isn't there."""
    root, page = where.rsplit("::", 1) if "::" in where else (where, None)
    try:
        if page and os.path.isdir(root):
            with os.scandir(root) as entries:
                stats = {e.name: e.stat() for e in entries if e.name.endswith(".html")}
            return tuple((n, s.st_mtime_ns, s.st_size) for n, s in sorted(stats.items())) if page in stats else None
        s = os.stat(root)
        return s.st_mtime_ns, s.st_size
    except OSError:
        return None


def volume_state(vol: Volume):
    return source_state(vol.path), source_state(vol.manifest) if vol.manifest else None


def open_volume(where: str):
    """Load a volume from a remembered place: a .md, or 'site::vol-X.html' inside a folder or zip."""
    if "::" in where:
        root, page = where.rsplit("::", 1)
        return parse_site_volume(SiteFiles(Path(root)), page, where)
    path = Path(where)
    if path.suffix.lower() in (".html", ".htm"):
        source = path.read_text(encoding="utf-8")
        title, md = page_markdown(source)
        heading = title if MODULE_HEAD.match(title or "") else "C1 — " + (title or path.stem)
        vol = parse_volume(where, "# " + heading + "\n\n" + md, title)
        for m in vol.modules:
            m.address, m.stack, m.page = notes.saved_from(source), page_stack(source), path.name
        return vol
    vol = parse_volume(path)
    base = workbook_address(path)
    for m in vol.modules:
        m.address = f"{base}-{m.id}.html" if base else ""
        m.page = m.address.rsplit("/", 1)[-1]
    return vol


def workbook_address(path: Path):
    """Where the workbook's build says this volume's pages are, up to the module's ID. "" for other Markdown."""
    for root in path.resolve().parents[:2]:
        try:
            book = json.loads((root / "volumes.json").read_text(encoding="utf-8"))
            files = book["volumes"] + [v["append"] for v in book["volumes"] if "append" in v]
            ids = [v.get("keyPrefix") or v["id"] for v in files if (root / v["file"]).resolve() == path.resolve()]
        except (OSError, ValueError, KeyError, TypeError):
            continue
        if len(ids) == 1 and book.get("address"):
            return book["address"] + ids[0]
    return ""


def read_volume(where, manifest_for):
    """Open a volume with its exercise manifest, noting what the files looked like first."""
    state = source_state(where)
    vol = open_volume(where)
    if not vol.modules:
        raise ValueError(f"Found no modules in {where}. Is it a Gauntlet volume?")
    manifest = manifest_for(vol)
    vol.manifest = str(Path(manifest).resolve()) if manifest else ""
    vol.state = state, source_state(vol.manifest) if manifest else None
    if manifest:
        try:
            load_manifest(vol, manifest)
        except (OSError, ValueError, TypeError, RecursionError) as err:
            raise ValueError(f"Couldn't load exercise manifest: {err}") from err
    return vol


def reread(vol: Volume) -> Volume:
    return read_volume(vol.path, lambda _: vol.manifest)


def find_volume(arg, store: Store, choose=pick):
    """Returns (where, module to start at or None)."""
    if not arg:
        last = store.data.get("last")
        if last:
            if source_state(last) is None:  # moved or deleted: the same volume may be close by
                title = next((t for t, v in store.data["volumes"].items() if v.get("path") == last), None)
                last = next((where for where, t in library(store) if t == title), last)
            return last, None
        here = sorted(Path.cwd().glob("*Gauntlet*.md"))
        if here:
            return str(here[0].resolve()), None
        nearby = library(store)
        if len(nearby) == 1:
            return nearby[0][0], None
        if nearby and sys.stdin and sys.stdin.isatty():
            return choose(nearby, "volume"), None
        if (os.getenv("GROUNDFLOOR_LAUNCH_TUI") == "1" or os.getenv("GROUNDFLOOR_LAUNCH_DESKTOP") == "1") and sys.stdin.isatty():
            try:
                arg = input("Paste the path to your Gauntlet file or site, then press Enter: ").strip()
            except EOFError:
                return sys.exit("No Gauntlet selected.")
            if arg.startswith(('"', "'")) and arg.endswith(arg[0]):
                arg = arg[1:-1]
    if arg:
        if "::" in str(arg) and source_state(str(arg)):
            return str(arg), None
        p = Path(arg).expanduser()
        if not p.exists():
            sys.exit(f"Can't find {p}")
        p = p.resolve()
        if p.suffix.lower() == ".md":
            return str(p), None
        if p.is_dir() or p.suffix.lower() == ".zip":
            files = SiteFiles(p)
            if any(n.startswith("vol-") for n in files.names()):
                vols = site_volumes(files)
                return f"{p}::{choose(vols, 'volume')}", None
            mds = sorted(x for x in p.glob("*.md")) if p.is_dir() else []
            if not mds:
                sys.exit(f"No Gauntlet volumes in {p}. Give me the site's folder, its zip, a vol-….html page, or a .md volume.")
            return str(choose([(str(x), x.name) for x in mds], "volume")), None
        if p.suffix.lower() in (".html", ".htm"):
            files = SiteFiles(p.parent)
            name = p.name
            if name.startswith("vol-"):
                return f"{p.parent}::{name}", None
            m = re.match(r"^([A-Za-z]+)-([A-Z]{1,3}-?\d+[a-z]?)\.html$", name)
            if m and files.has(f"vol-{m.group(1)}.html"):
                return f"{p.parent}::vol-{m.group(1)}.html", m.group(2)
            if name != "index.html":
                return str(p), None
            if name == "index.html" or files.has("index.html"):
                return f"{p.parent}::{choose(site_volumes(files), 'volume')}", None
        sys.exit(f"{p.name} isn't a Gauntlet volume I can read. Give me the site's folder, its zip, a vol-….html page, or a .md volume.")
    sys.exit("Give the launcher the path to a Gauntlet Markdown file, HTML page, site folder, or ZIP.")


def prepare_engine(store, source, args, choose=pick):
    where, start_module = find_volume(source, store, choose)
    vol = read_volume(where, lambda v: args.manifest or store.data["volumes"].get(v.title, {}).get("manifest"))
    module = args.module or start_module
    if module:
        selected = next((m for m in vol.modules if m.id.upper() == module.upper()), None)
        if not selected:
            raise ValueError(f"No module {module}. Try --modules.")
    eng = Engine(vol, store)
    store.data["last"] = where
    if vol.manifest:
        eng.st["manifest"] = vol.manifest
    if args.coding is not None:
        eng.coding = eng.st["coding"] = args.coding
    if args.theme is not None:
        store.data["theme_preference"] = args.theme
    if module:
        eng.set_module(selected.id)
    if args.project:
        eng.st["projects"][eng.current_module().id] = str(Path(args.project).expanduser().resolve())
    store.save()
    return eng


def main(argv=None):
    ap = argparse.ArgumentParser(prog="groundfloor", description="A learning companion for any Gauntlet volume.")
    ap.add_argument("volume", nargs="?", help="a Gauntlet volume (.md), or a folder of them; remembered")
    ap.add_argument("--minutes", "-m", type=int, default=15, help="session length (default 15; it's a guide, not a deadline)")
    ap.add_argument("--unrestricted", action="store_true", help="no session duration target")
    ap.add_argument("--coding", dest="coding", action="store_true", default=None, help="prioritize practical work")
    ap.add_argument("--balanced", dest="coding", action="store_false", help="use curriculum order (default)")
    ap.add_argument("--manifest", metavar="FILE", help="optional exercise JSON metadata; remembered for this volume")
    ap.add_argument("--project", metavar="DIR", help="associate the current module with a lab directory; never manages files")
    ap.add_argument("--skills", action="store_true", help="practical skill record from verified exercises")
    theme = ap.add_mutually_exclusive_group()
    theme.add_argument("--light", dest="theme", action="store_const", const="light",
                       help="use and remember the light theme (default)")
    theme.add_argument("--dark", dest="theme", action="store_const", const="dark",
                       help="use and remember the dark theme")
    ap.add_argument("--one", action="store_true", help="show one task without offering to continue")
    focus = ap.add_mutually_exclusive_group()
    focus.add_argument("--quick", action="store_true", help="one ready question or lookup from the current module")
    focus.add_argument("--review", action="store_true", help="look back at earlier work, one task at a time")
    ap.add_argument("--status", action="store_true", help="where you are, and what's next")
    ap.add_argument("--modules", action="store_true", help="every module and its progress")
    ap.add_argument("--module", help="work on this module next (e.g. M107)")
    ap.add_argument("--notebook", action="store_true", help="print your answers and evidence as markdown")
    ap.add_argument("--export", metavar="FILE", help="write your notes to a JSON file for the CS Learning hub")
    ap.add_argument("--activities", action="store_true", help="list the activities made for the current module")
    display = ap.add_mutually_exclusive_group()
    display.add_argument("--desktop", action="store_true", help="open the tray and floating practice panel")
    display.add_argument("--tui", action="store_true", dest="tui",
                         default=True if os.environ.get("GROUNDFLOOR_LAUNCH_TUI") == "1" else None,
                         help="use the full-screen terminal interface")
    display.add_argument("--plain", action="store_false", dest="tui",
                         help="use the line-by-line terminal interface")
    ap.add_argument("--version", action="version", version=f"groundfloor {VERSION}")
    args = ap.parse_args(argv)
    if args.minutes < 1:
        ap.error("--minutes must be at least one; use --unrestricted for no time target")
    if args.unrestricted:
        args.minutes = 0

    reports = args.skills or args.status or args.modules or args.activities or args.notebook or args.export
    if not reports and (args.desktop or (args.tui is None and os.getenv("GROUNDFLOOR_LAUNCH_DESKTOP") == "1")):
        try:
            from desktop import run
        except ImportError as err:
            sys.exit(f"Desktop requires pip install -r requirements-desktop.txt ({err})")
        return run(args)

    if os.name == "nt":
        os.system("")  # lets Windows terminals take colours
    for s in (sys.stdout, sys.stdin):
        try:
            s.reconfigure(encoding="utf-8")
        except (AttributeError, ValueError):
            pass

    store = Store()
    try:
        eng = prepare_engine(store, args.volume, args)
    except (OSError, ValueError, KeyError, zipfile.BadZipFile) as err:
        sys.exit(str(err))
    dark = store.data.get("theme_preference") == "dark"
    k = Ink(dark=dark)
    if args.module:
        m = eng.module(eng.st["module"])
        print(k("ok", f"Next up: {m.id} — {m.title}"))
    if args.skills:
        return print_skills(eng)
    if args.status:
        return print_status(eng, k)
    if args.modules:
        return print_modules(eng, k)
    if args.activities:
        mod = eng.current_module()
        for a in mod.activities:
            print(f"{a.id}  {eng.status(a.id):<9} {KIND_VERB[a.kind]:<9} {a.minutes:>2}m  {a.unit} · {a.title}")
        return
    if args.export:
        data, count, left = notes.export([eng.vol], {eng.vol.title: eng.st})
        Path(args.export).write_text(json.dumps(data, indent=1, ensure_ascii=False), encoding="utf-8")
        print(f"Wrote {count} note{'s' * (count != 1)} to {args.export}"
              + (f". {left} left out: no workbook page to go on" if left else ""))
        return
    if args.notebook:
        print(notebook_md(eng))
        return
    if args.tui:
        try:
            import textual  # noqa: F401
        except ImportError:
            sys.exit("The full-screen app needs Textual:  pip install -r requirements-tui.txt\n"
                     "(or run without --tui for the plain mode, which needs nothing)")
        return run_tui(eng, args.minutes, args.one, args.review, dark, quick=args.quick)
    Plain(eng, k).session(args.minutes, one=args.one, review=args.review, quick=args.quick)


# --------------------------------------------------------------------------
# The full-screen app (Textual)
# --------------------------------------------------------------------------

def run_tui(eng: Engine, minutes: int, one: bool, review: bool, dark=None, quick=False):
    from rich.text import Text
    from textual import on
    from textual.app import App, ComposeResult
    from textual.binding import Binding
    from textual.containers import Horizontal, Vertical, VerticalScroll
    from textual.screen import ModalScreen
    from textual.widgets import Button, Footer, Input, Markdown, ProgressBar, Static, TextArea

    class Answer(TextArea):
        """Enter sends a one-line answer; longer answers take Ctrl+S."""

        single = False

        async def _on_key(self, event):
            if self.single and event.key == "enter":
                event.prevent_default()
                event.stop()
                self.app.action_submit()
                return
            await super()._on_key(event)

    class Notebook(ModalScreen):
        BINDINGS = [Binding("escape,f3,q", "dismiss", "Close")]

        def compose(self):
            entries = eng.st["notebook"][-25:]
            body = "\n\n".join(
                f"**{n['at'][:16].replace('T', ' ')} · {n['unit']}**  \n*{KIND_VERB[n['kind']]} · {n['title']}*\n\n"
                + (("```\n" + n["answer"] + "\n```") if n["kind"] in ("execute", "verify") and n["answer"].strip()
                   else (n["answer"] or "_(no words)_"))
                for n in reversed(entries)) or "_Nothing yet. Your answers and evidence land here._"
            with Vertical(id="nbbox"):
                yield Static(Text("LAB NOTEBOOK · latest first · Esc closes", style="bold"))
                with VerticalScroll():
                    yield Markdown(body)

    class Learn(App):
        TITLE = "Outline"
        CSS = """
        Screen { layout: vertical; }
        #top { height: 3; padding: 0 2; background: $boost; color: $foreground; }
        #body { height: 1fr; }
        #side { width: 36; padding: 1 2; border-right: tall $primary 30%; display: none; }
        #side ProgressBar { margin: 0 0 1 0; }
        #body.curriculum-open #side { display: block; }
        #body.narrow #side { display: none; }
        #main { width: 1fr; padding: 1 2; }
        #meta { color: $text-muted; height: 1; }
        #task { height: 1fr; min-height: 6; }
        #help { height: auto; border-left: thick $warning; padding: 0 1; margin: 1 0 0 0; display: none; }
        #help.shown { display: block; }
        #command { height: 3; }
        #answer { height: 9; margin-top: 1; }
        #answer.short { height: 3; }
        #rate { height: auto; display: none; margin-top: 1; }
        #rate.shown { display: block; }
        #rate Button { margin-right: 1; width: 1fr; }
        #answer.rating { height: 4; }
        #body.compact #main { padding: 0 1; }
        #body.compact #task { min-height: 3; }
        #body.compact #answer { height: 5; margin-top: 0; }
        #body.compact #answer.short { height: 3; }
        #body.compact #answer.rating { height: 4; }
        #done { display: none; padding: 1 2; }
        #done.shown { display: block; }
        Markdown { margin: 0; padding: 0; }
        #nbbox { width: 90%; height: 85%; border: round $primary; background: $surface; padding: 1 2; }
        Notebook { align: center middle; }
        """
        BINDINGS = [
            Binding("ctrl+s", "submit", "Send", priority=True),
            Binding("f1", "hint", "Hint", priority=True),
            Binding("f2", "reference", "Reference", priority=True),
            Binding("f3", "notebook", "Notebook", priority=True),
            Binding("f5", "practice_help", "Practice", priority=True),
            Binding("f6", "blocked", "Blocked", priority=True),
            Binding("f7", "decompose", "Decompose", priority=True),
            Binding("f8", "verification", "Verify", priority=True),
            Binding("f4", "skip", "Skip", priority=True),
            Binding("ctrl+b", "toggle_curriculum", "Curriculum", priority=True),
            Binding("ctrl+t", "toggle_theme", "Light/dark", priority=True),
            Binding("ctrl+q", "save_exit", "Save & exit", priority=True),
            Binding("1", "rate(1)", "Still learning", show=False),
            Binding("2", "rate(2)", "With help", show=False),
            Binding("3", "rate(3)", "Alone", show=False),
            Binding("k", "keep_going", "One more", show=False),
            Binding("q", "finish_quit", "Done", show=False),
        ]

        def __init__(self):
            super().__init__()
            self.active_task = (None, False)
            self.excluded = set()
            self.mode = "answer"   # answer | rate | done
            self.dirty = False

        def compose(self) -> ComposeResult:
            yield Static(id="top")
            with Horizontal(id="body"):
                with VerticalScroll(id="side"):
                    yield Static(Text("CURRICULUM", style="bold"))
                    yield ProgressBar(total=100, show_eta=False, show_percentage=True, id="prog")
                    yield Static(id="units")
                    yield Static(id="lastline")
                with Vertical(id="main"):
                    yield Static(id="meta")
                    with VerticalScroll(id="task"):
                        yield Markdown(id="prompt")
                        yield Markdown(id="help")
                    yield Answer(id="answer", soft_wrap=True, show_line_numbers=False)
                    yield Input(placeholder="Practice command: c 1, d, x, b 3, next TEXT (Enter sends)", id="command")
                    with Horizontal(id="rate"):
                        yield Button("1 · Still learning", id="r1")
                        yield Button("2 · Understood with help", id="r2", variant="primary")
                        yield Button("3 · Can explain it alone", id="r3", variant="success")
                    with Vertical(id="done"):
                        with Horizontal():
                            yield Button("Done for now (q)", id="quit", variant="primary")
                            yield Button("One more (k)", id="more")
            yield Footer()

        def on_resize(self, event):
            body = self.query_one("#body")
            body.set_class(event.size.height < 26, "compact")
            body.set_class(event.size.width < 100, "narrow")

        def on_mount(self):
            dark_mode = dark if dark is not None else eng.store.data.get("theme_preference") == "dark"
            self.theme = "textual-dark" if dark_mode else "textual-light"
            eng.start_session(minutes)
            self.set_interval(10, self.autosave)
            self.active_task = eng.focus_task(review, quick)
            if self.active_task[0]:
                self.show()
            else:
                self.refresh_header()
                self.finish("No short question or lookup is ready in this module." if quick else "No task is ready.")

        # drawing ---------------------------------------------------------

        def refresh_header(self):
            a, _ = self.current()
            mod = eng.module(a.module) if a else eng.current_module()
            header = Text("GROUND FLOOR", style="bold")
            header.append(f"   {mod.id} — {mod.title}\n", style="not bold")
            header.append(eng.vol.title, style="dim not bold")
            self.query_one("#top", Static).update(header)
            self.query_one("#prog", ProgressBar).update(progress=round(eng.progress(mod.activities) * 100))
            units = Text()
            for unit, mark in eng.units(mod):
                prefix = {"done": "✓ ", "now": "› ", "todo": "○ "}[mark]
                style = {"done": "green", "now": "bold", "todo": "dim"}[mark]
                units.append(prefix + unit + "\n", style=style)
            self.query_one("#units", Static).update(units)
            self.query_one("#lastline", Static).update(Text(eng.last_session_line(), style="dim"))

        def current(self):
            return self.active_task

        def show(self):
            a, rev = self.current()
            self.refresh_header()
            self.mode = "answer"
            self.focus_prompt = FocusPrompt(eng, a, rev, quick, self.excluded)
            shown, practical = self.focus_prompt.shown, self.focus_prompt.practical
            help_ = self.query_one("#help", Markdown)
            help_.remove_class("shown")
            self.query_one("#rate").remove_class("shown")
            self.query_one("#done").remove_class("shown")
            label = "LOOKING BACK" if rev else "CURRENT TASK"
            self.query_one("#meta", Static).update(Text(
                f"{label} · {KIND_VERB[shown.kind].upper()} · {a.unit}"))
            body = self.focus_prompt.body()
            prompt = self.query_one("#prompt", Markdown)
            prompt.display = True
            prompt.update(f"## {shown.title}\n\n" + body)
            self.query_one("#command", Input).display = practical
            self.query_one("#command", Input).value = ""
            ans = self.query_one("#answer", Answer)
            ans.display = True
            ans.disabled = False
            ans.remove_class("rating")
            short = self.focus_prompt.short
            ans.single = short or (not shown.multiline and shown.kind != "read")
            ans.set_class(ans.single, "short")
            ans.load_text(eng.draft(shown, rev))
            if practical:
                ans.border_title = "Notes/output · Ctrl+S verifies · F5 practice help"
            elif shown.kind == "read":
                ans.border_title = "A line on what you'd keep (optional) · Ctrl+S when done"
            elif short:
                ans.border_title = "One sentence · Enter saves"
            elif ans.single:
                ans.border_title = "Answer · Enter sends"
            else:
                ans.border_title = "Answer, notes, pasted output · Ctrl+S sends"
            ans.focus()
            self.query_one("#task", VerticalScroll).scroll_home(animate=False)
            self.dirty = False
            if eng.awaiting_feedback(shown, rev):
                self.answer = ans.text
                self.show_feedback()

        def reveal(self, title, text):
            h = self.query_one("#help", Markdown)
            h.update(f"**{title}**\n\n{text}")
            h.add_class("shown")
            task = self.query_one("#task", VerticalScroll)
            self.call_after_refresh(task.scroll_to_widget, h, top=True, animate=False)

        @on(TextArea.Changed, "#answer")
        def changed(self):
            self.dirty = True

        def autosave(self):
            a, rev = self.current()
            if a and self.dirty and self.mode == "answer":
                eng.save_draft(eng.encounter(a, rev) or a, self.query_one("#answer", Answer).text, rev)
                self.dirty = False

        # actions ---------------------------------------------------------

        @on(Input.Submitted, "#command")
        def command_submitted(self, event):
            a, rev = self.current()
            if not a or self.mode != "answer" or a.kind not in PRACTICAL or eng.encounter(a, rev):
                return
            command = event.value.strip()
            event.input.value = ""
            if command.lower() in ("s", ":s"):
                self.action_save_exit()
                return
            response = eng.practice_command(a, command, rev)
            if response is None:
                response = "Unknown practice command. F5 shows the available commands."
            self.update_practice_prompt(a, rev)
            if command.lower().lstrip(":") == "x":
                self.query_one("#help", Markdown).remove_class("shown")
                self.query_one("#task", VerticalScroll).scroll_home(animate=False)
                self.notify(response, timeout=2)
            else:
                self.reveal("Practice", response)

        def update_practice_prompt(self, a, rev):
            self.query_one("#prompt", Markdown).update(f"## {a.title}\n\n" + eng.task_prompt(a, rev))

        def practice_action(self, command):
            a, rev = self.current()
            if a and a.kind in PRACTICAL and self.mode == "answer" and not eng.encounter(a, rev):
                response = eng.practice_command(a, command, rev)
                self.reveal("Practice", response or eng.practice_text(a, rev))
                self.update_practice_prompt(a, rev)

        def action_practice_help(self):
            a, rev = self.current()
            if a and self.mode == "answer" and eng.encounter(a, rev):
                self.reveal("Original assignment", a.prompt)
            else:
                self.practice_action("?")

        def action_blocked(self):
            self.practice_action("b")

        def action_decompose(self):
            self.practice_action("d")

        def action_verification(self):
            self.practice_action("v")

        def action_hint(self):
            a, rev = self.current()
            if not a or self.mode != "answer":
                return
            try:
                self.reveal(*self.focus_prompt.hint())
            except ValueError as err:
                self.notify(str(err))

        def action_reference(self):
            if self.mode != "done":
                try:
                    self.reveal(*self.focus_prompt.reference(self.mode == "answer"))
                except ValueError as err:
                    self.notify(str(err))

        def action_notebook(self):
            self.push_screen(Notebook())

        def action_toggle_theme(self):
            preference = "dark" if self.theme == "textual-light" else "light"
            self.theme = f"textual-{preference}"
            eng.store.data["theme_preference"] = preference
            eng.store.save()

        def action_toggle_curriculum(self):
            self.query_one("#body").toggle_class("curriculum-open")

        def action_skip(self):
            a, rev = self.current()
            if not a or self.mode == "done":
                return
            eng.save_draft(eng.encounter(a, rev) or a, self.query_one("#answer", Answer).text, rev)
            eng.defer_focus(a, rev, quick)
            self.excluded.add(a.id)
            self.finish("Skipped for now.")

        def action_submit(self):
            a, rev = self.current()
            if not a or self.mode != "answer":
                return
            self.answer = self.query_one("#answer", Answer).text
            try:
                message = self.focus_prompt.submit(self.answer)
            except ValueError as err:
                if self.focus_prompt.practical:
                    self.reveal("Still open", str(err) + "\n\nF8 shows the full checklist.")
                else:
                    self.notify(str(err), timeout=2)
                return
            if message:
                self.finish(message)
            else:
                self.show_feedback()

        def show_feedback(self):
            ans = self.query_one("#answer", Answer)
            ans.disabled = True
            ans.add_class("rating")
            self.mode = "rate"
            self.query_one("#command", Input).display = False
            scale, title, text = self.focus_prompt.feedback()
            if title:
                self.query_one("#prompt", Markdown).display = False
                self.reveal(title, text)
            for n in (1, 2, 3):
                self.query_one(f"#r{n}", Button).label = f"{n} · {scale[n][0]}"
            self.query_one("#rate").add_class("shown")
            self.query_one("#r1" if self.focus_prompt.card and self.focus_prompt.observe else "#r2", Button).focus()

        def action_rate(self, n: int):
            if self.mode == "rate":
                try:
                    self.finish(self.focus_prompt.rate(self.answer, n))
                except ValueError as err:
                    self.notify(str(err), severity="warning")

        @on(Button.Pressed)
        def pressed(self, ev):
            bid = ev.button.id or ""
            if bid.startswith("r") and bid[1:].isdigit():
                self.action_rate(int(bid[1:]))
            elif bid == "more":
                self.action_keep_going()
            elif bid == "quit":
                self.action_save_exit()

        def finish(self, msg):
            self.mode = "done"
            self.active_task = (None, False)
            self.refresh_header()
            self.query_one("#command", Input).display = False
            ans = self.query_one("#answer", Answer)
            ans.display = False
            self.query_one("#rate").remove_class("shown")
            self.query_one("#help").remove_class("shown")
            self.query_one("#meta", Static).update("")
            prompt = self.query_one("#prompt", Markdown)
            prompt.display = True
            prompt.update(msg)
            self.query_one("#task", VerticalScroll).scroll_home(animate=False)
            self.query_one("#done").add_class("shown")
            self.query_one("#more", Button).display = not one and bool(eng.focus_task(review, quick, self.excluded)[0])
            self.query_one("#quit", Button).focus()

        def action_keep_going(self):
            if self.mode != "done" or not self.query_one("#more", Button).display:
                return
            self.active_task = eng.focus_task(review, quick, self.excluded)
            if self.active_task[0]:
                self.show()

        def action_save_exit(self):
            a, rev = self.current()
            if a and self.mode == "answer":
                eng.save_draft(eng.encounter(a, rev) or a, self.query_one("#answer", Answer).text, rev)
            elif a and self.mode == "rate":
                eng.save_draft(eng.encounter(a, rev) or a, self.answer, rev, feedback=True)
            eng.end_session()
            self.exit()

        def action_finish_quit(self):
            self.action_save_exit()

        def check_action(self, action, parameters):
            if action == "rate":
                return self.mode == "rate"
            if action in ("keep_going", "finish_quit"):
                return self.mode == "done"
            return True

    app = Learn()
    if os.environ.get("GROUNDFLOOR_TEST_APP"):
        return app
    try:
        app.run()
    finally:
        if eng.session is not None:
            eng.end_session()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print()
    except BrokenPipeError:
        pass
