#!/usr/bin/env python3
"""Give every flashcard a lesson. Run from the repository root:

    python3 scripts/assign_lessons.py            # assign cards that have no lesson yet
    python3 scripts/assign_lessons.py --check    # only report, change nothing
    python3 scripts/assign_lessons.py --list kueche   # print the cards of one lesson

Each card in data/decks/*.json carries a `lesson` field: the id of the lesson
that introduces it. Cards that already have one are left alone, so saved
progress and the lesson texts stay in step. A card without one goes

  1. to the first lesson whose reading text marks it as [[wording|card-id]];
  2. otherwise to the lesson that so far has the fewest cards of the same deck
     and type, which keeps every lesson's share of each deck about equal.

Uses only the standard library.
"""
import json
import os
import re
import sys
from collections import Counter

MARK_RE = re.compile(r"\[\[[^\[\]|]+\|([^\[\]|]+)\]\]")


def read(path):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def dump_deck(deck):
    """The deck files keep one card per line, which makes diffs readable."""
    one = lambda value: json.dumps(value, ensure_ascii=False)
    lines = ["{"]
    for key, value in deck.items():
        if key != "cards":
            lines.append("  %s: %s," % (one(key), one(value)))
    lines.append('  "cards": [')
    lines.append(",\n".join("    " + one(card) for card in deck["cards"]))
    lines.append("  ]")
    lines.append("}")
    return "\n".join(lines) + "\n"


def main():
    os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
    check = "--check" in sys.argv
    if "--list" in sys.argv:
        wanted = sys.argv[sys.argv.index("--list") + 1]
        for name in read("data/decks/index.json")["decks"]:
            for card in read("data/decks/" + name)["cards"]:
                if card.get("lesson") == wanted:
                    print("%-11s %s  [%s]" % (card["id"], card["back"], card.get("hint", "")))
        return 0
    lessons = [read("data/lessons/" + f) for f in read("data/lessons/index.json")["lessons"]]
    order = [lesson["id"] for lesson in lessons]

    # Lesson that first marks a card in its reading text or in one of its own steps.
    marked = {}
    for lesson in lessons:
        texts = []
        for step in lesson.get("steps", []):
            if step.get("type") == "lesen":
                texts.append(read("data/reading/%s.json" % step["text"])["text"])
            elif isinstance(step.get("text"), str):
                texts.append(step["text"])
        for text in texts:
            for cid in MARK_RE.findall(text):
                marked.setdefault(cid, lesson["id"])

    deck_files = ["data/decks/" + f for f in read("data/decks/index.json")["decks"]]
    decks = [(path, read(path)) for path in deck_files]
    group_count = Counter()   # (lesson, deck, type) -> cards
    total = Counter()         # lesson -> cards
    for _, deck in decks:
        for card in deck["cards"]:
            if card.get("lesson") in order:
                group_count[(card["lesson"], deck["id"], card["type"])] += 1
                total[card["lesson"]] += 1

    todo = [(deck, card) for _, deck in decks for card in deck["cards"] if card.get("lesson") not in order]
    # Cards fixed by a text first, then the rest, so that the balancing sees them.
    todo.sort(key=lambda dc: dc[1]["id"] not in marked)
    for deck, card in todo:
        lesson = marked.get(card["id"])
        if lesson is None:
            lesson = min(order, key=lambda l: (group_count[(l, deck["id"], card["type"])], total[l], order.index(l)))
        card["lesson"] = lesson
        group_count[(lesson, deck["id"], card["type"])] += 1
        total[lesson] += 1

    for lesson in order:
        print("%-20s %3d cards" % (lesson, total[lesson]))
    print("%d card(s) newly assigned." % len(todo))
    if check:
        return 1 if todo else 0
    if todo:
        for path, deck in decks:
            with open(path, "w", encoding="utf-8") as fh:
                fh.write(dump_deck(deck))
    return 0


if __name__ == "__main__":
    sys.exit(main())
