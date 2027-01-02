"""Checks for the model tests (data/tests/) and the exam training (data/training/).

Imported by scripts/validate.py; the schemas are documented in README.md. The parts of a model test follow
the format of telc Deutsch C1 Hochschule: three reading parts, Sprachbausteine, three listening parts,
one writing task and the oral exam. A training step of type "teil" holds one such part in the same shape,
only shorter, so both are checked by the same functions (`full=False` drops the exam's counts and lengths).
"""
import hashlib
import os
import re

COLORS = {"lavender", "mint", "peach", "sky", "rose", "butter"}
DIFFICULTIES = ("pruefung", "schwer", "extrem")
PART_KINDS = ("lv1", "lv2", "lv3", "sb", "hv1", "hv2", "hv3")
HELP_LEVELS = ("viel", "mittel", "wenig", "keine")
TRAINING_STEPS = ("info", "redemittel", "aufgaben", "zuordnen", "ordnen", "teil", "schreiben", "sprechen")
NUMBERED_GAP_RE = re.compile(r"\{(\d+)\}")
GAP_RE = re.compile(r"\{([^{}]*)\}")
ASCII_UMLAUT_RE = re.compile(r"\b(fuer|ueber|koennen|moeglich|waehrend|gegenueber|grosse[nrms]?)\b", re.IGNORECASE)
AUDIO_MANIFEST = "assets/audio/pruefung/index.json"

# Shortest texts of a full model test, in words (the exam's own lengths are a little above these).
MIN_WORDS = {"lv1": 320, "lv2": 620, "lv3": 950, "sb": 300, "hv1": 90, "hv2": 950, "hv3": 950, "model": 350}


def text_ok(value):
    return isinstance(value, str) and value.strip() == value and value != ""


TRANSFER = ("gleich", "aehnlich", "anders", "fehlt")
TAMIL_RE = re.compile(r"[\u0b80-\u0bff]")


def tamil_ok(value):
    """A non-empty string that is really written in Tamil script."""
    return text_ok(value) and len(TAMIL_RE.findall(value)) >= 2


def check_bridge(where, bridge, errors):
    """A 'bruecke': the same idea in English and in Tamil, whether it carries over, and a German takeaway."""
    if not isinstance(bridge, dict):
        errors.append(f"{where}: 'bruecke' must be an object with 'en', 'ta' and 'merke'")
        return
    for lang in ("en", "ta"):
        side = bridge.get(lang)
        if not isinstance(side, dict) or side.get("transfer") not in TRANSFER or not text_ok(side.get("text")):
            errors.append(f"{where}: 'bruecke.{lang}' needs 'transfer' {TRANSFER} and 'text'")
            continue
        if "example" in side and not text_ok(side["example"]):
            errors.append(f"{where}: 'bruecke.{lang}.example', when present, must be a non-empty string")
        for field in side:
            if field not in ("transfer", "text", "example"):
                errors.append(f"{where}: 'bruecke.{lang}' has an unknown field '{field}'")
        if len(side["text"]) > 600:
            errors.append(f"{where}: 'bruecke.{lang}.text' is longer than 600 characters")
        if lang == "ta" and not tamil_ok(side["text"]):
            errors.append(f"{where}: 'bruecke.ta.text' must be written in Tamil")
        if lang == "en" and TAMIL_RE.search(side["text"]):
            errors.append(f"{where}: 'bruecke.en.text' must be written in English")
    if not text_ok(bridge.get("merke")):
        errors.append(f"{where}: 'bruecke.merke' must be a non-empty German sentence")
    for field in bridge:
        if field not in ("en", "ta", "merke"):
            errors.append(f"{where}: 'bruecke' has an unknown field '{field}'")


def check_bridges(where, bridges, keys, what, errors):
    """'bruecken' of a deck or an exercise set: one bridge for each of its types or categories."""
    if not isinstance(bridges, dict):
        errors.append(f"{where}: 'bruecken' must be an object with one bridge per {what}")
        return
    for key in keys:
        if key not in bridges:
            errors.append(f"{where}: 'bruecken' has no bridge for the {what} '{key}'")
    for key, bridge in bridges.items():
        if key not in keys:
            errors.append(f"{where}: 'bruecken' names '{key}', which is not a {what}")
        check_bridge(f"{where}: bruecken.{key}", bridge, errors)


