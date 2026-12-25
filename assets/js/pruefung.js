/* Exam page: the model tests in the format of telc Deutsch C1 Hochschule.
     pruefung.html                         how the exam works, the model tests, the training tracks
     pruefung.html?test=<id>               one model test: its four sections and the result
     pruefung.html?test=<id>&teil=<section>   one section: lesen, hoeren, schreiben or sprechen
   Reading and listening are marked by the page. Writing and speaking cannot be marked by a page: the learner
   compares with the model and rates the four (or five) official criteria; the points are an estimate.
   Storage: "test:<id>" = { <section>: { started, answers, done, result, points, … } }.
   Needs common.js, tasks.js and exam.js. */
(function () {
  "use strict";
  var el = App.el;
  var app = document.getElementById("app");
  var params = new URLSearchParams(location.search);
  var testId = params.get("test"), sectionId = params.get("teil");

  var SECTIONS = [
    { id: "lesen", title: "Leseverstehen und Sprachbausteine", icon: "book", minutes: 90, max: 70, parts: ["lv1", "lv2", "lv3", "sb"],
      text: "Drei Lesetexte und ein Lückentext. Du teilst dir die 90 Minuten selbst ein." },
    { id: "hoeren", title: "Hörverstehen", icon: "headphones", minutes: 40, max: 48, parts: ["hv1", "hv2", "hv3"],
      text: "Acht Meinungen, ein Interview, ein Vortrag. In der Prüfung hörst du alles nur einmal." },
    { id: "schreiben", title: "Schriftlicher Ausdruck", icon: "pencil", minutes: 70, max: 48,
      text: "Eines von zwei Themen, ein erörternder Text mit mindestens 350 Wörtern." },
    { id: "sprechen", title: "Mündlicher Ausdruck", icon: "speak", minutes: 16, max: 48,
      text: "Präsentation, Zusammenfassung mit Fragen, Diskussion. Davor 20 Minuten Vorbereitung." }
  ];
  var WRITTEN_MAX = 166, WRITTEN_PASS = 100, ORAL_MAX = 48, ORAL_PASS = 29; // 60 % each
  var GRADES = [["A", 1, "entspricht durchgängig dem Niveau C1"], ["B", 2 / 3, "entspricht weitgehend"],
    ["C", 1 / 3, "entspricht nur teilweise"], ["D", 0, "entspricht (fast) gar nicht"]];
  var WRITING_CRITERIA = [
    { id: "aufgabe", name: "Aufgabengerechtheit", max: 12, text: "Thema voll erfasst, roter Faden, kritische Auseinandersetzung, eigene Position." },
    { id: "korrekt", name: "Korrektheit", max: 12, text: "Kaum Fehler in Grammatik, Satzbau und Rechtschreibung; höchstens in komplexen Sätzen." },
    { id: "repertoire", name: "Repertoire", max: 12, text: "Breiter, treffender Wortschatz; komplexe Satzformen, wo sie passen; wenig Wiederholung." },
    { id: "gestaltung", name: "Kommunikative Gestaltung", max: 12, text: "Klare Absätze, sinnvolle Verknüpfungen, Einleitung, Hauptteil und Schluss greifen ineinander." }
  ];
  var SPEAKING_CRITERIA = [
    { id: "a1", name: "Aufgabe, Teil 1A: Präsentation", max: 6, text: "Klar gegliedert, mit Einleitung und Schluss, das Thema detailliert dargestellt, etwa drei Minuten." },
    { id: "a2", name: "Aufgabe, Teil 1B: Zusammenfassung und Fragen", max: 4, text: "Das Wichtigste zusammengefasst, sinnvolle Anschlussfragen gestellt und beantwortet." },
    { id: "a3", name: "Aufgabe, Teil 2: Diskussion", max: 6, text: "Aussage gedeutet, Position begründet, Beispiele gegeben, auf das Gegenüber eingegangen." },
    { id: "fluss", name: "Flüssigkeit", max: 8, text: "Spontan und fließend, kaum Suchen nach Wörtern." },
    { id: "repertoire", name: "Repertoire", max: 8, text: "Breiter Wortschatz, abwechslungsreiche Formulierungen und Satzmuster." },
    { id: "grammatik", name: "Grammatische Richtigkeit", max: 8, text: "Durchgehend hohe Korrektheit, Fehler sind selten und fallen kaum auf." },
    { id: "aussprache", name: "Aussprache und Intonation", max: 8, text: "Klar und natürlich, Betonung trägt die Bedeutung." }
  ];

  function key(id) { return "test:" + id; }
  function stateOf(id) { var s = App.load(key(id), {}); return s && typeof s === "object" ? s : {}; }
  function href(id, section) { return "pruefung.html?test=" + encodeURIComponent(id) + (section ? "&teil=" + section : ""); }
  function pct(points, max) { return max ? Math.round(points / max * 100) : 0; }

  /** Points of the written and the oral exam so far, and which sections are finished. */
  function summary(st) {
    var out = { written: 0, oral: 0, done: 0, writtenDone: 0 };
    SECTIONS.forEach(function (s) {
      var x = st[s.id];
      if (!x || !x.done) return;
      out.done++;
      if (s.id === "sprechen") out.oral = x.points || 0; else { out.written += x.points || 0; out.writtenDone++; }
    });
    return out;
  }

  var loadTests = App.loadJSON("data/tests/index.json").then(function (index) {
    return Promise.all(index.tests.map(function (f) { return App.loadJSON("data/tests/" + f); }));
  });
  var loadTracks = App.loadJSON("data/training/index.json").then(function (index) {
    return Promise.all(index.tracks.map(function (f) { return App.loadJSON("data/training/" + f); }));
  });

  if (!testId) {
    Promise.all([loadTests, loadTracks]).then(function (loaded) { renderHub(loaded[0], loaded[1]); })
      .catch(function (err) { App.showError(app, err); });
  } else {
    Promise.all([loadTests, Exam.audio()]).then(function (loaded) {
      var test = loaded[0].filter(function (t) { return t.id === testId; })[0];
      if (!test) throw new Error("Es gibt keinen Modelltest mit dem Namen „" + testId + "“.");
      var section = SECTIONS.filter(function (s) { return s.id === sectionId; })[0];
      document.title = test.title + " · Deutsch C1 Trainer";
      if (!section) renderTest(test);
      else if (section.parts) renderMarked(test, section, loaded[1]);
      else if (section.id === "schreiben") renderWriting(test, section);
      else renderSpeaking(test, section);
    }).catch(function (err) { App.showError(app, err); });
  }

  // ---- Hub -------------------------------------------------------------------------------------

  function difficultyChip(test) {
    var d = Exam.DIFFICULTY[test.difficulty];
    return el("span", { class: "chip level-" + test.difficulty, title: d.text }, d.label);
  }

  function renderHub(tests, tracks) {
    var training = App.load("training", {});
    app.textContent = "";
    app.appendChild(el("h1", null, "Prüfung"));
    app.appendChild(el("p", { class: "lead" }, "telc Deutsch C1 Hochschule: zehn Modelltests im Format der Prüfung und ein Training, " +
      "das jeden Prüfungsteil Schritt für Schritt aufbaut, erst mit viel Hilfe, am Ende ganz allein."));

    app.appendChild(el("details", { class: "panel" },
      el("summary", null, "So läuft die Prüfung ab"),
      el("div", { class: "table-scroll" }, el("table", { class: "grid" },
        el("thead", null, el("tr", null, ["Teil", "Aufgabe", "Zeit", "Punkte"].map(function (h) { return el("th", { scope: "col" }, h); }))),
        el("tbody", null, [
          ["Leseverstehen 1", "Text mit 6 Lücken, 8 Sätze zur Auswahl", "", "12"],
          ["Leseverstehen 2", "5 Abschnitte, 6 Aussagen zuordnen", "", "12"],
          ["Leseverstehen 3", "11 Aussagen: richtig, falsch, nicht im Text; 1 Überschrift", "90 Min.", "24"],
          ["Sprachbausteine", "Text mit 22 Lücken, je 4 Möglichkeiten", "(gemeinsam)", "22"],
          ["Hörverstehen 1", "8 Meinungen, 10 Aussagen zuordnen", "", "8"],
          ["Hörverstehen 2", "Interview, 10 Aufgaben mit je 3 Möglichkeiten", "ca. 40 Min.", "20"],
          ["Hörverstehen 3", "Vortrag, 10 Notizen auf Folien ergänzen", "", "20"],
          ["Schriftlicher Ausdruck", "Erörterung oder Stellungnahme, mindestens 350 Wörter", "70 Min.", "48"],
          ["Mündlicher Ausdruck", "Präsentation, Zusammenfassung und Fragen, Diskussion (zu zweit)", "ca. 16 Min.", "48"]
        ].map(function (row) { return el("tr", null, row.map(function (c, i) { return el(i ? "td" : "th", i ? null : { scope: "row" }, c); })); })))),
      el("p", { class: "muted small" }, "Bestanden hat, wer im schriftlichen Teil (166 Punkte) und im mündlichen Teil (48 Punkte) jeweils mindestens 60 Prozent erreicht. " +
        "Zwischen Sprachbausteinen und Hörverstehen liegen 20 Minuten Pause; vor der mündlichen Prüfung gibt es 20 Minuten Vorbereitungszeit. " +
        "Verbindlich sind allein die Angaben von telc; diese Seite ist eine inoffizielle Lernhilfe, alle Texte sind eigens dafür geschrieben.")));

    app.appendChild(el("h2", { id: "modelltests" }, "Modelltests"));
    app.appendChild(el("p", { class: "muted" }, "Die ersten Tests entsprechen der Prüfung, danach wird es schwerer. " +
      "Die Tests 6 bis 10 liegen bewusst über dem Prüfungsniveau: Wer dort die 60 Prozent schafft, geht mit Reserve in die Prüfung."));
    var tiles = el("div", { class: "tiles" });
    tests.forEach(function (test) {
      var st = stateOf(test.id), sum = summary(st);
      var begun = Object.keys(st).length > 0;
      tiles.appendChild(el("article", { class: "tile c-" + test.color },
        el("div", { class: "chips" }, difficultyChip(test)),
        el("h3", { lang: "de" }, test.title),
        el("p", { lang: "de" }, test.description),
        App.meter(sum.done, SECTIONS.length, sum.done + " von " + SECTIONS.length + " Teilen bearbeitet",
          sum.writtenDone ? sum.written + " P. schriftlich" : ""),
        el("div", { class: "btn-row" }, el("a", { class: "btn tinted", href: href(test.id) },
          sum.done === SECTIONS.length ? "Ergebnis ansehen" : begun ? "Weitermachen" : "Beginnen"))));
    });
    app.appendChild(tiles);

    app.appendChild(el("h2", { id: "training" }, "Prüfungstraining"));
    app.appendChild(el("p", { class: "muted" }, "Ein Kurs für jeden Prüfungsteil. Jeder führt in Stufen von „viel Hilfe“ bis „wie in der Prüfung“: " +
      "erst die Aufgabe verstehen, dann die Bausteine üben, dann mit Gerüst arbeiten und zuletzt allein und auf Zeit."));
    var courses = el("div", { class: "tiles" });
    tracks.forEach(function (track) {
      var steps = [].concat.apply([], track.stages.map(function (s) { return s.steps; }));
      var saved = (training[track.id] || {}).steps || {};
      var done = steps.filter(function (s) { return saved[s.id] && saved[s.id].done; }).length;
      courses.appendChild(el("article", { class: "tile c-" + track.color },
        el("div", { class: "chips" }, el("span", { class: "chip tinted" }, track.part)),
        el("h3", { lang: "de" }, track.title),
        el("p", { lang: "de" }, track.description),
        App.meter(done, steps.length, done + " von " + steps.length + " Schritten", track.stages.length + " Stufen"),
        el("div", { class: "btn-row" }, el("a", { class: "btn tinted", href: "training.html?kurs=" + encodeURIComponent(track.id) },
          done === steps.length ? "Wiederholen" : done ? "Weitermachen" : "Beginnen"))));
    });
    app.appendChild(courses);
  }

  // ---- One test: overview and result -------------------------------------------------------------------

  function head(test, section) {
    return el("div", { class: "study-head" },
      el("h1", { lang: "de" }, section ? section.title : test.title),
      el("a", { class: "small", href: section ? href(test.id) : "pruefung.html" }, section ? "← " + test.title : "← Alle Modelltests"));
  }

  function verdictLine(points, max, pass, done, name) {
    if (!done) return el("p", { class: "muted" }, name + ": noch nicht abgeschlossen. Zum Bestehen brauchst du " + pass + " von " + max + " Punkten.");
    var ok = points >= pass;
    return el("p", null, el("b", { class: ok ? "ok-text" : "bad-text" }, name + ": " + points + " von " + max + " Punkten (" + pct(points, max) + " %). "),
      ok ? "Das reicht zum Bestehen (ab " + pass + ")." : "Zum Bestehen fehlen " + (pass - points) + (pass - points === 1 ? " Punkt." : " Punkte."));
  }

  function renderTest(test) {
    var st = stateOf(test.id), sum = summary(st);
    app.textContent = "";
    app.className = "c-" + test.color;
    app.appendChild(head(test));
    app.appendChild(el("div", { class: "chips", style: "margin-bottom:0.8rem" }, difficultyChip(test),
      el("span", { class: "chip" }, "ca. 3 Std. 40 Min. schriftlich")));
    app.appendChild(el("p", { class: "lead", lang: "de" }, test.description + " " + Exam.DIFFICULTY[test.difficulty].text));

    var list = el("ol", { class: "sections" });
    SECTIONS.forEach(function (s, i) {
      var x = st[s.id] || {};
      list.appendChild(el("li", { class: "panel" + (x.done ? " finished" : "") },
        el("div", { class: "section-icon" }, App.icon(x.done ? "check" : s.icon)),
        el("div", null,
          el("h2", null, (i + 1) + ". " + s.title),
          el("p", { class: "muted" }, s.text),
          el("div", { class: "chips" },
            el("span", { class: "chip" }, (s.id === "sprechen" ? "ca. " : "") + s.minutes + " Min."),
            el("span", { class: "chip" }, s.max + " Punkte"),
            x.done ? el("span", { class: "chip hot" }, x.points + " von " + s.max + (s.parts ? "" : " (Selbsteinschätzung)")) :
              x.started ? el("span", { class: "chip tinted" }, "begonnen") : null)),
        el("a", { class: "btn " + (x.done ? "" : "primary"), href: href(test.id, s.id) }, x.done ? "Ansehen" : x.started ? "Weitermachen" : "Beginnen")));
    });
    app.appendChild(list);

    app.appendChild(el("div", { class: "panel" },
      el("h2", { style: "margin-top:0" }, "Ergebnis"),
      verdictLine(sum.written, WRITTEN_MAX, WRITTEN_PASS, sum.writtenDone === 3, "Schriftliche Prüfung"),
      verdictLine(sum.oral, ORAL_MAX, ORAL_PASS, !!(st.sprechen && st.sprechen.done), "Mündliche Prüfung"),
      el("p", { class: "muted small" }, "Lesen, Sprachbausteine und Hören wertet die Seite aus. Schreiben und Sprechen schätzt du selbst ein; " +
        "nimm diese Punkte als Richtwert und zeig deine Texte, wenn möglich, jemandem, der sie korrigieren kann."),
      Object.keys(st).length ? el("div", { class: "btn-row" }, el("button", { class: "btn quiet", type: "button", onclick: function () {
        if (!confirm("Alle Antworten und Ergebnisse dieses Modelltests löschen?")) return;
        App.remove(key(test.id));
        renderTest(test);
      } }, "Test zurücksetzen")) : null));
  }

  // ---- Reading and listening: marked by the page ---------------------------------------------------------

  function renderMarked(test, section, audio) {
    var st = stateOf(test.id);
    var x = st[section.id] || (st[section.id] = { answers: {} });
    function save() { st[section.id] = x; App.save(key(test.id), st); }

    app.textContent = "";
    app.className = "exam c-" + test.color;
    app.appendChild(head(test, section));

    if (!x.started && !x.done) {
      app.appendChild(el("div", { class: "panel" },
        el("p", null, section.text),
        el("ul", { class: "points" },
          section.parts.map(function (k) {
            return el("li", null, Exam.PARTS[k].name + ": " + Exam.maxPoints(k, test[k]) + " Punkte");
          })),
        el("p", { class: "muted" }, section.id === "lesen"
          ? "Du hast 90 Minuten für alle vier Teile. Ein bewährter Plan: je 15 bis 20 Minuten für Teil 1 und 2, 30 für Teil 3, 15 für die Sprachbausteine."
          : "Such dir einen ruhigen Ort und nimm Kopfhörer. Lies vor jedem Teil die Aufgaben, hör dann jeden Text nur einmal: So ist es in der Prüfung."),
        el("p", { class: "muted small" }, "Die Uhr läuft, sobald du beginnst, auch wenn du die Seite schließt. Deine Antworten werden laufend gespeichert."),
        el("div", { class: "btn-row" }, el("button", { class: "btn primary big", type: "button", onclick: function () {
          x.started = Date.now(); save(); renderMarked(test, section, audio);
        } }, App.icon("play"), "Zeit starten"))));
      return;
    }

    var parts = {}, panes = {}, tabButtons = {}, current = section.parts[0];
    var resultBox = el("div"), tabs = el("div", { class: "exam-tabs", role: "tablist" });
    var clock = x.done ? null : Exam.timer(section.minutes * 60, x.started, function () {
      App.toast("Die Zeit ist um", "flag");
      resultBox.appendChild(el("p", { class: "notice" }, "Die Zeit ist um. In der Prüfung müsstest du jetzt abgeben. Du kannst hier weiterarbeiten, aber merk dir, wie weit du gekommen bist."));
    });
    var bar = el("div", { class: "exam-bar" }, tabs, clock ? clock.node : null);
    var stage = el("div");

    section.parts.forEach(function (kind) {
      parts[kind] = Exam.part(kind, test[kind], {
        saved: x.answers[kind], audio: audio, key: test.id + "/" + kind,
        given: x.result && x.result[kind] ? x.result[kind].given : undefined,
        onChange: function (answers) { x.answers[kind] = answers; save(); },
        onRescore: function (result, given) {
          x.result[kind] = Object.assign(result, { given: given });
          total(); save(); showResult();
        }
      });
      panes[kind] = el("div", { class: "exam-pane", role: "tabpanel", hidden: kind !== current }, parts[kind].node);
      tabButtons[kind] = el("button", { class: "exam-tab", type: "button", role: "tab", onclick: function () { show(kind); window.scrollTo(0, 0); } },
        Exam.PARTS[kind].short);
      tabs.appendChild(tabButtons[kind]);
      stage.appendChild(panes[kind]);
    });

    function show(kind) {
      Tasks.stopSpeaking();
      Array.prototype.forEach.call(stage.querySelectorAll("audio"), function (a) { a.pause(); });
      current = kind;
      section.parts.forEach(function (k) {
        panes[k].hidden = k !== kind;
        tabButtons[k].classList.toggle("on", k === kind);
        tabButtons[k].setAttribute("aria-selected", String(k === kind));
      });
    }

    function open(kind) {
      return parts[kind].answers().filter(function (a) { return a === null || a === ""; }).length;
    }
    function total() {
      x.points = section.parts.reduce(function (sum, k) { return sum + x.result[k].points; }, 0);
    }

    function showResult() {
      resultBox.textContent = "";
      resultBox.appendChild(el("div", { class: "panel done" },
        App.ring(x.points, section.max, "Punkten"),
        el("h2", null, pct(x.points, section.max) >= 60 ? "Über der 60-Prozent-Marke" : "Noch unter 60 Prozent"),
        el("ul", { class: "results" }, section.parts.map(function (k) {
          return el("li", null, el("button", { class: "linklike", type: "button", onclick: function () { show(k); } }, Exam.PARTS[k].name),
            el("span", { class: "chip tinted" }, x.result[k].points + " von " + x.result[k].max));
        })),
        el("p", { class: "muted small" }, "In jedem Teil siehst du jetzt die Lösungen mit Erklärung" +
          (section.id === "hoeren" ? " und das Transkript. Bei den Notizen in Teil 3 kannst du die Punkte selbst korrigieren." : ".")),
        el("div", { class: "btn-row" },
          el("a", { class: "btn primary", href: href(test.id) }, "Zur Übersicht"),
          el("button", { class: "btn quiet", type: "button", onclick: function () {
            if (!confirm("Diesen Teil noch einmal von vorn bearbeiten? Die Antworten werden gelöscht.")) return;
            delete st[section.id]; App.save(key(test.id), st); renderMarked(test, section, audio);
          } }, "Noch einmal bearbeiten"))));
    }

    function mark() {
      if (clock) clock.stop();
      x.result = x.result || {};
      section.parts.forEach(function (k) {
        var r = parts[k].check();
        x.answers[k] = parts[k].answers();
        x.result[k] = r;
        tabButtons[k].appendChild(el("small", null, " " + r.points + "/" + r.max));
      });
      total();
      x.done = true;
      x.finished = x.finished || new Date().toISOString().slice(0, 10);
      save();
      submit.remove();
      showResult();
    }

    var submit = el("div", { class: "panel exam-submit" },
      el("p", { class: "muted" }, "Wechsle oben zwischen den Teilen. Ausgewertet wird alles zusammen, wenn du abgibst."),
      el("button", { class: "btn primary big", type: "button", onclick: function () {
        var missing = section.parts.map(function (k) { return [Exam.PARTS[k].short, open(k)]; }).filter(function (m) { return m[1]; });
        var text = missing.length ? "Noch offen: " + missing.map(function (m) { return m[0] + " (" + m[1] + ")"; }).join(", ") + ". Trotzdem abgeben?"
          : "Alles beantwortet. Jetzt abgeben und auswerten?";
        if (!confirm(text)) return;
        mark();
        window.scrollTo(0, 0);
      } }, "Abgeben und auswerten"));

    app.appendChild(bar);
    app.appendChild(resultBox);
    app.appendChild(stage);
    app.appendChild(submit);
    show(current);
    if (x.done) mark();
  }

  // ---- Self-rating for writing and speaking -----------------------------------------------------------------

  /** The official criteria with the grades A to D; calls onChange(rating, points) after every choice. */
  function ratingBox(criteria, rating, onChange) {
    var box = el("ul", { class: "review-list" });
    function points() {
      return Math.round(criteria.reduce(function (sum, c) {
        var g = GRADES.filter(function (x) { return x[0] === rating[c.id]; })[0];
        return sum + (g ? g[1] * c.max : 0);
      }, 0));
    }
    function draw() {
      box.textContent = "";
      criteria.forEach(function (c) {
        box.appendChild(el("li", null,
          el("div", { class: "solution" }, el("b", null, c.name), el("span", { class: "muted small" }, " · " + c.max + " Punkte")),
          el("div", { class: "small muted" }, c.text),
          el("div", { class: "choice", role: "group", "aria-label": c.name }, GRADES.map(function (g) {
            return el("button", { class: "btn" + (rating[c.id] === g[0] ? " picked" : " quiet"), type: "button", title: g[2],
              "aria-pressed": String(rating[c.id] === g[0]), onclick: function () { rating[c.id] = g[0]; draw(); onChange(rating, points()); } },
              g[0] + " · " + g[2]);
          }))));
      });
    }
    draw();
    return { node: box, points: points, complete: function () { return criteria.every(function (c) { return rating[c.id]; }); } };
  }

  // ---- Writing ------------------------------------------------------------------------------------------------

  function renderWriting(test, section) {
    var st = stateOf(test.id);
    var x = st.schreiben || (st.schreiben = {});
    var topics = test.sa.topics;
    function save() { st.schreiben = x; App.save(key(test.id), st); }

    app.textContent = "";
    app.className = "exam c-" + test.color;
    app.appendChild(head(test, section));

    if (x.topic === undefined) {
      app.appendChild(el("p", { class: "lead" }, "Wähle eines der beiden Themen und schreib einen Text von mindestens 350 Wörtern. Du hast 70 Minuten. " +
        "Die Zeit beginnt mit deiner Wahl; plane etwa 10 Minuten für die Gliederung und 10 zum Korrigieren ein."));
      var tiles = el("div", { class: "tiles" });
      topics.forEach(function (t, i) {
        tiles.appendChild(el("article", { class: "panel" },
          el("div", { class: "chips" }, el("span", { class: "chip tinted" }, "Thema " + (i + 1))),
          el("h2", { lang: "de" }, t.title),
          el("p", { lang: "de" }, t.task),
          el("ul", { class: "points" }, t.points.map(function (p) { return el("li", { lang: "de" }, p); })),
          el("div", { class: "btn-row" }, el("button", { class: "btn primary", type: "button", onclick: function () {
            x.topic = i; x.started = Date.now(); x.text = ""; save(); renderWriting(test, section);
          } }, "Dieses Thema wählen"))));
      });
      app.appendChild(tiles);
      return;
    }

    var topic = topics[x.topic];
    var area = el("textarea", { id: "w-text", rows: "18", lang: "de", spellcheck: "false", placeholder: "Schreib hier deinen Text …" });
    area.value = x.text || "";
    area.disabled = !!x.submitted;
    var meterBox = el("div"), after = el("div");
    function count() { return Tasks.tokens(area.value).length; }
    function drawMeter() {
      var n = count();
      meterBox.textContent = "";
      meterBox.appendChild(App.meter(Math.min(n, 350), 350, n + (n === 1 ? " Wort" : " Wörter") + " · mindestens 350"));
    }
    area.addEventListener("input", function () { x.text = area.value; save(); drawMeter(); });
    var clock = x.submitted ? null : Exam.timer(section.minutes * 60, x.started, function () { App.toast("Die Zeit ist um", "flag"); });

    function review() {
      after.textContent = "";
      var rating = x.rating || (x.rating = {});
      var pointsOut = el("b");
      var box = ratingBox(WRITING_CRITERIA, rating, function (r, p) {
        x.rating = r; x.points = p; x.done = box.complete() || x.done; save(); pointsOut.textContent = p + " von 48 Punkten";
      });
      pointsOut.textContent = (x.points || 0) + " von 48 Punkten";
      after.appendChild(el("div", { class: "panel" },
        el("h2", { style: "margin-top:0" }, "Vergleichen"),
        el("p", { class: "muted" }, "Lies zuerst die mögliche Gliederung, dann den Mustertext. Er zeigt eine von vielen guten Lösungen: " +
          "Achte auf Aufbau, Verknüpfungen und Wortwahl, nicht auf die Meinung."),
        el("h3", null, "Mögliche Gliederung"),
        el("ul", { class: "points" }, topic.outline.map(function (p) { return el("li", { lang: "de" }, p); })),
        el("details", { class: "model", open: true }, el("summary", null, "Mustertext"), el("div", { class: "text-out", lang: "de" }, topic.model))));
      after.appendChild(el("div", { class: "panel" },
        el("h2", { style: "margin-top:0" }, "Selbsteinschätzung"),
        el("p", { class: "muted" }, "So bewerten die Prüfenden: vier Kriterien, jeweils A bis D. Sei streng mit dir. " +
          (count() < 350 ? "Dein Text hat weniger als 350 Wörter; das kostet in der Prüfung Punkte bei der Aufgabengerechtheit." : "")),
        box.node,
        el("p", null, "Geschätzt: ", pointsOut),
        el("div", { class: "btn-row" },
          el("a", { class: "btn primary", href: href(test.id) }, "Zur Übersicht"),
          el("button", { class: "btn", type: "button", onclick: function () {
            var text = test.title + ", Schriftlicher Ausdruck: " + topic.title + "\n" + topic.task + "\n\n" + area.value.trim() + "\n";
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(text).then(function () { App.toast("Text kopiert", "check"); }, function () { App.download("text-" + test.id + ".txt", text); });
            } else App.download("text-" + test.id + ".txt", text);
          } }, "Text kopieren"),
          el("button", { class: "btn quiet", type: "button", onclick: function () {
            if (!confirm("Den Text löschen und neu beginnen?")) return;
            delete st.schreiben; App.save(key(test.id), st); renderWriting(test, section);
          } }, "Neu schreiben"))));
    }

    app.appendChild(el("div", { class: "exam-bar" }, el("span", { class: "chip tinted" }, "Thema " + (x.topic + 1)), clock ? clock.node : null));
    app.appendChild(el("div", { class: "panel" },
      el("h2", { style: "margin-top:0", lang: "de" }, topic.title),
      el("p", { lang: "de" }, topic.task),
      el("ul", { class: "points" }, topic.points.map(function (p) { return el("li", { lang: "de" }, p); }))));
    app.appendChild(el("div", { class: "panel" },
      el("div", { class: "field wide" }, el("label", { for: "w-text" }, "Dein Text"), area),
      el("div", { style: "margin-top:0.9rem" }, meterBox),
      x.submitted ? null : el("div", { class: "btn-row", style: "margin-top:1rem" },
        el("button", { class: "btn primary big", type: "button", onclick: function (e) {
          if (!count()) { area.focus(); return; }
          if (count() < 350 && !confirm("Dein Text hat erst " + count() + " Wörter, verlangt sind 350. Trotzdem abgeben?")) return;
          if (clock) clock.stop();
          x.submitted = true; area.disabled = true; save();
          e.currentTarget.parentNode.remove();
          review();
        } }, "Abgeben"),
        el("button", { class: "btn quiet", type: "button", onclick: function () {
          if (area.value.trim() && !confirm("Das Thema wechseln? Dein bisheriger Text wird gelöscht.")) return;
          delete st.schreiben; App.save(key(test.id), st); renderWriting(test, section);
        } }, "Anderes Thema"))));
    app.appendChild(after);
    drawMeter();
    if (x.submitted) review();
  }

  // ---- Speaking -------------------------------------------------------------------------------------------------

  function renderSpeaking(test, section) {
    var st = stateOf(test.id);
    var x = st.sprechen || (st.sprechen = {});
    var ma = test.ma;
    function save() { st.sprechen = x; App.save(key(test.id), st); }

    /** A countdown the learner starts, with a recorder next to it. */
    function speakBox(seconds, label, record) {
      var t = Exam.timer(seconds, null, function () { App.toast("Zeit ist um", "check"); });
      return el("div", { class: "panel speak-box" }, el("div", { class: "btn-row" }, t.node,
        el("button", { class: "btn tinted", type: "button", onclick: function () { t.start(Date.now()); } }, App.icon("play"), label),
        record ? Tasks.recorder(seconds + 60) : null));
    }
    function notes(title, list) {
      return el("details", { class: "model" }, el("summary", null, title), el("ul", { class: "points" }, list.map(function (p) { return el("li", { lang: "de" }, p); })));
    }

    app.textContent = "";
    app.className = "exam c-" + test.color;
    app.appendChild(head(test, section));
    app.appendChild(el("p", { class: "lead" }, "Die mündliche Prüfung legst du zu zweit ab. Hier übst du sie allein mit Uhr und Aufnahme, " +
      "besser noch mit einer Lernpartnerin oder einem Lernpartner, der die zweite Rolle übernimmt."));

    app.appendChild(el("div", { class: "panel" },
      el("h2", { style: "margin-top:0" }, "Vorbereitung: 20 Minuten"),
      el("p", null, "Wähle eines der beiden Themen für dein Kurzreferat und mach dir Notizen: Stichworte, keinen ausformulierten Text. " +
        "Denk an eine Einleitung und einen Schluss. Hilfsmittel sind nicht erlaubt."),
      el("div", { class: "tiles" }, ma.praesentation.map(function (t, i) {
        return el("div", { class: "panel" },
          el("div", { class: "chips" }, el("span", { class: "chip tinted" }, "Thema " + (i + 1))),
          el("h3", { lang: "de" }, t.title),
          el("ul", { class: "points" }, t.points.map(function (p) { return el("li", { lang: "de" }, p); })),
          notes("Mögliche Gliederung (erst nach deinem Vortrag öffnen)", t.outline));
      })),
      speakBox(1200, "Vorbereitung starten", false)));

    app.appendChild(el("div", { class: "panel" },
      el("h2", { style: "margin-top:0" }, "Teil 1A: Präsentation, etwa 3 Minuten"),
      el("p", null, "Halte dein Kurzreferat frei, nur mit deinen Stichworten. Nimm dich auf und hör es dir danach an."),
      speakBox(180, "Zeit starten", true)));

    app.appendChild(el("div", { class: "panel" },
      el("h2", { style: "margin-top:0" }, "Teil 1B: Zusammenfassung und Anschlussfragen, etwa 2 Minuten"),
      el("p", null, "In der Prüfung fasst du das Referat deines Gegenübers zusammen und stellst Fragen dazu; danach beantwortest du Fragen zu deinem. " +
        "Allein: Hör deine Aufnahme an, fasse sie in drei bis vier Sätzen zusammen und beantworte dann frei die Fragen, die zu deinem Thema passen."),
      el("ul", { class: "phrases" }, ma.fragen.map(function (f) { return el("li", { lang: "de" }, f); })),
      speakBox(120, "Zeit starten", true)));

    var d = ma.diskussion;
    app.appendChild(el("div", { class: "panel" },
      el("h2", { style: "margin-top:0" }, "Teil 2: Diskussion, etwa 6 Minuten"),
      el("blockquote", { class: "these", lang: "de" }, "„" + d.these.replace(/^[„"]|[“"]$/g, "") + "“"),
      el("ul", { class: "points" },
        ["Wie verstehst du diese Aussage?", "Inwieweit stimmst du zu, inwieweit lehnst du sie ab?", "Gib Gründe und Beispiele an.",
          "Geh auf die Argumente deines Gegenübers ein."].map(function (p) { return el("li", null, p); })),
      el("p", { class: "muted" }, "Allein: Vertritt drei Minuten lang die eine Seite, dann antworte dir drei Minuten lang von der anderen. " +
        "Öffne die Argumente erst danach."),
      notes("Argumente dafür", d.pro), notes("Argumente dagegen", d.contra),
      speakBox(360, "Zeit starten", true)));

    var rating = x.rating || (x.rating = {});
    var pointsOut = el("b", null, (x.points || 0) + " von 48 Punkten");
    var box = ratingBox(SPEAKING_CRITERIA, rating, function (r, p) {
      x.rating = r; x.points = p; x.done = box.complete(); x.started = x.started || Date.now(); save();
      pointsOut.textContent = p + " von 48 Punkten";
    });
    app.appendChild(el("div", { class: "panel" },
      el("h2", { style: "margin-top:0" }, "Selbsteinschätzung"),
      el("p", { class: "muted" }, "Hör deine Aufnahmen an und bewerte dich wie die Prüfenden: 16 Punkte für die drei Aufgaben, 32 für die Sprache. " +
        "Die Aufnahmen bleiben auf deinem Gerät und werden nicht gespeichert."),
      box.node,
      el("p", null, "Geschätzt: ", pointsOut),
      el("div", { class: "btn-row" }, el("a", { class: "btn primary", href: href(test.id) }, "Zur Übersicht"))));
  }
})();
