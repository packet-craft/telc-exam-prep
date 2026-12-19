/* Flashcard page.
     cards.html             deck list, settings, backup
     cards.html?deck=<id>   study one deck
     cards.html?deck=all    study every deck together
   Needs common.js, fsrs.js and decks.js. */
(function () {
  "use strict";
  var el = App.el;
  var app = document.getElementById("app");
  var deckId = new URLSearchParams(location.search).get("deck");

  var RATINGS = [
    { grade: 1, name: "Nochmal", color: "rose" },
    { grade: 2, name: "Schwer", color: "peach" },
    { grade: 3, name: "Gut", color: "mint" },
    { grade: 4, name: "Einfach", color: "sky" }
  ];

  Decks.loadAll().then(function (decks) {
    if (!deckId) return renderList(decks);
    var chosen = deckId === "all" ? decks : decks.filter(function (d) { return d.id === deckId; });
    if (!chosen.length) throw new Error('Es gibt keinen Stapel mit dem Namen „' + deckId + '“.');
    study(chosen);
  }).catch(function (err) { App.showError(app, err); });

  // ---- Deck list -----------------------------------------------------------

  function renderList(decks) {
    var now = Date.now(), prog = Decks.progress();
    var all = [].concat.apply([], decks.map(function (d) { return d.cards; }));
    var c = Decks.counts(all, prog, now);
    var t = Decks.today(now);

    app.textContent = "";
    app.appendChild(el("h1", null, "Karteikarten"));
    app.appendChild(el("p", { class: "lead" },
      "Lies die Aufgabe und die Erklärung, sag oder schreib die Antwort, dreh dann die Karte um und bewerte, wie gut du sie gewusst hast. " +
      "FSRS entscheidet, wann du die Karte wiedersiehst."));

    var tiles = el("div", { class: "tiles" });
    decks.forEach(function (deck) { tiles.appendChild(Decks.tile(deck, prog, now)); });
    app.appendChild(tiles);
    app.appendChild(el("div", { class: "btn-row" },
      el("a", { class: "btn primary", href: "cards.html?deck=all" }, "Alle Stapel zusammen lernen"),
      el("a", { class: "btn", href: "eigene.html" }, "Eigene Karte hinzufügen"),
      el("a", { class: "btn quiet", href: "anki.html" }, "Anki & FSRS")));

    var s = App.stats();
    app.appendChild(el("h2", null, "Dein Lernstand"));
    app.appendChild(el("div", { class: "stats" },
      stat(s.today + " / " + s.goal, "Tagesziel heute"),
      stat(s.streak, s.streak === 1 ? "Tag in Folge" : "Tage in Folge"),
      stat(c.fresh, "noch nicht begonnen"),
      stat(c.learning, "im Lernen"),
      stat(c.young, "jung"),
      stat(c.mature, "gefestigt (ab 21 Tagen)"),
      stat(c.total, "Karten insgesamt")));

    app.appendChild(el("h2", null, "Einstellungen"));
    app.appendChild(settingsPanel(decks));
  }

  function stat(value, text) { return el("div", { class: "stat" }, el("b", null, String(value)), el("span", null, text)); }

  function settingsPanel(decks) {
    var s = Decks.settings();
    var retention = el("input", { type: "number", id: "set-retention", min: "70", max: "97", step: "1", value: String(Math.round(s.retention * 100)) });
    var perDay = el("input", { type: "number", id: "set-new", min: "0", max: "200", step: "1", value: String(s.newPerDay) });
    var goal = el("input", { type: "number", id: "set-goal", min: "5", max: "500", step: "5", value: String(s.dailyGoal) });
    var status = el("span", { class: "muted small", role: "status" });

    function save() {
      Decks.saveSettings({ retention: Number(retention.value) / 100, newPerDay: Number(perDay.value), dailyGoal: Number(goal.value) });
      var now = Decks.settings(); // read back: out-of-range values fall back to the defaults
      retention.value = String(Math.round(now.retention * 100));
      perDay.value = String(now.newPerDay);
      goal.value = String(now.dailyGoal);
      App.refreshStreak();
      status.textContent = "Gespeichert.";
    }
    retention.addEventListener("change", save);
    perDay.addEventListener("change", save);
    goal.addEventListener("change", save);

    var fileInput = el("input", { type: "file", accept: "application/json,.json", hidden: true, onchange: function () {
      var file = fileInput.files[0];
      if (!file) return;
      file.text().then(function (text) {
        var data = JSON.parse(text);
        if (!data || typeof data.progress !== "object") throw new Error("not a backup file");
        if (!confirm("Den Lernstand in diesem Browser durch die Sicherung vom " + (data.exported || "unbekannten Datum") + " ersetzen?")) return;
        Decks.saveProgress(data.progress);
        if (data.settings) Decks.saveSettings(data.settings);
        if (data.activity && typeof data.activity === "object") App.save("activity", data.activity);
        if (Array.isArray(data.mycards)) Decks.saveMyCards(data.mycards);
        if (Array.isArray(data.texts)) App.save("texts", data.texts);
        if (data.reading && typeof data.reading === "object") App.save("reading", data.reading);
        if (data.exercises) Object.keys(data.exercises).forEach(function (k) { App.save("ex:" + k, data.exercises[k]); });
        location.reload();
      }).catch(function () { status.textContent = "Diese Datei ist keine Sicherung von dieser Seite."; });
    } });

    return el("div", { class: "panel" },
      el("div", { class: "fields" },
        el("div", { class: "field" }, el("label", { for: "set-retention" }, "Gewünschte Merkquote (%)"), retention),
        el("div", { class: "field" }, el("label", { for: "set-new" }, "Neue Karten pro Tag und Stapel"), perDay),
        el("div", { class: "field" }, el("label", { for: "set-goal" }, "Tagesziel (Antworten)"), goal),
        status),
      el("p", { class: "small muted" },
        "Die Merkquote sagt, wie sicher du eine Karte wissen möchtest, wenn sie wiederkommt. 90 ist ein guter Mittelweg; " +
        "ein höherer Wert bedeutet kürzere Abstände und mehr Wiederholungen. Ein neuer Wert gilt für jede Karte ab ihrer nächsten Antwort. " +
        "Für das Tagesziel zählen Karten und Übungssätze zusammen; wähl lieber ein kleines Ziel, das du jeden Tag schaffst."),
      el("div", { class: "btn-row" },
        el("button", { class: "btn", type: "button", onclick: function () {
          var exercises = {};
          ["adjektivdeklination", "praepositionen", "umformung"].forEach(function (k) { exercises[k] = App.load("ex:" + k, {}); });
          App.download("deutsch-c1-backup.json", JSON.stringify({
            app: "deutsch-c1-trainer", exported: new Date().toISOString().slice(0, 10),
            settings: Decks.settings(), progress: Decks.progress(), exercises: exercises, activity: App.load("activity", {}),
            mycards: Decks.myCards(), texts: App.load("texts", []), reading: App.load("reading", {})
          }, null, 1), "application/json");
        } }, "Sicherung herunterladen"),
        el("button", { class: "btn", type: "button", onclick: function () { fileInput.click(); } }, "Sicherung einspielen"),
        fileInput,
        el("button", { class: "btn danger", type: "button", onclick: function () {
          if (!confirm("Den gesamten Lernstand der Karteikarten in diesem Browser löschen? Das lässt sich nicht rückgängig machen.")) return;
          App.remove("progress"); App.remove("today");
          location.reload();
        } }, "Lernstand der Karteikarten löschen")));
  }

  // ---- Study session ---------------------------------------------------------

  function study(decks) {
    var single = decks.length === 1 ? decks[0] : null;
    var cards = [].concat.apply([], decks.map(function (d) { return d.cards; }));
    var filterKey = "filter:" + (single ? single.id : "all");
    var filter = App.load(filterKey, { type: "", level: "" });
    var prog = Decks.progress();
    var current = null;   // card on screen
    var revealed = false;
    var lastId = null;    // avoid showing the same card twice in a row when there is a choice

    var chips = el("div", { class: "chips", "aria-live": "polite" });
    var stage = el("div", { class: "study" });
    var sessionBar = el("div"), sessionText = el("span");
    var sessionTrack = el("div", { class: "progress", role: "progressbar", "aria-valuemin": "0", "aria-label": "Tagesziel" }, sessionBar);
    var session = el("div", { class: "session study" }, sessionTrack, sessionText);
    function showSession() {
      var s = App.stats(), full = s.today >= s.goal;
      sessionBar.setAttribute("style", "width:" + Math.min(100, s.today / s.goal * 100) + "%");
      sessionTrack.setAttribute("aria-valuemax", String(s.goal));
      sessionTrack.setAttribute("aria-valuenow", String(Math.min(s.today, s.goal)));
      session.className = "session study" + (full ? " full" : "");
      sessionText.textContent = full ? "Tagesziel geschafft · " + s.today : s.today + " / " + s.goal + " heute";
    }

    var typeSelect = single && Object.keys(single.types).length > 1 ? select("f-type", [["", "Alle Typen"]].concat(
      Object.keys(single.types).map(function (k) { return [k, single.types[k]]; })), filter.type) : null;
    var levelSelect = select("f-level", [["", "Alle Niveaus"], ["B1", "Nur B1"], ["B2", "Nur B2"], ["C1", "Nur C1"]], filter.level);
    function onFilter() {
      filter = { type: typeSelect ? typeSelect.value : "", level: levelSelect.value };
      App.save(filterKey, filter);
      nextCard();
    }
    if (typeSelect) typeSelect.addEventListener("change", onFilter);
    levelSelect.addEventListener("change", onFilter);

    app.textContent = "";
    app.appendChild(el("div", { class: "study-head" },
      el("h1", null, single ? single.title : "Alle Stapel"),
      el("a", { href: "cards.html", class: "small" }, "Alle Stapel und Einstellungen"),
      chips));
    app.appendChild(el("div", { class: "fields" },
      typeSelect && el("div", { class: "field" }, el("label", { for: "f-type" }, "Kartentyp"), typeSelect),
      el("div", { class: "field" }, el("label", { for: "f-level" }, "Niveau"), levelSelect)));
    app.appendChild(session);
    app.appendChild(stage);

    function select(id, options, value) {
      var node = el("select", { id: id }, options.map(function (o) { return el("option", { value: o[0] }, o[1]); }));
      node.value = value || "";
      return node;
    }

    function pool() {
      return cards.filter(function (c) {
        return (!filter.type || c.type === filter.type) && (!filter.level || c.level === filter.level);
      });
    }

    /** Pick what to show: learning cards that are due, then reviews, then new cards, then waiting learning cards. */
    function pick(now) {
      var learning = [], reviews = [], fresh = [], waiting = [];
      pool().forEach(function (card) {
        var st = prog[card.id];
        if (!st || !st.st) { if (Decks.newLeft(card.deck, now) > 0) fresh.push(card); }
        else if (st.st === FSRS.REVIEW) { if (st.due <= now) reviews.push(card); }
        else if (st.due <= now) learning.push(card);
        else waiting.push(card);
      });
      var byDue = function (a, b) { return prog[a.id].due - prog[b.id].due; };
      learning.sort(byDue); reviews.sort(byDue); waiting.sort(byDue);
      var notLast = function (c) { return c.id !== lastId; };
      var card = learning.filter(notLast)[0]
        || reviews.filter(notLast)[0]
        || (fresh.length ? fresh[Math.floor(Math.random() * fresh.length)] : null)
        || learning[0] || reviews[0]
        || waiting.filter(notLast)[0] || waiting[0] || null;
      return { card: card, counts: { fresh: fresh.length, learning: learning.length + waiting.length, due: reviews.length } };
    }

    function nextCard() {
      var now = Date.now(), p = pick(now);
      current = p.card; revealed = false;
      showSession();
      chips.textContent = "";
      chips.appendChild(el("span", { class: "chip tinted c-sky" }, p.counts.fresh + " neu"));
      chips.appendChild(el("span", { class: "chip tinted c-peach" }, p.counts.learning + " im Lernen"));
      chips.appendChild(el("span", { class: "chip tinted c-mint" }, p.counts.due + " zu wiederholen"));
      stage.textContent = "";
      if (!current) return renderDone(now);
      renderCard();
    }

    function renderCard() {
      var card = current, deck = card.deck;
      var front = el("div", { class: "face front c-" + deck.color, role: "button", tabindex: "0",
        "aria-label": "Antwort zeigen", onclick: reveal },
        el("div", { class: "chips" },
          el("span", { class: "chip tinted" }, deck.types[card.type] || card.type),
          el("span", { class: "chip tinted" }, card.level)),
        el("div", { class: "word" + (card.front.length > 45 ? " long" : ""), lang: "de" }, card.front),
        card.hint && el("div", { class: "cue" }, card.hint));
      var box = el("div", { class: "flashcard" }, front);
      var actions = el("div", { class: "actions" },
        el("button", { class: "btn primary show-answer", type: "button", onclick: reveal }, "Antwort zeigen"));
      stage.appendChild(box);
      stage.appendChild(actions);
      stage.appendChild(el("p", { class: "hint" }, el("kbd", null, "Leertaste"), " zeigt die Antwort · ",
        el("kbd", null, "1"), "–", el("kbd", null, "4"), " bewerten"));
    }

    function reveal() {
      if (!current || revealed) return;
      revealed = true;
      var card = current, now = Date.now(), retention = Decks.settings().retention;
      var box = stage.querySelector(".flashcard"), actions = stage.querySelector(".actions");
      var front = box.querySelector(".front");
      front.removeAttribute("role"); front.removeAttribute("tabindex"); front.removeAttribute("aria-label");
      front.style.cursor = "default";

      box.appendChild(el("div", { class: "face back", "aria-live": "polite" },
        el("div", { class: "answer", lang: "de" }, card.back),
        card.example && el("p", { class: "example", lang: "de" }, card.example),
        card.note && el("p", { class: "note", lang: "de" }, card.note),
        "speechSynthesis" in window && el("button", { class: "speak", type: "button",
          onclick: function () { speak(card.example || card.back); } }, App.icon("sound"), "Anhören")));

      actions.textContent = "";
      actions.appendChild(el("div", { class: "ratings" }, RATINGS.map(function (r) {
        var result = FSRS.next(prog[card.id], r.grade, now, retention);
        return el("button", { class: "rate c-" + r.color, type: "button", "data-grade": String(r.grade),
          onclick: function () { rate(r.grade); } }, r.name, el("small", null, FSRS.label(result.due, now)));
      })));
      actions.querySelector('[data-grade="3"]').focus({ preventScroll: true });
    }

    function rate(grade) {
      if (!current || !revealed) return;
      var now = Date.now(), card = current;
      var wasNew = !prog[card.id] || !prog[card.id].st;
      prog[card.id] = FSRS.next(prog[card.id], grade, now, Decks.settings().retention);
      var t = Decks.today(now);
      t.reviews += 1;
      if (wasNew) t.new[card.deck.id] = (t.new[card.deck.id] || 0) + 1;
      Decks.saveToday(t);
      App.cheer(App.logActivity("cards"));
      if (!Decks.saveProgress(prog)) alert("Dein Lernstand konnte nicht gespeichert werden. Ist der Browser-Speicher voll oder gesperrt?");
      lastId = card.id;
      if ("speechSynthesis" in window) speechSynthesis.cancel();
      nextCard();
    }

    function renderDone(now) {
      var upcoming = pool().map(function (c) { return prog[c.id]; })
        .filter(function (st) { return st && st.st && st.due > now; })
        .map(function (st) { return st.due; }).sort(function (a, b) { return a - b; })[0];
      var untouched = pool().some(function (c) { return !prog[c.id] || !prog[c.id].st; });
      var message = !pool().length ? "Zu diesen Filtern gibt es keine Karten."
        : untouched ? "Du hast die heutige Grenze für neue Karten erreicht. Morgen kommen weitere, oder du erhöhst die Grenze in den Einstellungen."
        : "Alle Karten in dieser Auswahl sind für später geplant.";
      var s = App.stats();
      stage.appendChild(el("div", { class: "panel done" },
        s.today ? App.ring(s.today, s.goal, "heute") : el("div", { class: "mark", "aria-hidden": "true" }, App.icon("check")),
        el("h2", null, !s.today ? "Fertig für jetzt" : s.today >= s.goal ? "Tagesziel geschafft!" : "Gut gemacht!"),
        el("p", null, message),
        el("div", { class: "chips" },
          s.streak ? el("span", { class: "chip tinted c-peach" }, App.icon("flame"), s.streak === 1 ? "1 Tag in Folge" : s.streak + " Tage in Folge") : null,
          upcoming ? el("span", { class: "chip" }, "Nächste Wiederholung in: " + FSRS.label(upcoming, now)) : null),
        el("div", { class: "btn-row" },
          el("a", { class: "btn", href: "cards.html" }, "Andere Stapel"),
          el("a", { class: "btn primary", href: "exercises.html" }, "Eine Übung machen"))));
    }

    function speak(text) {
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text.replace(/[…·↔≈→]/g, " "));
      u.lang = "de-DE"; u.rate = 0.9;
      speechSynthesis.speak(u);
    }

    document.addEventListener("keydown", function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var tag = e.target.tagName;
      if (tag === "SELECT" || tag === "INPUT" || tag === "TEXTAREA") return;
      if (!revealed && (e.key === " " || e.key === "Enter")) {
        if (tag === "BUTTON" || tag === "A") { if (e.key === "Enter") return; }
        e.preventDefault(); reveal();
      } else if (revealed && e.key >= "1" && e.key <= "4") {
        e.preventDefault(); rate(Number(e.key));
      }
    });

    // When the tab becomes visible again (e.g. the next morning), refresh what is due.
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && !revealed) nextCard();
    });

    nextCard();
  }
})();
