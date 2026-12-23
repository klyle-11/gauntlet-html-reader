"""Notes tied to the part of a page they are about, and the two ways they reach the CS Learning hub.

`share` lists them for the file Outline keeps in the hub's folder (hubsync.py). `export` makes one file to import by hand:
Hypothesis's JSON export, which finds a page by the address in its "Saved from" comment, then the quoted words.
"""

import datetime as dt
import hashlib
import re
from functools import lru_cache

from hubsync import stamp

SAVED_FROM = re.compile(r"<!--\s*Saved from:[ \t]*(\S+)\s.*?-->", re.S)
CONTEXT = 24          # the letters the hub compares either side of a quote
QUOTE = 300           # the longest passage quoted for a note with no selection of its own
TEXT = 9500           # the hub takes 20,000 UTF-16 units a note; a longer one continues in replies
LONGEST = 200_000     # and this many through its folder
ANNOTATIONS, BYTES = 5000, 5 * 1024 * 1024


def saved_from(html):
    found = SAVED_FROM.search(html[:8192])
    return found.group(1).replace("%2D%2D", "--") if found else ""


def squeeze(text):
    return re.sub(r"\s+", "", text)


@lru_cache(maxsize=512)
def plain_lines(markdown):
    """[(words as the page shows them, is a heading)] for each line of a module's Markdown."""
    out, fenced = [], False
    for line in markdown.split("\n"):
        if line.lstrip().startswith("```"):
            fenced = not fenced
            continue
        heading = not fenced and bool(re.match(r"#{1,6}\s", line))
        if not fenced:
            if re.match(r"\s*\|[\s:|-]+\|?\s*$", line):
                continue
            line = re.sub(r"^\s*(>\s*)*(#{1,6}\s+|[-*]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+)?", "", line)
            if line.startswith("|"):
                line = re.sub(r"(?<!\\)\|", " ", line).replace("\\|", "|")
            line = re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", line)
            # Take the code out first: what looks like emphasis inside it isn't.
            code = re.findall(r"`([^`]*)`", line)
            line = re.sub(r"`[^`]*`", "\0", line)
            line = re.sub(r"(\*\*|__)(?=\S)(.+?)(?<=\S)\1", r"\2", line)
            line = re.sub(r"(?<![\w*])\*(?=\S)([^*]+?)(?<=\S)\*(?![\w*])", r"\1", line)
            line = re.sub("\0", lambda _: code.pop(0), line)
        if line.strip():
            out.append((line.strip(), heading))
    return out


def unit_name(heading):
    """A section's name in Outline, from its heading on the page."""
    return re.sub(r"^Ground Floor\s*[—–-]\s*", "Ground Floor: ", heading)


def names(words, unit):
    """Whether a heading is the section's own. A section's name may keep the marks around its code."""
    return unit_name(words).replace("`", "") == unit.replace("`", "")


def heading_of(module, unit):
    """The page's own words for a section."""
    return next((words for words, is_heading in plain_lines(module.text) if is_heading and names(words, unit)), unit)


def locate(module, unit, prompt="", selection=""):
    """The passage a note is about, as {exact, prefix, suffix}: the selection if the page has those words, else the
    first line of the task that the page has, else the section's heading."""
    lines = plain_lines(module.text)
    flat = squeeze(" ".join(words for words, _ in lines))
    start, heading = 0, module.title
    position = 0
    for words, is_heading in lines:
        if is_heading and names(words, unit):
            start, heading = position, words
            break
        position += len(squeeze(words))

    def at(words):
        found = flat.find(squeeze(words), start)
        return found if found >= 0 else flat.find(squeeze(words))

    choices = [re.sub(r"\s+", " ", selection).strip()]
    choices += [words[:QUOTE] for words, _ in plain_lines(prompt) if len(squeeze(words)) >= 12]
    exact = next((words for words in choices if words and at(words) >= 0), heading)
    here = at(exact)
    if here < 0:
        return {"exact": exact, "prefix": "", "suffix": ""}
    end = here + len(squeeze(exact))
    return {"exact": exact, "prefix": flat[max(0, here - CONTEXT):here], "suffix": flat[end:end + CONTEXT]}


def make(module, unit, activity, text, selection=""):
    at = dt.datetime.now().isoformat(timespec="microseconds")
    prompt = activity.prompt if activity else ""
    return {"id": hashlib.sha256(f"{at}{unit}{text}{selection}".encode()).hexdigest()[:24], "at": at,
            "module": module.id, "unit": unit, "activity": activity.id if activity else "",
            "text": text.strip(), "selected": bool(selection.strip()), **locate(module, unit, prompt, selection)}