def text_list(value, least=1):
    return isinstance(value, list) and len(value) >= least and all(text_ok(v) for v in value)


def words(text):
    return len(re.sub(r"\{\d+\}", " ", str(text)).split())


def index_ok(value, size):
    return isinstance(value, int) and not isinstance(value, bool) and 0 <= value < size


def strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for v in value.values():
            yield from strings(v)
    elif isinstance(value, list):
        for v in value:
            yield from strings(v)


def normalise(value):
    """As Exam.matches in assets/js/exam.js: lower case, punctuation to spaces."""
    value = re.sub(r"(\d)[ .](?=\d{3}(\D|$))", r"\1", str(value).lower())  # "20 000" and "20.000" are 20000
    return " ".join(re.sub(r"[^0-9a-zäöüß%]+", " ", value).split())


def note_matches(answer, accept):
    """A note counts when every key word of one `accept` entry occurs in it."""
    said = normalise(answer)
    def found(key):
        # A number must stand alone ("3" is not found in "30"); a word may be part of a longer one.
        return re.search(rf"(^|\D){key}(\D|$)", said) is not None if key.isdigit() else key in said
    return any(all(found(key) for key in normalise(entry).split()) and normalise(entry) for entry in accept)


def need(where, data, fields, errors):
    for field in fields:
        if not text_ok(data.get(field)):
            errors.append(f"{where}: '{field}' must be a non-empty string")


def numbered_gaps(where, text, count, errors):
    """The text must contain the gaps {1} … {count}, each once and in this order."""
    found = [int(n) for n in NUMBERED_GAP_RE.findall(str(text))]
    if found != list(range(1, count + 1)):
        errors.append(f"{where}: 'text' must contain the gaps {{1}} to {{{count}}} once each and in order (found {found})")


def check_choice(where, item, errors, options=3, question="question"):
    need(where, item, (question, "explanation"), errors)
    opts = item.get("options")
    if not isinstance(opts, list) or len(opts) != options or len(set(opts)) != len(opts) or not all(text_ok(o) for o in opts):
        errors.append(f"{where}: 'options' must list {options} different answers")
    elif not index_ok(item.get("answer"), len(opts)):
        errors.append(f"{where}: 'answer' must be the index of the right option")


def check_speakers(where, part, errors, least=1, most=3):
    speakers, lines = part.get("speakers"), part.get("transcript")
    if not isinstance(speakers, dict) or not least <= len(speakers) <= most or not all(
            isinstance(s, dict) and text_ok(s.get("name")) and s.get("voice") in ("m", "f") for s in speakers.values()):
        errors.append(f"{where}: 'speakers' must map {least} to {most} keys to {{ name, voice: 'm' or 'f' }}")
        speakers = {}
    if not isinstance(lines, list) or not lines or not all(
            isinstance(l, dict) and text_ok(l.get("text")) and l.get("speaker") in speakers for l in lines):
        errors.append(f"{where}: 'transcript' must be a list of {{ speaker, text }} with speakers from 'speakers'")
        return 0
    return sum(words(l["text"]) for l in lines)


