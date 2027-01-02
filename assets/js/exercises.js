/* Exercise page: gap-fill rounds.
     exercises.html            list of exercise sets
     exercises.html?set=<id>   practise one set
   Gaps are written in the data as {answer} or {answer|alternative}; {-} means "no ending"
   (the learner types a hyphen, so an untouched gap is never counted as right).
   A set with mode "transform" shows each item's `source` sentence above the gapped rewrite.
   Needs common.js. */
(function () {
  "use strict";
  var el = App.el;
  var app = document.getElementById("app");
  var setId = new URLSearchParams(location.search).get("set");
  var ROUND = 10;

  App.loadJSON("data/exercises/index.json").then(function (index) {
    return Promise.all(index.sets.map(function (f) { return App.loadJSON("data/exercises/" + f); }));
  }).then(function (sets) {
    if (!setId) return renderList(sets);
    var set = sets.filter(function (s) { return s.id === setId; })[0];
    if (!set) throw new Error('Es gibt keine Übung mit dem Namen „' + setId + '“.');
    start(set);
  }).catch(function (err) { App.showError(app, err); });

  /** Per-item record: number of correct answers in a row (0 after a mistake). 2 or more counts as mastered. */
  function streaks(set) { return App.load("ex:" + set.id, {}); }
  function mastered(set, items) {
    var s = streaks(set);
    return items.filter(function (it) { return s[it.id] >= 2; }).length;
  }

  function renderList(sets) {
    app.textContent = "";
    app.appendChild(el("h1", null, "Übungen"));
    app.appendChild(el("p", { class: "lead" },
      "Kurze Runden mit zehn Sätzen. Sätze mit Fehlern kommen zuerst wieder; nach zwei richtigen Antworten hintereinander gilt ein Satz als gemeistert."));
    var tiles = el("div", { class: "tiles" });
    sets.forEach(function (set) { tiles.appendChild(App.exerciseTile(set)); });
    tiles.appendChild(App.writingTile(App.load("texts", []).length));
    app.appendChild(tiles);
  }

  // ---- One exercise set ------------------------------------------------------

  function start(set) {
    var category = App.load("ex-cat:" + set.id, "");
    if (category && !set.categories[category]) category = "";
    var stage = el("div", { class: "c-" + set.color });

    var catSelect = el("select", { id: "cat" }, el("option", { value: "" }, "Alle Themen"),
      Object.keys(set.categories).map(function (k) { return el("option", { value: k, lang: "de" }, set.categories[k]); }));
    catSelect.value = category;
    catSelect.addEventListener("change", function () {
      category = catSelect.value;
      App.save("ex-cat:" + set.id, category);
      intro();
    });

    app.textContent = "";
    app.appendChild(el("div", { class: "study-head" },
      el("h1", { lang: "de" }, set.title),
      el("a", { href: "exercises.html", class: "small" }, "Alle Übungen")));
    app.appendChild(el("div", { class: "fields" },
      el("div", { class: "field" }, el("label", { for: "cat" }, "Thema"), catSelect)));
    app.appendChild(stage);
    if (set.mode === "ending") app.appendChild(endingsReference());

    function items() {
      return set.items.filter(function (it) { return !category || it.category === category; });
    }

    function intro() {
      var list = items();
      stage.textContent = "";
      var done = mastered(set, list);
      var bridges = set.bruecken || {};
      var shown = (category ? [category] : Object.keys(set.categories)).filter(function (k) { return bridges[k]; });
      stage.appendChild(el("div", { class: "panel c-" + set.color },
        App.meter(done, list.length, done + " von " + list.length + " Sätzen in diesem Thema gemeistert"),
        el("p", { style: "margin-top:1rem" }, set.mode === "ending"
          ? "Tippe hinter jedes Adjektiv die fehlende Endung, zum Beispiel en. Hat das Wort keine Endung, tippe einen Bindestrich (-)."
          : set.mode === "transform"
            ? "Oben steht der Ausgangssatz, darunter derselbe Satz in anderer Form. Schreib den fehlenden Teil so, dass die Bedeutung gleich bleibt. " +
              "Oft gibt es mehrere richtige Lösungen: Wenn deine Lösung nicht erkannt wird, aber stimmt, kannst du sie selbst als richtig werten."
            : "Ergänze in jeder Lücke das fehlende Wort. Wo eine Liste erscheint, wähle daraus."),
        el("div", { class: "btn-row" },
          el("button", { class: "btn primary big", type: "button", onclick: round }, App.icon("play"), "Runde starten"),
          el("button", { class: "btn quiet", type: "button", onclick: function () {
            if (!confirm("Den Lernstand dieser Übung löschen?")) return;
            App.remove("ex:" + set.id); intro();
          } }, "Übung zurücksetzen"))));
      // What English and Tamil do in the same place: open for the chosen topic, folded when all topics are mixed.
      shown.forEach(function (k) {
        stage.appendChild(App.bridge(bridges[k], { closed: !category, title: "Sprachbrücke: " + set.categories[k] }));
      });
    }

    /** Ten sentences: weakest first (lowest streak), random within the same streak. */
    function chooseRound() {
      var s = streaks(set);
      return items().map(function (it) { return { it: it, key: (s[it.id] || 0) + Math.random() }; })
        .sort(function (a, b) { return a.key - b.key; })
        .slice(0, ROUND)
        .map(function (x) { return x.it; })
        .sort(function () { return Math.random() - 0.5; });
    }

    function round() {
      var queue = chooseRound(), index = 0, results = [];

      function show() {
        var item = queue[index], checked = false;
        var parts = parse(item.text);
        var inputs = [];
        var sentence = el("p", { class: "sentence", lang: "de" });
        parts.forEach(function (part) {
          if (typeof part === "string") { sentence.appendChild(document.createTextNode(part)); return; }
          var n = inputs.length + 1, input;
          if (item.choices) {
            input = el("select", { class: "gap", "aria-label": "Lücke " + n },
              el("option", { value: "" }, "…"),
              shuffle(item.choices.slice()).map(function (c) { return el("option", { value: c }, c); }));
          } else {
            input = el("input", { class: "gap" + (set.mode === "ending" ? " ending" : ""), type: "text",
              "aria-label": "Lücke " + n, autocomplete: "off", autocapitalize: "off", autocorrect: "off", spellcheck: "false",
              size: "1" });
            if (set.mode !== "ending") input.style.width = Math.min(46, Math.max(4, part.answers[0].length + 2.5)) + "ch";
          }
          input.answers = part.answers;
          inputs.push(input);
          sentence.appendChild(input);
        });

        var feedback = el("div", { "aria-live": "polite" });
        var button = el("button", { class: "btn primary", type: "submit" }, "Prüfen");
        var form = el("form", { class: "panel", onsubmit: function (e) {
          e.preventDefault();
          if (checked) { index += 1; return index < queue.length ? show() : summary(); }
          checked = true;
          var allRight = true;
          inputs.forEach(function (input) {
            var right = isRight(input.value, input.answers);
            allRight = allRight && right;
            input.disabled = true;
            input.classList.add(right ? "ok" : "bad");
            if (!right) {
              if (input.value === "") input.classList.add("empty");
              input.after(el("span", { class: "fix" }, display(input.answers[0])));
            }
          });
          var s = streaks(set), before = s[item.id] || 0;
          s[item.id] = allRight ? before + 1 : 0;
          App.save("ex:" + set.id, s);
          var result = { item: item, right: allRight };
          results.push(result);
          var verdict = el("b", { class: allRight ? "ok" : "bad" }, allRight ? "Richtig. " : "Noch nicht. ");
          feedback.appendChild(el("div", { class: "explain" }, verdict, el("span", null, item.explanation)));
          if (!allRight && set.mode === "transform") {
            // Free rewrites have more correct answers than a list can hold: let the learner overrule the check.
            var override = el("button", { class: "btn quiet", type: "button", onclick: function () {
              var now = streaks(set);
              now[item.id] = before + 1;
              App.save("ex:" + set.id, now);
              result.right = true;
              verdict.className = "ok";
              verdict.textContent = "Als richtig gewertet. ";
              override.remove();
            } }, "Meine Lösung stimmt trotzdem");
            feedback.appendChild(el("div", { class: "btn-row" }, override));
          }
          button.textContent = index + 1 < queue.length ? "Weiter" : "Abschließen";
          button.focus();
        } },
          el("div", { class: "progress", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(queue.length),
            "aria-valuenow": String(index), "aria-label": "Fortschritt der Runde" },
            el("div", { style: "width:" + (index / queue.length * 100) + "%" })),
          el("div", { class: "chips" },
            el("span", { class: "chip tinted", lang: "de" }, set.categories[item.category] || item.category),
            el("span", { class: "chip" }, (index + 1) + " / " + queue.length)),
          item.source && el("p", { class: "source", lang: "de" }, item.source),
          sentence, feedback,
          el("div", { class: "btn-row" }, button));

        stage.textContent = "";
        stage.appendChild(form);
        if (inputs[0]) inputs[0].focus();
      }

      function summary() {
        var right = results.filter(function (r) { return r.right; }).length;
        var missed = results.filter(function (r) { return !r.right; });
        stage.textContent = "";
        stage.appendChild(el("div", { class: "panel done" },
          App.ring(right, results.length, "richtig"),
          el("h2", null, "Ergebnis der Runde"),
          el("p", { class: "muted" }, missed.length
            ? "Diese Sätze kommen in der nächsten Runde zuerst wieder:"
            : "Alle Sätze dieser Runde waren richtig."),
          missed.length ? el("ul", { class: "review-list" }, missed.map(function (r) {
            return el("li", null,
              r.item.source && el("div", { class: "small muted", lang: "de" }, r.item.source),
              el("div", { class: "solution", lang: "de" }, parse(r.item.text).map(function (p) {
                return typeof p === "string" ? p : el("b", null, display(p.answers[0]) || "–");
              })),
              el("div", { class: "small muted", lang: "de" }, r.item.explanation));
          })) : null,
          el("div", { class: "btn-row" },
            el("button", { class: "btn primary", type: "button", onclick: round }, "Noch eine Runde"),
            el("a", { class: "btn", href: "cards.html" }, "Karteikarten"))));
      }

      if (!queue.length) return intro();
      show();
    }

    intro();
  }

  // ---- Helpers -----------------------------------------------------------------

  /** "Das hoh{e} Haus" -> ["Das hoh", { answers: ["e"] }, " Haus"] */
  function parse(text) {
    var out = [], re = /\{([^}]*)\}/g, last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) out.push(text.slice(last, m.index));
      out.push({ answers: m[1].split("|").map(function (a) { return a.trim(); }) });
      last = re.lastIndex;
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
  }

  /** Ignore case, extra spaces, a leading hyphen ("-en") and punctuation at the end. */
  function normalise(value) {
    return String(value).trim().replace(/\s+/g, " ").replace(/^[-–]+/, "").replace(/[.,;!?]+$/, "").trim().toLowerCase();
  }

  function isRight(value, answers) {
    var raw = String(value).trim();
    // "No ending" has to be stated with a hyphen; an empty gap is an unanswered gap.
    if (answers.indexOf("-") !== -1 && /^[-–]$/.test(raw)) return true;
    if (raw === "") return false;
    var v = normalise(raw);
    return answers.some(function (a) { return a !== "-" && normalise(a) === v; });
  }

  /** What to show as the solution: "-" in the data means no ending. */
  function display(answer) { return answer === "-" ? "(keine Endung)" : answer; }

  function shuffle(list) {
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = list[i];
      list[i] = list[j]; list[j] = t;
    }
    return list;
  }

  /** The three ending tables, as a fold-out reference under the adjective exercise. */
  function endingsReference() {
    var tables = [
      ["Nach der, dieser, jeder, welcher, alle", [["e", "e", "e", "en"], ["en", "e", "e", "en"], ["en", "en", "en", "en"], ["en", "en", "en", "en"]]],
      ["Nach ein, kein, mein, dein, sein …", [["er", "es", "e", "en"], ["en", "es", "e", "en"], ["en", "en", "en", "en"], ["en", "en", "en", "en"]]],
      ["Ohne Artikel", [["er", "es", "e", "e"], ["en", "es", "e", "e"], ["em", "em", "er", "en"], ["en", "en", "er", "er"]]]
    ];
    var cases = ["Nominativ", "Akkusativ", "Dativ", "Genitiv"];
    return el("details", { class: "panel", style: "margin-top:1rem" },
      el("summary", null, "Endungstabellen"),
      el("div", { class: "table-scroll", lang: "de" }, tables.map(function (t) {
        return el("table", { class: "endings" },
          el("caption", null, t[0]),
          el("thead", null, el("tr", null, el("td", { style: "background:none" }),
            ["maskulin", "neutrum", "feminin", "Plural"].map(function (h) { return el("th", { scope: "col" }, h); }))),
          el("tbody", null, t[1].map(function (row, i) {
            return el("tr", null, el("th", { scope: "row" }, cases[i]),
              row.map(function (e) { return el("td", { class: e }, "-" + e); }));
          })));
      })),
      el("p", { class: "small muted" },
        "Faustregel: Das Kasussignal (r, s, e, n, m) steht nur einmal, am Artikel, wenn er eines trägt, sonst am Adjektiv. " +
        "Trägt der Artikel das Signal schon, bekommt das Adjektiv -e oder -en."));
  }
})();
