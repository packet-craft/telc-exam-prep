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
  7. Every lesson in data/lessons/ is listed in data/lessons/index.json, has
     the steps a lesson needs, and refers only to existing cards and texts;
     every card belongs to a lesson; recorded audio matches the lesson text.
  8. Every model test in data/tests/ and every training track in data/training/
     is listed in its index.json and has the parts, counts and text lengths of
     the exam (see scripts/validate_exam.py).

The schemas are documented in README.md.
"""
import glob
import hashlib
import json
import os
import re
import subprocess
import sys
from urllib.parse import unquote, urlsplit

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import validate_exam  # noqa: E402

# Folders that must never be committed (third-party, private-use-only files).
FORBIDDEN_PREFIXES = ("reference/",)

LINK_RE = re.compile(r"""(?:href|src)\s*=\s*["']([^"']+)["']""", re.IGNORECASE)
GAP_RE = re.compile(r"\{([^{}]*)\}")
COLORS = {"lavender", "mint", "peach", "sky", "rose", "butter"}
LEVELS = {"B1", "B2", "C1"}
CARD_REQUIRED = ("id", "type", "level", "front", "back", "lesson")
CARD_OPTIONAL = ("hint", "example", "note")
# Spoken-language information: English meaning, register, one sentence on where it is used, everyday alternatives.
CARD_SPOKEN = ("en", "ta", "register", "usage", "alt")
# Step types that explain something and therefore must say what English and Tamil do in the same place.
BRIDGE_REQUIRED = ("grammatik", "muendlich", "aussprache")
REGISTERS = ("gesprochen", "neutral", "geschrieben")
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
            for field in ("en", "usage"):
                if not text_ok(card.get(field)):
                    errors.append(f"{where}: '{field}' must be a non-empty string")
            if not validate_exam.tamil_ok(card.get("ta")):
                errors.append(f"{where}: 'ta' must be the Tamil equivalent, written in Tamil")
            if len(str(card.get("usage", ""))) > 160:
                errors.append(f"{where}: 'usage' is longer than 160 characters")
            if card.get("register") not in REGISTERS:
                errors.append(f"{where}: 'register' must be one of {REGISTERS}")
            alt = card.get("alt")
            if not isinstance(alt, list) or not all(text_ok(a) for a in alt) or len(alt) > 3:
                errors.append(f"{where}: 'alt' must be a list of up to three everyday alternatives (may be empty)")
            elif card.get("register") == "geschrieben" and not alt:
                errors.append(f"{where}: a card marked 'geschrieben' needs at least one spoken alternative in 'alt'")
            for field in card:
                if field not in CARD_REQUIRED + CARD_OPTIONAL + CARD_SPOKEN:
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
        validate_exam.check_bridges(path, deck.get("bruecken"), types, "type", errors)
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
        validate_exam.check_bridges(path, ex.get("bruecken"), categories, "category", errors)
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


def check_choice_item(where, item, errors, least=3):
    for field in ("question", "explanation"):
        if not text_ok(item.get(field)):
            errors.append(f"{where}: '{field}' must be a non-empty string")
    options = item.get("options")
    if not isinstance(options, list) or len(options) < least or len(set(options)) != len(options) \
            or not all(text_ok(o) for o in options):
        errors.append(f"{where}: 'options' must list at least {least} different answers")
    elif not isinstance(item.get("answer"), int) or isinstance(item.get("answer"), bool) \
            or not 0 <= item["answer"] < len(options):
        errors.append(f"{where}: 'answer' must be the index of the right option")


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
                    check_choice_item(where, item, errors)
                else:
                    check_gap_item(where, item, errors)
                    if key == "vocabulary" and "choices" not in item:
                        errors.append(f"{where}: vocabulary questions need 'choices'")
    return total

STEP_TYPES = ("story", "karten", "lesen", "grammatik", "luecken", "hoeren", "diktat", "sprachbausteine",
              "aussprache", "sprechen", "schreiben", "zuordnen", "satzbau", "alltag", "wortschatz", "spiel", "muendlich")
# Every lesson needs at least one step of each of these kinds.
STEP_REQUIRED = ("story", "karten", "lesen", "grammatik", "hoeren", "sprachbausteine", "aussprache",
                 "sprechen", "schreiben", "alltag", "muendlich", "spiel")
GAMES = ("memory", "wortsalat", "blitz")
SPOKEN_USAGE = ("haeufig", "teilweise", "selten")
# Every card of a lesson must be put to work in at least this many of its steps (the card preview does not count).
MIN_CARD_USES = 2
NUMBERED_GAP_RE = re.compile(r"\{(\d+)\}")


def strings(value):
    """Every string inside a JSON value."""
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for v in value.values():
            yield from strings(v)
    elif isinstance(value, list):
        for v in value:
            yield from strings(v)


def text_list(value, least=1):
    return isinstance(value, list) and len(value) >= least and all(text_ok(v) for v in value)


def audio_texts(lesson):
    """The texts of a lesson that can have a recording: key -> text. Shared with scripts/generate_audio.py."""
    out = {}
    for step in lesson.get("steps", []):
        key = f"{lesson.get('id')}/{step.get('id')}"
        if step.get("type") == "hoeren":
            out[key] = "\n".join(f"{line.get('speaker')}: {line.get('text')}" for line in step.get("transcript", []))
        elif step.get("type") == "aussprache":
            for i, item in enumerate(step.get("items", [])):
                out[f"{key}/{i}"] = item.get("text", "")
        elif step.get("type") == "diktat":
            for i, sentence in enumerate(step.get("sentences", [])):
                out[f"{key}/{i}"] = sentence
    return out


def check_step(where, step, lesson_id, card_lesson, reading_ids, errors):
    kind = step.get("type")

    def need_text(*fields):
        for field in fields:
            if not text_ok(step.get(field)):
                errors.append(f"{where}: '{field}' must be a non-empty string")

    def check_cards(field, least, own=True):
        ids = step.get(field)
        if not isinstance(ids, list) or len(ids) < least or len(set(ids)) != len(ids):
            errors.append(f"{where}: '{field}' must list at least {least} different card ids")
            return
        for cid in ids:
            if cid not in card_lesson:
                errors.append(f"{where}: card '{cid}' does not exist")
            elif own and card_lesson[cid] != lesson_id:
                errors.append(f"{where}: card '{cid}' belongs to lesson '{card_lesson[cid]}', not to this one")

    def check_marks(text):
        for wording, cid in MARK_RE.findall(text):
            if cid not in card_lesson:
                errors.append(f"{where}: [[{wording}|{cid}]] points to a card that does not exist")
        rest = MARK_RE.sub("", text)
        if "[[" in rest or "]]" in rest or "{" in rest or "}" in rest:
            errors.append(f"{where}: stray [[ ]] or braces in 'text'")

    def check_items(least, choice_least=2):
        items = step.get("items")
        if not isinstance(items, list) or len(items) < least:
            errors.append(f"{where}: 'items' must list at least {least} tasks")
            return
        for i, item in enumerate(items):
            w = f"{where} item {i + 1}"
            if not isinstance(item, dict):
                errors.append(f"{w}: must be an object")
            elif "options" in item:
                check_choice_item(w, item, errors, choice_least)
            else:
                check_gap_item(w, item, errors)

    if "uses" in step:
        check_cards("uses", 1)
    if "bruecke" in step:
        validate_exam.check_bridge(where, step["bruecke"], errors)
    elif kind in BRIDGE_REQUIRED:
        errors.append(f"{where}: a '{kind}' step needs a 'bruecke' (the same idea in English and Tamil)")
    if "sagmal" in step and not text_ok(step["sagmal"]):
        errors.append(f"{where}: 'sagmal', when present, must be a non-empty string")
    for i, item in enumerate([x for f in ("items", "words") if isinstance(step.get(f), list) for x in step[f]]):
        if isinstance(item, dict) and "card" in item and card_lesson.get(item["card"]) != lesson_id:
            errors.append(f"{where} item {i + 1}: 'card' must be the id of a card of this lesson")

    if kind == "story":
        need_text("text")
        check_marks(str(step.get("text", "")))
    elif kind == "wortschatz":
        check_items(6)
        if not all(isinstance(i, dict) and "card" in i for i in step.get("items") or []):
            errors.append(f"{where}: every item needs 'card', the id of the card it practises")
    elif kind == "muendlich":
        need_text("intro")
        tips = step.get("tips")
        if not isinstance(tips, list) or len(tips) < 3 or not all(
                isinstance(t, dict) and all(text_ok(t.get(f)) for f in ("tip", "text", "steif", "locker")) for t in tips):
            errors.append(f"{where}: 'tips' must list at least three objects with 'tip', 'text', 'steif' and 'locker'")
        check_items(3)
    elif kind == "spiel":
        game = step.get("game")
        if game not in GAMES:
            errors.append(f"{where}: 'game' must be one of {GAMES}")
        elif game == "memory":
            pairs = step.get("pairs")
            if not isinstance(pairs, list) or not 5 <= len(pairs) <= 8 or not all(text_list(p, 2) and len(p) == 2 for p in pairs):
                errors.append(f"{where}: 'pairs' must list five to eight [a, b] pairs")
            elif len({x for p in pairs for x in p}) != 2 * len(pairs):
                errors.append(f"{where}: every side of 'pairs' must be different")
        elif game == "wortsalat":
            words = step.get("words")
            if not isinstance(words, list) or len(words) < 5 or not all(
                    isinstance(w, dict) and text_ok(w.get("hint")) and re.fullmatch(r"[A-Za-zÄÖÜäöüß]{5,}", str(w.get("word", ""))) for w in words):
                errors.append(f"{where}: 'words' must list at least five objects with a one-word 'word' (five letters or more) and a 'hint'")
        elif game == "blitz":
            need_text("prompt")
            items = step.get("items")
            if not isinstance(items, list) or len(items) < 8:
                errors.append(f"{where}: 'items' must list at least eight quick questions")
            else:
                for i, item in enumerate(items):
                    options = item.get("options") if isinstance(item, dict) else None
                    if not isinstance(item, dict) or not text_ok(item.get("text")) or not text_list(options, 2) or len(options) > 3 \
                            or len(set(options)) != len(options) or not isinstance(item.get("answer"), int) \
                            or not 0 <= item["answer"] < len(options):
                        errors.append(f"{where} item {i + 1}: needs 'text', two or three different 'options' and 'answer' (index)")
    elif kind == "karten":
        check_cards("preview", 4)
    elif kind == "lesen":
        if step.get("text") not in reading_ids:
            errors.append(f"{where}: 'text' must name a reading text in data/reading/")
    elif kind == "grammatik":
        need_text("explanation")
        rules = step.get("rules")
        if not isinstance(rules, list) or len(rules) < 3 or not all(
                isinstance(r, dict) and text_ok(r.get("rule")) and text_ok(r.get("example")) for r in rules):
            errors.append(f"{where}: 'rules' must list at least three objects with 'rule' and 'example'")
        table = step.get("table")
        if table is not None:
            rows = table.get("rows") if isinstance(table, dict) else None
            if not isinstance(rows, list) or not rows or not all(text_list(r, 2) for r in rows) \
                    or len({len(r) for r in rows}) != 1:
                errors.append(f"{where}: 'table.rows' must be rows of equal length with at least two cells")
            elif "head" in table and (not text_list(table["head"]) or len(table["head"]) != len(rows[0])):
                errors.append(f"{where}: 'table.head' must have one entry per column")
        check_items(6)
        spoken = step.get("spoken")
        if not isinstance(spoken, dict) or spoken.get("usage") not in SPOKEN_USAGE or not text_ok(spoken.get("text")):
            errors.append(f"{where}: 'spoken' must say how the structure lives in spoken German: 'usage' {SPOKEN_USAGE} and 'text'")
        else:
            alts = spoken.get("alternatives", [])
            if not isinstance(alts, list) or not all(
                    isinstance(a, dict) and text_ok(a.get("written")) and text_ok(a.get("spoken")) for a in alts):
                errors.append(f"{where}: 'spoken.alternatives' must list objects with 'written' and 'spoken'")
            elif len(alts) < 2:
                errors.append(f"{where}: 'spoken.alternatives' must give at least two written/spoken pairs")
    elif kind == "luecken":
        check_items(4)
    elif kind == "hoeren":
        need_text("intro")
        speakers = step.get("speakers")
        if not isinstance(speakers, dict) or not speakers or not all(
                isinstance(v, dict) and text_ok(v.get("name")) and v.get("voice") in ("m", "f") for v in speakers.values()):
            errors.append(f"{where}: 'speakers' must map a key to an object with 'name' and 'voice' (m or f)")
            speakers = {}
        lines = step.get("transcript")
        if not isinstance(lines, list) or not lines or not all(
                isinstance(l, dict) and l.get("speaker") in speakers and text_ok(l.get("text")) for l in lines):
            errors.append(f"{where}: 'transcript' must list objects with a known 'speaker' and a 'text'")
        elif sum(len(l["text"].split()) for l in lines) < 150:
            errors.append(f"{where}: the transcript is shorter than 150 words")
        check_items(4)
    elif kind == "diktat":
        if not text_list(step.get("sentences"), 2):
            errors.append(f"{where}: 'sentences' must list at least two sentences")
    elif kind == "sprachbausteine":
        need_text("text")
        gaps = step.get("gaps")
        numbers = [int(n) for n in NUMBERED_GAP_RE.findall(str(step.get("text", "")))]
        if not isinstance(gaps, list) or len(gaps) < 6:
            errors.append(f"{where}: 'gaps' must list at least six gaps")
        elif numbers != list(range(1, len(gaps) + 1)):
            errors.append(f"{where}: the text must contain the gaps {{1}} to {{{len(gaps)}}} once each, in order")
        else:
            for i, gap in enumerate(gaps):
                w = f"{where} gap {i + 1}"
                options = gap.get("options") if isinstance(gap, dict) else None
                if not text_list(options, 3) or len(set(options)) != len(options):
                    errors.append(f"{w}: 'options' must list at least three different words")
                elif not isinstance(gap.get("answer"), int) or not 0 <= gap["answer"] < len(options):
                    errors.append(f"{w}: 'answer' must be the index of the right option")
                if not isinstance(gap, dict) or not text_ok(gap.get("explanation")):
                    errors.append(f"{w}: 'explanation' must be a non-empty string")
    elif kind == "aussprache":
        need_text("focus", "explanation")
        items = step.get("items")
        if not isinstance(items, list) or len(items) < 6 or not all(isinstance(i, dict) and text_ok(i.get("text")) for i in items):
            errors.append(f"{where}: 'items' must list at least six objects with a 'text'")
    elif kind == "sprechen":
        need_text("task")
        if not text_list(step.get("points"), 2):
            errors.append(f"{where}: 'points' must list at least two guiding questions")
        if not text_list(step.get("phrases"), 3):
            errors.append(f"{where}: 'phrases' must list at least three useful phrases")
        check_cards("cards", 3)
    elif kind == "schreiben":
        need_text("task", "model")
        if not text_list(step.get("points"), 2):
            errors.append(f"{where}: 'points' must list at least two guiding questions")
        check_cards("cards", 4)
    elif kind == "zuordnen":
        pairs = step.get("pairs")
        if not isinstance(pairs, list) or len(pairs) < 4 or not all(text_list(p, 2) and len(p) == 2 for p in pairs):
            errors.append(f"{where}: 'pairs' must list at least four [left, right] pairs")
        elif len({p[0] for p in pairs}) != len(pairs) or len({p[1] for p in pairs}) != len(pairs):
            errors.append(f"{where}: every entry of 'pairs' must be different")
    elif kind == "satzbau":
        items = step.get("items")
        if not isinstance(items, list) or len(items) < 3:
            errors.append(f"{where}: 'items' must list at least three sentences")
        else:
            for i, item in enumerate(items):
                if not isinstance(item, dict) or not text_list(item.get("parts"), 3) or not text_ok(item.get("explanation")):
                    errors.append(f"{where} item {i + 1}: needs 'parts' (three or more, in the right order) and an 'explanation'")
                elif len(set(item["parts"])) != len(item["parts"]):
                    errors.append(f"{where} item {i + 1}: two parts are identical, so the order would be ambiguous")
    elif kind == "alltag":
        need_text("text")


def card_uses(lesson, readings):
    """In which steps of a lesson each card is put to work: card id -> list of step ids (the card preview does not count)."""
    out = {}
    for step in lesson.get("steps", []):
        if not isinstance(step, dict) or step.get("type") == "karten":
            continue
        ids = set(step.get("uses") or []) | set(step.get("cards") or [])
        for item in [x for f in ("items", "words") if isinstance(step.get(f), list) for x in step[f]]:
            if isinstance(item, dict) and item.get("card"):
                ids.add(item["card"])
        if step.get("type") == "story":
            ids |= {cid for _, cid in MARK_RE.findall(str(step.get("text", "")))}
        if step.get("type") == "lesen":
            ids |= {cid for _, cid in MARK_RE.findall(str(readings.get(step.get("text"), "")))}
        for cid in ids:
            out.setdefault(cid, []).append(step.get("id"))
    return out


def check_lessons(errors):
    """Lessons: header, steps, references to cards and reading texts, and the card-to-lesson mapping."""
    card_lesson = {}
    for path in glob.glob("data/decks/*.json"):
        deck = load(path, errors)
        if isinstance(deck, dict) and isinstance(deck.get("cards"), list):
            card_lesson.update((c.get("id"), c.get("lesson")) for c in deck["cards"] if isinstance(c, dict))
    reading_ids = {os.path.splitext(os.path.basename(p))[0] for p in glob.glob("data/reading/*.json")} - {"index"}
    readings = {}
    for rid in reading_ids:
        try:
            with open(f"data/reading/{rid}.json", encoding="utf-8") as fh:
                readings[rid] = json.load(fh).get("text", "")
        except (ValueError, AttributeError):
            pass
    lesson_ids, read_in, lessons = [], {}, []
    for path in check_listing("data/lessons", "lessons", errors):
        lesson = load(path, errors)
        if not isinstance(lesson, dict):
            continue
        lessons.append(lesson)
        lesson_ids.append(lesson.get("id"))
        for field in ("id", "title", "topic", "description", "grammar"):
            if not text_ok(lesson.get(field)):
                errors.append(f"{path}: '{field}' must be a non-empty string")
        if lesson.get("id") != os.path.splitext(os.path.basename(path))[0]:
            errors.append(f"{path}: 'id' must equal the file name without .json")
        if lesson.get("color") not in COLORS:
            errors.append(f"{path}: 'color' must be one of {sorted(COLORS)}")
        if not isinstance(lesson.get("minutes"), int) or lesson["minutes"] < 1:
            errors.append(f"{path}: 'minutes' must be a positive whole number")
        if not text_list(lesson.get("goals"), 3):
            errors.append(f"{path}: 'goals' must list at least three learning goals")
        for text in strings(lesson):
            if ASCII_UMLAUT_RE.search(text):
                errors.append(f"{path}: '{text[:40]}…' seems to use ae/oe/ue/ss instead of an umlaut or ß")
        steps = lesson.get("steps")
        if not isinstance(steps, list) or len(steps) < 10:
            errors.append(f"{path}: 'steps' must list at least ten steps")
            continue
        seen, kinds = set(), []
        for i, step in enumerate(steps):
            where = f"{path}: step {step.get('id', '#' + str(i + 1))}" if isinstance(step, dict) else f"{path}: step #{i + 1}"
            if not isinstance(step, dict):
                errors.append(f"{where}: must be an object")
                continue
            sid = step.get("id")
            if not text_ok(sid) or not re.fullmatch(r"[a-z0-9-]+", sid) or sid in seen or sid in ("start", "ende"):
                errors.append(f"{where}: 'id' must be unique in the lesson and use only a-z, 0-9 and -")
            seen.add(sid)
            if not text_ok(step.get("title")):
                errors.append(f"{where}: 'title' must be a non-empty string")
            if "minutes" in step and (not isinstance(step["minutes"], int) or step["minutes"] < 1):
                errors.append(f"{where}: 'minutes', when present, must be a positive whole number")
            if step.get("type") not in STEP_TYPES:
                errors.append(f"{where}: unknown type {step.get('type')!r}")
                continue
            kinds.append(step["type"])
            check_step(where, step, lesson.get("id"), card_lesson, reading_ids, errors)
            if step["type"] == "lesen" and step.get("text") in reading_ids:
                if step["text"] in read_in:
                    errors.append(f"{where}: reading text '{step['text']}' is already used in {read_in[step['text']]}")
                read_in[step["text"]] = path
        for kind in STEP_REQUIRED:
            if kind not in kinds:
                errors.append(f"{path}: the lesson has no step of type '{kind}'")
        if any(a == b for a, b in zip(kinds, kinds[1:])):
            errors.append(f"{path}: two steps of the same type follow each other; mix the kinds of task")
        games = [s.get("game") for s in steps if isinstance(s, dict) and s.get("type") == "spiel"]
        if len(games) < 2 or len(set(games)) < 2:
            errors.append(f"{path}: a lesson needs at least two 'spiel' steps with different games")
        if lesson.get("minutes") != sum(s.get("minutes", 0) for s in steps if isinstance(s, dict)):
            errors.append(f"{path}: 'minutes' must be the sum of the steps' minutes")
        uses = card_uses(lesson, readings)
        for cid in sorted(c for c, l in card_lesson.items() if l == lesson.get("id")):
            if len(uses.get(cid, [])) < MIN_CARD_USES:
                errors.append(f"{path}: card {cid} is used in {len(uses.get(cid, []))} step(s) {uses.get(cid, [])}; "
                              f"it needs {MIN_CARD_USES} (see README, 'Cards and lessons')")
    for text in sorted(reading_ids - set(read_in)):
        errors.append(f"data/reading/{text}.json: not used by any lesson")
    per_lesson = {}
    for cid, lesson in card_lesson.items():
        if lesson not in lesson_ids:
            errors.append(f"card {cid}: lesson '{lesson}' does not exist (run scripts/assign_lessons.py)")
        per_lesson[lesson] = per_lesson.get(lesson, 0) + 1
    for lid in lesson_ids:
        if per_lesson.get(lid, 0) < 20:
            errors.append(f"data/lessons/{lid}.json: only {per_lesson.get(lid, 0)} cards belong to this lesson")
    check_audio(lessons, errors)
    return len(lessons)


def check_audio(lessons, errors):
    """Recordings listed in assets/audio/lessons/index.json must exist and match the text they were made from."""
    path = "assets/audio/lessons/index.json"
    if not os.path.exists(path):
        return
    manifest = load(path, errors)
    if not isinstance(manifest, dict):
        errors.append(f"{path}: must be an object")
        return
    texts = {}
    for lesson in lessons:
        texts.update(audio_texts(lesson))
    for key, entry in manifest.items():
        if not isinstance(entry, dict) or not text_ok(entry.get("file")) or not os.path.exists(entry["file"]):
            errors.append(f"{path}: '{key}' names a missing audio file")
        elif key not in texts:
            errors.append(f"{path}: '{key}' has a recording but no such text exists any more")
        elif entry.get("hash") != hashlib.sha1(texts[key].encode("utf-8")).hexdigest()[:12]:
            errors.append(f"{path}: the text of '{key}' changed after it was recorded (run scripts/generate_audio.py)")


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
    lessons = check_lessons(errors)
    tests, test_items = validate_exam.check_tests(check_listing("data/tests", "tests", errors), load, errors)
    tracks, tasks = validate_exam.check_training(check_listing("data/training", "tracks", errors), load, errors)
    validate_exam.check_audio(tests, tracks, load, errors)
    for flag, folder in (("--test", "tests"), ("--training", "training")):
        if flag in sys.argv:
            # While one test or training track is being written: show only what concerns it.
            name = sys.argv[sys.argv.index(flag) + 1]
            errors = [e for e in errors if e.startswith(f"data/{folder}/{name}.json")]
            if not os.path.exists(f"data/{folder}/{name}.json"):
                errors.append(f"data/{folder}/{name}.json: does not exist")
    if "--lesson" in sys.argv:
        # While one lesson is being written: show only what concerns it, and how often each of its cards is used.
        lid = sys.argv[sys.argv.index("--lesson") + 1]
        errors = [e for e in errors if f"/{lid}.json" in e and "assets/audio" not in e]
        with open(f"data/lessons/{lid}.json", encoding="utf-8") as fh:
            lesson = json.load(fh)
        readings = {}
        for step in lesson["steps"]:
            if step.get("type") == "lesen":
                with open(f"data/reading/{step['text']}.json", encoding="utf-8") as fh:
                    readings[step["text"]] = json.load(fh).get("text", "")
        uses = card_uses(lesson, readings)
        counts = {}
        for path in glob.glob("data/decks/*.json"):
            with open(path, encoding="utf-8") as fh:
                for card in json.load(fh).get("cards", []):
                    if card.get("lesson") == lid:
                        counts[card["id"]] = len(uses.get(card["id"], []))
        spread = {n: sum(1 for v in counts.values() if (v if v < 3 else 3) == n) for n in range(4)}
        print(f"{lid}: {len(counts)} cards, used in 0/1/2/3+ steps: {spread[0]}/{spread[1]}/{spread[2]}/{spread[3]}")
    if errors:
        print(f"{len(errors)} problem(s) found:\n")
        for e in errors:
            print("  - " + e)
        return 1
    print(f"OK: {len(files)} files checked, {cards} flashcards, {items} exercise sentences, {prompts} writing prompts, "
          f"{questions} reading questions, {lessons} lessons, {len(tests)} model tests ({test_items} items), "
          f"{len(tracks)} training tracks ({tasks} tasks).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