def check_part(where, kind, part, errors, full=True):
    """One exam part. With `full`, the item counts and text lengths of the real exam are required."""
    if not isinstance(part, dict):
        errors.append(f"{where}: must be an object")
        return 0

    def length(n, key):
        if full and n < MIN_WORDS[key]:
            errors.append(f"{where}: the text has {n} words, at least {MIN_WORDS[key]} are needed")

    def count(value, exact, least, name):
        if not isinstance(value, list) or (len(value) != exact if full else len(value) < least):
            errors.append(f"{where}: '{name}' must have " + (f"exactly {exact}" if full else f"at least {least}") + " entries")
            return []
        return value

    if kind == "lv1":
        need(where, part, ("title", "text"), errors)
        options = part.get("options")
        answers = count(part.get("answers"), 6, 2, "answers")
        if not text_list(options, len(answers) + 1) or len(set(options)) != len(options) or (full and len(options) != 8):
            errors.append(f"{where}: 'options' must list " + ("8" if full else "more sentences than gaps, all") + " different sentences")
            options = []
        numbered_gaps(where, part.get("text"), len(answers), errors)
        if options and (not all(index_ok(a, len(options)) for a in answers) or len(set(answers)) != len(answers)):
            errors.append(f"{where}: 'answers' must be different indexes into 'options', one per gap")
        if not text_list(part.get("explanations"), 1) or len(part["explanations"]) != len(answers):
            errors.append(f"{where}: 'explanations' must have one text per gap")
        length(words(part.get("text", "")), "lv1")
        return len(answers)

    if kind == "lv2":
        need(where, part, ("title",), errors)
        sections = part.get("sections")
        if not text_list(sections, 3) or (full and len(sections) != 5):
            errors.append(f"{where}: 'sections' must list " + ("5" if full else "3 or more") + " texts")
            sections = []
        items = count(part.get("items"), 6, 2, "items")
        for i, item in enumerate(items):
            w = f"{where} item {i + 1}"
            if not isinstance(item, dict):
                errors.append(f"{w}: must be an object")
                continue
            need(w, item, ("statement", "explanation"), errors)
            if sections and not index_ok(item.get("answer"), len(sections)):
                errors.append(f"{w}: 'answer' must be the index of a section")
        if full and sections and len({i.get("answer") for i in items if isinstance(i, dict)}) < 4:
            errors.append(f"{where}: the answers must be spread over at least 4 of the 5 sections")
        length(sum(words(s) for s in sections), "lv2")
        return len(items)

    if kind == "lv3":
        need(where, part, ("title", "text"), errors)
        items = count(part.get("items"), 11, 3, "items")
        for i, item in enumerate(items):
            w = f"{where} item {i + 1}"
            if not isinstance(item, dict):
                errors.append(f"{w}: must be an object")
                continue
            need(w, item, ("statement", "explanation"), errors)
            if item.get("answer") not in ("r", "f", "n"):
                errors.append(f"{w}: 'answer' must be 'r' (richtig), 'f' (falsch) or 'n' (nicht im Text)")
        if full:
            given = [i.get("answer") for i in items if isinstance(i, dict)]
            if any(given.count(a) < 2 for a in ("r", "f", "n")):
                errors.append(f"{where}: each of 'r', 'f' and 'n' must be the answer at least twice")
        gist = part.get("gist")
        if full or gist is not None:
            if not isinstance(gist, dict):
                errors.append(f"{where}: 'gist' (the best heading) is missing")
            else:
                check_choice(f"{where} gist", dict(gist, question=gist.get("question", "x")), errors)
        length(words(part.get("text", "")), "lv3")
        return len(items) + (1 if isinstance(gist, dict) else 0)

    if kind == "sb":
        need(where, part, ("title", "text"), errors)
        gaps = count(part.get("gaps"), 22, 3, "gaps")
        numbered_gaps(where, part.get("text"), len(gaps), errors)
        for i, gap in enumerate(gaps):
            w = f"{where} gap {i + 1}"
            if not isinstance(gap, dict):
                errors.append(f"{w}: must be an object")
                continue
            check_choice(w, dict(gap, question="x"), errors, options=4)
        length(words(part.get("text", "")), "sb")
        return len(gaps)

    if kind == "hv1":
        need(where, part, ("topic",), errors)
        speakers = count(part.get("speakers"), 8, 2, "speakers")
        for i, s in enumerate(speakers):
            w = f"{where} speaker {i + 1}"
            if not isinstance(s, dict) or not text_ok(s.get("name")) or not text_ok(s.get("text")) or s.get("voice") not in ("m", "f"):
                errors.append(f"{w}: must be {{ name, voice: 'm' or 'f', text }}")
            else:
                n = words(s["text"])
                if full and not MIN_WORDS["hv1"] <= n <= 170:
                    errors.append(f"{w}: has {n} words, 90 to 170 are needed")
        statements = part.get("statements")
        if not text_list(statements, len(speakers) + 1) or len(set(statements)) != len(statements) or (full and len(statements) != 10):
            errors.append(f"{where}: 'statements' must list " + ("10" if full else "more statements than speakers, all") + " different statements")
            statements = []
        answers = part.get("answers")
        if not isinstance(answers, list) or len(answers) != len(speakers) or len(set(map(str, answers))) != len(answers) \
                or (statements and not all(index_ok(a, len(statements)) for a in answers)):
            errors.append(f"{where}: 'answers' must be different indexes into 'statements', one per speaker")
        if not text_list(part.get("explanations"), 1) or len(part["explanations"]) != len(speakers):
            errors.append(f"{where}: 'explanations' must have one text per speaker")
        return len(speakers)

    if kind == "hv2":
        need(where, part, ("title", "intro"), errors)
        n = check_speakers(where, part, errors, least=1 if not full else 2)
        items = count(part.get("items"), 10, 2, "items")
        for i, item in enumerate(items):
            if isinstance(item, dict):
                check_choice(f"{where} item {i + 1}", item, errors)
            else:
                errors.append(f"{where} item {i + 1}: must be an object")
        length(n, "hv2")
        return len(items)

    if kind == "hv3":
        need(where, part, ("title", "intro"), errors)
        n = check_speakers(where, part, errors, least=1 if not full else 2, most=2)
        slides = part.get("slides")
        gaps = 0
        if not isinstance(slides, list) or not slides or (full and not 5 <= len(slides) <= 7):
            errors.append(f"{where}: 'slides' must list " + ("5 to 7" if full else "one or more") + " slides")
            slides = []
        for i, slide in enumerate(slides):
            w = f"{where} slide {i + 1}"
            if not isinstance(slide, dict) or not text_ok(slide.get("heading")) or not isinstance(slide.get("lines"), list) or not slide["lines"]:
                errors.append(f"{w}: must be {{ heading, lines }}")
                continue
            for j, line in enumerate(slide["lines"]):
                if isinstance(line, str):
                    if not text_ok(line):
                        errors.append(f"{w} line {j + 1}: empty text")
                    continue
                gaps += 1
                if not isinstance(line, dict) or not text_ok(line.get("solution")) or not text_list(line.get("accept")):
                    errors.append(f"{w} line {j + 1}: a gap must be {{ label?, solution, accept: [key words, …] }}")
                    continue
                if "label" in line and not text_ok(line["label"]):
                    errors.append(f"{w} line {j + 1}: 'label', when present, must be a non-empty string")
                if not note_matches(line["solution"], line["accept"]):
                    errors.append(f"{w} line {j + 1}: the solution itself is not accepted by 'accept'")
                if words(line["solution"]) > 8:
                    errors.append(f"{w} line {j + 1}: the solution must be a note of at most 8 words")
        if full and gaps != 10 or gaps < 2:
            errors.append(f"{where}: the slides must have " + ("exactly 10" if full else "at least 2") + f" gaps (found {gaps})")
        length(n, "hv3")
        return gaps

    errors.append(f"{where}: unknown kind '{kind}'")
    return 0


