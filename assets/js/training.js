/* Exam training: one track per part of the exam, in stages from much help to none.
     training.html                              all tracks
     training.html?kurs=<id>                    one track: its stages and steps
     training.html?kurs=<id>&schritt=<step id>  one step
   A step counts as done when its task has been checked, or, for steps without a check, when the learner moves on.
   Storage: "training" = { <track id>: { steps: { <step id>: { done, right?, total? } }, current } },
            "training-draft:<track>:<step>" = the text of a writing step.
   Needs common.js, tasks.js and exam.js. The data shapes are in README.md. */
(function () {
  "use strict";
  var el = App.el;
  var app = document.getElementById("app");
  var params = new URLSearchParams(location.search);
  var trackId = params.get("kurs");

  var TYPES = {
    info:       { name: "Erklärung",  icon: "book",    passive: true },
    redemittel: { name: "Redemittel", icon: "chat",    passive: true },
    aufgaben:   { name: "Übung",      icon: "gap" },
    zuordnen:   { name: "Zuordnen",   icon: "link" },
    ordnen:     { name: "Ordnen",     icon: "order" },
    teil:       { name: "Prüfungsaufgabe", icon: "flag" },
    schreiben:  { name: "Schreiben",  icon: "pencil" },
    sprechen:   { name: "Sprechen",   icon: "speak" }
  };
  var HELP = {
    viel:   { label: "Viel Hilfe",        text: "Erklärungen, Beispiele und Lösungswege stehen dabei." },
    mittel: { label: "Mit Gerüst",        text: "Du arbeitest selbst, ein Gerüst gibt dir Halt." },
    wenig:  { label: "Wenig Hilfe",       text: "Fast wie in der Prüfung, nur ein Tipp zur Erinnerung." },
    keine:  { label: "Wie in der Prüfung", text: "Allein, in voller Länge und auf Zeit." }
  };

  var loadTracks = App.loadJSON("data/training/index.json").then(function (index) {
    return Promise.all(index.tracks.map(function (f) { return App.loadJSON("data/training/" + f); }));
  });

  function allState() { var s = App.load("training", {}); return s && typeof s === "object" ? s : {}; }
  function stateOf(id) { var s = allState()[id] || {}; return { steps: s.steps || {}, current: s.current || "" }; }
  function stepsOf(track) { return [].concat.apply([], track.stages.map(function (s) { return s.steps; })); }
  function href(track, stepId) {
    return "training.html?kurs=" + encodeURIComponent(track.id) + (stepId ? "&schritt=" + encodeURIComponent(stepId) : "");
  }

  Promise.all([loadTracks, Exam.audio()]).then(function (loaded) {
    if (!trackId) return renderList(loaded[0]);
    var track = loaded[0].filter(function (t) { return t.id === trackId; })[0];
    if (!track) throw new Error("Es gibt kein Training mit dem Namen „" + trackId + "“.");
    start(track, loaded[0], loaded[1]);
  }).catch(function (err) { App.showError(app, err); });

  function renderList(tracks) {
    app.textContent = "";
    app.appendChild(el("div", { class: "study-head" }, el("h1", null, "Prüfungstraining"), el("a", { class: "small", href: "pruefung.html" }, "← Prüfung")));
    app.appendChild(el("p", { class: "lead" }, "Ein Kurs für jeden Teil von telc Deutsch C1 Hochschule. Jeder beginnt mit viel Hilfe und endet mit einer Aufgabe wie in der Prüfung."));
    var tiles = el("div", { class: "tiles" });
    tracks.forEach(function (track) {
      var steps = stepsOf(track), st = stateOf(track.id);
      var done = steps.filter(function (s) { return st.steps[s.id] && st.steps[s.id].done; }).length;
      tiles.appendChild(el("article", { class: "tile c-" + track.color },
        el("div", { class: "chips" }, el("span", { class: "chip tinted" }, track.part)),
        el("h3", { lang: "de" }, track.title),
        el("p", { lang: "de" }, track.description),
        App.meter(done, steps.length, done + " von " + steps.length + " Schritten", track.stages.length + " Stufen"),
        el("div", { class: "btn-row" }, el("a", { class: "btn tinted", href: href(track, done && done < steps.length ? st.current : "") },
          done === steps.length ? "Wiederholen" : done ? "Weitermachen" : "Beginnen"))));
    });
    app.appendChild(tiles);
  }

  function start(track, tracks, audio) {
    var steps = stepsOf(track);
    var st = stateOf(track.id);
    var view = "start";
    var stage = el("div", { class: "stage" }), nav = el("div", { class: "step-nav" });

    document.title = track.title + " · Prüfungstraining · Deutsch C1 Trainer";
    app.textContent = "";
    app.className = "lesson training c-" + track.color;
    app.appendChild(el("div", { class: "lesson-head" },
      el("a", { class: "small", href: "pruefung.html#training" }, "← Prüfungstraining"),
      el("span", { class: "muted small" }, track.part)));
    app.appendChild(stage);
    app.appendChild(nav);

    function save() { var all = allState(); all[track.id] = st; App.save("training", all); }
    function stepById(id) { return steps.filter(function (s) { return s.id === id; })[0]; }
    function stageOf(step) { return track.stages.filter(function (s) { return s.steps.indexOf(step) !== -1; })[0]; }
    function isDone(step) { return !!(st.steps[step.id] && st.steps[step.id].done); }
    function quiet() {
      Tasks.stopSpeaking();
      Array.prototype.forEach.call(stage.querySelectorAll("audio"), function (a) { a.pause(); });
    }
    function complete(step, result) {
      var r = result || {};
      r.done = true;
      st.steps[step.id] = r;
      save();
      drawNav();
    }
    function scoreDone(step) { return function (right, total) { complete(step, { right: right, total: total }); }; }

    function go(next, push) {
      quiet();
      var leaving = stepById(view);
      if (leaving && TYPES[leaving.type].passive && !isDone(leaving) && next !== view) complete(leaving);
      view = stepById(next) ? next : "start";
      if (view !== "start") { st.current = view; save(); }
      var url = href(track, view === "start" ? "" : view);
      if (push) history.pushState(null, "", url); else history.replaceState(null, "", url);
      draw();
      window.scrollTo(0, 0);
    }

    function draw() {
      stage.textContent = "";
      stage.appendChild(view === "start" ? overview() : stepView(stepById(view)));
      drawNav();
    }

    function drawNav() {
      nav.textContent = "";
      var step = stepById(view);
      if (!step) return;
      var i = steps.indexOf(step);
      nav.appendChild(el("button", { class: "btn quiet", type: "button", onclick: function () { go(i ? steps[i - 1].id : "start", true); } },
        App.icon("back"), i ? "Zurück" : "Übersicht"));
      var open = !TYPES[step.type].passive && !isDone(step);
      nav.appendChild(el("button", { class: "btn big " + (open ? "" : "primary"), type: "button",
        onclick: function () { go(i < steps.length - 1 ? steps[i + 1].id : "start", true); } },
        open ? "Überspringen" : i < steps.length - 1 ? "Weiter" : "Zur Übersicht", App.icon("arrow")));
    }

    // ---- Overview -----------------------------------------------------------------------------------

    function overview() {
      var done = steps.filter(isDone).length;
      var undone = steps.filter(function (s) { return !isDone(s); })[0];
      var other = tracks[(tracks.indexOf(track) + 1) % tracks.length];
      return el("div", null,
        el("div", { class: "hero lesson-hero" },
          el("div", { class: "hero-text" },
            el("p", { class: "eyebrow" }, "Prüfungstraining · " + track.part),
            el("h1", { lang: "de" }, track.title),
            el("p", { class: "hero-line", lang: "de" }, track.description),
            el("div", { class: "btn-row" },
              el("button", { class: "btn primary big", type: "button", onclick: function () { go(undone ? undone.id : steps[0].id, true); } },
                App.icon("play"), done === steps.length ? "Von vorn" : done ? "Weitermachen" : "Los geht’s")))),
        el("div", { class: "panel" },
          el("h2", { style: "margin-top:0" }, "Das erwartet dich in der Prüfung"),
          App.paragraphs(track.exam, { lang: "de" }),
          App.meter(done, steps.length, done + " von " + steps.length + " Schritten erledigt")),
        track.stages.map(function (s, n) {
          var h = HELP[s.help];
          return el("div", { class: "panel stage-box" },
            el("div", { class: "chips" }, el("span", { class: "chip hot" }, "Stufe " + (n + 1)),
              el("span", { class: "chip help-" + s.help, title: h.text }, h.label)),
            el("h2", { lang: "de" }, s.title),
            el("p", { class: "muted", lang: "de" }, s.goal),
            el("ol", { class: "plan" }, s.steps.map(function (step) {
              var t = TYPES[step.type], r = st.steps[step.id];
              return el("li", { class: isDone(step) ? "done" : "" },
                el("button", { type: "button", onclick: function () { go(step.id, true); } },
                  el("span", { class: "plan-icon" }, App.icon(isDone(step) ? "check" : t.icon)),
                  el("span", null, el("b", { lang: "de" }, step.title),
                    el("small", null, t.name + " · ca. " + step.minutes + " Min." + (r && r.total ? " · " + r.right + " von " + r.total : "")))));
            })));
        }),
        el("div", { class: "panel" },
          el("h2", { style: "margin-top:0" }, "Und danach?"),
          el("p", { class: "muted" }, "Wenn die letzte Stufe sitzt, übe den Teil im Zusammenhang: in einem Modelltest, mit allen anderen Teilen und auf Zeit."),
          el("div", { class: "btn-row" },
            el("a", { class: "btn primary", href: "pruefung.html#modelltests" }, "Zu den Modelltests"),
            other && other !== track ? el("a", { class: "btn", href: href(other) }, "Nächstes Training: " + other.title) : null)));
    }

    // ---- One step ---------------------------------------------------------------------------------------

    function stepView(step) {
      var t = TYPES[step.type], s = stageOf(step), h = HELP[s.help];
      var box = el("section", { class: "step page step-" + step.type },
        el("div", { class: "step-head" },
          el("div", { class: "page-top" },
            el("span", { class: "stamp" }, App.icon(t.icon), t.name),
            el("span", { class: "page-no" }, "Schritt " + (steps.indexOf(step) + 1) + " / " + steps.length)),
          el("h1", { lang: "de" }, step.title),
          el("p", { class: "mood" }, "Stufe " + (track.stages.indexOf(s) + 1) + ": " + s.title + " · " + h.label + " · ca. " + step.minutes + " Min.")));
      if (step.intro) box.appendChild(el("p", { class: "lead", lang: "de" }, step.intro));
      var body = RENDER[step.type](step);
      if (step.bruecke && body.firstChild && body.childNodes.length > 1) {
        // After the explanation or the phrases, before the tasks that follow them.
        body.insertBefore(App.bridge(step.bruecke), body.lastChild);
        box.appendChild(body);
      } else {
        box.appendChild(body);
        if (step.bruecke) box.appendChild(App.bridge(step.bruecke));
      }
      if (step.tip) box.appendChild(el("div", { class: "notice" }, el("b", null, "Tipp: "), el("span", { lang: "de" }, step.tip)));
      return box;
    }

    function texts(value) { return value ? App.paragraphs(value, { lang: "de" }) : null; }
    function bullets(list, cls) { return el("ul", { class: cls || "points" }, list.map(function (p) { return el("li", { lang: "de" }, p); })); }
    function tasks(step, title) {
      return step.items ? Tasks.block({ title: title, lead: step.lead, items: step.items, onDone: scoreDone(step) }) : null;
    }
    function checklist(list) {
      return el("ul", { class: "checklist" }, list.map(function (c) {
        return el("li", null, el("label", { lang: "de" }, el("input", { type: "checkbox" }), el("span", null, c)));
      }));
    }

    var RENDER = {};

    RENDER.info = function (step) {
      return el("div", null,
        el("div", { class: "panel" }, texts(step.text),
          step.rules ? el("ul", { class: "rules" }, step.rules.map(function (r) {
            return el("li", null, el("b", { lang: "de" }, r.rule), r.example ? el("span", { lang: "de" }, r.example) : null);
          })) : null),
        tasks(step, "Kurz geprüft"));
    };

    RENDER.redemittel = function (step) {
      return el("div", null,
        step.groups.map(function (g) {
          return el("div", { class: "panel" },
            el("h3", { lang: "de" }, g.title),
            bullets(g.phrases, "phrases"),
            Tasks.canSpeak ? el("div", { class: "btn-row", style: "margin-top:0.8rem" }, el("button", { class: "speak", type: "button",
              onclick: function () { Tasks.speak(g.phrases.map(function (p) { return { text: p }; }), { rate: 0.95 }); } },
              App.icon("sound"), "Anhören und nachsprechen")) : null);
        }),
        tasks(step, "Jetzt du"));
    };

    RENDER.aufgaben = function (step) {
      return Tasks.block({ lead: step.lead, items: step.items, onDone: scoreDone(step) });
    };

    // Pairs: tap one on the left, then its partner on the right.
    RENDER.zuordnen = function (step) {
      var chosen = null, misses = 0, open = step.pairs.length;
      var status = el("p", { class: "muted", "aria-live": "polite" }, "Tippe links auf einen Eintrag und dann rechts auf den passenden.");
      function button(text, index, side) {
        var b = el("button", { class: "pair", type: "button", lang: "de" }, text);
        b.addEventListener("click", function () {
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

    // Put sentences or paragraphs in order: tap them one after the other.
    RENDER.ordnen = function (step) {
      var right = 0, checked = 0;
      return el("div", null,
        el("p", { class: "lead", lang: "de" }, step.lead || "Tippe die Teile in der richtigen Reihenfolge an. Ein Tipp auf einen gesetzten Teil nimmt ihn zurück."),
        el("ol", { class: "builders" }, step.items.map(function (item) {
          var answer = [], locked = false;
          var line = el("div", { class: "build-line blocks", lang: "de" }), pool = el("div", { class: "build-pool blocks", lang: "de" }), out = el("div");
          var shuffled = item.parts.map(function (text, i) { return { text: text, i: i }; });
          do { Tasks.shuffle(shuffled); } while (shuffled.every(function (p, i) { return p.i === i; }));
          function redraw() {
            line.textContent = ""; pool.textContent = "";
            if (!answer.length) line.appendChild(el("span", { class: "muted small" }, "Deine Reihenfolge entsteht hier."));
            answer.forEach(function (p, n) { line.appendChild(chip(p, true, n + 1)); });
            shuffled.forEach(function (p) { if (answer.indexOf(p) === -1) pool.appendChild(chip(p, false)); });
          }
          function chip(p, placed, n) {
            return el("button", { class: "part" + (placed ? " placed" : ""), type: "button", disabled: locked, onclick: function () {
              if (placed) answer.splice(answer.indexOf(p), 1); else answer.push(p);
              redraw();
            } }, placed ? el("b", null, n + ". ") : null, p.text);
          }
          var button = el("button", { class: "btn", type: "button" }, "Prüfen");
          button.addEventListener("click", function () {
            if (answer.length < item.parts.length) return;
            var ok = answer.every(function (p, i) { return p.i === i; });
            locked = true; button.disabled = true; redraw();
            line.classList.add(ok ? "ok" : "bad");
            out.appendChild(Tasks.verdict(ok, item.explanation));
            if (!ok) out.appendChild(el("details", { class: "model", open: true }, el("summary", null, "Richtige Reihenfolge"),
              el("ol", { lang: "de" }, item.parts.map(function (p) { return el("li", null, p); }))));
            if (ok) right++;
            if (++checked === step.items.length) complete(step, { right: right, total: checked });
          });
          redraw();
          return el("li", { class: "panel" }, line, pool, el("div", { class: "btn-row" }, button), out);
        })));
    };

    // One part of the exam, shorter or in full length, optionally with hints and a time limit.
    RENDER.teil = function (step) {
      var status = el("span", { class: "muted", "aria-live": "polite" });
      var clock = step.seconds ? Exam.timer(step.seconds, null, function () { App.toast("Die Zeit ist um", "flag"); }) : null;
      var part = Exam.part(step.kind, step.data, { audio: audio, key: "training/" + track.id + "/" + step.id, lead: step.lead,
        onRescore: function (r) { status.textContent = r.points + " von " + r.max + " Punkten"; complete(step, { right: r.points, total: r.max }); } });
      var button = el("button", { class: "btn primary big", type: "button" }, "Prüfen");
      button.addEventListener("click", function () {
        var open = part.answers().filter(function (a) { return a === null || a === ""; }).length;
        if (open && !confirm("Noch " + open + (open === 1 ? " Antwort fehlt" : " Antworten fehlen") + ". Trotzdem prüfen?")) return;
        button.disabled = true;
        if (clock) clock.stop();
        var r = part.check();
        status.textContent = r.points + " von " + r.max + " Punkten";
        complete(step, { right: r.points, total: r.max });
      });
      return el("div", null,
        clock ? el("div", { class: "exam-bar" },
          el("button", { class: "btn tinted", type: "button", onclick: function () { clock.start(Date.now()); } }, App.icon("play"), "Zeit starten"), clock.node) : null,
        step.hints ? el("details", { class: "panel hints" }, el("summary", null, "Hilfen anzeigen"), bullets(step.hints)) : null,
        part.node,
        el("div", { class: "btn-row", style: "margin:1rem 0" }, button, status));
    };

    /** Does a phrase such as "Zunächst stellt sich die Frage, ob …" occur in the text? Every piece between the dots must. */
    function phraseUsed(phrase, text) {
      var pieces = phrase.split(/…|\.\.\./).map(Exam.normalise).filter(Boolean);
      return pieces.length > 0 && pieces.every(function (p) { return text.indexOf(p) !== -1; });
    }

    RENDER.schreiben = function (step) {
      var draftKey = "training-draft:" + track.id + ":" + step.id;
      var area = el("textarea", { id: "w-text", rows: step.words >= 250 ? "18" : "9", lang: "de", spellcheck: "false", placeholder: "Schreib hier deinen Text …" });
      area.value = App.load(draftKey, "");
      var phraseBox = el("ul", { class: "targets" }), meterBox = el("div"), after = el("div");
      var phrases = step.phrases || [];
      var clock = step.seconds ? Exam.timer(step.seconds, null, function () { App.toast("Die Zeit ist um", "flag"); }) : null;

      function refresh() {
        var n = Tasks.tokens(area.value).length, text = Exam.normalise(area.value);
        var hit = 0;
        phraseBox.textContent = "";
        phrases.forEach(function (p) {
          var on = phraseUsed(p, text);
          if (on) hit++;
          phraseBox.appendChild(el("li", null, el("div", { class: "target static" + (on ? " on" : "") },
            el("i", null, on ? App.icon("check") : null), el("span", null, el("b", { lang: "de" }, p)))));
        });
        meterBox.textContent = "";
        meterBox.appendChild(App.meter(Math.min(n, step.words), step.words, n + (n === 1 ? " Wort" : " Wörter") + " · Ziel: mindestens " + step.words,
          phrases.length ? hit + " von " + phrases.length + " Redemitteln" : undefined));
      }
      area.addEventListener("input", function () { App.save(draftKey, area.value); refresh(); });

      function showAfter() {
        after.textContent = "";
        after.appendChild(el("div", { class: "panel" },
          el("h3", null, "Prüf deinen Text"),
          el("p", { class: "muted small" }, "Die Seite kann deinen Text nicht korrigieren. Geh die Liste ehrlich durch und vergleiche dann mit dem Mustertext."),
          checklist(step.checklist),
          el("details", { class: "model" }, el("summary", null, "Mustertext ansehen"), el("div", { class: "text-out", lang: "de" }, step.model))));
      }

      refresh();
      if (isDone(step)) showAfter();
      return el("div", null,
        el("div", { class: "panel" },
          el("div", { class: "chips" }, el("span", { class: "chip hot" }, step.scope)),
          el("div", { style: "margin-top:0.6rem" }, texts(step.task)),
          step.points ? bullets(step.points) : null),
        step.outline ? el("div", { class: "panel" }, el("h3", null, "Gliederung"), el("ol", { class: "outline", lang: "de" }, step.outline.map(function (p) { return el("li", null, p); }))) : null,
        phrases.length ? el("div", { class: "panel" },
          el("h3", null, "Redemittel für diesen Text"),
          el("p", { class: "small muted" }, "Sie werden abgehakt, sobald sie in deinem Text vorkommen."),
          phraseBox) : null,
        el("div", { class: "panel" },
          clock ? el("div", { class: "exam-bar inline" },
            el("button", { class: "btn tinted", type: "button", onclick: function () { clock.start(Date.now()); } }, App.icon("play"), "Zeit starten"), clock.node) : null,
          step.starters ? el("div", { class: "starters" },
            el("p", { class: "small muted" }, "Satzanfänge: Tippe einen an, er wird an deinen Text angehängt."),
            el("div", { class: "build-pool" }, step.starters.map(function (s) {
              return el("button", { class: "part", type: "button", lang: "de", onclick: function () {
                area.value = area.value + (area.value && !/\s$/.test(area.value) ? " " : "") + s.replace(/\s*(…|\.\.\.)\s*$/, "") + " ";
                App.save(draftKey, area.value); refresh(); area.focus();
              } }, s);
            }))) : null,
          el("div", { class: "field wide" }, el("label", { for: "w-text" }, "Dein Text"), area),
          el("div", { style: "margin-top:0.9rem" }, meterBox),
          el("div", { class: "btn-row", style: "margin-top:1rem" },
            el("button", { class: "btn primary", type: "button", onclick: function () {
              var n = Tasks.tokens(area.value).length;
              if (!n) { area.focus(); return; }
              if (n < step.words && !confirm("Dein Text hat erst " + n + " Wörter, das Ziel sind " + step.words + ". Trotzdem fertig?")) return;
              if (clock) clock.stop();
              complete(step, {});
              showAfter();
            } }, "Fertig, Text prüfen"))),
        after);
    };

    RENDER.sprechen = function (step) {
      function timed(seconds, label, record) {
        var t = Exam.timer(seconds, null, function () { App.toast("Zeit ist um", "check"); });
        return el("div", { class: "btn-row" }, t.node,
          el("button", { class: "btn tinted", type: "button", onclick: function () { t.start(Date.now()); } }, App.icon("play"), label),
          record ? Tasks.recorder(seconds + 60) : null);
      }
      var after = el("div");
      function showAfter() {
        after.textContent = "";
        after.appendChild(el("div", { class: "panel" },
          el("h3", null, "Hör deine Aufnahme an"),
          checklist(step.checklist),
          step.model ? el("details", { class: "model" }, el("summary", null, "Musterantwort"),
            el("div", { class: "text-out", lang: "de" }, step.model), Tasks.reader(step.model)) : null));
      }
      if (isDone(step)) showAfter();
      return el("div", null,
        el("div", { class: "panel" }, texts(step.task), step.points ? bullets(step.points) : null),
        step.outline ? el("div", { class: "panel" }, el("h3", null, "Gliederung"), el("ol", { class: "outline", lang: "de" }, step.outline.map(function (p) { return el("li", null, p); }))) : null,
        step.phrases ? el("div", { class: "panel" }, el("h3", null, "Redemittel"), bullets(step.phrases, "phrases")) : null,
        el("div", { class: "panel speak-box" },
          step.prep ? el("div", null, el("p", { class: "small muted" }, "Vorbereitung: Mach dir Stichworte, keinen ausformulierten Text."), timed(step.prep, "Vorbereitung starten", false)) : null,
          el("p", { class: "small muted" }, "Sprich laut und nimm dich auf. Die Aufnahme bleibt auf deinem Gerät."),
          timed(step.seconds, "Sprechzeit starten", true),
          el("div", { class: "btn-row", style: "margin-top:1rem" },
            el("button", { class: "btn primary", type: "button", onclick: function () { complete(step, {}); showAfter(); } }, "Fertig, auswerten"))),
        after);
    };

    window.addEventListener("popstate", function () {
      quiet();
      view = new URLSearchParams(location.search).get("schritt") || "start";
      if (!stepById(view)) view = "start";
      draw();
    });

    var wanted = params.get("schritt");
    go(wanted && stepById(wanted) ? wanted : "start", false);
  }
})();
