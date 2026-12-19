# Deutsch C1 Trainer

A calm, pastel study site for the road from German B2 to C1: flashcards scheduled with **FSRS** (the algorithm Anki uses) and gap-fill grammar exercises. Plain HTML, CSS and JavaScript; no build step, no backend, no external dependencies. The whole interface is in German, and the cards explain every word in simple German instead of translating it. Progress is stored in the browser (`localStorage`).

This is an unofficial study aid. All example sentences are original.

## What is in it

| Part | Content |
| --- | --- |
| Flashcards | Four decks, about 700 cards, each tagged B1, B2 or C1: verbs, adjectives and nouns with prepositions · C1 Wortschatz · Nomen-Verb-Verbindungen · prefixed verbs. Every card asks you to produce something from a cue. |
| Exercises | Adjektivdeklination (type the ending), Präpositionen (type or choose the word) and Umformungen (rewrite a clause or phrase: Nominalstil ↔ Verbalstil, Partizipialattribut ↔ Relativsatz, Passiv ↔ Passiversatz, Nomen-Verb-Verbindungen), in rounds of ten |
| Meine Karten | `eigene.html`: the learner adds, pastes in, edits and deletes their own cards. They are stored in the browser and behave like a fifth deck (FSRS, filters, Anki export, backup). |
| Schreibtraining | `schreiben.html`: 30 writing tasks. Each one comes with five expressions from cards the learner has studied; the page ticks them off as they appear in the text, then asks for a self-rating against the model sentences. It does not correct the text; finished texts can be copied out for a teacher. |
| Lesetexte | `lesen.html`: nine essays of about 330 words (Indian architecture, food and festivals of Tamil Nadu and Kerala, patriarchy, landscapes, languages, Tamil literature, fashion, and Tamil, Malayalam and German compared). Each uses about 20 expressions from the decks; tapping a highlighted expression shows its card. After each text come 15 questions: reading comprehension, grammar and vocabulary. |
| Motivation | A daily goal with a progress ring, a streak counter, a seven-day overview and milestones on the home page. Flashcard answers, exercise sentences, reading questions and written texts all count. |
| Anki & FSRS | `anki.html`, linked from the home and flashcard pages: export of every deck for Anki, and how to switch on FSRS there |

## File tree

```
index.html               Home: what is due today
cards.html               Flashcards (deck list, or one deck via ?deck=nvv, or ?deck=all)
exercises.html           Exercises (list, or one set via ?set=adjektivdeklination)
eigene.html              Own cards: add, paste in, edit, delete
lesen.html               Reading texts with exercises
schreiben.html           Writing training
anki.html                FSRS explained, Anki export and setup guide
assets/css/style.css     All styles; colours are custom properties (light and dark)
assets/js/common.js      Shared helpers: storage, element builder, data loading, download
assets/js/fsrs.js        FSRS-5 scheduler
assets/js/decks.js       Deck loading, progress, settings, counts, Anki export
assets/js/cards.js       Flashcard page
assets/js/exercises.js   Exercise page
assets/js/mycards.js     Own cards page
assets/js/reading.js     Reading page
assets/js/writing.js     Writing training page
assets/js/home.js        Home page
assets/js/anki.js        Export buttons on the Anki page
data/decks/              One JSON file per deck, listed in index.json
data/exercises/          One JSON file per exercise set, listed in index.json
data/reading/*.json      One reading text per file, listed in data/reading/index.json
data/writing/prompts.json  Writing tasks (id, type, title, task, points)
scripts/validate.py      Data and link checks (run by CI)
.github/workflows/       CI and GitHub Pages deployment
```

## Local preview

The pages load their data with `fetch()`, which browsers block when a file is opened directly. Start a local server in the project folder:

```
python3 -m http.server 8000
```

Then open http://localhost:8000/.

## Checking your changes

```
python3 scripts/validate.py
```

It checks that every JSON file parses and matches the schemas below, that ids are unique, and that all links are relative and resolve. CI runs the same script.

## How the flashcards are scheduled

`assets/js/fsrs.js` implements FSRS-5 with its default parameters. Each studied card stores a stability, a difficulty, a due time and counters. A new card goes through short same-day steps (Again 1 min, Hard 5 min, Good 10 min) and then moves to day-based reviews; the interval is the number of days until predicted recall falls to the **desired retention** (default 90 %, adjustable on the flashcard page, together with the number of new cards per day and deck). A forgotten review card returns after 5 minutes with a reduced stability.

