#!/usr/bin/env python3
"""Static checks for the Deutsch C1 Trainer. Run from the repository root:

    python3 scripts/validate.py

Used by .github/workflows/ci.yml. Uses only the standard library.
Checks, over the files tracked by git (plus new, not yet ignored files):
  1. No copyrighted reference material is committed (reference/ folder).
  2. Every .json file parses.
  3. Every local link in .html files is relative and points to an existing
     file, so the site works from a subpath (username.github.io/repo-name/).
  4. Every deck in data/decks/ matches the card schema, is listed in
     data/decks/index.json, and card ids and fronts are unique across decks.
  5. Every exercise set in data/exercises/ matches the item schema and is
     listed in data/exercises/index.json.

  6. Every reading text in data/reading/ is listed in data/reading/index.json,
     marks only existing cards and has its three exercise blocks.

The schemas are documented in README.md.
"""
import glob
import json
import os
import re
import subprocess
import sys
from urllib.parse import unquote, urlsplit

# Folders that must never be committed (third-party, private-use-only files).
FORBIDDEN_PREFIXES = ("reference/",)

LINK_RE = re.compile(r"""(?:href|src)\s*=\s*["']([^"']+)["']""", re.IGNORECASE)
GAP_RE = re.compile(r"\{([^{}]*)\}")
COLORS = {"lavender", "mint", "peach", "sky", "rose", "butter"}
LEVELS = {"B1", "B2", "C1"}
CARD_REQUIRED = ("id", "type", "level", "front", "back")
CARD_OPTIONAL = ("hint", "example", "note")
# ASCII stand-ins for umlauts that should never appear in German text.
ASCII_UMLAUT_RE = re.compile(r"\b(fuer|ueber|koennen|moeglich|waehrend|gegenueber|grosse[nrms]?)\b", re.IGNORECASE)


