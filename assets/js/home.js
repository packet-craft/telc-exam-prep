/* Home page: deck tiles with today's counts, and exercise tiles. */
(function () {
  "use strict";
  var el = App.el;

  Decks.loadAll().then(function (decks) {
    var now = Date.now(), prog = Decks.progress();
    var box = document.getElementById("deck-tiles");
    var review = 0, fresh = 0;
    decks.forEach(function (deck) {
      var w = Decks.waiting(deck, prog, now);
      review += w.due + w.learning; fresh += w.fresh;
      box.appendChild(Decks.tile(deck, prog, now));
    });
    var line = document.getElementById("today");
    line.textContent = review + fresh === 0
      ? "Im Moment ist nichts fällig. Genieß die Ruhe."
      : "Heute: " + review + " zu wiederholen und " + fresh + " neue Karten in " + decks.length + " Stapeln. ";
    if (review + fresh > 0) line.appendChild(el("a", { href: "cards.html?deck=all" }, "Alles lernen"));
  }).catch(function (err) { App.showError(document.getElementById("deck-tiles"), err); });

  App.loadJSON("data/exercises/index.json").then(function (index) {
    return Promise.all(index.sets.map(function (f) { return App.loadJSON("data/exercises/" + f); }));
  }).then(function (sets) {
    var box = document.getElementById("exercise-tiles");
    sets.forEach(function (set) {
      var streaks = App.load("ex:" + set.id, {});
      var mastered = set.items.filter(function (it) { return streaks[it.id] >= 2; }).length;
      box.appendChild(el("article", { class: "tile c-" + set.color },
        el("h3", { lang: "de" }, set.title),
        el("p", null, set.description),
        el("div", { class: "chips" },
          el("span", { class: "chip tinted" }, set.items.length + " Sätze"),
          el("span", { class: "chip tinted" }, mastered + " gemeistert")),
        el("div", { class: "btn-row" },
          el("a", { class: "btn tinted", href: "exercises.html?set=" + encodeURIComponent(set.id) }, "Üben"))));
    });
  }).catch(function (err) { App.showError(document.getElementById("exercise-tiles"), err); });
})();
