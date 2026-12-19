/* Reading page: essays that use expressions from the flashcards, each followed by exercises.
     lesen.html             list of essays
     lesen.html?text=<id>   one essay with its exercises
   In the essay text, [[wording|card-id]] marks an expression from a flashcard; tapping it shows the card.
   Exercises: `comprehension` (one of three options), `grammar` and `vocabulary` (gaps written as
   {answer} or {answer|alternative}; with `choices` the gap is a list to pick from).
   Results are stored under the key "reading": { <essay id>: { best, total, done } }.
   Needs common.js, fsrs.js and decks.js. */
(function () {
  "use strict";
  var el = App.el;
  var app = document.getElementById("app");
  var textId = new URLSearchParams(location.search).get("text");

  var SECTIONS = [
    { key: "comprehension", title: "Leseverstehen", lead: "Wähle die Antwort, die zum Text passt." },
    { key: "grammar", title: "Grammatik", lead: "Ergänze die Lücken: eine Endung, ein Wort oder den fehlenden Satzteil." },
    { key: "vocabulary", title: "Wortschatz", lead: "Die Ausdrücke aus dem Text in neuen Sätzen: Wähle, was passt." }
  ];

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

  function results() { return App.load("reading", {}); }
  function questionCount(essay) {
    return SECTIONS.reduce(function (n, s) { return n + essay[s.key].length; }, 0);
  }

  // ---- List ------------------------------------------------------------------

  function renderList(essays) {
    var res = results();
    var done = essays.filter(function (e) { return res[e.id]; }).length;
    app.textContent = "";
    app.appendChild(el("h1", null, "Lesetexte"));
    app.appendChild(el("p", { class: "lead" },
      "Texte über Indien, Tamil Nadu und Kerala, in denen Ausdrücke aus deinen Karten vorkommen. " +
      "Nach jedem Text folgen Aufgaben zu Leseverstehen, Grammatik und Wortschatz."));
    app.appendChild(App.meter(done, essays.length, done + " von " + essays.length + " Texten bearbeitet"));
    var tiles = el("div", { class: "tiles", style: "margin-top:1.25rem" });
    essays.forEach(function (essay) {
      var r = res[essay.id];
      tiles.appendChild(el("article", { class: "tile c-" + essay.color },
        el("h3", { lang: "de" }, essay.title),
        el("p", { lang: "de" }, essay.description),
        el("div", { class: "chips" },
          el("span", { class: "chip tinted" }, "ca. " + essay.minutes + " Min."),
          el("span", { class: "chip tinted" }, marked(essay.text).length + " Karten-Ausdrücke"),
          r ? el("span", { class: "chip hot" }, "Bestes Ergebnis: " + r.best + " / " + r.total) : null),
        el("div", { class: "btn-row" },
          el("a", { class: "btn tinted", href: "lesen.html?text=" + encodeURIComponent(essay.id) }, r ? "Noch einmal lesen" : "Lesen"))));
    });
    app.appendChild(tiles);
  }

  // ---- One essay -------------------------------------------------------------

  /** "a [[b|id]] c" -> ["a ", { text: "b", id: "id" }, " c"] */
  function parseText(text) {
    var out = [], re = /\[\[([^\]|]+)\|([^\]|]+)\]\]/g, last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) out.push(text.slice(last, m.index));
      out.push({ text: m[1], id: m[2] });
      last = re.lastIndex;
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
  }

  /** The ids of all cards an essay text refers to, each once, in order of appearance. */
  function marked(text) {
    var ids = [];
    parseText(text).forEach(function (p) { if (typeof p !== "string" && ids.indexOf(p.id) === -1) ids.push(p.id); });
    return ids;
  }

  function renderEssay(essay, cards) {
    var prog = Decks.progress();
    var ids = marked(essay.text).filter(function (id) { return cards[id]; });
    var known = ids.filter(function (id) { return prog[id]; }).length;
    var showMarks = App.load("reading-marks", true);

    var note = el("div", { class: "word-note", "aria-live": "polite", hidden: true });
    var article = el("article", { class: "panel reading c-" + essay.color + (showMarks ? "" : " plain"), lang: "de" });
    var active = null;

    function showCard(card, button) {
      if (active) active.classList.remove("on");
      if (active === button) { active = null; note.hidden = true; return; }
      active = button;
      button.classList.add("on");
      note.textContent = "";
      note.appendChild(el("div", null,
        el("b", { lang: "de" }, card.back),
        card.hint ? el("p", { lang: "de" }, card.hint) : null,
        card.example ? el("p", { class: "muted small", lang: "de" }, card.example) : null,
        el("p", { class: "small" }, prog[card.id] ? "Diese Karte lernst du schon. " : "Diese Karte ist noch neu für dich. ",
          card.deck && !card.deck.custom
            ? el("a", { href: "cards.html?deck=" + encodeURIComponent(card.deck.id) }, "Zum Stapel „" + card.deck.title + "“")
            : null)));
      note.appendChild(el("button", { class: "btn quiet", type: "button", "aria-label": "Erklärung schließen",
        onclick: function () { showCard(card, button); } }, "Schließen"));
      note.hidden = false;
    }

    essay.text.split(/\n\s*\n/).forEach(function (para) {
      var p = el("p");
      parseText(para.trim()).forEach(function (part) {
        if (typeof part === "string") return p.appendChild(document.createTextNode(part));
        var card = cards[part.id];
        if (!card) return p.appendChild(document.createTextNode(part.text));
        var b = el("button", { class: "word", type: "button", title: "Karte anzeigen" }, part.text);
        b.addEventListener("click", function () { showCard(card, b); });
        p.appendChild(b);
      });
      article.appendChild(p);
    });

    var toggle = el("input", { type: "checkbox", id: "marks" });
    toggle.checked = showMarks;
    toggle.addEventListener("change", function () {
      App.save("reading-marks", toggle.checked);
      article.classList.toggle("plain", !toggle.checked);
    });

    app.textContent = "";
    app.appendChild(el("div", { class: "study-head" },
      el("h1", { lang: "de" }, essay.title),
      el("a", { href: "lesen.html", class: "small" }, "Alle Lesetexte")));
    app.appendChild(el("div", { class: "chips", style: "margin-bottom:0.9rem" },
      el("span", { class: "chip" }, "ca. " + essay.minutes + " Min."),
      el("span", { class: "chip" }, ids.length + " Ausdrücke aus deinen Karten, " + known + " davon lernst du schon"),
      el("label", { class: "chip", for: "marks" }, toggle, " Ausdrücke hervorheben")));
    app.appendChild(article);
    app.appendChild(note);
    app.appendChild(el("p", { class: "muted small" }, "Tippe auf einen hervorgehobenen Ausdruck, um die Karte dazu zu sehen."));

    app.appendChild(el("h2", null, "Aufgaben zum Text"));
    var score = {}, total = questionCount(essay);
    var summary = el("div");
    SECTIONS.forEach(function (section, i) {
      app.appendChild(renderSection(essay, section, i + 1, function (right) {
        score[section.key] = right;
        if (Object.keys(score).length === SECTIONS.length) finish();
      }));
    });
    app.appendChild(summary);

    function finish() {
      var right = SECTIONS.reduce(function (n, s) { return n + score[s.key]; }, 0);
      var res = results(), old = res[essay.id];
      res[essay.id] = { best: Math.max(right, old ? old.best : 0), total: total, done: (old ? old.done : 0) + 1 };
      App.save("reading", res);
      var share = right / total;
      summary.appendChild(el("div", { class: "panel done c-" + essay.color, style: "margin-top:1rem" },
        App.ring(right, total, "richtig"),
        el("h2", null, share === 1 ? "Fehlerfrei!" : share >= 0.7 ? "Stark!" : share >= 0.4 ? "Gut dabei!" : "Dranbleiben lohnt sich"),
        el("p", { class: "muted" }, "Die Ausdrücke aus dem Text kannst du im Schreibtraining gleich selbst verwenden."),
        el("div", { class: "btn-row" },
          el("a", { class: "btn primary", href: "lesen.html" }, "Nächster Text"),
          el("a", { class: "btn", href: "schreiben.html" }, "Schreibtraining"),
          el("a", { class: "btn", href: "lesen.html?text=" + encodeURIComponent(essay.id) }, "Aufgaben wiederholen"))));
      summary.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  /** One block of questions with its own "Prüfen" button. `onDone(right)` is called once. */
  function renderSection(essay, section, number, onDone) {
    var items = essay[section.key], checks = [];
    var list = el("ol", { class: "questions" });
    items.forEach(function (item) {
      var q = section.key === "comprehension" ? choiceQuestion(item) : gapQuestion(item);
      checks.push(q.check);
      list.appendChild(q.node);
    });
    var status = el("span", { class: "muted", "aria-live": "polite" });
    var button = el("button", { class: "btn primary", type: "submit" }, "Prüfen");
    return el("form", { class: "panel c-" + essay.color, onsubmit: function (e) {
      e.preventDefault();
      if (button.disabled) return;
      button.disabled = true;
      var right = checks.filter(function (check) { return check(); }).length;
      status.textContent = right + " von " + items.length + " richtig";
      App.cheer(App.logActivity("read", items.length));
      onDone(right);
    } },
      el("h3", null, number + ". " + section.title),
      el("p", { class: "muted" }, section.lead),
      list,
      el("div", { class: "btn-row" }, button, status));
  }

  function verdict(right, explanation) {
    return el("div", { class: "explain", lang: "de" },
      el("b", { class: right ? "ok" : "bad" }, right ? "Richtig. " : "Noch nicht. "), el("span", null, explanation));
  }

  /** A question with three options; `item.answer` is the index of the right one. */
  function choiceQuestion(item) {
    var name = "q-" + item.id, radios = [];
    var order = shuffle(item.options.map(function (text, i) { return { text: text, right: i === item.answer }; }));
    var node = el("li", null,
      el("p", { class: "question", lang: "de" }, item.question),
      el("div", { class: "options" }, order.map(function (o) {
        var radio = el("input", { type: "radio", name: name });
        radios.push({ input: radio, option: o });
        o.label = el("label", { class: "option", lang: "de" }, radio, el("span", null, o.text));
        return o.label;
      })));
    return { node: node, check: function () {
      var right = false;
      radios.forEach(function (r) {
        r.input.disabled = true;
        if (r.option.right) r.option.label.classList.add("ok");
        else if (r.input.checked) r.option.label.classList.add("bad");
        if (r.input.checked && r.option.right) right = true;
      });
      node.appendChild(verdict(right, item.explanation));
      return right;
    } };
  }

  /** A sentence with one or more gaps, optionally above it the sentence to rewrite. */
  function gapQuestion(item) {
    var inputs = [];
    var sentence = el("p", { class: "sentence small-sentence", lang: "de" });
    var re = /\{([^}]*)\}/g, last = 0, m;
    while ((m = re.exec(item.text))) {
      if (m.index > last) sentence.appendChild(document.createTextNode(item.text.slice(last, m.index)));
      var answers = m[1].split("|").map(function (a) { return a.trim(); });
      var n = inputs.length + 1, input;
      if (item.choices) {
        input = el("select", { class: "gap", "aria-label": "Lücke " + n },
          el("option", { value: "" }, "…"),
          shuffle(item.choices.slice()).map(function (c) { return el("option", { value: c }, c); }));
      } else {
        input = el("input", { class: "gap", type: "text", "aria-label": "Lücke " + n, autocomplete: "off",
          autocapitalize: "off", autocorrect: "off", spellcheck: "false", size: "1" });
        input.style.width = Math.min(40, Math.max(3.5, answers[0].length + 2.5)) + "ch";
      }
      input.answers = answers;
      inputs.push(input);
      sentence.appendChild(input);
      last = re.lastIndex;
    }
    if (last < item.text.length) sentence.appendChild(document.createTextNode(item.text.slice(last)));
    var node = el("li", null,
      item.source ? el("p", { class: "source", lang: "de" }, item.source) : null,
      sentence);
    return { node: node, check: function () {
      var allRight = true;
      inputs.forEach(function (input) {
        var v = normalise(input.value);
        var right = v !== "" && input.answers.some(function (a) { return normalise(a) === v; });
        allRight = allRight && right;
        input.disabled = true;
        input.classList.add(right ? "ok" : "bad");
        if (!right) {
          if (input.value === "") input.classList.add("empty");
          input.after(el("span", { class: "fix" }, input.answers[0]));
        }
      });
      node.appendChild(verdict(allRight, item.explanation));
      return allRight;
    } };
  }

  /** Ignore case, extra spaces, a leading hyphen ("-en") and punctuation at the end. */
  function normalise(value) {
    return String(value).trim().replace(/\s+/g, " ").replace(/^[-–]+/, "").replace(/[.,;!?]+$/, "").trim().toLowerCase();
  }

  function shuffle(list) {
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = list[i];
      list[i] = list[j]; list[j] = t;
    }
    return list;
  }
})();
