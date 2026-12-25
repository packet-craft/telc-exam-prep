/* The parts of the exam telc Deutsch C1 Hochschule as building blocks. Exposed as the global `Exam`.
   Used by the model tests (pruefung.js) and by the exam training (training.js); the data shapes are in README.md.
     Exam.part(kind, data, opts)   one part: lv1, lv2, lv3, sb, hv1, hv2 or hv3
     Exam.player(clips, manifest)  plays listening texts: a recording if there is one, otherwise the browser's voice
     Exam.timer(seconds, started)  a countdown
   Needs common.js and tasks.js. */
(function () {
  "use strict";
  var el = App.el;
  var counter = 0;
  var LETTERS = "abcdefghijklmnop";

  /** Name, points per item and the instruction of each part. */
  var PARTS = {
    lv1: { name: "Leseverstehen, Teil 1", short: "Lesen 1", weight: 2,
      lead: "Lies den Text. Welcher Satz a–h passt in welche Lücke? Zwei Sätze passen nirgends." },
    lv2: { name: "Leseverstehen, Teil 2", short: "Lesen 2", weight: 2,
      lead: "Lies zuerst die Aussagen, dann die Abschnitte a–e. In welchem Abschnitt steht das? Ein Abschnitt kann mehrmals oder gar nicht passen." },
    lv3: { name: "Leseverstehen, Teil 3", short: "Lesen 3", weight: 2,
      lead: "Lies den Text und entscheide bei jeder Aussage: richtig, falsch oder nicht im Text enthalten. Wähle am Ende die Überschrift, die am besten passt." },
    sb: { name: "Sprachbausteine", short: "Sprachbausteine", weight: 1,
      lead: "Lies den Text und wähle für jede Lücke das Wort, das passt." },
    hv1: { name: "Hörverstehen, Teil 1", short: "Hören 1", weight: 1,
      lead: "Lies die Aussagen a–j, du hast dafür eine Minute. Dann hörst du acht Meinungen, jede nur einmal. Welche Aussage passt zu welcher Person? Zwei Aussagen passen zu niemandem." },
    hv2: { name: "Hörverstehen, Teil 2", short: "Hören 2", weight: 2,
      lead: "Lies die Aufgaben, du hast dafür drei Minuten. Dann hörst du das Gespräch einmal. Wähle bei jeder Aufgabe die Antwort, die dem Gehörten entspricht." },
    hv3: { name: "Hörverstehen, Teil 3", short: "Hören 3", weight: 2,
      lead: "Du hörst einen Vortrag, nur einmal. Auf den Folien fehlen Informationen: Ergänze sie in Stichworten, während du zuhörst." }
  };

  var DIFFICULTY = {
    pruefung: { label: "Prüfungsniveau", text: "So schwer wie die echte Prüfung." },
    schwer: { label: "Anspruchsvoll", text: "Oberes C1: längere Sätze, engere Antwortmöglichkeiten." },
    extrem: { label: "Extrem", text: "C1 bis C2 und härter als die Prüfung. Wer hier besteht, hat Reserven." }
  };

  function letter(i) { return LETTERS.charAt(i); }

  /** Lower case, punctuation to spaces: for comparing notes. */
  function normalise(value) {
    // "20 000" and "20.000" are read as 20000.
    return String(value).toLowerCase().replace(/(\d)[ .](?=\d{3}(\D|$))/g, "$1").replace(/[^0-9a-zäöüß%]+/g, " ").replace(/\s+/g, " ").trim();
  }

  /** A note counts when it contains every key word of one entry of `accept`. */
  function matches(answer, accept) {
    var said = normalise(answer);
    return accept.some(function (entry) {
      var keys = normalise(entry).split(" ").filter(Boolean);
      return keys.length > 0 && keys.every(function (k) {
        // A number must stand alone ("3" is not found in "30"); a word may be part of a longer one.
        return /^\d+$/.test(k) ? new RegExp("(^|\\D)" + k + "(\\D|$)").test(said) : said.indexOf(k) !== -1;
      });
    });
  }

  function paragraphs(node, text) {
    String(text).split(/\n\s*\n/).forEach(function (p) { node.appendChild(el("p", null, p.trim())); });
    return node;
  }

  /** A row of radio buttons. `options` are { text, value }; returns { node, value(), mark(right), lock() }. */
  function pick(options, saved, onChange, cls) {
    var name = "x-" + (++counter), rows = [];
    var node = el("div", { class: "options " + (cls || "") }, options.map(function (o) {
      var radio = el("input", { type: "radio", name: name });
      radio.checked = saved === o.value;
      radio.addEventListener("change", onChange);
      var label = el("label", { class: "option", lang: "de" }, radio, el("span", null, o.text));
      rows.push({ input: radio, label: label, value: o.value });
      return label;
    }));
    function value() {
      var on = rows.filter(function (r) { return r.input.checked; })[0];
      return on ? on.value : null;
    }
    return { node: node, value: value, mark: function (right) {
      rows.forEach(function (r) {
        r.input.disabled = true;
        if (r.value === right) r.label.classList.add("ok");
        else if (r.input.checked) r.label.classList.add("bad");
      });
      return value() === right;
    } };
  }

  /** A drop-down for a gap. `options` are { text, value }. */
  function dropdown(n, options, saved, onChange) {
    var select = el("select", { class: "gap", "aria-label": "Lücke " + n }, el("option", { value: "" }, "(" + n + ")"),
      options.map(function (o) { return el("option", { value: String(o.value) }, o.text); }));
    if (saved !== null && saved !== undefined) select.value = String(saved);
    select.addEventListener("change", onChange);
    return { node: select, value: function () { return select.value === "" ? null : Number(select.value); },
      mark: function (right, rightText) {
        var ok = select.value !== "" && Number(select.value) === right;
        select.disabled = true;
        select.classList.add(ok ? "ok" : "bad");
        if (!ok) select.after(el("span", { class: "fix" }, rightText));
        return ok;
      } };
  }

  /** A text with numbered gaps {1}, {2}, …; `make(n)` returns the node for gap n. */
  function gapText(article, text, make) {
    String(text).split(/\n\s*\n/).forEach(function (para) {
      var p = el("p"), re = /\{(\d+)\}/g, last = 0, m;
      while ((m = re.exec(para))) {
        if (m.index > last) p.appendChild(document.createTextNode(para.slice(last, m.index)));
        p.appendChild(make(Number(m[1])));
        last = re.lastIndex;
      }
      if (last < para.length) p.appendChild(document.createTextNode(para.slice(last)));
      article.appendChild(p);
    });
    return article;
  }

  function explanations(title, rows) {
    return el("div", { class: "panel" }, el("h3", null, title),
      el("ol", { class: "questions" }, rows.map(function (r) {
        return el("li", { value: String(r.n) }, Tasks.verdict(r.ok, r.text));
      })));
  }

  function transcriptBox(lines) {
    return el("details", { class: "panel" }, el("summary", null, "Transkript"),
      el("div", { class: "transcript", lang: "de" }, lines.map(function (l) {
        return el("p", null, l.name ? el("b", null, l.name + ": ") : null, l.text);
      })));
  }

  // ---- The parts ---------------------------------------------------------------------------
  // Each builder returns { node, answers(), check() }. check() locks the part, shows the solution and
  // returns { right, total }; for hv3 it returns { points, max } too, because a note can earn one point.

  var BUILD = {};

  BUILD.lv1 = function (data, saved, changed) {
    var gaps = [];
    var options = data.options.map(function (o, i) { return { text: letter(i), value: i }; });
    var article = gapText(el("article", { class: "panel reading bausteine", lang: "de" }), data.text, function (n) {
      var d = dropdown(n, options, saved[n - 1], changed);
      gaps[n - 1] = d;
      return d.node;
    });
    var out = el("div");
    var node = el("div", null,
      el("h2", { lang: "de" }, data.title),
      el("div", { class: "split" },
        article,
        el("div", { class: "panel side" }, el("h3", null, "Sätze"),
          el("ol", { class: "lettered", lang: "de" }, data.options.map(function (o) { return el("li", null, o); })))),
      out);
    return { node: node, answers: function () { return gaps.map(function (g) { return g.value(); }); },
      check: function () {
        var rows = gaps.map(function (g, i) {
          var a = data.answers[i];
          return { n: i + 1, ok: g.mark(a, letter(a)), text: "Satz " + letter(a) + ". " + data.explanations[i] };
        });
        out.appendChild(explanations("Erklärungen", rows));
        return { right: rows.filter(function (r) { return r.ok; }).length, total: rows.length };
      } };
  };

  BUILD.lv2 = function (data, saved, changed) {
    var picks = [];
    var letters = data.sections.map(function (s, i) { return { text: letter(i), value: i }; });
    var list = el("ol", { class: "questions" }, data.items.map(function (item, i) {
      var p = pick(letters, saved[i], changed, "letters");
      picks.push(p);
      return el("li", null, el("p", { class: "question", lang: "de" }, "In welchem Abschnitt " + item.statement.replace(/^…\s*/, "")), p.node);
    }));
    var node = el("div", null,
      el("h2", { lang: "de" }, data.title),
      el("div", { class: "panel" }, el("h3", null, "Aussagen"), list),
      data.sections.map(function (s, i) {
        return el("article", { class: "panel reading section", lang: "de" }, el("span", { class: "section-mark" }, letter(i)), paragraphs(el("div"), s));
      }));
    return { node: node, answers: function () { return picks.map(function (p) { return p.value(); }); },
      check: function () {
        var right = 0;
        data.items.forEach(function (item, i) {
          var ok = picks[i].mark(item.answer);
          if (ok) right++;
          list.children[i].appendChild(Tasks.verdict(ok, "Abschnitt " + letter(item.answer) + ". " + item.explanation));
        });
        return { right: right, total: data.items.length };
      } };
  };

  var RFN = [{ text: "richtig", value: "r" }, { text: "falsch", value: "f" }, { text: "nicht im Text", value: "n" }];
  var RFN_NAME = { r: "Richtig", f: "Falsch", n: "Nicht im Text" };

  BUILD.lv3 = function (data, saved, changed) {
    var picks = [];
    var list = el("ol", { class: "questions" }, data.items.map(function (item, i) {
      var p = pick(RFN, saved[i], changed, "three");
      picks.push(p);
      return el("li", null, el("p", { class: "question", lang: "de" }, item.statement), p.node);
    }));
    var gist = null, gistBox = null;
    if (data.gist) {
      gist = pick(data.gist.options.map(function (o, i) { return { text: o, value: i }; }), saved[data.items.length], changed);
      gistBox = el("div", { class: "panel" }, el("h3", null, "Überschrift"),
        el("p", { class: "question" }, data.gist.question || "Welche Überschrift passt am besten zum ganzen Text?"), gist.node);
    }
    var node = el("div", null,
      el("h2", { lang: "de" }, data.title),
      paragraphs(el("article", { class: "panel reading", lang: "de" }), data.text),
      el("div", { class: "panel" }, el("h3", null, "Aussagen"), list),
      gistBox);
    return { node: node,
      answers: function () { return picks.map(function (p) { return p.value(); }).concat(gist ? [gist.value()] : []); },
      check: function () {
        var right = 0;
        data.items.forEach(function (item, i) {
          var ok = picks[i].mark(item.answer);
          if (ok) right++;
          list.children[i].appendChild(Tasks.verdict(ok, RFN_NAME[item.answer] + ". " + item.explanation));
        });
        if (gist) {
          var ok = gist.mark(data.gist.answer);
          if (ok) right++;
          gistBox.appendChild(Tasks.verdict(ok, data.gist.explanation));
        }
        return { right: right, total: data.items.length + (gist ? 1 : 0) };
      } };
  };

  BUILD.sb = function (data, saved, changed) {
    var gaps = [];
    var article = gapText(el("article", { class: "panel reading bausteine", lang: "de" }), data.text, function (n) {
      var gap = data.gaps[n - 1];
      var options = Tasks.shuffle(gap.options.map(function (o, i) { return { text: o, value: i }; }));
      var d = dropdown(n, options, saved[n - 1], changed);
      gaps[n - 1] = d;
      return d.node;
    });
    var out = el("div");
    return { node: el("div", null, el("h2", { lang: "de" }, data.title), article, out),
      answers: function () { return gaps.map(function (g) { return g.value(); }); },
      check: function () {
        var rows = gaps.map(function (g, i) {
          var gap = data.gaps[i], answer = gap.options[gap.answer];
          return { n: i + 1, ok: g.mark(gap.answer, answer), text: answer + ": " + gap.explanation };
        });
        out.appendChild(explanations("Erklärungen", rows));
        return { right: rows.filter(function (r) { return r.ok; }).length, total: rows.length };
      } };
  };

  BUILD.hv1 = function (data, saved, changed, ctx) {
    var gaps = [];
    var options = data.statements.map(function (s, i) { return { text: letter(i), value: i }; });
    var clips = data.speakers.map(function (s, i) {
      return { key: ctx.key + "/" + i, label: "Person " + (i + 1), lines: [{ text: s.text, voice: s.voice }] };
    });
    var list = el("ol", { class: "questions" }, data.speakers.map(function (s, i) {
      var d = dropdown(i + 1, options, saved[i], changed);
      gaps.push(d);
      return el("li", null, el("p", { class: "question" }, "Person " + (i + 1) + " ", d.node));
    }));
    var out = el("div");
    var node = el("div", null,
      el("h2", { lang: "de" }, "Thema: " + data.topic),
      el("div", { class: "panel" }, player(clips, ctx.audio)),
      el("div", { class: "split" },
        el("div", { class: "panel" }, el("h3", null, "Zuordnung"), list),
        el("div", { class: "panel side" }, el("h3", null, "Aussagen"),
          el("ol", { class: "lettered", lang: "de" }, data.statements.map(function (s) { return el("li", null, s); })))),
      out);
    return { node: node, answers: function () { return gaps.map(function (g) { return g.value(); }); },
      check: function () {
        var right = 0;
        data.speakers.forEach(function (s, i) {
          var a = data.answers[i], ok = gaps[i].mark(a, letter(a));
          if (ok) right++;
          list.children[i].appendChild(Tasks.verdict(ok, s.name + ": Aussage " + letter(a) + ". " + data.explanations[i]));
        });
        out.appendChild(transcriptBox(data.speakers.map(function (s, i) { return { name: "Person " + (i + 1) + ", " + s.name, text: s.text }; })));
        return { right: right, total: data.speakers.length };
      } };
  };

  function spokenLines(data) {
    return data.transcript.map(function (l) { return { text: l.text, voice: (data.speakers[l.speaker] || {}).voice }; });
  }
  function namedLines(data) {
    return data.transcript.map(function (l) { return { name: (data.speakers[l.speaker] || {}).name || l.speaker, text: l.text }; });
  }

  BUILD.hv2 = function (data, saved, changed, ctx) {
    var picks = [];
    var list = el("ol", { class: "questions" }, data.items.map(function (item, i) {
      var p = pick(Tasks.shuffle(item.options.map(function (o, k) { return { text: o, value: k }; })), saved[i], changed);
      picks.push(p);
      return el("li", null, el("p", { class: "question", lang: "de" }, item.question), p.node);
    }));
    var out = el("div");
    var node = el("div", null,
      el("h2", { lang: "de" }, data.title),
      el("div", { class: "panel" }, el("p", { lang: "de" }, data.intro), player([{ key: ctx.key, lines: spokenLines(data) }], ctx.audio)),
      el("div", { class: "panel" }, el("h3", null, "Aufgaben"), list),
      out);
    return { node: node, answers: function () { return picks.map(function (p) { return p.value(); }); },
      check: function () {
        var right = 0;
        data.items.forEach(function (item, i) {
          var ok = picks[i].mark(item.answer);
          if (ok) right++;
          list.children[i].appendChild(Tasks.verdict(ok, item.explanation));
        });
        out.appendChild(transcriptBox(namedLines(data)));
        return { right: right, total: data.items.length };
      } };
  };

  BUILD.hv3 = function (data, saved, changed, ctx) {
    var gaps = [], n = 0, out = el("div"), given = null;
    var slides = el("div", { class: "slides" }, data.slides.map(function (slide, s) {
      return el("section", { class: "slide", lang: "de" },
        el("span", { class: "slide-no" }, "Folie " + (s + 1)),
        el("h3", null, slide.heading),
        el("ul", null, slide.lines.map(function (line) {
          if (typeof line === "string") return el("li", null, line);
          var index = n++;
          var input = el("input", { class: "note", type: "text", autocomplete: "off", autocapitalize: "off", spellcheck: "false",
            "aria-label": "Notiz " + (index + 1), placeholder: "(" + (index + 1) + ")" });
          input.value = saved[index] || "";
          input.addEventListener("input", changed);
          var row = el("li", { class: "note-row" }, line.label ? el("span", null, line.label + " ") : null, input);
          gaps.push({ line: line, input: input, row: row });
          return row;
        })));
    }));
    function result() {
      var points = given.reduce(function (a, b) { return a + b; }, 0);
      return { right: given.filter(function (g) { return g === 2; }).length, total: gaps.length, points: points, max: gaps.length * 2 };
    }
    var node = el("div", null,
      el("h2", { lang: "de" }, data.title),
      el("div", { class: "panel" }, el("p", { lang: "de" }, data.intro), player([{ key: ctx.key, lines: spokenLines(data) }], ctx.audio)),
      slides, out);
    return { node: node, answers: function () { return gaps.map(function (g) { return g.input.value; }); },
      check: function () {
        // `ctx.given` restores the points the learner gave themselves in an earlier visit.
        given = gaps.map(function (g, i) {
          return ctx.given && ctx.given[i] !== undefined ? ctx.given[i] : (matches(g.input.value, g.line.accept) ? 2 : 0);
        });
        gaps.forEach(function (g, i) {
          g.input.disabled = true;
          var buttons = [2, 1, 0].map(function (p) {
            return el("button", { class: "btn quiet small-btn", type: "button", onclick: function () {
              given[i] = p; paint(); if (ctx.onRescore) ctx.onRescore(result(), given.slice());
            } }, p + (p === 1 ? " Punkt" : " Punkte"));
          });
          function paint() {
            g.input.classList.remove("ok", "bad", "half");
            g.input.classList.add(given[i] === 2 ? "ok" : given[i] === 1 ? "half" : "bad");
            buttons.forEach(function (b, k) { b.classList.toggle("picked", [2, 1, 0][k] === given[i]); b.classList.toggle("quiet", [2, 1, 0][k] !== given[i]); });
          }
          paint();
          g.row.appendChild(el("div", { class: "note-fix" }, el("span", { class: "fix" }, g.line.solution),
            el("span", { class: "choice", role: "group", "aria-label": "Punkte für Notiz " + (i + 1) }, buttons)));
        });
        out.appendChild(el("p", { class: "muted small" }, "Die Seite erkennt nur Schlüsselwörter. Vergleiche jede Notiz mit der Lösung und korrigiere die Punkte: " +
          "2 für eine inhaltlich richtige Notiz, 1 für eine teilweise richtige oder schwer lesbare."));
        out.appendChild(transcriptBox(namedLines(data)));
        return Object.assign(result(), { given: given.slice() });
      } };
  };

  /**
   * One part of the exam.
   *   opts.saved      answers from an earlier visit (as returned by answers())
   *   opts.onChange   called whenever an answer changes
   *   opts.audio      the manifest of recordings, opts.key the key of this part's recording(s)
   *   opts.given / opts.onRescore   hv3 only: points per note, and a callback when the learner corrects them
   * Returns { node, answers(), check() }; check() returns { right, total, points, max }.
   */
  function part(kind, data, opts) {
    opts = opts || {};
    var built;
    var ctx = { audio: opts.audio || {}, key: opts.key || "", given: opts.given, onRescore: opts.onRescore };
    built = BUILD[kind](data, opts.saved || [], function () { if (opts.onChange) opts.onChange(built.answers()); }, ctx);
    var weight = PARTS[kind].weight;
    built.node.classList.add("exam-part");
    built.node.insertBefore(el("p", { class: "lead" }, opts.lead || PARTS[kind].lead), built.node.firstChild);
    return { node: built.node, answers: built.answers, check: function () {
      var r = built.check();
      if (r.points === undefined) { r.points = r.right * weight; r.max = r.total * weight; }
      return r;
    } };
  }

  /** The number of points a part is worth. */
  function maxPoints(kind, data) {
    var n = kind === "lv1" ? data.answers.length : kind === "lv3" ? data.items.length + (data.gist ? 1 : 0)
      : kind === "sb" ? data.gaps.length : kind === "hv1" ? data.speakers.length
      : kind === "hv3" ? data.slides.reduce(function (sum, s) { return sum + s.lines.filter(function (l) { return typeof l !== "string"; }).length; }, 0)
      : data.items.length;
    return n * PARTS[kind].weight;
  }

  // ---- Sound -------------------------------------------------------------------------------------

  /** The list of recordings: { "<key>": { file, hash } }. Empty when there is none. */
  function audio() {
    return fetch("assets/audio/pruefung/index.json", { cache: "no-cache" })
      .then(function (res) { return res.ok ? res.json() : {}; })
      .catch(function () { return {}; });
  }

  /**
   * Plays one or several listening texts in a row. `clips` are { key, label?, lines: [{ text, voice }] }.
   * A clip with a recording in `manifest` is played from the file, the others are read by the browser's voice.
   */
  function player(clips, manifest) {
    manifest = manifest || {};
    var recorded = clips.every(function (c) { return manifest[c.key]; });
    var many = clips.length > 1;
    var at = 0, playing = false, run = 0;
    var status = el("span", { class: "muted small", "aria-live": "polite" });
    var box = el("div", { class: "player" });

    function label() { status.textContent = many ? (clips[at].label || "Text " + (at + 1)) + " · " + (at + 1) + " von " + clips.length : ""; }

    if (recorded) {
      var tag = el("audio", { controls: true, preload: "metadata", src: manifest[clips[0].key].file });
      tag.addEventListener("ended", function () {
        if (at < clips.length - 1) {
          at++; label();
          tag.src = manifest[clips[at].key].file;
          setTimeout(function () { if (tag.isConnected) tag.play().catch(function () {}); }, 1500);
        } else if (many) { at = 0; tag.src = manifest[clips[0].key].file; label(); }
      });
      box.appendChild(tag);
      if (many) box.appendChild(el("span", { class: "chips" }, clips.map(function (c, i) {
        return el("button", { class: "chip", type: "button", title: c.label || "", onclick: function () {
          at = i; label(); tag.src = manifest[c.key].file; tag.play().catch(function () {});
        } }, String(i + 1));
      })));
      label();
      box.appendChild(status);
      return box;
    }

    if (!Tasks.canSpeak) {
      box.appendChild(el("p", { class: "notice" }, "Für diesen Text gibt es keine Aufnahme, und dein Browser kann keinen Text vorlesen. " +
        "Öffne nach dem Prüfen das Transkript."));
      return box;
    }
    var main = el("button", { class: "btn tinted", type: "button" });
    function show() {
      main.textContent = "";
      main.appendChild(App.icon(playing ? "stop" : "play"));
      main.appendChild(document.createTextNode(playing ? "Stopp" : at > 0 ? "Weiter ab " + (clips[at].label || "Text " + (at + 1)) : "Abspielen"));
      label();
    }
    function next() {
      var mine = ++run;
      show();
      Tasks.speak(clips[at].lines, { rate: 1, onend: function () {
        if (mine !== run || !playing || !box.isConnected) return;
        if (at < clips.length - 1) { at++; show(); setTimeout(function () { if (mine === run && playing) next(); }, 1500); }
        else { playing = false; at = 0; show(); }
      } });
    }
    main.addEventListener("click", function () {
      if (playing) { playing = false; run++; Tasks.stopSpeaking(); show(); return; }
      playing = true;
      next();
    });
    show();
    box.appendChild(main);
    if (many) box.appendChild(el("button", { class: "btn quiet", type: "button", onclick: function () {
      playing = false; run++; Tasks.stopSpeaking(); at = 0; show();
    } }, "Von vorn"));
    box.appendChild(status);
    box.appendChild(el("p", { class: "muted small" }, "Für diesen Text gibt es keine Aufnahme; es liest die Stimme deines Browsers."));
    return box;
  }

  // ---- Time ---------------------------------------------------------------------------------------

  function clock(seconds) {
    var s = Math.max(0, Math.round(seconds));
    var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
    return (h ? h + ":" + ("0" + m).slice(-2) : m) + ":" + ("0" + s % 60).slice(-2);
  }

  /**
   * A countdown. `started` is the time (ms) it began, so it survives a reload; without it the timer waits for start().
   * Returns { node, start(), stop(), left() }. `onEnd` is called once when the time is up.
   */
  function timer(seconds, started, onEnd) {
    var face = el("b", { class: "clock" }, clock(seconds));
    var node = el("span", { class: "timer", role: "timer" }, App.icon("flag"), face);
    var tick = null, ended = false;
    function left() { return started ? seconds - (Date.now() - started) / 1000 : seconds; }
    function paint() {
      var l = left();
      face.textContent = clock(l);
      face.classList.toggle("over", l <= 0);
      if (l <= 0 && !ended) { ended = true; clearInterval(tick); if (onEnd) onEnd(); }
    }
    function start(at) {
      started = at || started || Date.now();
      ended = false;
      clearInterval(tick);
      tick = setInterval(function () { if (!node.isConnected) { clearInterval(tick); return; } paint(); }, 1000);
      paint();
      return started;
    }
    if (started) setTimeout(function () { start(started); }, 0);
    return { node: node, start: start, stop: function () { clearInterval(tick); }, left: left };
  }

  window.Exam = {
    PARTS: PARTS, DIFFICULTY: DIFFICULTY,
    part: part, maxPoints: maxPoints, matches: matches, normalise: normalise,
    audio: audio, player: player, timer: timer, clock: clock
  };
})();
