/* Home page: what is due today, a few plain numbers, deck and exercise tiles.
   Needs common.js, fsrs.js and decks.js. */
(function () {
  "use strict";
  var el = App.el;
  function byId(id) { return document.getElementById(id); }

  var loadSets = App.loadJSON("data/exercises/index.json").then(function (index) {
    return Promise.all(index.sets.map(function (f) { return App.loadJSON("data/exercises/" + f); }));
  });
  var loadReading = App.loadJSON("data/reading/index.json");

  Promise.all([Decks.loadAll(), loadSets, loadReading]).then(function (loaded) {
    var decks = loaded[0], sets = loaded[1], essays = loaded[2].texts.length;
    var now = Date.now(), prog = Decks.progress();

    var review = 0, fresh = 0;
    decks.forEach(function (deck) {
      var w = Decks.waiting(deck, prog, now);
      review += w.due + w.learning; fresh += w.fresh;
      byId("deck-tiles").appendChild(Decks.tile(deck, prog, now));
    });
    sets.forEach(function (set) { byId("exercise-tiles").appendChild(App.exerciseTile(set)); });
    var texts = App.load("texts", []).length;
    var read = Math.min(essays, Object.keys(App.load("reading", {})).length);
    byId("exercise-tiles").appendChild(App.readingTile(read, essays));
    byId("exercise-tiles").appendChild(App.writingTile(texts));

    var all = [].concat.apply([], decks.map(function (d) { return d.cards; }));
    var c = Decks.counts(all, prog, now);
    var mastered = 0;
    sets.forEach(function (set) {
      var streaks = App.load("ex:" + set.id, {});
      mastered += set.items.filter(function (it) { return streaks[it.id] >= 2; }).length;
    });

    hero(review, fresh);
    statCards([
      ["cards", "sky", c.total - c.fresh, "Karten begonnen"],
      ["check", "lavender", c.mature, "Karten gefestigt"],
      ["pencil", "mint", mastered, "Sätze gemeistert"],
      ["book", "peach", read, read === 1 ? "Lesetext bearbeitet" : "Lesetexte bearbeitet"]
    ]);
  }).catch(function (err) { App.showError(byId("deck-tiles"), err); });

  function hero(review, fresh) {
    var hour = new Date().getHours();
    byId("greeting").textContent = hour < 11 ? "Guten Morgen" : hour < 18 ? "Guten Tag" : "Guten Abend";
    byId("hero-title").textContent = "Deutsch C1 Trainer";
    byId("today").textContent = review + fresh === 0 ? "Im Moment ist keine Karte fällig."
      : "Heute warten " + plural(review, "Wiederholung", "Wiederholungen") + " und " + plural(fresh, "neue Karte", "neue Karten") + " auf dich.";

    var cta = byId("hero-cta");
    cta.textContent = "";
    if (review + fresh > 0) {
      cta.appendChild(el("a", { class: "btn primary big", href: "cards.html?deck=all" }, App.icon("play"),
        review ? plural(review, "Karte", "Karten") + " wiederholen" : plural(fresh, "neue Karte", "neue Karten") + " lernen"));
      cta.appendChild(el("a", { class: "btn big", href: "exercises.html" }, "Übung machen"));
    } else {
      cta.appendChild(el("a", { class: "btn primary big", href: "exercises.html" }, App.icon("play"), "Eine Übungsrunde machen"));
      cta.appendChild(el("a", { class: "btn big", href: "cards.html" }, "Stapel ansehen"));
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
