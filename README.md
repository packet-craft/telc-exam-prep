# Deutsch C1 Trainer

A calm, pastel study site for the road from German B2 to C1, built around **fourteen lessons** that follow one storyline. Each lesson combines a topic, a grammar chapter, a share of the flashcards (scheduled with **FSRS**, the algorithm Anki uses) and many short, varied tasks: reading, listening, pronunciation, speaking, writing and more. Plain HTML, CSS and JavaScript; no build step, no backend, no external dependencies. The whole interface is in German, and the cards explain every word in simple German instead of translating it. Progress is stored in the browser (`localStorage`).

This is an unofficial study aid. All example sentences are original.

## What is in it

| Part | Content |
| --- | --- |
| Lessons | `lektion.html?id=…`: fourteen lessons that tell a year in the life of three students in Leipzig. Topics: university life, small talk, food of Tamil Nadu, Kerala and Germany, culture in Germany, Tamil, Malayalam and German compared, Indian languages, festivals, nature, landscapes of India, Indian architecture, maximalist fashion, Tamil literature, psychology, patriarchy. Each lesson has story scenes, its flashcards, a reading text with exercises, a grammar chapter (B2–C1), a listening text with recorded audio, Sprachbausteine, pronunciation training with a voice recorder, speaking and writing tasks, small games and something to do in daily life. The home page is the learning path. |
| Flashcards | Four decks, about 700 cards, each tagged B1, B2 or C1: verbs, adjectives and nouns with prepositions · C1 Wortschatz · Nomen-Verb-Verbindungen · prefixed verbs. Every card asks you to produce something from a cue. |
| Exercises | Adjektivdeklination (type the ending), Präpositionen (type or choose the word) and Umformungen (rewrite a clause or phrase: Nominalstil ↔ Verbalstil, Partizipialattribut ↔ Relativsatz, Passiv ↔ Passiversatz, Nomen-Verb-Verbindungen), in rounds of ten |
| Meine Karten | `eigene.html`: the learner adds, pastes in, edits and deletes their own cards. They are stored in the browser and behave like a fifth deck (FSRS, filters, Anki export, backup). |
| Schreibtraining | `schreiben.html`: 30 writing tasks. Each one comes with five expressions from cards the learner has studied; the page ticks them off as they appear in the text, then asks for a self-rating against the model sentences. It does not correct the text; finished texts can be copied out for a teacher. |
| Lesetexte | `lesen.html`: the fourteen essays of the lessons, about 330 words each. Each uses about 20 expressions from the decks; tapping a highlighted expression shows its card. After each text come 15 questions: reading comprehension, grammar and vocabulary. |
| Anki & FSRS | `anki.html`, linked from the home and flashcard pages: export of every deck for Anki, and how to switch on FSRS there |

## File tree