Progress lives under `localStorage` keys starting with `c1:`. Own cards are under `c1:mycards`, finished texts under `c1:texts` (the latest 60), reading results under `c1:reading`, the text in progress under `c1:draft`. The key `c1:activity` holds the number of answers per day, from which the streak, the daily goal and the milestones are calculated; the daily goal (default 20 answers) is set on the flashcard page. The flashcard page can download and restore a backup file, which also moves progress between devices.

## Adding flashcards

Add objects to `cards` in a file under `data/decks/`:

```json
{
  "id": "c1-vp-051",
  "type": "verb-prep",
  "level": "C1",
  "front": "sich abfinden",
  "hint": "etwas Unangenehmes akzeptieren, weil man es nicht ändern kann",
  "back": "sich abfinden mit + Dat.",
  "example": "Mit dieser Entscheidung will sich die Belegschaft nicht abfinden.",
  "note": "optional extra line"
}
```

| Field | Required | Meaning |
| --- | --- | --- |
| `id` | yes | Unique across all decks. Never change it: saved progress is keyed by it. |
| `type` | yes | One of the keys of the deck's `types` object (used for the filter). |
| `level` | yes | `B1`, `B2` or `C1`. |
| `front` | yes | The prompt. Unique across all decks, because Anki matches notes on it. In the Wortschatz and Präfixe decks it is a sentence with the word blanked out (`A___`). |
| `hint` | no | Cue shown under the prompt: the meaning explained in simple German (no English), optionally with a question such as `bei wem? worüber?`. |
| `back` | yes | The answer, shown large. |
| `example` | no | Example sentence in German. |
| `note` | no | Small extra line (forms, synonyms, register). |

A deck file also has `id` (equal to the file name), `title`, `description`, `color` (`lavender`, `mint`, `peach`, `sky`, `rose` or `butter`) and `types`. To add a deck, create the file and list it in `data/decks/index.json`.

## Adding exercise sentences

Add objects to `items` in a file under `data/exercises/`:

```json
{ "id": "adj-072", "category": "ohne", "text": "Bei schlecht{em} Wetter bleiben wir zu Hause.", "explanation": "Dativ neutrum ohne Artikel: -em." }
```

- Gaps are written in braces. `{zur|zu}` accepts either answer and shows the first as the solution; `{-}` means the word takes no ending (the learner types a hyphen; an empty gap counts as wrong).
- `category` is one of the keys of the set's `categories` object.
- An optional `"choices": ["Trotz", "Dank", "Mittels"]` turns the gaps of that sentence into a drop-down list. Exactly one choice must be correct for each gap.
- The set's `mode` is `ending` (small gap attached to the word, ending tables shown), `word`, or `transform`. In a `transform` set every item also has a `source`: the full sentence that the gapped `text` rewrites. There the gap usually holds a whole phrase or clause, so list every rewrite you would accept; the learner can also mark an unrecognised answer as correct.

Card design rule: one card asks for one thing. A word with two patterns that mean different things (`sich freuen auf` / `über`) gets two cards with a distinguishing cue; a mere variant goes into `note`.

## Adding a reading text

Create `data/reading/<id>.json` and list it in `data/reading/index.json`.

| Field | Meaning |
| --- | --- |
| `id`, `title`, `description`, `color`, `minutes` | Header; `id` equals the file name, `minutes` is the estimated time for text and questions. |
| `text` | Paragraphs separated by a blank line. `[[wording|card-id]]` marks an expression from a flashcard; the id must exist in `data/decks/`. |
| `comprehension` | Questions with `id`, `question`, `options` (three or more), `answer` (index of the right option) and `explanation`. Options are shown in random order. |
| `grammar` | Gap sentences with `id`, `text` (gaps as `{answer}` or `{answer|alternative}`), `explanation`, and optionally `source` (the sentence to rewrite) or `choices`. |
| `vocabulary` | Like `grammar`, always with `choices`, exactly one of which is right. |

## Using the decks in Anki

Open `anki.html` on the site: it generates an import file for each deck in the browser from the current data, and explains the import and the FSRS settings (Anki 23.10 or newer). In short: **File → Import**, select the `.txt` file, check that field 1 maps to Front and field 2 to Back, import. Then open the deck options, switch on **FSRS**, set desired retention to 0.90, and keep learning steps short (`1m 10m`).

## Deployment

Pushing to `main` runs `.github/workflows/pages.yml`, which validates the data and publishes the site to GitHub Pages (one-time setup: Settings → Pages → Source: "GitHub Actions"). All paths are relative, so the site works from a repository subpath.