def check_writing(where, sa, errors):
    topics = sa.get("topics") if isinstance(sa, dict) else None
    if not isinstance(topics, list) or len(topics) != 2:
        errors.append(f"{where}: 'topics' must list exactly 2 topics to choose from")
        return
    for i, topic in enumerate(topics):
        w = f"{where} topic {i + 1}"
        if not isinstance(topic, dict):
            errors.append(f"{w}: must be an object")
            continue
        need(w, topic, ("title", "task", "model"), errors)
        if not text_list(topic.get("points"), 3):
            errors.append(f"{w}: 'points' must list at least 3 guiding points")
        if not text_list(topic.get("outline"), 4):
            errors.append(f"{w}: 'outline' must list at least 4 notes")
        if words(topic.get("model", "")) < MIN_WORDS["model"]:
            errors.append(f"{w}: the model text has {words(topic.get('model', ''))} words, at least 350 are needed")


def check_speaking(where, ma, errors):
    if not isinstance(ma, dict):
        errors.append(f"{where}: must be an object")
        return
    topics = ma.get("praesentation")
    if not isinstance(topics, list) or len(topics) != 2:
        errors.append(f"{where}: 'praesentation' must list exactly 2 topics to choose from")
    else:
        for i, topic in enumerate(topics):
            w = f"{where} praesentation {i + 1}"
            if not isinstance(topic, dict) or not text_ok(topic.get("title")) or not text_list(topic.get("points"), 3) \
                    or not text_list(topic.get("outline"), 4):
                errors.append(f"{w}: must be {{ title, points (3 or more), outline (4 or more notes) }}")
    if not text_list(ma.get("fragen"), 3):
        errors.append(f"{where}: 'fragen' must list at least 3 follow-up questions")
    d = ma.get("diskussion")
    if not isinstance(d, dict) or not text_ok(d.get("these")) or not text_list(d.get("pro"), 3) or not text_list(d.get("contra"), 3):
        errors.append(f"{where}: 'diskussion' must be {{ these, pro (3 or more), contra (3 or more) }}")


