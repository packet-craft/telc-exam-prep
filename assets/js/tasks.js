/* Building blocks for tasks, shared by the reading, writing and lesson pages. Exposed as the global `Tasks`.
     questions   choiceQuestion, gapQuestion, block (a list of questions with one "Prüfen" button)
     texts       marked text ([[wording|card-id]] shows the card when tapped), a whole essay with its exercises
     writing     does a text use an expression from a card?
     sound       read a text aloud with the browser's German voice, record the learner's own voice
   Needs common.js. */
(function () {
  "use strict";
  var el = App.el;
  var counter = 0; // makes radio group names unique on a page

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

  function verdict(right, explanation) {
    return el("div", { class: "explain", lang: "de" },
      el("b", { class: right ? "ok" : "bad" }, right ? "Richtig. " : "Noch nicht. "), el("span", null, explanation || ""));
  }

  // ---- Questions ---------------------------------------------------------------

  /** A question with options to choose from; `item.answer` is the index of the right one. */
  function choiceQuestion(item) {
    var name = "q-" + (++counter), radios = [];
    var options = item.options.map(function (text, i) { return { text: text, right: i === item.answer }; });
    // "Richtig / Falsch" keeps its order; everything else is shown in random order.
    var order = item.options.length > 2 ? shuffle(options) : options;
    var node = el("li", null,
      el("p", { class: "question", lang: "de" }, item.question),
      el("div", { class: "options" + (order.length === 2 ? " two" : "") }, order.map(function (o) {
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

  /** A sentence with one or more gaps ({answer} or {answer|alternative}), optionally above it the sentence to rewrite. */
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

  /**
   * A block of questions with its own "Prüfen" button. An item with `options` is a choice question,
   * every other item a gap sentence. `onDone(right, total)` is called once, after checking.
   *   block({ title, lead, items, color, onDone })
   */
  function block(opts) {
    var checks = [];
    var list = el("ol", { class: "questions" });
    opts.items.forEach(function (item) {
      var q = item.options ? choiceQuestion(item) : gapQuestion(item);
      checks.push(q.check);
      list.appendChild(q.node);
    });
    var status = el("span", { class: "muted", "aria-live": "polite" });
    var button = el("button", { class: "btn primary", type: "submit" }, "Prüfen");
    return el("form", { class: "panel task-block" + (opts.color ? " c-" + opts.color : ""), onsubmit: function (e) {
      e.preventDefault();
      if (button.disabled) return;
      button.disabled = true;
      var right = checks.filter(function (check) { return check(); }).length;
      status.textContent = right + " von " + opts.items.length + " richtig";
      if (opts.onDone) opts.onDone(right, opts.items.length);
    } },
      opts.title ? el("h3", null, opts.title) : null,
      opts.lead ? el("p", { class: "muted" }, opts.lead) : null,
      list,
      el("div", { class: "btn-row" }, button, status));
  }

  // ---- Texts with expressions from the cards ---------------------------------------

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

  /** The ids of all cards a text refers to, each once, in order of appearance. */
  function marked(text) {
    var ids = [];
    parseText(text).forEach(function (p) { if (typeof p !== "string" && ids.indexOf(p.id) === -1) ids.push(p.id); });
    return ids;
  }

  /** The text without its marks, e.g. for reading aloud. */
  function plain(text) { return String(text).replace(/\[\[([^\]|]+)\|[^\]|]+\]\]/g, "$1"); }

  /**
   * Fill `container` with the paragraphs of `text`; marked expressions become buttons that show their card
   * in the returned note element (place it right after the container).
   */
  function markedText(container, text, cards, prog) {
    var note = el("div", { class: "word-note", "aria-live": "polite", hidden: true });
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
        window.Decks && Decks.spokenInfo ? Decks.spokenInfo(card) : null,
        el("p", { class: "small" }, prog[card.id] ? "Diese Karte lernst du schon. " : "Diese Karte ist noch neu für dich. ",
          card.deck && !card.deck.custom
            ? el("a", { href: "cards.html?deck=" + encodeURIComponent(card.deck.id) }, "Zum Stapel „" + card.deck.title + "“")
            : null)));
      note.appendChild(el("button", { class: "btn quiet", type: "button", "aria-label": "Erklärung schließen",
        onclick: function () { showCard(card, button); } }, "Schließen"));
      note.hidden = false;
    }

    String(text).split(/\n\s*\n/).forEach(function (para) {
      var p = el("p");
      parseText(para.trim()).forEach(function (part) {
        if (typeof part === "string") return p.appendChild(document.createTextNode(part));
        var card = cards[part.id];
        if (!card) return p.appendChild(document.createTextNode(part.text));
        var b = el("button", { class: "word", type: "button", title: "Karte anzeigen" }, part.text);
        b.addEventListener("click", function () { showCard(card, b); });
        p.appendChild(b);
      });
      container.appendChild(p);
    });
    return note;
  }

  var ESSAY_SECTIONS = [
    { key: "comprehension", title: "Leseverstehen", lead: "Wähle die Antwort, die zum Text passt." },
    { key: "grammar", title: "Grammatik", lead: "Ergänze die Lücken: eine Endung, ein Wort oder den fehlenden Satzteil." },
    { key: "vocabulary", title: "Wortschatz", lead: "Die Ausdrücke aus dem Text in neuen Sätzen: Wähle, was passt." }
  ];

  function essayQuestions(essay) {
    return ESSAY_SECTIONS.reduce(function (n, s) { return n + essay[s.key].length; }, 0);
  }

  /**
   * A reading text with its three exercise blocks. Returns the node; `onFinish(right, total)` is called when
   * all three blocks have been checked. The result is also stored under "reading" (see reading.js).
   */
  function essay(data, cards, prog, onFinish) {
    var ids = marked(data.text).filter(function (id) { return cards[id]; });
    var known = ids.filter(function (id) { return prog[id]; }).length;
    var showMarks = App.load("reading-marks", true);
    var article = el("article", { class: "panel reading c-" + data.color + (showMarks ? "" : " plain"), lang: "de" });
    var note = markedText(article, data.text, cards, prog);

    var toggleId = "marks-" + (++counter);
    var toggle = el("input", { type: "checkbox", id: toggleId });
    toggle.checked = showMarks;
    toggle.addEventListener("change", function () {
      App.save("reading-marks", toggle.checked);
      article.classList.toggle("plain", !toggle.checked);
    });

    var box = el("div", null,
      el("div", { class: "chips", style: "margin-bottom:0.9rem" },
        el("span", { class: "chip" }, "ca. " + data.minutes + " Min."),
        el("span", { class: "chip" }, ids.length + " Ausdrücke aus deinen Karten, " + known + " davon lernst du schon"),
        el("label", { class: "chip", for: toggleId }, toggle, " Ausdrücke hervorheben")),
      article, note,
      el("p", { class: "muted small" }, "Tippe auf einen hervorgehobenen Ausdruck, um die Karte dazu zu sehen."),
      el("h2", null, "Aufgaben zum Text"));

    var score = {}, total = essayQuestions(data);
    ESSAY_SECTIONS.forEach(function (section, i) {
      box.appendChild(block({ title: (i + 1) + ". " + section.title, lead: section.lead, items: data[section.key], color: data.color,
        onDone: function (right) {
          score[section.key] = right;
          if (Object.keys(score).length < ESSAY_SECTIONS.length) return;
          var sum = ESSAY_SECTIONS.reduce(function (n, s) { return n + score[s.key]; }, 0);
          var res = App.load("reading", {}), old = res[data.id];
          res[data.id] = { best: Math.max(sum, old ? old.best : 0), total: total, done: (old ? old.done : 0) + 1 };
          App.save("reading", res);
          if (onFinish) onFinish(sum, total);
        } }));
    });
    return box;
  }

  // ---- Writing: is an expression used in a text? ----------------------------------------

  var PREFIXES = ["zurück", "zusammen", "zustande", "hinweg", "heraus", "hervor", "wieder", "wider", "hinzu", "unter",
    "durch", "über", "fest", "nach", "auf", "aus", "bei", "ein", "her", "hin", "vor", "ab", "an", "um", "zu"];
  var STOP = /^(sich|etwas|etw|jemandem|jemanden|jemand|jdm|jdn|der|die|das|den|dem|des|ein|eine|einen|einem|einer|dat|akk|gen|bei|mit|auf|aus|von|vor|nach|über|unter|für|gegen|durch|zum|zur|und|oder|nicht|viel|wenig|nichts|tun|sein)$/;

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

  // ---- Sound ------------------------------------------------------------------------------

  var canSpeak = "speechSynthesis" in window;

  function germanVoices() {
    return canSpeak ? speechSynthesis.getVoices().filter(function (v) { return /^de/i.test(v.lang); }) : [];
  }

  /**
   * Read text aloud with the browser's German voice. `parts` is a string or a list of { text, voice }
   * where voice "m" or "f" picks a different voice or pitch for each speaker of a dialogue.
   */
  function speak(parts, opts) {
    if (!canSpeak) return;
    opts = opts || {};
    speakRun++;
    speechSynthesis.cancel();
    var voices = germanVoices();
    var list = typeof parts === "string" ? [{ text: parts }] : parts;
    list.forEach(function (part, i) {
      var u = new SpeechSynthesisUtterance(String(part.text).replace(/[…·↔≈→]/g, " "));
      u.lang = "de-DE";
      u.rate = opts.rate || 0.92;
      if (part.voice && voices.length > 1) u.voice = voices[part.voice === "m" ? 0 : 1];
      if (part.voice) u.pitch = part.voice === "m" ? 0.8 : 1.15;
      if (i === list.length - 1 && opts.onend) u.onend = opts.onend;
      speechSynthesis.speak(u);
    });
  }
  var speakRun = 0; // goes up whenever speech is stopped, so a reader knows its text was cut off
  function stopSpeaking() { speakRun++; if (canSpeak) speechSynthesis.cancel(); }

  /**
   * Buttons that read a longer text aloud and can pause it. The text is spoken sentence by sentence;
   * pausing stops after cutting off the current sentence and "Weiter" starts again with that sentence.
   * (speechSynthesis.pause() is unreliable on phones, so it is not used.) Returns null without speech support.
   */
  function reader(text) {
    if (!canSpeak) return null;
    var flat = String(text).replace(/[…·↔≈→]/g, " ").replace(/\s+/g, " ").trim();
    var sentences = flat.match(/[^.!?]+[.!?]+[“”"’')\]]*\s*|[^.!?]+$/g) || [flat];
    var at = 0, state = "idle", run = 0;
    var main = el("button", { class: "speak", type: "button" });
    var stop = el("button", { class: "speak plain", type: "button", hidden: true }, App.icon("stop"), "Stopp");
    var where = el("span", { class: "muted small", "aria-live": "polite" });
    var box = el("div", { class: "btn-row reader" }, main, stop, where);

    function show() {
      main.textContent = "";
      main.appendChild(App.icon(state === "playing" ? "pause" : state === "paused" ? "play" : "sound"));
      main.appendChild(document.createTextNode(state === "playing" ? "Pause" : state === "paused" ? "Weiter vorlesen" : "Vorlesen lassen"));
      stop.hidden = state === "idle";
      where.textContent = state === "idle" ? "" : "Satz " + Math.min(at + 1, sentences.length) + " von " + sentences.length;
    }
    function reset() { state = "idle"; at = 0; show(); }
    function next() {
      if (at >= sentences.length) { reset(); return; }
      show();
      var mine = run = ++speakRun;
      var u = new SpeechSynthesisUtterance(sentences[at]);
      u.lang = "de-DE";
      u.rate = 0.92;
      u.onend = function () {
        if (mine !== speakRun) { if (state === "playing") reset(); return; } // stopped from elsewhere
        if (state !== "playing" || !box.isConnected) return;
        at++;
        next();
      };
      speechSynthesis.speak(u);
    }
    main.addEventListener("click", function () {
      if (state === "playing") { state = "paused"; speakRun++; speechSynthesis.cancel(); show(); return; }
      speechSynthesis.cancel();
      state = "playing";
      next();
    });
    stop.addEventListener("click", function () { speakRun++; speechSynthesis.cancel(); reset(); });
    show();
    return box;
  }

  /**
   * A button that records the learner's voice and plays it back, for comparing with the model.
   * Returns null when the browser cannot record. Nothing leaves the device.
   */
  function recorder(maxSeconds) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) return null;
    var rec = null, timer = null;
    var text = el("span", null, "Aufnehmen");
    var button = el("button", { class: "btn rec", type: "button", "aria-pressed": "false" }, App.icon("mic"), text);
    var audio = el("audio", { controls: true, hidden: true, "aria-label": "Meine Aufnahme" });
    var status = el("span", { class: "muted small", role: "status" });

    button.addEventListener("click", function () {
      if (rec) { rec.stop(); return; }
      status.textContent = "";
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
        var chunks = [];
        rec = new MediaRecorder(stream);
        rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        rec.onstop = function () {
          clearTimeout(timer);
          stream.getTracks().forEach(function (t) { t.stop(); });
          if (audio.src) URL.revokeObjectURL(audio.src);
          audio.src = URL.createObjectURL(new Blob(chunks, { type: rec.mimeType || "audio/webm" }));
          audio.hidden = false;
          rec = null;
          text.textContent = "Noch einmal aufnehmen";
          button.classList.remove("on");
          button.setAttribute("aria-pressed", "false");
        };
        rec.start();
        text.textContent = "Stopp";
        button.classList.add("on");
        button.setAttribute("aria-pressed", "true");
        timer = setTimeout(function () { if (rec) rec.stop(); }, (maxSeconds || 60) * 1000);
      }).catch(function () {
        status.textContent = "Das Mikrofon ist nicht verfügbar oder nicht erlaubt.";
      });
    });
    return el("span", { class: "recorder" }, button, audio, status);
  }

  window.Tasks = {
    normalise: normalise, shuffle: shuffle, verdict: verdict,
    choiceQuestion: choiceQuestion, gapQuestion: gapQuestion, block: block,
    parseText: parseText, marked: marked, plain: plain, markedText: markedText,
    essay: essay, essayQuestions: essayQuestions,
    label: label, tokens: tokens, used: used,
    canSpeak: canSpeak, speak: speak, reader: reader, stopSpeaking: stopSpeaking, recorder: recorder
  };
})();
