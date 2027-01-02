/* Lesson page: lektion.html?id=<lesson id>[&schritt=<step id>]
   A lesson is a sequence of short steps of different kinds (see Lessons.TYPES and README.md). One step is on
   screen at a time; the row of round buttons at the top jumps to any of them, so the order is a suggestion.
   A step counts as done when its task has been checked, or, for steps without a check, when the learner moves on.
   Needs common.js, fsrs.js, decks.js, tasks.js and lessons.js. */
(function () {
  "use strict";
  var el = App.el;
  var app = document.getElementById("app");
  var params = new URLSearchParams(location.search);
  var lessonId = params.get("id");

  // Steps that have nothing to check: moving on marks them as done.
  var PASSIVE = { story: 1, karten: 1, aussprache: 1, sprechen: 1, alltag: 1, spiel: 1 };

  Promise.all([Lessons.loadAll(), Decks.loadAll(), Lessons.audio()]).then(function (loaded) {
    var lesson = loaded[0].filter(function (l) { return l.id === lessonId; })[0];
    if (!lesson) throw new Error("Es gibt keine Lektion mit dem Namen „" + lessonId + "“.");
    start(lesson, loaded[0], loaded[1], loaded[2]);
  }).catch(function (err) { App.showError(app, err); });

  function start(lesson, lessons, decks, audio) {
    var cards = {}, lessonCards = [];
    decks.forEach(function (deck) {
      deck.cards.forEach(function (c) { cards[c.id] = c; if (c.lesson === lesson.id) lessonCards.push(c); });
    });
    var prog = Decks.progress();
    var st = Lessons.stateOf(lesson.id);
    var steps = lesson.steps;
    var playing = null; // the Audio element that is playing, if any
    var view = "start"; // "start", a step id, or "ende"

    App.save("lesson-current", lesson.id);
    document.title = "Lektion " + lesson.number + ": " + lesson.title + " · Deutsch C1 Trainer";

    var rail = el("nav", { class: "rail", "aria-label": "Schritte der Lektion" });
    var stage = el("div", { class: "stage" });
    var nav = el("div", { class: "step-nav" });
    var toc = el("dialog", { class: "toc", "aria-label": "Inhalt der Lektion" });
    toc.addEventListener("click", function (e) { if (e.target === toc) toc.close(); }); // a click on the backdrop

    app.textContent = "";
    app.className = "lesson c-" + lesson.color;
    app.appendChild(el("div", { class: "lesson-head" },
      el("a", { class: "small", href: "index.html" }, "← Lernpfad"),
      el("span", { class: "muted small" }, "Lektion " + lesson.number + " · " + lesson.title),
      el("button", { class: "toc-open", type: "button", "aria-haspopup": "dialog", onclick: openToc }, App.icon("order"), "Inhalt")));
    app.appendChild(toc);
    app.appendChild(rail);
    app.appendChild(stage);
    app.appendChild(nav);

    function save() { Lessons.saveStateOf(lesson.id, st); }
    function stepById(id) { return steps.filter(function (s) { return s.id === id; })[0]; }
    function isDone(step) { return !!(st.steps[step.id] && st.steps[step.id].done); }
    function keyOf(step, n) { return lesson.id + "/" + step.id + (n === undefined ? "" : "/" + n); }

    function quiet() {
      Tasks.stopSpeaking();
      if (playing) { playing.pause(); playing = null; }
    }

    /** Play the recording for `key` if there is one, otherwise let the browser read `parts` aloud. */
    function listen(key, parts, opts) {
      quiet();
      if (audio[key]) {
        playing = new Audio(audio[key].file);
        if (opts && opts.rate) playing.playbackRate = opts.rate;
        playing.play().catch(function () { Tasks.speak(parts, opts); });
      } else {
        Tasks.speak(parts, opts);
      }
    }

    function listenButton(key, text, labelText, opts) {
      if (!audio[key] && !Tasks.canSpeak) return null;
      return el("button", { class: "speak", type: "button", onclick: function () { listen(key, text, opts); } },
        App.icon("sound"), labelText || "Anhören");
    }

    function complete(step, result) {
      var r = result || {};
      r.done = true;
      st.steps[step.id] = r;
      save();
      drawRail();
      drawNav();
    }

    // ---- Navigation ----------------------------------------------------------------

    function go(next, push) {
      quiet();
      var leaving = stepById(view);
      if (leaving && PASSIVE[leaving.type] && !isDone(leaving) && next !== view) complete(leaving);
      view = next === "start" || next === "ende" || stepById(next) ? next : "start";
      if (view !== "start") { st.current = view; save(); }
      var url = Lessons.href(lesson, view === "start" ? "" : view);
      if (push) history.pushState(null, "", url); else history.replaceState(null, "", url);
      draw();
      window.scrollTo(0, 0);
    }

    /** The list of all pages of the lesson; `after` runs after a jump (it closes the contents dialog). */
    function plan(after) {
      return el("ol", { class: "plan" }, steps.map(function (step) {
        var t = Lessons.TYPES[step.type], here = view === step.id;
        return el("li", { class: (isDone(step) ? "done" : "") + (here ? " here" : "") },
          el("button", { type: "button", "aria-current": here ? "step" : null, onclick: function () { if (after) after(); go(step.id, true); } },
            el("span", { class: "plan-icon" }, App.icon(isDone(step) ? "check" : t.icon)),
            el("span", null, el("b", { lang: "de" }, step.title), el("small", null, t.name + (step.minutes ? " · ca. " + step.minutes + " Min." : "")))));
      }));
    }

    /** The contents, reachable from every page: jump anywhere without going back to the overview. */
    function openToc() {
      function close() { toc.close(); }
      var done = Lessons.doneSteps(lesson, st);
      toc.textContent = "";
      toc.appendChild(el("div", { class: "toc-head" },
        el("div", null, el("h2", null, "Inhalt"),
          el("p", { class: "muted small" }, done + " von " + steps.length + " Seiten erledigt · ca. " + lesson.minutes + " Min. insgesamt")),
        el("button", { class: "btn quiet", type: "button", onclick: close }, "Schließen")));
      toc.appendChild(el("div", { class: "btn-row toc-ends" },
        el("button", { class: "btn", type: "button", onclick: function () { close(); go("start", true); } }, App.icon("map"), "Überblick"),
        el("button", { class: "btn", type: "button", onclick: function () { close(); go("ende", true); } }, App.icon("flag"), "Abschluss")));
      toc.appendChild(plan(close));
      if (toc.showModal) toc.showModal(); else toc.setAttribute("open", "");
      var here = toc.querySelector(".here");
      if (here) { here.scrollIntoView({ block: "center" }); here.querySelector("button").focus(); }
    }

    function order() { return ["start"].concat(steps.map(function (s) { return s.id; }), ["ende"]); }

    function drawRail() {
      rail.textContent = "";
      var list = el("ol");
      function item(id, iconName, labelText, done) {
        var current = view === id;
        list.appendChild(el("li", null, el("button", { type: "button", class: "dot" + (done ? " done" : "") + (current ? " on" : ""),
          "aria-current": current ? "step" : null, title: labelText, "aria-label": labelText + (done ? " (erledigt)" : ""),
          onclick: function () { go(id, true); } }, App.icon(done && !current ? "check" : iconName))));
      }
      item("start", "map", "Überblick", false);
      steps.forEach(function (step, i) {
        item(step.id, Lessons.TYPES[step.type].icon, (i + 1) + ". " + Lessons.TYPES[step.type].name + ": " + step.title, isDone(step));
      });
      item("ende", "flag", "Abschluss", Lessons.doneSteps(lesson, st) === steps.length);
      rail.appendChild(list);
      var on = rail.querySelector(".on");
      if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest", inline: "center" });
    }

    function drawNav() {
      nav.textContent = "";
      var ids = order(), i = ids.indexOf(view);
      var step = stepById(view);
      if (i > 0) nav.appendChild(el("button", { class: "btn quiet", type: "button", onclick: function () { go(ids[i - 1], true); } },
        App.icon("back"), "Zurück"));
      if (view !== "start") nav.appendChild(el("button", { class: "btn quiet", type: "button", "aria-haspopup": "dialog", onclick: openToc },
        App.icon("order"), "Inhalt"));
      if (i < ids.length - 1) {
        var open = step && !PASSIVE[step.type] && !isDone(step);
        // From the overview, go on where the learner left off.
        var undone = steps.filter(function (s) { return !isDone(s); })[0];
        var target = view === "start" ? (undone ? undone.id : "ende") : ids[i + 1];
        nav.appendChild(el("button", { class: "btn big " + (open ? "" : "primary"), type: "button",
          onclick: function () { go(target, true); } },
          view === "start" ? (Lessons.doneSteps(lesson, st) ? "Weitermachen" : "Los geht’s")
            : open ? "Überspringen" : i === ids.length - 2 ? "Zum Abschluss" : "Weiter", App.icon("arrow")));
      }
    }

    function draw() {
      drawRail();
      stage.textContent = "";
      if (view === "start") stage.appendChild(overview());
      else if (view === "ende") stage.appendChild(ending());
      else stage.appendChild(stepView(stepById(view)));
      drawNav();
    }

    // ---- Overview and ending ------------------------------------------------------------

    function overview() {
      var c = Decks.counts(lessonCards, prog, Date.now());
      return el("div", null,
        el("div", { class: "hero lesson-hero cover" },
          el("span", { class: "issue", "aria-hidden": "true" }, "Heft", el("b", null, ("0" + lesson.number).slice(-2))),
          el("div", { class: "hero-text" },
            el("p", { class: "eyebrow" }, "Lektion " + lesson.number + " · " + lesson.topic),
            el("h1", { lang: "de" }, lesson.title),
            el("p", { class: "hero-line", lang: "de" }, lesson.description),
            el("div", { class: "chips" },
              el("span", { class: "chip" }, "Grammatik: " + lesson.grammar),
              el("span", { class: "chip" }, steps.length + " Seiten · ca. " + lesson.minutes + " Min."),
              el("span", { class: "chip" }, lessonCards.length + " Karten, " + (c.total - c.fresh) + " begonnen")))),
        el("div", { class: "panel" },
          el("h2", { style: "margin-top:0" }, "Das kannst du danach"),
          el("ul", { class: "points" }, lesson.goals.map(function (g) { return el("li", { lang: "de" }, g); }))),
        el("div", { class: "panel" },
          el("h2", { style: "margin-top:0" }, "Inhalt"),
          el("p", { class: "muted small" }, "Die Reihenfolge ist ein Vorschlag. Du kannst jederzeit springen, Pausen machen und später weitermachen."),
          plan()));
    }

    function ending() {
      var done = Lessons.doneSteps(lesson, st);
      var c = Decks.counts(lessonCards, prog, Date.now());
      var scored = steps.filter(function (s) { return st.steps[s.id] && st.steps[s.id].total; });
      var nextLesson = lessons[lesson.number]; // number is 1-based, so this is the following lesson
      var missions = steps.filter(function (s) { return s.type === "alltag"; });
      return el("div", null,
        el("div", { class: "panel done" },
          App.ring(done, steps.length, "Schritten"),
          el("h2", null, done === steps.length ? "Lektion abgeschlossen" : "Zwischenstand"),
          el("p", { class: "muted" }, done === steps.length
            ? "Die Karten dieser Lektion kommen ab jetzt in deinen Wiederholungen wieder."
            : "Offene Schritte sind oben noch ohne Haken. Du kannst jederzeit zurückspringen."),
          el("div", { class: "btn-row" },
            el("a", { class: "btn" + (nextLesson ? "" : " primary"), href: "cards.html?lesson=" + encodeURIComponent(lesson.id) },
              c.fresh ? "Karten der Lektion lernen (" + c.fresh + " neu)" : "Karten der Lektion wiederholen"),
            nextLesson ? el("a", { class: "btn primary", href: Lessons.href(nextLesson) }, "Lektion " + nextLesson.number + ": " + nextLesson.title) : null,
            el("a", { class: "btn quiet", href: "index.html" }, "Zum Lernpfad"))),
        el("div", { class: "panel" },
          el("h2", { style: "margin-top:0" }, "Kann ich das jetzt?"),
          el("p", { class: "muted small" }, "Hake ab, was du dir zutraust. Was offen bleibt, ist ein guter Grund, einen Schritt zu wiederholen."),
          el("ul", { class: "checklist" }, lesson.goals.map(function (g, i) {
            var box = el("input", { type: "checkbox" });
            box.checked = !!st.goals[i];
            box.addEventListener("change", function () { st.goals[i] = box.checked; save(); });
            return el("li", null, el("label", { lang: "de" }, box, el("span", null, g)));
          }))),
        scored.length ? el("div", { class: "panel" },
          el("h2", { style: "margin-top:0" }, "Deine Ergebnisse"),
          el("ul", { class: "results" }, scored.map(function (s) {
            var r = st.steps[s.id];
            return el("li", null, el("button", { type: "button", class: "linklike", onclick: function () { go(s.id, true); } }, s.title),
              el("span", { class: "chip tinted" }, r.right + " von " + r.total));
          }))) : null,
        missions.length ? el("div", { class: "panel c-butter" },
          el("h2", { style: "margin-top:0" }, "Für die nächsten Tage"),
          missions.map(function (m) { return el("p", { lang: "de" }, el("b", null, m.title + ": "), m.text); })) : null);
    }

    // ---- One step -------------------------------------------------------------------------

    function stepView(step) {
      var t = Lessons.TYPES[step.type], n = steps.indexOf(step) + 1;
      var box = el("section", { class: "step page step-" + step.type },
        el("div", { class: "step-head" },
          el("div", { class: "page-top" },
            el("span", { class: "stamp" }, App.icon(t.icon), t.name),
            el("span", { class: "page-no" }, "Seite " + n + " / " + steps.length)),
          el("h1", { lang: "de" }, step.title),
          el("p", { class: "mood" }, t.mood + (step.minutes ? " · ca. " + step.minutes + " Min." : ""))));
      // Explaining steps place their bridge themselves, next to the explanation; elsewhere it comes folded before the task.
      if (step.bruecke && !OWN_BRIDGE[step.type]) box.appendChild(App.bridge(step.bruecke, { closed: true }));
      box.appendChild(RENDER[step.type](step));
      if (step.sagmal) box.appendChild(el("aside", { class: "sagmal" },
        el("b", null, App.icon("chat"), "Sag’s locker"), el("span", { lang: "de" }, step.sagmal)));
      return box;
    }

    function texts(value, attrs) { return value ? App.paragraphs(value, Object.assign({ lang: "de" }, attrs || {})) : null; }

    function scoreDone(step) {
      return function (right, total) { complete(step, { right: right, total: total }); };
    }

    var RENDER = {}, OWN_BRIDGE = { grammatik: 1, muendlich: 1, aussprache: 1 };

    // A scene of the story. Expressions from the cards can be tapped.
    RENDER.story = function (step) {
      var article = el("article", { class: "panel reading story", lang: "de" });
      var note = Tasks.markedText(article, step.text, cards, prog);
      return el("div", null, article, note,
        Tasks.reader(Tasks.plain(step.text)),
        step.prompt ? el("div", { class: "notice aside" }, el("b", null, "Und du? "), el("span", { lang: "de" }, step.prompt)) : null);
    };

    // The lesson's flashcards: a few to look at right away, and the way to the FSRS session.
    RENDER.karten = function (step) {
      var c = Decks.counts(lessonCards, prog, Date.now());
      var preview = (step.preview || []).map(function (id) { return cards[id]; }).filter(Boolean);
      return el("div", null,
        texts(step.intro, { class: "lead" }),
        el("div", { class: "flips" }, preview.map(function (card) {
          var back = el("span", { class: "flip-back", hidden: true },
            el("b", { lang: "de" }, card.back), card.example ? el("small", { lang: "de" }, card.example) : null,
            card.en ? el("small", { class: "en", lang: "en" }, card.en) : null,
            card.register ? el("small", { class: "reg" }, Decks.REGISTERS[card.register].label +
              (card.alt && card.alt.length ? ". Im Gespräch eher: " + card.alt.join(" · ") : "")) : null);
          var b = el("button", { class: "flip", type: "button", "aria-expanded": "false" },
            el("span", { class: "flip-front" }, el("b", { lang: "de" }, card.front), card.hint ? el("small", { lang: "de" }, card.hint) : null),
            back);
          b.addEventListener("click", function () {
            back.hidden = !back.hidden;
            b.classList.toggle("open", !back.hidden);
            b.setAttribute("aria-expanded", String(!back.hidden));
          });
          return b;
        })),
        el("p", { class: "muted small" }, "Tippe auf eine Karte, um die Lösung zu sehen."),
        el("div", { class: "panel" },
          el("h3", null, "Die " + lessonCards.length + " Karten dieser Lektion"),
          el("p", null, "Zu dieser Lektion gehören Karten aus allen vier Stapeln. FSRS plant die Wiederholungen wie gewohnt; " +
            "du musst nicht alle auf einmal lernen. Zehn neue Karten und dann weiter im Text ist ein guter Rhythmus."),
          App.meter(c.total - c.fresh, c.total, (c.total - c.fresh) + " von " + c.total + " Karten begonnen"),
          el("div", { class: "btn-row", style: "margin-top:1rem" },
            el("a", { class: "btn tinted", href: "cards.html?lesson=" + encodeURIComponent(lesson.id) }, App.icon("cards"),
              c.fresh ? "Karten lernen" : "Karten wiederholen"))));
    };

    // A reading text from data/reading/ with its three exercise blocks.
    RENDER.lesen = function (step) {
      var box = el("div", null, el("p", { class: "muted" }, "Der Text wird geladen …"));
      App.loadJSON("data/reading/" + step.text + ".json").then(function (essay) {
        box.textContent = "";
        if (step.intro) box.appendChild(el("p", { class: "lead", lang: "de" }, step.intro));
        box.appendChild(Tasks.essay(essay, cards, prog, scoreDone(step)));
      }).catch(function (err) { App.showError(box, err); });
      return box;
    };

    RENDER.grammatik = function (step) {
      return el("div", null,
        el("div", { class: "panel" },
          texts(step.explanation),
          step.rules ? el("ul", { class: "rules" }, step.rules.map(function (r) {
            return el("li", null, el("b", { lang: "de" }, r.rule), r.example ? el("span", { lang: "de" }, r.example) : null);
          })) : null,
          step.table ? el("div", { class: "table-scroll" }, el("table", { class: "grid" },
            step.table.caption ? el("caption", null, step.table.caption) : null,
            step.table.head ? el("thead", null, el("tr", null, step.table.head.map(function (h) { return el("th", { scope: "col" }, h); }))) : null,
            el("tbody", null, step.table.rows.map(function (row) {
              return el("tr", null, row.map(function (cell, i) { return el(i === 0 ? "th" : "td", i === 0 ? { scope: "row" } : null, cell); }));
            })))) : null,
          step.tip ? el("div", { class: "notice" }, el("b", null, "Merkhilfe: "), el("span", { lang: "de" }, step.tip)) : null),
        step.spoken ? spokenBox(step.spoken) : null,
        App.bridge(step.bruecke),
        Tasks.block({ title: "Jetzt du", lead: step.lead || "Ergänze die Lücken.", items: step.items, onDone: scoreDone(step) }));
    };

    var USAGE = {
      haeufig: { label: "Hörst du ständig", cls: "c-mint" },
      teilweise: { label: "Teils, teils", cls: "c-butter" },
      selten: { label: "Fast nur geschrieben", cls: "c-rose" }
    };

    /** Does this grammar live in spoken German, and what do people say instead? */
    function spokenBox(spoken) {
      var u = USAGE[spoken.usage] || USAGE.teilweise;
      return el("div", { class: "panel spoken " + u.cls },
        el("div", { class: "spoken-head" },
          el("h3", null, App.icon("chat"), "Und im Gespräch?"),
          el("span", { class: "chip hot" }, u.label)),
        texts(spoken.text),
        spoken.alternatives && spoken.alternatives.length ? el("ul", { class: "swaps" }, spoken.alternatives.map(function (a) {
          return el("li", null,
            el("span", { class: "swap-a", lang: "de" }, el("small", null, "Geschrieben"), a.written),
            el("span", { class: "swap-b", lang: "de" }, el("small", null, "Gesprochen"), a.spoken),
            a.note ? el("span", { class: "swap-note", lang: "de" }, a.note) : null);
        })) : null);
    }

    RENDER.luecken = function (step) {
      return Tasks.block({ lead: step.lead, items: step.items, onDone: scoreDone(step) });
    };

    // The lesson's own cards, each in a new sentence.
    RENDER.wortschatz = function (step) {
      return Tasks.block({ lead: step.lead || "Jede Lücke gehört zu einer Karte dieser Lektion.", items: step.items, onDone: scoreDone(step) });
    };

    // Tips for sounding natural: the textbook version next to what people really say.
    RENDER.muendlich = function (step) {
      return el("div", null,
        el("div", { class: "panel" }, texts(step.intro),
          el("p", { class: "muted small" }, "Alles hier gilt fürs Sprechen und für Chats. In der Prüfung und in formellen Mails schreibst du die linke Fassung.")),
        App.bridge(step.bruecke),
        el("ol", { class: "tips" }, step.tips.map(function (t) {
          return el("li", { class: "panel" },
            el("h3", { lang: "de" }, t.tip),
            el("p", { lang: "de" }, t.text),
            el("div", { class: "swaps one" }, el("div", null,
              el("span", { class: "swap-a", lang: "de" }, el("small", null, "Lehrbuch"), t.steif),
              el("span", { class: "swap-b", lang: "de" }, el("small", null, "Im Gespräch"), t.locker))),
            Tasks.canSpeak ? el("button", { class: "speak", type: "button", onclick: function () { quiet(); Tasks.speak(t.locker, { rate: 1 }); } },
              App.icon("sound"), "Anhören und nachsprechen") : null);
        })),
        Tasks.block({ title: "Was klingt natürlicher?", lead: step.lead || "Wähle, was du im Gespräch wirklich hören würdest.", items: step.items, onDone: scoreDone(step) }));
    };

    // ---- Games: short breathers that still use the lesson's words -------------------------------

    var GAMES = {};

    // Find the two cards that belong together.
    GAMES.memory = function (step, finish) {
      var tiles = [], open = [], moves = 0, left = step.pairs.length, busy = false;
      var status = el("p", { class: "muted", "aria-live": "polite" }, "Deck zwei Karten auf, die zusammengehören.");
      step.pairs.forEach(function (pair, i) { pair.forEach(function (text) { tiles.push({ text: text, pair: i }); }); });
      Tasks.shuffle(tiles);
      var grid = el("div", { class: "memory" }, tiles.map(function (tile) {
        var b = el("button", { class: "memo", type: "button", "aria-label": "Verdeckte Karte" }, el("span", { lang: "de" }, tile.text));
        b.addEventListener("click", function () {
          if (busy || b.classList.contains("up")) return;
          b.classList.add("up"); b.setAttribute("aria-label", tile.text);
          open.push({ node: b, tile: tile });
          if (open.length < 2) return;
          moves++;
          var pairOpen = open; open = [];
          if (pairOpen[0].tile.pair === pairOpen[1].tile.pair) {
            pairOpen.forEach(function (o) { o.node.classList.add("ok"); o.node.disabled = true; });
            left--;
            status.textContent = left ? "Passt. Noch " + left + (left === 1 ? " Paar." : " Paare.") : "Alle Paare gefunden, in " + moves + " Zügen.";
            if (!left) finish();
          } else {
            busy = true;
            status.textContent = "Kein Paar. Merk dir, wo sie liegen.";
            setTimeout(function () {
              pairOpen.forEach(function (o) { o.node.classList.remove("up"); o.node.setAttribute("aria-label", "Verdeckte Karte"); });
              busy = false;
            }, 1100);
          }
        });
        return b;
      }));
      return el("div", { class: "panel" }, grid, status);
    };

    // Put the scrambled letters of a word back in order.
    GAMES.wortsalat = function (step, finish) {
      var index = 0, box = el("div", { class: "panel salat" });
      function round() {
        box.textContent = "";
        if (index >= step.words.length) {
          box.appendChild(el("p", { class: "center" }, el("b", null, "Salat aufgegessen. "), "Alle " + step.words.length + " Wörter stehen wieder richtig da."));
          finish();
          return;
        }
        var entry = step.words[index], word = entry.word, picked = [];
        var letters = word.split("").map(function (ch, i) { return { ch: ch, i: i }; });
        do { Tasks.shuffle(letters); } while (letters.map(function (l) { return l.ch; }).join("") === word);
        var line = el("div", { class: "salat-line", lang: "de" }), pool = el("div", { class: "salat-pool" });
        var status = el("p", { class: "muted small", "aria-live": "polite" }, "Wort " + (index + 1) + " von " + step.words.length);
        function draw() {
          line.textContent = ""; pool.textContent = "";
          picked.forEach(function (l) { line.appendChild(tile(l, true)); });
          for (var k = picked.length; k < word.length; k++) line.appendChild(el("span", { class: "letter blank" }));
          letters.forEach(function (l) { if (picked.indexOf(l) === -1) pool.appendChild(tile(l, false)); });
        }
        function tile(l, placed) {
          return el("button", { class: "letter" + (placed ? " placed" : ""), type: "button", onclick: function () {
            if (placed) picked.splice(picked.indexOf(l), 1); else picked.push(l);
            draw();
            if (picked.length === word.length) check();
          } }, l.ch);
        }
        function check() {
          if (picked.map(function (l) { return l.ch; }).join("") === word) {
            line.classList.add("ok");
            status.textContent = "Richtig: " + word;
            index++;
            setTimeout(round, 900);
          } else {
            line.classList.add("bad");
            status.textContent = "Noch nicht. Tippe auf einen Buchstaben, um ihn zurückzulegen.";
            setTimeout(function () { line.classList.remove("bad"); }, 500);
          }
        }
        draw();
        box.appendChild(el("p", { class: "salat-hint", lang: "de" }, entry.hint));
        box.appendChild(line);
        box.appendChild(pool);
        box.appendChild(el("div", { class: "btn-row" },
          el("button", { class: "btn quiet", type: "button", onclick: function () { picked = []; draw(); } }, "Neu anfangen"),
          el("button", { class: "btn quiet", type: "button", onclick: function () {
            picked = word.split("").map(function (ch, i) { return letters.filter(function (l) { return l.i === i; })[0]; });
            draw(); line.classList.add("ok"); status.textContent = "Lösung: " + word; index++; setTimeout(round, 1600);
          } }, "Lösung zeigen"), status));
      }
      round();
      return box;
    };

    // Quick decisions, one after the other.
    GAMES.blitz = function (step, finish) {
      var box = el("div", { class: "panel blitz" });
      function play() {
        var items = Tasks.shuffle(step.items.slice()), index = 0, right = 0, missed = [];
        function round() {
          box.textContent = "";
          if (index >= items.length) {
            box.appendChild(el("p", { class: "blitz-score" }, el("b", null, right + " von " + items.length), " auf Anhieb"));
            if (missed.length) box.appendChild(el("ul", { class: "blitz-missed", lang: "de" }, missed.map(function (m) {
              return el("li", null, m.text + " ", el("b", null, m.options[m.answer]));
            })));
            box.appendChild(el("div", { class: "btn-row", style: "justify-content:center" },
              el("button", { class: "btn", type: "button", onclick: play }, "Noch eine Runde")));
            finish();
            return;
          }
          var item = items[index], locked = false;
          box.appendChild(el("p", { class: "muted small" }, (index + 1) + " / " + items.length + " · " + step.prompt));
          box.appendChild(el("p", { class: "blitz-text", lang: "de" }, item.text));
          box.appendChild(el("div", { class: "blitz-options" }, item.options.map(function (option, i) {
            var b = el("button", { class: "btn big", type: "button", lang: "de" }, option);
            b.addEventListener("click", function () {
              if (locked) return;
              locked = true;
              var ok = i === item.answer;
              b.classList.add(ok ? "ok" : "bad");
              if (ok) right++; else { missed.push(item); box.querySelectorAll(".blitz-options .btn")[item.answer].classList.add("ok"); }
              index++;
              setTimeout(function () { if (box.isConnected) round(); }, ok ? 550 : 1400);
            });
            return b;
          })));
        }
        round();
      }
      play();
      return box;
    };

    RENDER.spiel = function (step) {
      return el("div", null,
        step.lead ? el("p", { class: "lead", lang: "de" }, step.lead) : null,
        GAMES[step.game](step, function () { if (!isDone(step)) complete(step); }),
        el("p", { class: "muted small center" }, "Ein Spiel zum Durchatmen. Es wird nichts bewertet."));
    };

    // A listening text: recorded audio if there is a file, otherwise the browser's voice.
    RENDER.hoeren = function (step) {
      var key = keyOf(step);
      var parts = step.transcript.map(function (line) {
        return { text: line.text, voice: (step.speakers[line.speaker] || {}).voice };
      });
      var player;
      if (audio[key]) {
        var tag = el("audio", { controls: true, preload: "metadata", src: audio[key].file });
        var slow = el("input", { type: "checkbox" });
        slow.addEventListener("change", function () { tag.playbackRate = slow.checked ? 0.85 : 1; });
        player = el("div", { class: "player" }, tag, el("label", { class: "chip" }, slow, " etwas langsamer"));
      } else if (Tasks.canSpeak) {
        player = el("div", { class: "player" },
          el("button", { class: "btn tinted", type: "button", onclick: function () { Tasks.speak(parts, { rate: 1 }); } }, App.icon("play"), "Abspielen"),
          el("button", { class: "btn", type: "button", onclick: function () { Tasks.speak(parts, { rate: 0.85 }); } }, "Langsamer"),
          el("button", { class: "btn quiet", type: "button", onclick: quiet }, "Stopp"),
          el("p", { class: "muted small" }, "Für diesen Text gibt es keine Aufnahme; es liest die Stimme deines Browsers."));
      } else {
        player = el("p", { class: "notice" }, "Dein Browser kann keinen Text vorlesen. Öffne das Transkript und lies den Text laut.");
      }
      return el("div", null,
        el("div", { class: "panel" },
          texts(step.intro),
          el("p", { class: "muted small" }, "Lies zuerst die Aufgaben, hör dann zweimal zu. Das Transkript ist für danach."),
          player),
        Tasks.block({ title: "Aufgaben zum Hörtext", lead: step.lead || "Was stimmt? Wähle aus.", items: step.items, onDone: scoreDone(step) }),
        el("details", { class: "panel" },
          el("summary", null, "Transkript"),
          el("div", { class: "transcript", lang: "de" }, step.transcript.map(function (line) {
            return el("p", null, el("b", null, (step.speakers[line.speaker] || {}).name || line.speaker, ": "), line.text);
          }))));
    };

    // Listen to a sentence and write it down.
    RENDER.diktat = function (step) {
      var right = 0, checked = 0;
      return el("div", null,
        el("p", { class: "lead", lang: "de" }, step.lead || "Hör dir jeden Satz an, sooft du willst, und schreib ihn auf. Groß- und Kleinschreibung zählen."),
        el("ol", { class: "dictation" }, step.sentences.map(function (sentence, i) {
          var input = el("textarea", { rows: "2", lang: "de", spellcheck: "false", autocomplete: "off", autocapitalize: "sentences",
            "aria-label": "Satz " + (i + 1) });
          var out = el("div");
          var button = el("button", { class: "btn", type: "button" }, "Prüfen");
          button.addEventListener("click", function () {
            if (!input.value.trim()) { input.focus(); return; }
            var result = compareWords(sentence, input.value);
            button.disabled = true; input.disabled = true;
            out.appendChild(el("div", { class: "explain" },
              el("b", { class: result.right ? "ok" : "bad" }, result.right ? "Richtig. " : "Vergleiche: "),
              el("span", { class: "diff", lang: "de" }, result.nodes)));
            if (result.right) right++;
            if (++checked === step.sentences.length) complete(step, { right: right, total: checked });
          });
          return el("li", null,
            el("div", { class: "btn-row" },
              listenButton(keyOf(step, i), sentence, "Satz anhören"),
              listenButton(keyOf(step, i), sentence, "Langsam", { rate: 0.7 })),
            input, el("div", { class: "btn-row" }, button), out);
        })));
    };

    /** Compare a typed sentence with the expected one, word by word (punctuation is ignored). */
    function compareWords(expected, typed) {
      function words(s) { return s.split(/\s+/).map(function (w) { return w.replace(/^[^A-Za-zÄÖÜäöüß0-9]+|[^A-Za-zÄÖÜäöüß0-9]+$/g, ""); }).filter(Boolean); }
      var a = words(expected), b = words(typed), i, j;
      var lcs = [];
      for (i = 0; i <= a.length; i++) { lcs.push([]); for (j = 0; j <= b.length; j++) lcs[i].push(0); }
      for (i = a.length - 1; i >= 0; i--) for (j = b.length - 1; j >= 0; j--) {
        lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
      }
      var nodes = [], allRight = true;
      i = 0; j = 0;
      while (i < a.length || j < b.length) {
        if (i < a.length && j < b.length && a[i] === b[j]) { nodes.push(el("span", { class: "same" }, a[i] + " ")); i++; j++; }
        else if (j < b.length && (i === a.length || lcs[i][j + 1] >= lcs[i + 1][j])) { nodes.push(el("del", null, b[j] + " ")); j++; allRight = false; }
        else { nodes.push(el("ins", null, a[i] + " ")); i++; allRight = false; }
      }
      return { right: allRight, nodes: nodes };
    }

    // A text with numbered gaps; each gap offers a few options, as in the exam.
    RENDER.sprachbausteine = function (step) {
      var selects = [];
      var article = el("article", { class: "panel reading bausteine", lang: "de" });
      step.text.split(/\n\s*\n/).forEach(function (para) {
        var p = el("p"), re = /\{(\d+)\}/g, last = 0, m;
        while ((m = re.exec(para))) {
          if (m.index > last) p.appendChild(document.createTextNode(para.slice(last, m.index)));
          var n = Number(m[1]), gap = step.gaps[n - 1];
          var select = el("select", { class: "gap", "aria-label": "Lücke " + n }, el("option", { value: "" }, "(" + n + ")"),
            Tasks.shuffle(gap.options.slice()).map(function (o) { return el("option", { value: o }, o); }));
          select.gap = gap; select.n = n;
          selects.push(select);
          p.appendChild(select);
          last = re.lastIndex;
        }
        if (last < para.length) p.appendChild(document.createTextNode(para.slice(last)));
        article.appendChild(p);
      });
      var out = el("div"), status = el("span", { class: "muted", "aria-live": "polite" });
      var button = el("button", { class: "btn primary", type: "button" }, "Prüfen");
      button.addEventListener("click", function () {
        button.disabled = true;
        var right = 0, list = el("ol", { class: "questions" });
        selects.sort(function (a, b) { return a.n - b.n; }).forEach(function (select) {
          var answer = select.gap.options[select.gap.answer], ok = select.value === answer;
          if (ok) right++;
          select.disabled = true;
          select.classList.add(ok ? "ok" : "bad");
          if (!ok) select.after(el("span", { class: "fix" }, answer));
          list.appendChild(el("li", { value: String(select.n) }, Tasks.verdict(ok, answer + ": " + select.gap.explanation)));
        });
        status.textContent = right + " von " + selects.length + " richtig";
        out.appendChild(el("div", { class: "panel" }, el("h3", null, "Erklärungen"), list));
        complete(step, { right: right, total: selects.length });
      });
      return el("div", null,
        el("p", { class: "lead", lang: "de" }, step.lead || "Lies den Text und wähle für jede Lücke das passende Wort."),
        article, el("div", { class: "btn-row", style: "margin:1rem 0" }, button, status), out);
    };

    // Pronunciation: listen to the model, say it, record yourself, compare.
    RENDER.aussprache = function (step) {
      var canRecord = !!Tasks.recorder(1);
      return el("div", null,
        el("div", { class: "panel" },
          el("div", { class: "chips" }, el("span", { class: "chip tinted" }, "Schwerpunkt: " + step.focus)),
          el("div", { style: "margin-top:0.7rem" }, texts(step.explanation)),
          step.tip ? el("div", { class: "notice" }, el("b", null, "So geht’s: "), el("span", { lang: "de" }, step.tip)) : null),
        App.bridge(step.bruecke),
        el("p", { class: "muted small" }, canRecord
          ? "Hör zu, sprich nach und nimm dich auf. Die Aufnahme bleibt auf deinem Gerät und wird nicht gespeichert."
          : "Hör zu und sprich laut nach. Dein Browser kann hier keine Aufnahme machen."),
        el("ul", { class: "says" }, step.items.map(function (item, i) {
          return el("li", null,
            el("div", { class: "say-text" }, el("b", { lang: "de" }, item.text), item.note ? el("small", { lang: "de" }, item.note) : null),
            el("div", { class: "btn-row" }, listenButton(keyOf(step, i), item.text), listenButton(keyOf(step, i), item.text, "Langsam", { rate: 0.7 }),
              Tasks.recorder(30)));
        })));
    };

    // Speaking: a task, useful phrases, expressions from the cards, a timer and a recorder.
    RENDER.sprechen = function (step) {
      var seconds = step.seconds || 90, left = seconds, tick = null;
      var clock = el("b", { class: "clock", "aria-live": "off" }, format(seconds));
      var startButton = el("button", { class: "btn tinted", type: "button" }, App.icon("play"), "Zeit starten");
      function format(s) { return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2); }
      startButton.addEventListener("click", function () {
        clearInterval(tick);
        left = seconds; clock.textContent = format(left); clock.classList.remove("over");
        tick = setInterval(function () {
          if (!clock.isConnected) { clearInterval(tick); return; }
          left--; clock.textContent = format(Math.max(0, left));
          if (left <= 0) { clearInterval(tick); clock.classList.add("over"); App.toast("Zeit ist um", "check"); }
        }, 1000);
      });
      var targets = (step.cards || []).map(function (id) { return cards[id]; }).filter(Boolean);
      return el("div", null,
        el("div", { class: "panel" },
          texts(step.task),
          step.points ? el("ul", { class: "points" }, step.points.map(function (p) { return el("li", { lang: "de" }, p); })) : null),
        step.phrases ? el("div", { class: "panel" },
          el("h3", null, "Redemittel"),
          el("ul", { class: "phrases" }, step.phrases.map(function (p) { return el("li", { lang: "de" }, p); }))) : null,
        targets.length ? el("div", { class: "panel" },
          el("h3", null, "Bau diese Ausdrücke ein"),
          el("ul", { class: "targets" }, targets.map(function (c) {
            return el("li", null, el("div", { class: "target static" }, el("span", null, el("b", { lang: "de" }, Tasks.label(c)), c.hint ? el("small", null, c.hint) : null)));
          }))) : null,
        el("div", { class: "panel speak-box" },
          el("div", { class: "btn-row" }, clock, startButton, Tasks.recorder(Math.max(seconds + 30, 120))),
          el("p", { class: "muted small" }, "Sprich laut, auch wenn du allein bist. Hör dir die Aufnahme an: Wo zögerst du, welche Endung fehlt? " +
            "Dann sprich dieselbe Aufgabe noch einmal, das zweite Mal ist fast immer flüssiger.")));
    };

    // Writing inside a lesson: a task, five expressions from the lesson's cards, and a model text afterwards.
    RENDER.schreiben = function (step) {
      var promptId = "lektion:" + lesson.id + ":" + step.id, draftKey = "lesson-draft:" + lesson.id + ":" + step.id;
      var minWords = step.words || 120;
      var targets = (step.cards || []).map(function (id) { return cards[id]; }).filter(Boolean);
      var manual = {};
      var area = el("textarea", { rows: "12", lang: "de", spellcheck: "true", placeholder: "Schreib hier deinen Text …", id: "w-text" });
      area.value = App.load(draftKey, "");
      var wordBox = el("ul", { class: "targets" }), meterBox = el("div"), after = el("div");
      var earlier = App.load("texts", []).filter(function (t) { return t.promptId === promptId; })[0];

      function isUsed(card, toks) { return manual[card.id] || Tasks.used(card, toks); }
      function refresh() {
        var toks = Tasks.tokens(area.value), n = toks.length;
        wordBox.textContent = "";
        targets.forEach(function (c) {
          var on = isUsed(c, toks);
          wordBox.appendChild(el("li", null, el("button", { class: "target" + (on ? " on" : ""), type: "button", "aria-pressed": String(on),
            onclick: function () { manual[c.id] = !isUsed(c, Tasks.tokens(area.value)); refresh(); } },
            el("i", null, on ? App.icon("check") : null),
            el("span", null, el("b", { lang: "de" }, Tasks.label(c)), c.hint ? el("small", null, c.hint) : null))));
        });
        var hit = targets.filter(function (c) { return isUsed(c, toks); }).length;
        meterBox.textContent = "";
        meterBox.appendChild(App.meter(Math.min(n, minWords), minWords, n + (n === 1 ? " Wort" : " Wörter") + " · Ziel: mindestens " + minWords,
          hit + " von " + targets.length + " Ausdrücken"));
      }
      area.addEventListener("input", function () { App.save(draftKey, area.value); refresh(); });

      function finish() {
        var text = area.value.trim(), toks = Tasks.tokens(text);
        if (!toks.length) { area.focus(); return; }
        var entry = { id: "t-" + Date.now().toString(36), date: new Date().toISOString().slice(0, 10), promptId: promptId,
          title: step.title, task: step.task, text: text, words: toks.length,
          targets: targets.map(function (c) { return { id: c.id, label: Tasks.label(c), rating: isUsed(c, toks) ? "sicher" : "nicht" }; }) };
        var all = App.load("texts", []);
        all.unshift(entry);
        if (!App.save("texts", all.slice(0, 60))) { alert("Der Text konnte nicht gespeichert werden. Ist der Browser-Speicher voll?"); return; }
        var uses = App.load("writing-use", {});
        entry.targets.forEach(function (t) { if (t.rating === "sicher") uses[t.id] = (uses[t.id] || 0) + 1; });
        App.save("writing-use", uses);
        App.remove(draftKey);
        var hit = entry.targets.filter(function (t) { return t.rating === "sicher"; }).length;
        complete(step, { right: hit, total: targets.length });
        showAfter("Text gespeichert: " + entry.words + " Wörter, " + hit + " von " + targets.length + " Ausdrücken verwendet. Du findest ihn unter „Schreiben“ bei deinen Texten.");
      }

      function showAfter(message) {
        after.textContent = "";
        after.appendChild(el("div", { class: "panel" },
          el("p", null, el("b", null, message)),
          el("p", { class: "muted small" }, "Die Seite erkennt nur, ob ein Ausdruck vorkommt, nicht, ob der Satz stimmt. Vergleiche deshalb mit den Beispielsätzen und dem Mustertext."),
          el("ul", { class: "review-list" }, targets.map(function (c) {
            return el("li", null, el("div", { class: "solution", lang: "de" }, el("b", null, Tasks.label(c))),
              c.example ? el("div", { class: "small muted", lang: "de" }, "Beispiel: " + c.example) : null);
          })),
          step.model ? el("details", { class: "model" }, el("summary", null, "Mustertext ansehen"),
            el("div", { class: "text-out", lang: "de" }, step.model)) : null));
      }

      refresh();
      if (earlier) showAfter("Diesen Text hast du am " + earlier.date + " schon einmal geschrieben. Du kannst ihn hier neu schreiben.");
      return el("div", null,
        el("div", { class: "panel" },
          step.kind ? el("div", { class: "chips" }, el("span", { class: "chip tinted" }, step.kind)) : null,
          el("div", { style: "margin-top:0.6rem" }, texts(step.task)),
          el("ul", { class: "points" }, step.points.map(function (p) { return el("li", { lang: "de" }, p); }))),
        el("div", { class: "panel" },
          el("h3", null, "Verwende diese Ausdrücke aus der Lektion"),
          el("p", { class: "small muted" }, "Sie werden abgehakt, sobald sie im Text vorkommen. Du kannst sie auch selbst abhaken."),
          wordBox),
        el("div", { class: "panel" },
          el("div", { class: "field wide" }, el("label", { for: "w-text" }, "Dein Text"), area),
          el("div", { style: "margin-top:0.9rem" }, meterBox),
          el("div", { class: "btn-row", style: "margin-top:1rem" },
            el("button", { class: "btn primary", type: "button", onclick: finish }, "Text speichern"))),
        after);
    };

    // Pairs: tap one on the left, then its partner on the right.
    RENDER.zuordnen = function (step) {
      var chosen = null, misses = 0, open = step.pairs.length;
      var status = el("p", { class: "muted", "aria-live": "polite" }, "Tippe links auf einen Eintrag und dann rechts auf den passenden.");
      function button(text, index, side) {
        var b = el("button", { class: "pair", type: "button", lang: "de" }, text);
        b.addEventListener("click", function () {
          if (b.disabled) return;
          if (side === "left") {
            if (chosen) chosen.node.classList.remove("on");
            chosen = { node: b, index: index };
            b.classList.add("on");
            return;
          }
          if (!chosen) { status.textContent = "Wähle zuerst links einen Eintrag."; return; }
          if (chosen.index === index) {
            [chosen.node, b].forEach(function (x) { x.disabled = true; x.classList.remove("on"); x.classList.add("ok"); });
            chosen = null;
            if (--open === 0) {
              status.textContent = misses ? "Alles zugeordnet, mit " + misses + (misses === 1 ? " Fehlversuch." : " Fehlversuchen.") : "Alles auf Anhieb richtig zugeordnet.";
              complete(step, { right: Math.max(0, step.pairs.length - misses), total: step.pairs.length });
            } else status.textContent = "Passt. Noch " + open + ".";
          } else {
            misses++;
            b.classList.add("bad");
            setTimeout(function () { b.classList.remove("bad"); }, 600);
            status.textContent = "Das passt nicht zusammen. Versuch es noch einmal.";
          }
        });
        return b;
      }
      var left = step.pairs.map(function (p, i) { return button(p[0], i, "left"); });
      var right = Tasks.shuffle(step.pairs.map(function (p, i) { return button(p[1], i, "right"); }));
      return el("div", null,
        step.lead ? el("p", { class: "lead", lang: "de" }, step.lead) : null,
        el("div", { class: "panel" }, el("div", { class: "pairs" }, el("div", { class: "pair-col" }, left), el("div", { class: "pair-col" }, right)), status));
    };

    // Word order: tap the parts of a sentence into the right order.
    RENDER.satzbau = function (step) {
      var right = 0, checked = 0;
      return el("div", null,
        el("p", { class: "lead", lang: "de" }, step.lead || "Tippe die Satzteile in der richtigen Reihenfolge an."),
        el("ol", { class: "builders" }, step.items.map(function (item) {
          var answer = [], line = el("div", { class: "build-line", lang: "de" }), pool = el("div", { class: "build-pool", lang: "de" });
          var out = el("div"), locked = false;
          var shuffled = item.parts.map(function (text, i) { return { text: text, i: i }; });
          do { Tasks.shuffle(shuffled); } while (shuffled.length > 1 && shuffled.every(function (p, i) { return p.i === i; }));
          function redraw() {
            line.textContent = ""; pool.textContent = "";
            if (!answer.length) line.appendChild(el("span", { class: "muted small" }, "Dein Satz entsteht hier."));
            answer.forEach(function (p) { line.appendChild(chip(p, true)); });
            shuffled.forEach(function (p) { if (answer.indexOf(p) === -1) pool.appendChild(chip(p, false)); });
          }
          function chip(p, placed) {
            return el("button", { class: "part" + (placed ? " placed" : ""), type: "button", disabled: locked, onclick: function () {
              if (placed) answer.splice(answer.indexOf(p), 1); else answer.push(p);
              redraw();
            } }, p.text);
          }
          var button = el("button", { class: "btn", type: "button" }, "Prüfen");
          button.addEventListener("click", function () {
            if (answer.length < item.parts.length) return;
            // Punctuation is attached to a part, so it moves with it: compare the words only.
            var bare = function (parts) { return parts.join(" ").replace(/[.,;:!?]/g, "").replace(/\s+/g, " ").trim(); };
            var said = bare(answer.map(function (p) { return p.text; }));
            var accepted = [item.parts].concat(item.also || []).map(function (parts) { return parts.join(" "); });
            var ok = accepted.map(function (a) { return bare([a]); }).indexOf(said) !== -1;
            locked = true; button.disabled = true; redraw();
            line.classList.add(ok ? "ok" : "bad");
            out.appendChild(Tasks.verdict(ok, (ok ? "" : "Richtig ist: " + accepted[0] + " ") + (item.explanation || "")));
            if (ok) right++;
            if (++checked === step.items.length) complete(step, { right: right, total: checked });
          });
          redraw();
          return el("li", { class: "panel" }, item.hint ? el("p", { class: "muted small", lang: "de" }, item.hint) : null,
            line, pool, el("div", { class: "btn-row" }, button), out);
        })));
    };

    // Something small to do in real life.
    RENDER.alltag = function (step) {
      return el("div", { class: "panel c-butter mission" },
        el("div", { class: "mission-icon", "aria-hidden": "true" }, App.icon("sun")),
        el("div", null,
          texts(step.text),
          step.points ? el("ul", { class: "points" }, step.points.map(function (p) { return el("li", { lang: "de" }, p); })) : null,
          el("p", { class: "muted small" }, "Dafür brauchst du die Seite nicht. Nimm es dir für heute oder morgen vor und geh dann weiter.")));
    };

    window.addEventListener("popstate", function () {
      quiet();
      view = new URLSearchParams(location.search).get("schritt") || "start";
      if (view !== "start" && view !== "ende" && !stepById(view)) view = "start";
      draw();
    });

    var wanted = params.get("schritt");
    go(wanted && (wanted === "ende" || stepById(wanted)) ? wanted : "start", false);
  }
})();
