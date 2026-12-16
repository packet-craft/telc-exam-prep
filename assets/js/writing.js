/* Writing training: a task plus a handful of expressions from the flashcards to use in the text.
   The page checks whether each expression appears; it cannot judge whether the sentence is correct,
   so the learner rates each use and can copy the text out for a teacher.
   Storage: "draft" (text in progress), "texts" (finished texts), "writing-use" (card id -> times used).
   Needs common.js, fsrs.js and decks.js. */
(function () {
  "use strict";
  var el = App.el;
  var app = document.getElementById("app");
  var TARGETS = 5, MIN_WORDS = 120, KEEP = 60;

  var PREFIXES = ["zurück", "zusammen", "zustande", "hinweg", "heraus", "hervor", "wieder", "wider", "hinzu", "unter",
    "durch", "über", "fest", "nach", "auf", "aus", "bei", "ein", "her", "hin", "vor", "ab", "an", "um", "zu"];
  var STOP = /^(sich|etwas|etw|jemandem|jemanden|jemand|jdm|jdn|der|die|das|den|dem|des|ein|eine|einen|einem|einer|dat|akk|gen|bei|mit|auf|aus|von|vor|nach|über|unter|für|gegen|durch|zum|zur|und|oder|nicht|viel|wenig|nichts|tun|sein)$/;

  Promise.all([Decks.loadAll(), App.loadJSON("data/writing/prompts.json")]).then(function (loaded) {
    start(loaded[0], loaded[1]);
  }).catch(function (err) { App.showError(app, err); });

  // ---- Matching ----------------------------------------------------------------

  /** What the learner should use: the card's answer without grammar remarks. */
  function label(card) {
    return card.back.split(" · ")[0].replace(/\s*\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
  }

  function tokens(text) { return String(text).toLowerCase().split(/[^a-zäöüß]+/).filter(Boolean); }

  function stem(word) {
    if (word.length > 4 && /en$/.test(word)) return word.slice(0, -2);
    if (word.length > 4 && /[ne]$/.test(word)) return word.slice(0, -1);
    return word;
  }

  /** Does one key word of an expression occur in the text? Handles endings and separated prefixes. */
  function wordFound(word, toks) {
    var s = stem(word);
    if (toks.some(function (t) { return t.indexOf(s) !== -1; })) return true;
    return PREFIXES.some(function (p) {
      if (word.indexOf(p) !== 0) return false;
      var rest = stem(word.slice(p.length));
      if (rest.length < 3) return false;
      // "abzufinden", "abgefunden" / "findet ... ab"
      return toks.some(function (t) { return t.indexOf(p) === 0 && t.indexOf(rest, p.length) !== -1; })
        || (toks.indexOf(p) !== -1 && toks.some(function (t) { return t.indexOf(rest) === 0 || t.indexOf("ge" + rest) === 0; }));
    });
  }

  /** An expression counts as used when at least half of its key words are found. */
  function used(card, toks) {
    var all = tokens(label(card));
    var keys = all.filter(function (w) { return w.length >= 3 && !STOP.test(w); });
    if (!keys.length) keys = all.filter(function (w) { return w.length >= 2; });
    if (!keys.length) return false;
    var hits = keys.filter(function (w) { return wordFound(w, toks); }).length;
    // "ergreifen / treffen" are alternatives: only one of them can be in the sentence.
    var alternatives = (label(card).match(/\//g) || []).length;
    return hits >= Math.max(1, Math.ceil((keys.length - alternatives) / 2));
  }

  function countWords(text) { return tokens(text).length; }

  // ---- Page ---------------------------------------------------------------------

  function start(decks, data) {
    var all = [].concat.apply([], decks.map(function (d) { return d.cards; }))
      .filter(function (c) { return c.front.indexOf("Regel:") !== 0; });
    var byId = {};
    all.forEach(function (c) { byId[c.id] = c; });
    var prog = Decks.progress();
    var studied = all.filter(function (c) { return prog[c.id] && prog[c.id].st; });

    var draft = App.load("draft", null);
    var typeFilter = "";
    var prompt = (draft && data.prompts.filter(function (p) { return p.id === draft.promptId; })[0]) || pickPrompt();
    var targets = draft ? draft.ids.map(function (id) { return byId[id]; }).filter(Boolean) : [];
    if (!targets.length) targets = pickTargets();
    var manual = {}; // card id -> true when the learner ticked it by hand

    var taskBox = el("div"), wordBox = el("div"), stage = el("div"), history = el("div");
    var area = el("textarea", { id: "w-text", rows: "12", lang: "de", spellcheck: "true",
      placeholder: "Schreib hier deinen Text …", oninput: onInput });
    area.value = draft && draft.text || "";
    var counter = el("div");
    var typeSelect = el("select", { id: "w-type", onchange: function () { typeFilter = typeSelect.value; newPrompt(); } },
      el("option", { value: "" }, "Alle Textsorten"),
      Object.keys(data.types).map(function (k) { return el("option", { value: k }, data.types[k]); }));

    function pickPrompt() {
      var pool = data.prompts.filter(function (p) { return (!typeFilter || p.type === typeFilter) && (!prompt || p.id !== prompt.id); });
      if (!pool.length) pool = data.prompts;
      return pool[Math.floor(Math.random() * pool.length)];
    }

    /** Studied cards first: not yet used in a text, often forgotten, difficult. Filled up with new cards if needed. */
    function pickTargets() {
      var uses = App.load("writing-use", {});
      var ranked = studied.map(function (c) {
        var st = prog[c.id];
        return { c: c, key: (uses[c.id] || 0) * 10 - (st.lapses || 0) * 2 - (st.d || 5) / 2 + Math.random() * 4 };
      }).sort(function (a, b) { return a.key - b.key; }).slice(0, TARGETS).map(function (x) { return x.c; });
      var rest = all.filter(function (c) { return ranked.indexOf(c) === -1; });
      while (ranked.length < TARGETS && rest.length) ranked.push(rest.splice(Math.floor(Math.random() * rest.length), 1)[0]);
      return ranked;
    }

    function saveDraft() {
      App.save("draft", { promptId: prompt.id, ids: targets.map(function (c) { return c.id; }), text: area.value });
    }
    function newPrompt() { prompt = pickPrompt(); saveDraft(); renderTask(); }
    function newTargets() { targets = pickTargets(); manual = {}; saveDraft(); renderWords(); }

    function isUsed(card, toks) { return manual[card.id] || used(card, toks); }

    function renderTask() {
      taskBox.textContent = "";
      taskBox.appendChild(el("div", { class: "panel c-mint" },
        el("div", { class: "chips" }, el("span", { class: "chip tinted" }, data.types[prompt.type])),
        el("h2", { style: "margin:0.6rem 0 0.4rem" }, prompt.title),
        el("p", null, prompt.task),
        el("ul", { class: "points" }, prompt.points.map(function (p) { return el("li", null, p); })),
        el("div", { class: "fields", style: "margin:1rem 0 0" },
          el("div", { class: "field" }, el("label", { for: "w-type" }, "Textsorte"), typeSelect),
          el("button", { class: "btn", type: "button", onclick: newPrompt }, "Andere Aufgabe"))));
    }

    function renderWords() {
      var toks = tokens(area.value);
      var fromCards = targets.filter(function (c) { return studied.indexOf(c) !== -1; }).length;
      wordBox.textContent = "";
      wordBox.appendChild(el("div", { class: "panel" },
        el("h3", null, "Verwende diese Ausdrücke"),
        el("p", { class: "small muted" }, fromCards === targets.length
          ? "Alle stammen aus Karten, die du schon gelernt hast. Tippe auf einen Ausdruck, um ihn selbst abzuhaken."
          : fromCards
            ? fromCards + " davon kennst du schon aus deinen Karten, der Rest ist neu. Tippe auf einen Ausdruck, um ihn selbst abzuhaken."
            : "Du hast noch keine Karten gelernt, deshalb sind das neue Ausdrücke. Je mehr Karten du lernst, desto besser passt die Auswahl."),
        el("ul", { class: "targets" }, targets.map(function (c) {
          var on = isUsed(c, toks);
          return el("li", null, el("button", { class: "target" + (on ? " on" : ""), type: "button", "aria-pressed": String(on),
            onclick: function () { manual[c.id] = !isUsed(c, tokens(area.value)); renderWords(); renderCounter(); } },
            el("i", null, on ? App.icon("check") : null),
            el("span", null, el("b", { lang: "de" }, label(c)), c.hint ? el("small", null, c.hint) : null)));
        })),
        el("div", { class: "btn-row" },
          el("button", { class: "btn quiet", type: "button", onclick: newTargets }, "Andere Ausdrücke"))));
    }

    function renderCounter() {
      var toks = tokens(area.value), n = toks.length;
      var hit = targets.filter(function (c) { return isUsed(c, toks); }).length;
      counter.textContent = "";
      counter.appendChild(App.meter(Math.min(n, MIN_WORDS), MIN_WORDS,
        n + (n === 1 ? " Wort" : " Wörter") + " · Ziel: mindestens " + MIN_WORDS,
        hit + " von " + targets.length + " Ausdrücken"));
    }

    var lastHits = "";
    function onInput() {
      saveDraft();
      renderCounter();
      var toks = tokens(area.value);
      var hits = targets.map(function (c) { return isUsed(c, toks) ? "1" : "0"; }).join("");
      if (hits !== lastHits) { lastHits = hits; renderWords(); }
    }

    function renderEditor() {
      stage.textContent = "";
      stage.appendChild(el("div", { class: "panel c-mint" },
        el("div", { class: "field wide" }, el("label", { for: "w-text" }, "Dein Text"), area),
        el("div", { style: "margin-top:0.9rem" }, counter),
        el("div", { class: "btn-row", style: "margin-top:1rem" },
          el("button", { class: "btn primary big", type: "button", onclick: function () {
            if (!countWords(area.value)) { area.focus(); return; }
            renderReview();
          } }, "Fertig, Text auswerten"))));
      renderCounter();
    }

    /** After writing: each expression with its model sentence and a self-rating. */
    function renderReview() {
      var text = area.value.trim(), toks = tokens(text);
      var rating = {};
      targets.forEach(function (c) { rating[c.id] = isUsed(c, toks) ? "sicher" : "nicht"; });
      var options = [["sicher", "Sicher verwendet"], ["unsicher", "Verwendet, aber unsicher"], ["nicht", "Nicht verwendet"]];

      var rows = el("ul", { class: "review-list" });
      function drawRows() {
        rows.textContent = "";
        targets.forEach(function (c) {
          rows.appendChild(el("li", null,
            el("div", { class: "solution", lang: "de" }, el("b", null, label(c))),
            c.example ? el("div", { class: "small muted", lang: "de" }, "Beispiel: " + c.example) : null,
            el("div", { class: "choice", role: "group", "aria-label": "Selbsteinschätzung für " + label(c) }, options.map(function (o) {
              return el("button", { class: "btn" + (rating[c.id] === o[0] ? " picked" : " quiet"), type: "button",
                "aria-pressed": String(rating[c.id] === o[0]), onclick: function () { rating[c.id] = o[0]; drawRows(); } }, o[1]);
            }))));
        });
      }
      drawRows();

      stage.textContent = "";
      stage.appendChild(el("div", { class: "panel c-mint" },
        el("h2", { style: "margin-top:0" }, "Wie ist es gelaufen?"),
        el("p", { class: "muted" },
          "Vergleiche deine Sätze mit den Beispielsätzen und schätz dich ehrlich ein. Die Seite erkennt nur, ob ein Ausdruck vorkommt, " +
          "nicht, ob der Satz richtig ist."),
        el("p", { class: "text-out", lang: "de" }, text),
        rows,
        el("div", { class: "btn-row", style: "margin-top:1rem" },
          el("button", { class: "btn primary", type: "button", onclick: function () { finish(text, rating); } }, "Text speichern"),
          el("button", { class: "btn", type: "button", onclick: renderEditor }, "Weiterschreiben"))));
    }

    function finish(text, rating) {
      var n = countWords(text);
      var entry = { id: "t-" + Date.now().toString(36), date: new Date().toISOString().slice(0, 10), promptId: prompt.id,
        title: prompt.title, task: prompt.task, text: text, words: n,
        targets: targets.map(function (c) { return { id: c.id, label: label(c), rating: rating[c.id] }; }) };
      var texts = App.load("texts", []);
      texts.unshift(entry);
      if (!App.save("texts", texts.slice(0, KEEP))) { alert("Der Text konnte nicht gespeichert werden. Ist der Browser-Speicher voll?"); return; }
      var uses = App.load("writing-use", {});
      targets.forEach(function (c) { if (rating[c.id] === "sicher") uses[c.id] = (uses[c.id] || 0) + 1; });
      App.save("writing-use", uses);
      App.remove("draft");
      // A text counts toward the daily goal like a short round: one answer per twelve words, at most ten.
      var credit = Math.min(10, Math.floor(n / 12));
      if (credit) App.cheer(App.logActivity("write", credit));

      var sure = entry.targets.filter(function (t) { return t.rating === "sicher"; }).length;
      var unsure = entry.targets.filter(function (t) { return t.rating === "unsicher"; });
      stage.textContent = "";
      stage.appendChild(el("div", { class: "panel done" },
        App.ring(sure, targets.length, "sicher"),
        el("h2", null, sure === targets.length ? "Alle Ausdrücke sicher verwendet!" : sure ? "Gut geschrieben!" : "Der Text steht. Das zählt."),
        el("p", { class: "muted" }, n + " Wörter gespeichert." + (unsure.length
          ? " Unsicher: " + unsure.map(function (t) { return t.label; }).join("; ") + " – zeig den Text jemandem, der gut Deutsch kann."
          : "")),
        el("div", { class: "btn-row" },
          el("button", { class: "btn", type: "button", onclick: function () { copy(entry); } }, "Text kopieren"),
          el("button", { class: "btn primary", type: "button", onclick: function () {
            area.value = ""; manual = {}; lastHits = "";
            prompt = pickPrompt(); targets = pickTargets();
            renderTask(); renderWords(); renderEditor(); window.scrollTo(0, 0);
          } }, "Neuer Text"))));
      renderHistory();
    }

    function asText(entry) {
      return entry.title + " (" + entry.date + ")\n" + (entry.task || "") + "\n\n" + entry.text + "\n\nVerwendete Ausdrücke: " +
        entry.targets.map(function (t) { return t.label + (t.rating === "unsicher" ? " (unsicher)" : t.rating === "nicht" ? " (nicht verwendet)" : ""); }).join("; ") + "\n";
    }

    /** Copy for a teacher or tandem partner; falls back to a file download when the clipboard is not available. */
    function copy(entry) {
      var text = asText(entry);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { App.toast("Text kopiert", "check"); },
          function () { App.download("text-" + entry.date + ".txt", text); });
      } else {
        App.download("text-" + entry.date + ".txt", text);
      }
    }

    function renderHistory() {
      var texts = App.load("texts", []);
      history.textContent = "";
      if (!texts.length) return;
      history.appendChild(el("h2", null, "Meine Texte"));
      history.appendChild(el("p", { class: "muted small" }, texts.length + (texts.length === 1 ? " Text" : " Texte") +
        " in diesem Browser gespeichert (höchstens " + KEEP + ", sie sind auch in der Sicherung enthalten)."));
      texts.forEach(function (entry) {
        var sure = entry.targets.filter(function (t) { return t.rating === "sicher"; }).length;
        history.appendChild(el("details", { class: "panel" },
          el("summary", null, entry.title, el("span", { class: "muted small" }, " · " + entry.date + " · " + entry.words + " Wörter · " +
            sure + " von " + entry.targets.length + " Ausdrücken sicher")),
          el("p", { class: "text-out", lang: "de" }, entry.text),
          el("div", { class: "chips" }, entry.targets.map(function (t) {
            return el("span", { class: "chip tinted c-" + (t.rating === "sicher" ? "mint" : t.rating === "unsicher" ? "butter" : "rose") }, t.label);
          })),
          el("div", { class: "btn-row", style: "margin-top:1rem" },
            el("button", { class: "btn", type: "button", onclick: function () { copy(entry); } }, "Text kopieren"),
            el("button", { class: "btn quiet", type: "button", onclick: function () {
              if (!confirm("Diesen Text löschen?")) return;
              App.save("texts", App.load("texts", []).filter(function (t) { return t.id !== entry.id; }));
              renderHistory();
            } }, "Löschen"))));
      });
    }

    app.textContent = "";
    app.appendChild(el("h1", null, "Schreibtraining"));
    app.appendChild(el("p", { class: "lead" },
      "Wörter sitzen erst, wenn du sie selbst benutzt. Schreib einen kurzen Text und bau dabei Ausdrücke aus deinen Karten ein."));
    app.appendChild(taskBox);
    app.appendChild(el("div", { style: "margin-top:1rem" }, wordBox));
    app.appendChild(el("div", { style: "margin-top:1rem" }, stage));
    app.appendChild(history);
    renderTask(); renderWords(); renderEditor(); renderHistory();
  }

  // Exposed for the test script only.
  window.WritingMatch = { used: used, label: label, tokens: tokens };
})();