def check_umlauts(path, data, errors):
    for text in strings(data):
        if ASCII_UMLAUT_RE.search(text):
            errors.append(f"{path}: write umlauts and ß as such, not as ae/oe/ue/ss ('{text[:60]}')")
            return


def check_tests(listing, load, errors):
    """`listing` are the paths named in data/tests/index.json. Returns (tests, number of items)."""
    tests, items, seen = [], 0, set()
    for path in listing:
        test = load(path, errors)
        if not isinstance(test, dict):
            continue
        tests.append(test)
        need(path, test, ("id", "title", "description"), errors)
        if test.get("id") != os.path.splitext(os.path.basename(path))[0]:
            errors.append(f"{path}: 'id' must equal the file name without .json")
        if test.get("id") in seen:
            errors.append(f"{path}: duplicate id")
        seen.add(test.get("id"))
        if test.get("color") not in COLORS:
            errors.append(f"{path}: 'color' must be one of {sorted(COLORS)}")
        if test.get("difficulty") not in DIFFICULTIES:
            errors.append(f"{path}: 'difficulty' must be one of {DIFFICULTIES}")
        for kind in PART_KINDS:
            items += check_part(f"{path} {kind}", kind, test.get(kind), errors)
        check_writing(f"{path} sa", test.get("sa"), errors)
        check_speaking(f"{path} ma", test.get("ma"), errors)
        check_umlauts(path, test, errors)
    return tests, items


def check_task_item(where, item, errors):
    """A gap sentence or a choice question, as in the lessons."""
    if not isinstance(item, dict):
        errors.append(f"{where}: must be an object")
    elif "options" in item:
        need(where, item, ("question", "explanation"), errors)
        opts = item["options"]
        if not text_list(opts, 2) or len(set(opts)) != len(opts):
            errors.append(f"{where}: 'options' must list at least 2 different answers")
        elif not index_ok(item.get("answer"), len(opts)):
            errors.append(f"{where}: 'answer' must be the index of the right option")
    else:
        need(where, item, ("text", "explanation"), errors)
        gaps = GAP_RE.findall(str(item.get("text", "")))
        if not gaps or any(a.strip() == "" for gap in gaps for a in gap.split("|")):
            errors.append(f"{where}: 'text' needs at least one {{gap}} and no empty answer")
        choices = item.get("choices")
        if choices is not None:
            if not text_list(choices, 2) or len(set(choices)) != len(choices):
                errors.append(f"{where}: 'choices' must be a list of at least two different strings")
            elif any(len([c for c in choices if c in [a.strip() for a in gap.split("|")]]) != 1 for gap in gaps):
                errors.append(f"{where}: exactly one of 'choices' must be correct for each gap")


def check_items(where, items, errors, least=1):
    if not isinstance(items, list) or len(items) < least:
        errors.append(f"{where}: 'items' must list at least {least} task(s)")
        return 0
    for i, item in enumerate(items):
        check_task_item(f"{where} item {i + 1}", item, errors)
    return len(items)


