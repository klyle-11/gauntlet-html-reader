"""Notes tied to the part of a module they are about, and their export for the CS Learning hub.

The hub reads one kind of notes file ("import from Hypothesis…" in its settings): Hypothesis's JSON export. It finds the
page by the address in the page's "Saved from" comment, which the workbook's build writes, then finds the quoted words.
"""

import datetime as dt
import hashlib
import re
from functools import lru_cache

SAVED_FROM = re.compile(r"<!--\s*Saved from:[ \t]*(\S+)\s.*?-->", re.S)
CONTEXT = 24          # the letters the hub compares either side of a quote
QUOTE = 300           # the longest passage quoted for a note with no selection of its own
TEXT = 9500           # the hub takes 20,000 UTF-16 units a note; a longer one continues in replies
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
    """A section's name in Ground Floor, from its heading on the page."""
    return re.sub(r"^Ground Floor\s*[—–-]\s*", "Ground Floor: ", heading)


def locate(module, unit, prompt="", selection=""):
    """The passage a note is about, as {exact, prefix, suffix}: the selection if the page has those words, else the
    first line of the task that the page has, else the section's heading."""
    lines = plain_lines(module.text)
    flat = squeeze(" ".join(words for words, _ in lines))
    start, heading = 0, module.title
    position = 0
    for words, is_heading in lines:
        if is_heading and unit_name(words) == unit:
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
            "text": text.strip(), **locate(module, unit, prompt, selection)}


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


def utc(at):
    return dt.datetime.fromisoformat(at).astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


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
