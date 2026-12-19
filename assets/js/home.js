/* Home page: today's goal, streak, week, deck and exercise tiles, milestones.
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
    var now = Date.now(), prog = Decks.progress(), s = App.stats();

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
    var mastered = 0, setsDone = 0;
    sets.forEach(function (set) {
      var streaks = App.load("ex:" + set.id, {});
      var n = set.items.filter(function (it) { return streaks[it.id] >= 2; }).length;
      mastered += n;
      if (n === set.items.length) setsDone++;
    });

    hero(s, review, fresh);
    statCards(s, c);
    week(s);
    badges(s, c, mastered, setsDone, texts, Decks.myCards().length, read, essays);
  }).catch(function (err) { App.showError(byId("deck-tiles"), err); });

  function hero(s, review, fresh) {
    var hour = new Date().getHours();
    byId("greeting").textContent = hour < 11 ? "Guten Morgen" : hour < 18 ? "Guten Tag" : "Guten Abend";

    var left = s.goal - s.today;
    byId("hero-title").textContent = s.today >= s.goal ? "Tagesziel geschafft!"
      : s.today > 0 ? (left === 1 ? "Noch 1 Antwort bis zum Tagesziel" : "Noch " + left + " Antworten bis zum Tagesziel")
      : s.streak > 0 ? "Halte deine Serie am Leben"
      : "Bereit für eine kurze Runde?";

    var waiting = review + fresh === 0 ? "Im Moment ist keine Karte fällig."
      : "Heute warten " + plural(review, "Wiederholung", "Wiederholungen") + " und " + plural(fresh, "neue Karte", "neue Karten") + " auf dich.";
    var nudge = s.today >= s.goal ? " Alles Weitere ist Bonus."
      : s.today === 0 && s.streak > 0 ? " Du lernst seit " + plural(s.streak, "Tag", "Tagen") + " in Folge."
      : s.today === 0 ? " Schon ein paar Minuten am Tag reichen."
      : "";
    byId("today").textContent = waiting + nudge;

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

    var box = byId("hero-ring");
    box.textContent = "";
    box.appendChild(App.ring(s.today, s.goal, "heute"));
  }

  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }

  function statCards(s, c) {
    var box = byId("stats");
    box.textContent = "";
    [
      ["flame", "peach", s.streak, s.streak === 1 ? "Tag in Folge" : "Tage in Folge"],
      ["trophy", "butter", s.best, "längste Serie"],
      ["check", "mint", s.total, "Antworten gesamt"],
      ["star", "lavender", c.mature, "Karten gefestigt"]
    ].forEach(function (x) {
      box.appendChild(el("div", { class: "stat-card c-" + x[1] },
        el("div", { class: "blob" }, App.icon(x[0])),
        el("div", null, el("b", null, String(x[2])), el("span", null, x[3]))));
    });
  }

  function week(s) {
    var box = byId("week");
    box.textContent = "";
    s.week.forEach(function (d) {
      var state = d.count >= s.goal ? " goal" : d.count > 0 ? " some" : "";
      box.appendChild(el("div", { class: "day" + state + (d.today ? " today" : ""),
        title: d.count + " Antworten" + (d.count >= s.goal ? ", Tagesziel erreicht" : "") },
        el("i", null, d.count > 0 ? App.icon(d.count >= s.goal ? "star" : "check") : null),
        el("span", null, d.today ? "Heute" : d.label),
        el("small", null, String(d.count))));
    });
  }

  /** Milestones: [icon, colour, title, current value, target]. */
  function badges(s, c, mastered, setsDone, texts, own, read, essays) {
    var started = c.total - c.fresh;
    var list = [
      ["play", "sky", "Erster Schritt", s.total, 1],
      ["target", "mint", "Tagesziel erreicht", s.goalDays, 1],
      ["flame", "peach", "3 Tage in Folge", s.best, 3],
      ["flame", "peach", "7 Tage in Folge", s.best, 7],
      ["flame", "rose", "30 Tage in Folge", s.best, 30],
      ["check", "lavender", "100 Antworten", s.total, 100],
      ["check", "lavender", "1000 Antworten", s.total, 1000],
      ["cards", "sky", "50 Karten begonnen", started, 50],
      ["cards", "sky", "250 Karten begonnen", started, 250],
      ["star", "butter", "25 Karten gefestigt", c.mature, 25],
      ["star", "butter", "100 Karten gefestigt", c.mature, 100],
      ["pencil", "mint", "50 Sätze gemeistert", mastered, 50],
      ["trophy", "rose", "Eine Übung komplett", setsDone, 1],
      ["pencil", "mint", "Erster eigener Text", texts, 1],
      ["pencil", "mint", "10 Texte geschrieben", texts, 10],
      ["cards", "rose", "10 eigene Karten", own, 10],
      ["book", "sky", "Erster Lesetext", read, 1],
      ["book", "sky", "Alle Lesetexte bearbeitet", read, essays]
    ];
    var box = byId("badges");
    box.textContent = "";
    // Reached milestones first, then the ones closest to being reached.
    list.map(function (b) { return { b: b, ratio: Math.min(1, b[3] / b[4]) }; })
      .sort(function (x, y) { return y.ratio - x.ratio; })
      .forEach(function (x) {
        var b = x.b, won = x.ratio >= 1;
        box.appendChild(el("div", { class: "badge" + (won ? " won c-" + b[1] : "") },
          el("div", { class: "medal" }, App.icon(won ? b[0] : "lock")),
          el("b", null, b[2]),
          won ? el("span", null, "Geschafft")
            : [el("div", { class: "track" }, el("div", { style: "width:" + Math.round(x.ratio * 100) + "%" })),
               el("span", null, Math.min(b[3], b[4]) + " / " + b[4])]));
      });
    var won = list.filter(function (b) { return b[3] >= b[4]; }).length;
    byId("badge-count").textContent = won + " von " + list.length + " erreicht";
  }
})();