def check_training_step(where, step, errors):
    kind = step.get("type")
    n = 0
    if "bruecke" in step:
        check_bridge(where, step["bruecke"], errors)
    if kind == "info":
        need(where, step, ("text",), errors)
        if "rules" in step and not (isinstance(step["rules"], list) and step["rules"] and all(
                isinstance(r, dict) and text_ok(r.get("rule")) for r in step["rules"])):
            errors.append(f"{where}: 'rules' must list {{ rule, example? }}")
        if "items" in step:
            n = check_items(where, step["items"], errors)
    elif kind == "redemittel":
        groups = step.get("groups")
        if not isinstance(groups, list) or not groups or not all(
                isinstance(g, dict) and text_ok(g.get("title")) and text_list(g.get("phrases"), 2) for g in groups):
            errors.append(f"{where}: 'groups' must list {{ title, phrases (2 or more) }}")
        if "items" in step:
            n = check_items(where, step["items"], errors)
    elif kind == "aufgaben":
        need(where, step, ("lead",), errors)
        n = check_items(where, step.get("items"), errors, least=4)
    elif kind == "zuordnen":
        pairs = step.get("pairs")
        if not isinstance(pairs, list) or not 4 <= len(pairs) <= 8 or not all(text_list(p, 2) and len(p) == 2 for p in pairs):
            errors.append(f"{where}: 'pairs' must list 4 to 8 [left, right] pairs")
        elif len({p[0] for p in pairs}) != len(pairs) or len({p[1] for p in pairs}) != len(pairs):
            errors.append(f"{where}: every left and every right entry must be different")
        else:
            n = len(pairs)
    elif kind == "ordnen":
        items = step.get("items")
        if not isinstance(items, list) or not items or not all(
                isinstance(i, dict) and text_list(i.get("parts"), 3) and len(set(i["parts"])) == len(i["parts"])
                and text_ok(i.get("explanation")) for i in items):
            errors.append(f"{where}: 'items' must list {{ parts (3 or more, in the right order), explanation }}")
        else:
            n = len(items)
    elif kind == "teil":
        if step.get("kind") not in PART_KINDS:
            errors.append(f"{where}: 'kind' must be one of {PART_KINDS}")
        else:
            n = check_part(where, step["kind"], step.get("data"), errors, full=False)
        if "hints" in step and not text_list(step["hints"]):
            errors.append(f"{where}: 'hints' must be a list of strings")
    elif kind == "schreiben":
        need(where, step, ("task", "scope", "model"), errors)
        if not isinstance(step.get("words"), int) or step["words"] < 20:
            errors.append(f"{where}: 'words' (the shortest acceptable text) must be a number from 20")
        elif words(step.get("model", "")) < step["words"]:
            errors.append(f"{where}: the model text is shorter than 'words'")
        if not text_list(step.get("checklist"), 3):
            errors.append(f"{where}: 'checklist' must list at least 3 points")
        for field in ("points", "phrases", "starters", "outline"):
            if field in step and not text_list(step[field]):
                errors.append(f"{where}: '{field}', when present, must be a list of strings")
    elif kind == "sprechen":
        need(where, step, ("task",), errors)
        if not isinstance(step.get("seconds"), int) or step["seconds"] < 20:
            errors.append(f"{where}: 'seconds' must be a number from 20")
        if not text_list(step.get("checklist"), 3):
            errors.append(f"{where}: 'checklist' must list at least 3 points")
        for field in ("points", "phrases", "outline"):
            if field in step and not text_list(step[field]):
                errors.append(f"{where}: '{field}', when present, must be a list of strings")
        if "model" in step and not text_ok(step["model"]):
            errors.append(f"{where}: 'model', when present, must be a non-empty string")
    else:
        errors.append(f"{where}: 'type' must be one of {TRAINING_STEPS}")
    for field in ("intro", "tip", "lead"):
        if field in step and not text_ok(step[field]):
            errors.append(f"{where}: '{field}', when present, must be a non-empty string")
    return n


