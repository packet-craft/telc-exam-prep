/* Reading page: essays that use expressions from the flashcards, each followed by exercises.
     lesen.html             list of essays
     lesen.html?text=<id>   one essay with its exercises
   In the essay text, [[wording|card-id]] marks an expression from a flashcard; tapping it shows the card.
   Exercises: `comprehension` (one of three options), `grammar` and `vocabulary` (gaps written as
   {answer} or {answer|alternative}; with `choices` the gap is a list to pick from).
   Results are stored under the key "reading": { <essay id>: { best, total, done } }.
   The essay itself is drawn by Tasks.essay, which the lesson page uses too.
   Needs common.js, fsrs.js, decks.js and tasks.js. */
(function () {
  "use strict";
  var el = App.el;
  var app = document.getElementById("app");
  var textId = new URLSearchParams(location.search).get("text");

  var loadEssays = App.loadJSON("data/reading/index.json").then(function (index) {
    return Promise.all(index.texts.map(function (f) { return App.loadJSON("data/reading/" + f); }));
  });

  Promise.all([loadEssays, Decks.loadAll()]).then(function (loaded) {
    var essays = loaded[0], cards = {};
    loaded[1].forEach(function (deck) { deck.cards.forEach(function (c) { cards[c.id] = c; }); });
    if (!textId) return renderList(essays);
    var essay = essays.filter(function (e) { return e.id === textId; })[0];
    if (!essay) throw new Error("Es gibt keinen Lesetext mit dem Namen „" + textId + "“.");
    renderEssay(essay, cards);
  }).catch(function (err) { App.showError(app, err); });

  function renderList(essays) {
    var res = App.load("reading", {});
    var done = essays.filter(function (e) { return res[e.id]; }).length;
    app.textContent = "";
    app.appendChild(el("h1", null, "Lesetexte"));
    app.appendChild(el("p", { class: "lead" },
      "Alle Lesetexte aus den Lektionen auf einen Blick. In jedem kommen Ausdrücke aus deinen Karten vor; " +
      "danach folgen Aufgaben zu Leseverstehen, Grammatik und Wortschatz."));
    app.appendChild(App.meter(done, essays.length, done + " von " + essays.length + " Texten bearbeitet"));
    var tiles = el("div", { class: "tiles", style: "margin-top:1.25rem" });
    essays.forEach(function (essay) {
      var r = res[essay.id];
      tiles.appendChild(el("article", { class: "tile c-" + essay.color },
        el("h3", { lang: "de" }, essay.title),
        el("p", { lang: "de" }, essay.description),
        el("div", { class: "chips" },
          el("span", { class: "chip tinted" }, "ca. " + essay.minutes + " Min."),
          el("span", { class: "chip tinted" }, Tasks.marked(essay.text).length + " Karten-Ausdrücke"),
          r ? el("span", { class: "chip hot" }, "Bestes Ergebnis: " + r.best + " / " + r.total) : null),
        el("div", { class: "btn-row" },
          el("a", { class: "btn tinted", href: "lesen.html?text=" + encodeURIComponent(essay.id) }, r ? "Noch einmal lesen" : "Lesen"))));
    });
    app.appendChild(tiles);
  }

  function renderEssay(essay, cards) {
    var summary = el("div");
    app.textContent = "";
    app.appendChild(el("div", { class: "study-head" },
      el("h1", { lang: "de" }, essay.title),
      el("a", { href: "lesen.html", class: "small" }, "Alle Lesetexte")));
    app.appendChild(Tasks.essay(essay, cards, Decks.progress(), function (right, total) {
      summary.appendChild(el("div", { class: "panel done c-" + essay.color, style: "margin-top:1rem" },
        App.ring(right, total, "richtig"),
        el("h2", null, "Ergebnis"),
        el("p", { class: "muted" }, "Die Ausdrücke aus dem Text kannst du im Schreibtraining gleich selbst verwenden."),
        el("div", { class: "btn-row" },
          el("a", { class: "btn primary", href: "lesen.html" }, "Nächster Text"),
          el("a", { class: "btn", href: "schreiben.html" }, "Schreibtraining"),
          el("a", { class: "btn", href: "lesen.html?text=" + encodeURIComponent(essay.id) }, "Aufgaben wiederholen"))));
      summary.scrollIntoView({ behavior: "smooth", block: "center" });
    }));
    app.appendChild(summary);
  }
})();
