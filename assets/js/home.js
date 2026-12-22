/* Home page: the learning path (all lessons in order), what is due today, a few plain numbers,
   and the tiles for free practice. Needs common.js, fsrs.js, decks.js and lessons.js. */
(function () {
  "use strict";
  var el = App.el;
  function byId(id) { return document.getElementById(id); }

  var loadSets = App.loadJSON("data/exercises/index.json").then(function (index) {
    return Promise.all(index.sets.map(function (f) { return App.loadJSON("data/exercises/" + f); }));
  });
  var loadReading = App.loadJSON("data/reading/index.json");

  Promise.all([Decks.loadAll(), loadSets, loadReading, Lessons.loadAll()]).then(function (loaded) {
    var decks = loaded[0], sets = loaded[1], essays = loaded[2].texts.length, lessons = loaded[3];
    var now = Date.now(), prog = Decks.progress();
    var all = [].concat.apply([], decks.map(function (d) { return d.cards; }));

    var review = 0, fresh = 0;
    decks.forEach(function (deck) {
      var w = Decks.waiting(deck, prog, now);
      review += w.due + w.learning; fresh += w.fresh;
      byId("deck-tiles").appendChild(Decks.tile(deck, prog, now));
    });

    var finished = 0;
    lessons.forEach(function (lesson) {
      var own = all.filter(function (c) { return c.lesson === lesson.id; });
      byId("path").appendChild(Lessons.tile(lesson, own, prog));
      if (Lessons.doneSteps(lesson, Lessons.stateOf(lesson.id)) === lesson.steps.length) finished++;
    });

    sets.forEach(function (set) { byId("exercise-tiles").appendChild(App.exerciseTile(set)); });
    var texts = App.load("texts", []).length;
    var read = Math.min(essays, Object.keys(App.load("reading", {})).length);
    byId("exercise-tiles").appendChild(App.readingTile(read, essays));
    byId("exercise-tiles").appendChild(App.writingTile(texts));

    var c = Decks.counts(all, prog, now);
    var mastered = 0;
    sets.forEach(function (set) {
      var streaks = App.load("ex:" + set.id, {});
      mastered += set.items.filter(function (it) { return streaks[it.id] >= 2; }).length;
    });

    hero(lessons, review, fresh);
    statCards([
      ["map", "sky", finished, finished === 1 ? "Lektion abgeschlossen" : "Lektionen abgeschlossen"],
      ["cards", "lavender", c.total - c.fresh, "Karten begonnen"],
      ["check", "mint", c.mature, "Karten gefestigt"],
      ["pencil", "peach", mastered, "Sätze gemeistert"]
    ]);
  }).catch(function (err) { App.showError(byId("path"), err); });

  function hero(lessons, review, fresh) {
    var hour = new Date().getHours();
    byId("greeting").textContent = hour < 11 ? "Guten Morgen" : hour < 18 ? "Guten Tag" : "Guten Abend";

    var lesson = Lessons.next(lessons);
    var st = lesson ? Lessons.stateOf(lesson.id) : null;
    var done = lesson ? Lessons.doneSteps(lesson, st) : 0;
    var line = !lesson ? "Du hast alle Lektionen abgeschlossen. "
      : done ? "Du bist in Lektion " + lesson.number + ", „" + lesson.title + "“: Schritt " + (done + 1) + " von " + lesson.steps.length + ". "
        : "Als Nächstes: Lektion " + lesson.number + ", „" + lesson.title + "“. ";
    line += review ? plural(review, "Karte wartet", "Karten warten") + " auf eine Wiederholung." : "Im Moment ist keine Wiederholung fällig.";
    byId("today").textContent = line;

    var cta = byId("hero-cta");
    cta.textContent = "";
    if (lesson) {
      cta.appendChild(el("a", { class: "btn primary big", href: Lessons.href(lesson, done ? st.current : "") }, App.icon("play"),
        done ? "Lektion fortsetzen" : "Lektion " + lesson.number + " beginnen"));
    }
    if (review + fresh > 0) {
      cta.appendChild(el("a", { class: "btn big" + (lesson ? "" : " primary"), href: "cards.html?deck=all" },
        review ? plural(review, "Karte", "Karten") + " wiederholen" : "Neue Karten lernen"));
    }
  }

  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }

  /** Plain numbers about the learning state: [icon, colour, value, label]. */
  function statCards(list) {
    var box = byId("stats");
    box.textContent = "";
    list.forEach(function (x) {
      box.appendChild(el("div", { class: "stat-card c-" + x[1] },
        el("div", { class: "blob" }, App.icon(x[0])),
        el("div", null, el("b", null, String(x[2])), el("span", null, x[3]))));
    });
  }
})();