def check_training(listing, load, errors):
    """Returns (tracks, number of tasks)."""
    tracks, tasks = [], 0
    for path in listing:
        track = load(path, errors)
        if not isinstance(track, dict):
            continue
        tracks.append(track)
        need(path, track, ("id", "title", "part", "description", "exam"), errors)
        if track.get("id") != os.path.splitext(os.path.basename(path))[0]:
            errors.append(f"{path}: 'id' must equal the file name without .json")
        if track.get("color") not in COLORS:
            errors.append(f"{path}: 'color' must be one of {sorted(COLORS)}")
        stages = track.get("stages")
        if not isinstance(stages, list) or len(stages) < 4:
            errors.append(f"{path}: 'stages' must list at least 4 stages, from much help to none")
            continue
        ids = set()
        for s, stage in enumerate(stages):
            w = f"{path} stage {s + 1}"
            if not isinstance(stage, dict):
                errors.append(f"{w}: must be an object")
                continue
            need(w, stage, ("id", "title", "goal"), errors)
            if stage.get("help") not in HELP_LEVELS:
                errors.append(f"{w}: 'help' must be one of {HELP_LEVELS}")
            steps = stage.get("steps")
            if not isinstance(steps, list) or not steps:
                errors.append(f"{w}: 'steps' must be a non-empty list")
                continue
            for step in steps:
                if not isinstance(step, dict):
                    errors.append(f"{w}: every step must be an object")
                    continue
                ws = f"{w} step {step.get('id')}"
                need(ws, step, ("id", "title"), errors)
                if step.get("id") in ids:
                    errors.append(f"{ws}: duplicate step id in this track")
                ids.add(step.get("id"))
                if not isinstance(step.get("minutes"), int) or step["minutes"] < 1:
                    errors.append(f"{ws}: 'minutes' must be a positive number")
                tasks += check_training_step(ws, step, errors)
        if stages and isinstance(stages[0], dict) and stages[0].get("help") != "viel":
            errors.append(f"{path}: the first stage must have help 'viel'")
        if stages and isinstance(stages[-1], dict) and stages[-1].get("help") != "keine":
            errors.append(f"{path}: the last stage must have help 'keine' (working independently)")
        check_umlauts(path, track, errors)
    return tracks, tasks


# ---- Recorded audio ------------------------------------------------------------------------------

def part_clips(key, kind, part):
    """The listening texts of one part: clip key -> list of (voice, text, variant). hv1 has one clip per speaker.
    `variant` counts the speakers of the same gender (0, 1, …), so a recording can tell them apart."""
    seen = {"m": 0, "f": 0}

    def variant(voice):
        seen[voice] = seen.get(voice, 0) + 1
        return seen[voice] - 1

    if kind == "hv1":
        return {f"{key}/{i}": [(s.get("voice"), s.get("text", ""), variant(s.get("voice")))]
                for i, s in enumerate(part.get("speakers", [])) if isinstance(s, dict)}
    speakers = {name: (s.get("voice"), variant(s.get("voice"))) for name, s in part.get("speakers", {}).items() if isinstance(s, dict)}
    return {key: [speakers.get(l.get("speaker"), (None, 0))[:1] + (l.get("text", ""),) + speakers.get(l.get("speaker"), (None, 0))[1:]
                  for l in part.get("transcript", []) if isinstance(l, dict)]}


def audio_clips(tests, tracks):
    """Every listening text of the model tests and the training: key -> list of (voice, text, variant).
    Shared with scripts/generate_audio.py."""
    out = {}
    for test in tests:
        for kind in ("hv1", "hv2", "hv3"):
            if isinstance(test.get(kind), dict):
                out.update(part_clips(f"{test.get('id')}/{kind}", kind, test[kind]))
    for track in tracks:
        for stage in track.get("stages", []):
            for step in stage.get("steps", []) if isinstance(stage, dict) else []:
                if isinstance(step, dict) and step.get("type") == "teil" and step.get("kind") in ("hv1", "hv2", "hv3") \
                        and isinstance(step.get("data"), dict):
                    out.update(part_clips(f"training/{track.get('id')}/{step.get('id')}", step["kind"], step["data"]))
    return out


def clip_hash(lines):
    return hashlib.sha1("\n".join(f"{voice}: {text}" for voice, text, _ in lines).encode("utf-8")).hexdigest()[:12]


def check_audio(tests, tracks, load, errors):
    if not os.path.exists(AUDIO_MANIFEST):
        return
    manifest = load(AUDIO_MANIFEST, errors)
    if not isinstance(manifest, dict):
        errors.append(f"{AUDIO_MANIFEST}: must be an object")
        return
    clips = audio_clips(tests, tracks)
    for key, entry in manifest.items():
        if not isinstance(entry, dict) or not text_ok(entry.get("file")) or not os.path.exists(entry["file"]):
            errors.append(f"{AUDIO_MANIFEST}: '{key}' names a missing audio file")
        elif key not in clips:
            errors.append(f"{AUDIO_MANIFEST}: '{key}' has a recording but no such text exists any more")
        elif entry.get("hash") != clip_hash(clips[key]):
            errors.append(f"{AUDIO_MANIFEST}: the text of '{key}' changed after it was recorded (run scripts/generate_audio.py)")