def make_on(place, text, quote=None):
    """A note on a page that isn't one of the gauntlets here: the hub sent its headings."""
    at = dt.datetime.now().isoformat(timespec="microseconds")
    quote = quote or {}
    return {"id": hashlib.sha256(f"{at}{place.page}{text}".encode()).hexdigest()[:24], "at": at, "page": place.page,
            "doc": place.doc, "title": place.title, "heading": place.heading, "slug": place.slug, "text": text.strip(),
            **{k: quote.get(k, "") for k in ("exact", "prefix", "suffix")}}


def change(note, text, edited=None):
    note["text"], note["edited"] = text.strip(), edited or stamp()


def collect(state):
    """Every note in a volume's progress, oldest first: those written on a passage, and the answers with words."""
    found = [{**n, "answer": False} for n in state.get("annotations", [])]
    for n in state.get("notebook", []):
        if n.get("answer", "").strip():
            key = "\n".join((n["at"], n["id"], n["answer"]))
            found.append({"id": hashlib.sha256(key.encode()).hexdigest()[:24], "at": n["at"], "module": n["module"],
                          "unit": n["unit"], "activity": n["id"], "title": n["title"], "prompt": n.get("prompt", ""),
                          "text": n["answer"].strip(), "answer": True})
    return sorted(found, key=lambda n: n["at"])


@lru_cache(maxsize=4096)
def answer_place(text, module_id, unit, prompt):
    """Where an answer goes: the question it answers."""
    return locate(Text(text, module_id), unit, prompt)


class Text:
    """Enough of a module to place words in it, and hashable."""

    def __init__(self, text, title):
        self.text, self.title = text, title


def share(volumes, states, own, answers=True, since=""):
    """(every note as the hub's folder holds it, how many have no page there). `own`: notes on other pages."""
    rows, left, by_title = [], 0, {v.title: v for v in volumes}

    def add(n, kind, page, title, heading, quote):
        rows.append({"id": n["id"], "at": utc(n["at"], "milliseconds"), "edited": n.get("edited") or utc(n["at"], "milliseconds"),
                     "kind": kind, "page": page, "doc": n.get("doc", ""), "title": title, "heading": heading,
                     "slug": n.get("slug", ""), "quote": quote.get("exact", ""), "before": quote.get("prefix", ""),
                     "after": quote.get("suffix", ""), "text": n["text"][:LONGEST]})

    for title, state in states.items():
        volume = by_title.get(title)
        modules = {m.id: m for m in volume.modules} if volume else {}
        for n in collect(state):
            if n["at"] < since or n["answer"] and not answers:
                continue
            module = modules.get(n["module"])
            if not module or not module.page:
                left += 1
                continue
            heading = heading_of(module, n["unit"])
            if n["answer"]:
                activity = volume.by_id().get(n["activity"].split("::")[0])
                quote = answer_place(module.text, module.title, n["unit"], n["prompt"] + "\n" + (activity.prompt if activity else ""))
            else:
                quote = n if n.get("selected", n["exact"] != heading) else {}
            add(n, "answer" if n["answer"] else "note", module.page, f"{module.id} — {module.title}", heading,
                quote if quote.get("exact") != heading else {})
    for n in own:
        if n["at"] >= since:
            add(n, "note", n["page"], n["title"], n["heading"], n)
    return sorted(rows, key=lambda n: (n["at"], n["id"])), left


def utc(at, precision="seconds"):
    when = dt.datetime.fromisoformat(at)
    return stamp(when) if precision == "milliseconds" else stamp(when.replace(microsecond=0))


def export(volumes, states):
    """(what the hub imports, how many notes went in, how many have no page to go on)."""
    rows, count, left = [], 0, 0
    by_title = {v.title: v for v in volumes}
    for title, state in states.items():
        volume = by_title.get(title)
        modules = {m.id: m for m in volume.modules} if volume else {}
        activities = volume.by_id() if volume else {}
        for n in collect(state):
            module = modules.get(n["module"])
            if not module or not module.address:
                left += 1
                continue
            if n["answer"]:
                activity = activities.get(n["activity"].split("::")[0])
                place = locate(module, n["unit"], n["prompt"] + "\n" + (activity.prompt if activity else ""))
            else:
                place = {k: n[k] for k in ("exact", "prefix", "suffix")}
            count += 1
            parts = [n["text"][i:i + TEXT] for i in range(0, len(n["text"]), TEXT)] or [""]
            for i, text in enumerate(parts):
                row = {"id": n["id"] + (f"-{i}" if i else ""), "created": utc(n["at"]), "uri": module.address,
                       "text": text, "tags": [], "target": [{"source": module.address}]}
                if i:
                    row["references"] = [n["id"]]
                else:
                    row["target"][0]["selector"] = [{"type": "TextQuoteSelector", **place}]
                rows.append(row)
    if len(rows) > ANNOTATIONS:
        raise ValueError(f"The hub takes {ANNOTATIONS} notes in one file. There are {len(rows)}.")
    return {"annotations": rows}, count, left
