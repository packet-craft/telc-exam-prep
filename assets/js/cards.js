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
    { grade: 1, name: "Again", color: "rose" },
    { grade: 2, name: "Hard", color: "peach" },
    { grade: 3, name: "Good", color: "mint" },
    { grade: 4, name: "Easy", color: "sky" }
  ];

  Decks.loadAll().then(function (decks) {
    if (!deckId) return renderList(decks);
    var chosen = deckId === "all" ? decks : decks.filter(function (d) { return d.id === deckId; });
    if (!chosen.length) throw new Error('There is no deck called "' + deckId + '".');
    study(chosen);
  }).catch(function (err) { App.showError(app, err); });

  // ---- Deck list -----------------------------------------------------------

  function renderList(decks) {
    var now = Date.now(), prog = Decks.progress();
    var all = [].concat.apply([], decks.map(function (d) { return d.cards; }));
    var c = Decks.counts(all, prog, now);
    var t = Decks.today(now);

    app.textContent = "";
    app.appendChild(el("h1", null, "Flashcards"));
    app.appendChild(el("p", { class: "lead" },
      "Look at the prompt, answer in your head or aloud, then reveal the card and rate how well you knew it. " +
      "FSRS decides when you see it again."));

    var tiles = el("div", { class: "tiles" });
    decks.forEach(function (deck) { tiles.appendChild(Decks.tile(deck, prog, now)); });
    app.appendChild(tiles);
    app.appendChild(el("p", null, el("a", { class: "btn primary", href: "cards.html?deck=all" }, "Study all decks together")));

    app.appendChild(el("h2", null, "Your progress"));
    app.appendChild(el("div", { class: "stats" },
      stat(t.reviews, "answers today"),
      stat(c.fresh, "not started"),
      stat(c.learning, "learning"),
      stat(c.young, "young"),
      stat(c.mature, "mature (21+ days)"),
      stat(c.total, "cards in total")));

    app.appendChild(el("h2", null, "Settings"));
    app.appendChild(settingsPanel(decks));
  }

  function stat(value, text) { return el("div", { class: "stat" }, el("b", null, String(value)), el("span", null, text)); }

  function settingsPanel(decks) {
    var s = Decks.settings();
    var retention = el("input", { type: "number", id: "set-retention", min: "70", max: "97", step: "1", value: String(Math.round(s.retention * 100)) });
    var perDay = el("input", { type: "number", id: "set-new", min: "0", max: "200", step: "1", value: String(s.newPerDay) });
    var status = el("span", { class: "muted small", role: "status" });

    function save() {
      Decks.saveSettings({ retention: Number(retention.value) / 100, newPerDay: Number(perDay.value) });
      var now = Decks.settings(); // read back: out-of-range values fall back to the defaults
      retention.value = String(Math.round(now.retention * 100));
      perDay.value = String(now.newPerDay);
      status.textContent = "Saved.";
    }
    retention.addEventListener("change", save);
    perDay.addEventListener("change", save);

    var fileInput = el("input", { type: "file", accept: "application/json,.json", hidden: true, onchange: function () {
      var file = fileInput.files[0];
      if (!file) return;
      file.text().then(function (text) {
        var data = JSON.parse(text);
        if (!data || typeof data.progress !== "object") throw new Error("not a backup file");
        if (!confirm("Replace the progress in this browser with the backup from " + (data.exported || "an unknown date") + "?")) return;
        Decks.saveProgress(data.progress);
        if (data.settings) Decks.saveSettings(data.settings);
        if (data.exercises) Object.keys(data.exercises).forEach(function (k) { App.save("ex:" + k, data.exercises[k]); });
        location.reload();
      }).catch(function () { status.textContent = "That file is not a backup from this site."; });
    } });

    return el("div", { class: "panel" },
      el("div", { class: "fields" },
        el("div", { class: "field" }, el("label", { for: "set-retention" }, "Desired retention (%)"), retention),
        el("div", { class: "field" }, el("label", { for: "set-new" }, "New cards per day, per deck"), perDay),
        status),
      el("p", { class: "small muted" },
        "Retention is how sure you want to be of recalling a card when it comes up. 90 is a good balance; " +
        "a higher value means shorter intervals and more reviews. A new value applies from each card's next answer."),
      el("div", { class: "btn-row" },
        el("button", { class: "btn", type: "button", onclick: function () {
          var exercises = {};
          ["adjektivdeklination", "praepositionen"].forEach(function (k) { exercises[k] = App.load("ex:" + k, {}); });
          App.download("deutsch-c1-backup.json", JSON.stringify({
            app: "deutsch-c1-trainer", exported: new Date().toISOString().slice(0, 10),
            settings: Decks.settings(), progress: Decks.progress(), exercises: exercises
          }, null, 1), "application/json");
        } }, "Download backup"),
        el("button", { class: "btn", type: "button", onclick: function () { fileInput.click(); } }, "Restore backup"),
        fileInput,
        el("button", { class: "btn danger", type: "button", onclick: function () {
          if (!confirm("Delete all flashcard progress in this browser? This cannot be undone.")) return;
          App.remove("progress"); App.remove("today");
          location.reload();
        } }, "Reset flashcard progress")));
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
    var stage = el("div");

    var typeSelect = single && Object.keys(single.types).length > 1 ? select("f-type", [["", "All types"]].concat(
      Object.keys(single.types).map(function (k) { return [k, single.types[k]]; })), filter.type) : null;
    var levelSelect = select("f-level", [["", "B2 and C1"], ["B2", "B2 only"], ["C1", "C1 only"]], filter.level);
    function onFilter() {
      filter = { type: typeSelect ? typeSelect.value : "", level: levelSelect.value };
      App.save(filterKey, filter);
      nextCard();
    }
    if (typeSelect) typeSelect.addEventListener("change", onFilter);
    levelSelect.addEventListener("change", onFilter);

    app.textContent = "";
    app.appendChild(el("div", { class: "study-head" },
      el("h1", { lang: single ? "de" : null }, single ? single.title : "All decks"),
      el("a", { href: "cards.html", class: "small" }, "All decks and settings"),
      chips));
    app.appendChild(el("div", { class: "fields" },
      typeSelect && el("div", { class: "field" }, el("label", { for: "f-type" }, "Card type"), typeSelect),
      el("div", { class: "field" }, el("label", { for: "f-level" }, "Level"), levelSelect)));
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
      chips.textContent = "";
      chips.appendChild(el("span", { class: "chip tinted c-sky" }, p.counts.fresh + " new"));
      chips.appendChild(el("span", { class: "chip tinted c-peach" }, p.counts.learning + " learning"));
      chips.appendChild(el("span", { class: "chip tinted c-mint" }, p.counts.due + " to review"));
      stage.textContent = "";
      if (!current) return renderDone(now);
      renderCard();
    }

    function renderCard() {
      var card = current, deck = card.deck;
      var front = el("div", { class: "face front c-" + deck.color, role: "button", tabindex: "0",
        "aria-label": "Show answer", onclick: reveal },
        el("div", { class: "chips" },
          el("span", { class: "chip tinted" }, deck.types[card.type] || card.type),
          el("span", { class: "chip tinted" }, card.level)),
        el("div", { class: "word", lang: "de" }, card.front));
      var box = el("div", { class: "flashcard" }, front);
      var actions = el("div", { class: "actions" },
        el("button", { class: "btn primary show-answer", type: "button", onclick: reveal }, "Show answer"));
      stage.appendChild(box);
      stage.appendChild(actions);
      stage.appendChild(el("p", { class: "hint" }, el("kbd", null, "Space"), " shows the answer · ",
        el("kbd", null, "1"), "–", el("kbd", null, "4"), " rate it"));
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
        card.translation && el("div", { class: "translation" }, card.translation),
        card.example && el("p", { class: "example", lang: "de" }, card.example),
        card.note && el("p", { class: "note", lang: "de" }, card.note),
        "speechSynthesis" in window && el("button", { class: "speak", type: "button",
          onclick: function () { speak(card.example || card.back); } }, "Listen")));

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
      if (!Decks.saveProgress(prog)) alert("Your progress could not be saved. Is browser storage full or blocked?");
      lastId = card.id;
      if ("speechSynthesis" in window) speechSynthesis.cancel();
      nextCard();
    }

    function renderDone(now) {
      var upcoming = pool().map(function (c) { return prog[c.id]; })
        .filter(function (st) { return st && st.st && st.due > now; })
        .map(function (st) { return st.due; }).sort(function (a, b) { return a - b; })[0];
      var untouched = pool().some(function (c) { return !prog[c.id] || !prog[c.id].st; });
      var message = !pool().length ? "No cards match these filters."
        : untouched ? "You have reached today's limit for new cards. More arrive tomorrow, or raise the limit in the settings."
        : "Every card in this selection is scheduled for later.";
      stage.appendChild(el("div", { class: "panel done" },
        el("div", { class: "mark", "aria-hidden": "true" }, "✓"),
        el("h2", { style: "margin-top:0" }, "Done for now"),
        el("p", null, message),
        upcoming && el("p", { class: "muted" }, "Next review in " + FSRS.label(upcoming, now) + "."),
        el("div", { class: "btn-row", style: "justify-content:center" },
          el("a", { class: "btn", href: "cards.html" }, "Other decks"),
          el("a", { class: "btn primary", href: "exercises.html" }, "Do an exercise"))));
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
