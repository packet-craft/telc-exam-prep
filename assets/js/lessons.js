/* Lessons: loading, saved state and the tile for the learning path. Exposed as the global `Lessons`.
   A lesson is one file in data/lessons/, listed in data/lessons/index.json in learning order.
   Saved state, under the key "lessons":
     { <lesson id>: { steps: { <step id>: { done, right?, total? } }, current: <step id>, goals: { <index>: true } } }
   "lesson-current" holds the id of the lesson opened last.
   Needs common.js. */
(function () {
  "use strict";
  var el = App.el;

  /** What each kind of step is called, its icon, and a few words that set the mood for it. */
  var TYPES = {
    story:           { name: "Geschichte",      icon: "story",      mood: "Zurücklehnen und lesen" },
    karten:          { name: "Wörter",          icon: "cards",      mood: "Neue Ausdrücke kennenlernen" },
    lesen:           { name: "Lesen",           icon: "book",       mood: "In Ruhe lesen, dann Aufgaben" },
    grammatik:       { name: "Grammatik",       icon: "grammar",    mood: "Verstehen, dann anwenden" },
    luecken:         { name: "Lückensätze",     icon: "gap",        mood: "Kurz und konzentriert" },
    hoeren:          { name: "Hören",           icon: "headphones", mood: "Kopfhörer auf" },
    diktat:          { name: "Diktat",          icon: "ear",        mood: "Hören und schreiben" },
    sprachbausteine: { name: "Sprachbausteine", icon: "blocks",     mood: "Wie in der Prüfung" },
    aussprache:      { name: "Aussprache",      icon: "mic",        mood: "Laut sprechen" },
    sprechen:        { name: "Sprechen",        icon: "speak",      mood: "Frei sprechen" },
    schreiben:       { name: "Schreiben",       icon: "pencil",     mood: "Ausdrücke selbst verwenden" },
    zuordnen:        { name: "Zuordnen",        icon: "link",       mood: "Spielerisch" },
    satzbau:         { name: "Satzbau",         icon: "order",      mood: "Spielerisch" },
    alltag:          { name: "Alltag",          icon: "sun",        mood: "Für draußen" },
    wortschatz:      { name: "Wörter in Aktion", icon: "spark",     mood: "Die Karten der Lektion im Satz" },
    spiel:           { name: "Spiel",           icon: "game",       mood: "Durchatmen" },
    muendlich:       { name: "So klingt’s natürlich", icon: "chat", mood: "Wie man wirklich spricht" }
  };

  function loadAll() {
    return App.loadJSON("data/lessons/index.json").then(function (index) {
      return Promise.all(index.lessons.map(function (f) { return App.loadJSON("data/lessons/" + f); }));
    }).then(function (lessons) {
      lessons.forEach(function (lesson, i) { lesson.number = i + 1; });
      return lessons;
    });
  }

  /** Recorded audio for the lessons: { "<lesson>/<step>[/<n>]": { file, hash } }. Empty when there is none. */
  function audio() {
    return fetch("assets/audio/lessons/index.json", { cache: "no-cache" })
      .then(function (res) { return res.ok ? res.json() : {}; })
      .catch(function () { return {}; });
  }

  function state() { var s = App.load("lessons", {}); return s && typeof s === "object" ? s : {}; }
  function stateOf(id) {
    var s = state()[id] || {};
    return { steps: s.steps || {}, current: s.current || "", goals: s.goals || {} };
  }
  function saveStateOf(id, value) {
    var s = state();
    s[id] = value;
    return App.save("lessons", s);
  }

  function doneSteps(lesson, st) {
    return lesson.steps.filter(function (step) { return st.steps[step.id] && st.steps[step.id].done; }).length;
  }

  /** The lesson to go on with: the one opened last if it is unfinished, otherwise the first unfinished one. */
  function next(lessons) {
    var all = state();
    function open(lesson) { return doneSteps(lesson, stateOf(lesson.id)) < lesson.steps.length; }
    var lastId = App.load("lesson-current", "");
    var last = lessons.filter(function (l) { return l.id === lastId; })[0];
    if (last && all[last.id] && open(last)) return last;
    return lessons.filter(open)[0] || null;
  }

  function href(lesson, stepId) {
    return "lektion.html?id=" + encodeURIComponent(lesson.id) + (stepId ? "&schritt=" + encodeURIComponent(stepId) : "");
  }

  /** One stop on the learning path. `cards` are the flashcards of this lesson, `prog` the saved card progress. */
  function tile(lesson, cards, prog) {
    var st = stateOf(lesson.id), done = doneSteps(lesson, st), total = lesson.steps.length;
    var started = cards.filter(function (c) { return prog[c.id] && prog[c.id].st; }).length;
    var finished = total > 0 && done === total;
    // Minutes of the steps that are still open, so the time stays visible after the first step.
    var left = lesson.steps.reduce(function (sum, s) { return sum + (st.steps[s.id] && st.steps[s.id].done ? 0 : (s.minutes || 0)); }, 0);
    return el("li", { class: "stop c-" + lesson.color + (finished ? " finished" : done ? " begun" : "") },
      el("div", { class: "stop-no", "aria-hidden": "true" }, finished ? App.icon("check") : String(lesson.number)),
      el("a", { class: "stop-card", href: href(lesson, done && !finished ? st.current : "") },
        el("span", { class: "stop-eyebrow" }, "Lektion " + lesson.number + " · " + lesson.topic),
        el("h3", { lang: "de" }, lesson.title),
        el("p", { lang: "de" }, lesson.description),
        el("div", { class: "chips" },
          el("span", { class: "chip tinted" }, lesson.grammar),
          el("span", { class: "chip tinted" }, started + " von " + cards.length + " Karten begonnen")),
        App.meter(done, total, finished ? "Abgeschlossen · ca. " + lesson.minutes + " Min."
          : done ? done + " von " + total + " Schritten · noch ca. " + left + " Min."
            : total + " Schritte · ca. " + lesson.minutes + " Min.")));
  }

  window.Lessons = {
    TYPES: TYPES, loadAll: loadAll, audio: audio,
    state: state, stateOf: stateOf, saveStateOf: saveStateOf, doneSteps: doneSteps, next: next, href: href, tile: tile
  };
})();