```
index.html               Home: the learning path (all lessons) and what is due today
lektion.html             One lesson, step by step (?id=kueche)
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
assets/js/tasks.js       Shared task building blocks: questions, marked texts, writing match, speech, recorder
assets/js/lessons.js     Lesson loading, saved lesson state, learning-path tile
assets/js/lesson.js      Lesson page: one renderer per kind of step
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
data/lessons/            One JSON file per lesson, listed in index.json in learning order
assets/audio/lessons/    Recorded listening texts, pronunciation items and dictations (index.json lists them)
scripts/validate.py      Data and link checks (run by CI)
scripts/assign_lessons.py  Gives new flashcards a lesson
scripts/generate_audio.py  Records the spoken texts with Piper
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

Progress lives under `localStorage` keys starting with `c1:`. Lesson state is under `c1:lessons`. Own cards are under `c1:mycards`, finished texts under `c1:texts` (the latest 60), reading results under `c1:reading`, the text in progress under `c1:draft`. The flashcard page can download and restore a backup file, which also moves progress between devices.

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
| `lesson` | yes | Id of the lesson that introduces the card. Leave it out for a new card and run `python3 scripts/assign_lessons.py`. |
| `front` | yes | The prompt. Unique across all decks, because Anki matches notes on it. In the Wortschatz and Präfixe decks it is a sentence with the word blanked out (`A___`). |
| `hint` | no | Cue shown under the prompt: the meaning explained in simple German (no English), optionally with a question such as `bei wem? worüber?`. |
| `back` | yes | The answer, shown large. |
| `example` | no | Example sentence in German. |
| `note` | no | Small extra line (forms, synonyms, register). |
| `en` | yes | English equivalents, one to three. The only English on the site. |
| `register` | yes | How the expression lives in spoken German: `gesprochen` (normal in everyday talk), `neutral` (usual spoken and written), `geschrieben` (mostly written or formal). |
| `usage` | yes | One short German sentence saying where you hear or read it. |
| `alt` | yes | List of what people say instead in everyday conversation; at least one entry for `geschrieben`, may be empty otherwise. |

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

## Lessons

`data/lessons/<id>.json`, listed in `data/lessons/index.json` in learning order. A lesson is a storyline episode plus a sequence of short steps of different kinds; `lektion.html?id=<id>` shows one step at a time.

Header: `id` (the file name), `title` (the episode), `topic`, `description`, `color`, `grammar` (short name of the grammar chapter), `minutes` (sum of the steps), `goals` (three or four sentences starting with "Ich kann …"), `steps`.

Every step has `id` (unique in the lesson: `s1`, `s2`, …), `type`, `title` and `minutes`. All text is German. Two steps of the same type must not follow each other.

| `type` | Fields |
| --- | --- |
| `story` | `text`: a scene of the storyline, paragraphs separated by a blank line; `[[wording|card-id]]` marks an expression from a card. Optional `prompt`: a question to the learner. |
| `karten` | `intro`, `preview`: six to eight card ids of this lesson, shown as tap-to-flip cards. The step links to the FSRS session for the lesson's cards. |
| `lesen` | `text`: id of a reading text in `data/reading/` (each text belongs to one lesson); optional `intro`. |
| `grammatik` | `explanation` (paragraphs), `rules`: list of `{ "rule", "example" }`, optional `table` (`caption`, `head`, `rows`; the first cell of a row is its heading), optional `tip`, optional `lead`, `items`: six or more tasks (see below). |
| `luecken` | `lead`, `items`: four or more tasks. Used for adjective endings, prepositions and vocabulary in sentences about the lesson's topic. |
| `hoeren` | `intro` (the situation), `speakers`: `{ "A": { "name", "voice": "m" or "f" } }`, `transcript`: list of `{ "speaker", "text" }` (150 words or more, natural spoken German at C1 level), `items`: choice questions. |
| `diktat` | `sentences`: two to four sentences to write down from listening; optional `lead`. |
| `sprachbausteine` | `text` with numbered gaps `{1}`, `{2}`, … in order, `gaps`: one `{ "options", "answer", "explanation" }` per gap (three or four options, `answer` is the index of the right one); optional `lead`. |
| `aussprache` | `focus` (the sounds), `explanation`, optional `tip` (how to form the sound), `items`: six or more `{ "text", "note"? }` to listen to, repeat and record. |
| `sprechen` | `task`, `points`, `phrases` (Redemittel), `cards` (three to five card ids of this lesson), `seconds` (speaking time). |
| `schreiben` | `kind` (text type), `task`, `points`, `cards` (five card ids of this lesson), `words` (minimum length), `model` (a model text that uses the five expressions). |
| `zuordnen` | `lead`, `pairs`: four to eight `[left, right]` pairs. |
| `satzbau` | `lead`, `items`: `{ "parts", "explanation", "also"? }`; `parts` are the pieces of one sentence in the right order (the page shuffles them), `also` lists other orders that are accepted. |
| `alltag` | `text`, optional `points`: something small to do in real life. |
| `wortschatz` | `items`: six or more tasks like those of `luecken`, each with `card`, the id of the card of this lesson it practises. |
| `muendlich` | Tips for sounding natural when speaking. `intro`, `tips`: three or more `{ "tip", "text", "steif", "locker" }` (the textbook sentence and what people really say), `items`: three or more choice questions. |
| `spiel` | A breather. `game` is `memory` (`pairs`: five to eight `[a, b]`), `wortsalat` (`words`: `{ "word", "hint", "card"? }`, one word each, the page scrambles the letters) or `blitz` (`prompt`, `items`: eight or more `{ "text", "options", "answer", "card"? }` with two or three options). Nothing is scored. |

A `grammatik` step also has `spoken`: `{ "usage": "haeufig" | "teilweise" | "selten", "text", "alternatives": [{ "written", "spoken" }] }`. It says whether the structure is alive in spoken German and what people say instead.

Any step may have `sagmal`, a one- or two-sentence aside on how something from the step sounds in real conversation, and `uses`, the ids of the lesson's cards whose expression occurs in the step's text.

A task in `items` is either a gap sentence (`text` with `{answer}` or `{answer|alternative}`, `explanation`, optional `source` and `choices`, as in the exercise sets) or a choice question (`question`, `options`, `answer`, `explanation`; two options for Richtig/Falsch, otherwise three).

### Cards and lessons

Every card has a `lesson` field. `python3 scripts/assign_lessons.py` fills it for new cards: a card marked in a lesson's reading text goes to that lesson, the others are spread evenly by deck and type. `--list <lesson>` prints a lesson's cards. Every card must be put to work in at least two steps of its lesson (the card preview does not count): marked as `[[wording|card-id]]` in a story scene or the reading text, listed in a step's `cards` or `uses`, or named as `card` by a single task. `python3 scripts/validate.py --lesson <id>` shows only that lesson's problems and how many of its cards are used in 0, 1, 2 and 3 or more steps. The decks, card types and FSRS scheduling are unchanged; `cards.html?lesson=<id>` studies one lesson's cards, and new cards are introduced lesson by lesson.

### Recorded audio

`scripts/generate_audio.py` reads the listening texts, pronunciation items and dictation sentences aloud with the Piper voices and writes MP3 files to `assets/audio/lessons/`, listed in `assets/audio/lessons/index.json`. Without a recording the page uses the browser's German voice. The validator fails when a text changed after it was recorded.

Saved lesson state lives under `c1:lessons` and is part of the backup file.

## Using the decks in Anki

Open `anki.html` on the site: it generates an import file for each deck in the browser from the current data, and explains the import and the FSRS settings (Anki 23.10 or newer). In short: **File → Import**, select the `.txt` file, check that field 1 maps to Front and field 2 to Back, import. Then open the deck options, switch on **FSRS**, set desired retention to 0.90, and keep learning steps short (`1m 10m`).

## Deployment

Pushing to `main` runs `.github/workflows/pages.yml`, which validates the data and publishes the site to GitHub Pages (one-time setup: Settings → Pages → Source: "GitHub Actions"). All paths are relative, so the site works from a repository subpath.