def tracked_files():
    out = subprocess.run(
        ["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
        check=True, stdout=subprocess.PIPE,
    ).stdout.decode("utf-8")
    return [f for f in out.split("\0") if f and os.path.exists(f)]


def check_forbidden(files, errors):
    for f in files:
        if f.startswith(FORBIDDEN_PREFIXES):
            errors.append(f"{f}: must not be committed (copyrighted reference material)")


def check_json(files, errors):
    for f in files:
        if not f.endswith(".json"):
            continue
        try:
            with open(f, encoding="utf-8") as fh:
                json.load(fh)
        except (ValueError, OSError) as exc:
            errors.append(f"{f}: invalid JSON ({exc})")


def check_links(files, errors):
    for f in files:
        if not f.endswith(".html"):
            continue
        with open(f, encoding="utf-8") as fh:
            html = fh.read()
        for link in LINK_RE.findall(html):
            parts = urlsplit(link)
            if parts.scheme or link.startswith(("#", "//")):
                continue  # external link or same-page anchor
            if link.startswith("/"):
                errors.append(f"{f}: link '{link}' is absolute; use a relative path")
                continue
            target = os.path.normpath(os.path.join(os.path.dirname(f), unquote(parts.path)))
            if not os.path.exists(target):
                errors.append(f"{f}: link '{link}' points to a missing file")


def load(path, errors):
    try:
        with open(path, encoding="utf-8") as fh:
            return json.load(fh)
    except (ValueError, OSError):
        return None  # already reported by check_json, or missing


def text_ok(value):
    return isinstance(value, str) and value.strip() == value and value != ""


def check_listing(folder, key, errors):
    """The index file must list exactly the data files in its folder."""
    index = load(f"{folder}/index.json", errors)
    if not isinstance(index, dict) or not isinstance(index.get(key), list):
        errors.append(f"{folder}/index.json: must be an object with a '{key}' list")
        return []
    listed = index[key]
    present = sorted(os.path.basename(p) for p in glob.glob(f"{folder}/*.json") if not p.endswith("index.json"))
    for name in listed:
        if name not in present:
            errors.append(f"{folder}/index.json: lists '{name}', which does not exist")
    for name in present:
        if name not in listed:
            errors.append(f"{folder}/{name}: not listed in {folder}/index.json")
    return [f"{folder}/{name}" for name in listed if name in present]


def check_header(path, data, group_key, errors):
    for field in ("id", "title", "description"):
        if not text_ok(data.get(field)):
            errors.append(f"{path}: '{field}' must be a non-empty string")
    if data.get("id") != os.path.splitext(os.path.basename(path))[0]:
        errors.append(f"{path}: 'id' must equal the file name without .json")
    if data.get("color") not in COLORS:
        errors.append(f"{path}: 'color' must be one of {sorted(COLORS)}")
    groups = data.get(group_key)
    if not isinstance(groups, dict) or not groups:
        errors.append(f"{path}: '{group_key}' must be a non-empty object")
        return {}
    return groups


def check_decks(errors):
    seen_ids, seen_fronts, total = {}, {}, 0
    for path in check_listing("data/decks", "decks", errors):
        deck = load(path, errors)
        if not isinstance(deck, dict):
            continue
        types = check_header(path, deck, "types", errors)
        cards = deck.get("cards")
        if not isinstance(cards, list) or not cards:
            errors.append(f"{path}: 'cards' must be a non-empty list")
            continue
        used_types = set()
        for i, card in enumerate(cards):
            where = f"{path}: card {card.get('id', '#' + str(i + 1))}" if isinstance(card, dict) else f"{path}: card #{i + 1}"
            if not isinstance(card, dict):
                errors.append(f"{where}: must be an object")
                continue
            for field in CARD_REQUIRED:
                if not text_ok(card.get(field)):
                    errors.append(f"{where}: '{field}' must be a non-empty string without leading or trailing spaces")
            for field in CARD_OPTIONAL:
                if field in card and not text_ok(card[field]):
                    errors.append(f"{where}: '{field}', when present, must be a non-empty string")
            for field in card:
                if field not in CARD_REQUIRED + CARD_OPTIONAL:
                    errors.append(f"{where}: unknown field '{field}'")
            if card.get("type") not in types:
                errors.append(f"{where}: type '{card.get('type')}' is not defined in the deck's 'types'")
            used_types.add(card.get("type"))
            if card.get("level") not in LEVELS:
                errors.append(f"{where}: level must be one of {sorted(LEVELS)}")
            for field in ("front", "back", "example", "note"):
                if ASCII_UMLAUT_RE.search(str(card.get(field, ""))):
                    errors.append(f"{where}: '{field}' seems to use ae/oe/ue/ss instead of an umlaut or ß")
            cid, front = card.get("id"), card.get("front")
            if cid in seen_ids:
                errors.append(f"{where}: id already used in {seen_ids[cid]}")
            seen_ids[cid] = path
            if front in seen_fronts:
                errors.append(f"{where}: front '{front}' already used by {seen_fronts[front]} (Anki would merge them)")
            seen_fronts[front] = f"{cid} in {path}"
        for t in types:
            if t not in used_types:
                errors.append(f"{path}: type '{t}' has no cards")
        total += len(cards)
    return total


def check_exercises(errors):
    seen_ids, total = {}, 0
    for path in check_listing("data/exercises", "sets", errors):
        ex = load(path, errors)
        if not isinstance(ex, dict):
            continue
        categories = check_header(path, ex, "categories", errors)
        if ex.get("mode") not in ("ending", "word", "transform"):
            errors.append(f"{path}: 'mode' must be 'ending', 'word' or 'transform'")
        items = ex.get("items")
        if not isinstance(items, list) or not items:
            errors.append(f"{path}: 'items' must be a non-empty list")
            continue
        used = set()
        for i, item in enumerate(items):
            where = f"{path}: item {item.get('id', '#' + str(i + 1))}" if isinstance(item, dict) else f"{path}: item #{i + 1}"
            if not isinstance(item, dict):
                errors.append(f"{where}: must be an object")
                continue
            for field in ("id", "category", "text", "explanation"):
                if not text_ok(item.get(field)):
                    errors.append(f"{where}: '{field}' must be a non-empty string")
            if ex.get("mode") == "transform" and not text_ok(item.get("source")):
                errors.append(f"{where}: 'source' (the sentence to rewrite) is required in a transform set")
            if item.get("id") in seen_ids:
                errors.append(f"{where}: id already used in {seen_ids[item.get('id')]}")
            seen_ids[item.get("id")] = path
            if item.get("category") not in categories:
                errors.append(f"{where}: category '{item.get('category')}' is not defined in 'categories'")
            used.add(item.get("category"))
            text = str(item.get("text", ""))
            gaps = GAP_RE.findall(text)
            if not gaps:
                errors.append(f"{where}: 'text' has no {{gap}}")
            if "{" in GAP_RE.sub("", text) or "}" in GAP_RE.sub("", text):
                errors.append(f"{where}: unbalanced braces in 'text'")
            answers = [a.strip() for gap in gaps for a in gap.split("|")]
            if any(a == "" for a in answers):
                errors.append(f"{where}: empty answer in a gap (write {{-}} for 'no ending')")
            choices = item.get("choices")
            if choices is not None:
                if not isinstance(choices, list) or len(choices) < 2 or len(set(choices)) != len(choices):
                    errors.append(f"{where}: 'choices' must be a list of at least two different strings")
                else:
                    for gap in gaps:
                        hits = [c for c in choices if c in [a.strip() for a in gap.split("|")]]
                        if len(hits) != 1:
                            errors.append(f"{where}: exactly one of 'choices' must be correct for gap {{{gap}}}")
        for c in categories:
            if c not in used:
                errors.append(f"{path}: category '{c}' has no items")
        total += len(items)
    return total


def check_writing(errors):
    """Writing prompts: unique ids, a known type, a title, a task and at least two guiding points."""
    path = "data/writing/prompts.json"
    data = load(path, errors)
    if not isinstance(data, dict) or not isinstance(data.get("types"), dict) or not isinstance(data.get("prompts"), list):
        errors.append(f"{path}: must contain a 'types' object and a 'prompts' list")
        return 0
    seen = set()
    for i, prompt in enumerate(data["prompts"]):
        where = f"{path}: prompt {i + 1}"
        if not isinstance(prompt, dict):
            errors.append(f"{where}: must be an object")
            continue
        pid = prompt.get("id")
        if not text_ok(pid) or pid in seen:
            errors.append(f"{where}: id missing or used twice")
        seen.add(pid)
        if prompt.get("type") not in data["types"]:
            errors.append(f"{where}: unknown type {prompt.get('type')!r}")
        for key in ("title", "task"):
            if not text_ok(prompt.get(key)):
                errors.append(f"{where}: '{key}' is missing or has stray spaces")
        points = prompt.get("points")
        if not isinstance(points, list) or len(points) < 2 or not all(text_ok(p) for p in points):
            errors.append(f"{where}: 'points' must list at least two guiding questions")
    return len(data["prompts"])


MARK_RE = re.compile(r"\[\[([^\[\]|]+)\|([^\[\]|]+)\]\]")


def check_gap_item(where, item, errors):
    """A gap sentence as used in the reading exercises: text with {gaps}, an explanation, optional choices/source."""
    for field in ("text", "explanation"):
        if not text_ok(item.get(field)):
            errors.append(f"{where}: '{field}' must be a non-empty string")
    if "source" in item and not text_ok(item["source"]):
        errors.append(f"{where}: 'source', when present, must be a non-empty string")
    gaps = GAP_RE.findall(str(item.get("text", "")))
    if not gaps:
        errors.append(f"{where}: 'text' has no {{gap}}")
    if any(a.strip() == "" for gap in gaps for a in gap.split("|")):
        errors.append(f"{where}: empty answer in a gap")
    choices = item.get("choices")
    if choices is not None:
        if not isinstance(choices, list) or len(choices) < 2 or len(set(choices)) != len(choices):
            errors.append(f"{where}: 'choices' must be a list of at least two different strings")
        else:
            for gap in gaps:
                if len([c for c in choices if c in [a.strip() for a in gap.split("|")]]) != 1:
                    errors.append(f"{where}: exactly one of 'choices' must be correct for gap {{{gap}}}")


def check_reading(errors):
    """Reading texts: header, marked expressions that point to existing cards, and three exercise blocks."""
    card_ids = set()
    for path in glob.glob("data/decks/*.json"):
        deck = load(path, errors)
        if isinstance(deck, dict) and isinstance(deck.get("cards"), list):
            card_ids.update(c.get("id") for c in deck["cards"] if isinstance(c, dict))
    seen, total = set(), 0
    for path in check_listing("data/reading", "texts", errors):
        essay = load(path, errors)
        if not isinstance(essay, dict):
            continue
        for field in ("id", "title", "description", "text"):
            if not text_ok(essay.get(field)):
                errors.append(f"{path}: '{field}' must be a non-empty string")
        if essay.get("id") != os.path.splitext(os.path.basename(path))[0]:
            errors.append(f"{path}: 'id' must equal the file name without .json")
        if essay.get("color") not in COLORS:
            errors.append(f"{path}: 'color' must be one of {sorted(COLORS)}")
        if not isinstance(essay.get("minutes"), int) or essay["minutes"] < 1:
            errors.append(f"{path}: 'minutes' must be a positive whole number")
        text = str(essay.get("text", ""))
        marks = MARK_RE.findall(text)
        if len(marks) < 5:
            errors.append(f"{path}: the text must mark at least five card expressions as [[wording|card-id]]")
        for wording, cid in marks:
            if cid not in card_ids:
                errors.append(f"{path}: [[{wording}|{cid}]] points to a card that does not exist")
        rest = MARK_RE.sub("", text)
        if "[[" in rest or "]]" in rest or "{" in rest or "}" in rest:
            errors.append(f"{path}: stray [[ ]] or braces in 'text'")
        if ASCII_UMLAUT_RE.search(text):
            errors.append(f"{path}: 'text' seems to use ae/oe/ue/ss instead of an umlaut or ß")
        for key in ("comprehension", "grammar", "vocabulary"):
            items = essay.get(key)
            if not isinstance(items, list) or len(items) < 3:
                errors.append(f"{path}: '{key}' must list at least three questions")
                continue
            for i, item in enumerate(items):
                where = f"{path}: {key} {item.get('id', '#' + str(i + 1))}" if isinstance(item, dict) else f"{path}: {key} #{i + 1}"
                if not isinstance(item, dict):
                    errors.append(f"{where}: must be an object")
                    continue
                iid = item.get("id")
                if not text_ok(iid) or iid in seen:
                    errors.append(f"{where}: id missing or used twice")
                seen.add(iid)
                total += 1
                if key == "comprehension":
                    for field in ("question", "explanation"):
                        if not text_ok(item.get(field)):
                            errors.append(f"{where}: '{field}' must be a non-empty string")
                    options = item.get("options")
                    if not isinstance(options, list) or len(options) < 3 or len(set(options)) != len(options) \
                            or not all(text_ok(o) for o in options):
                        errors.append(f"{where}: 'options' must list at least three different answers")
                    elif not isinstance(item.get("answer"), int) or not 0 <= item["answer"] < len(options):
                        errors.append(f"{where}: 'answer' must be the index of the right option")
                else:
                    check_gap_item(where, item, errors)
                    if key == "vocabulary" and "choices" not in item:
                        errors.append(f"{where}: vocabulary questions need 'choices'")
    return total


def main():
    os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
    files = tracked_files()
    errors = []
    check_forbidden(files, errors)
    check_json(files, errors)
    check_links(files, errors)
    cards = check_decks(errors)
    items = check_exercises(errors)
    prompts = check_writing(errors)
    questions = check_reading(errors)
    if errors:
        print(f"{len(errors)} problem(s) found:\n")
        for e in errors:
            print("  - " + e)
        return 1
    print(f"OK: {len(files)} files checked, {cards} flashcards, {items} exercise sentences, {prompts} writing prompts, "
          f"{questions} reading questions.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
