/* "Meine Karten": add, import, edit and delete the learner's own flashcards.
   They are stored in the browser (key "mycards") and appear as a fifth deck everywhere.
   Needs common.js, fsrs.js and decks.js. */
(function () {
  "use strict";
  var el = App.el;
  var app = document.getElementById("app");
  var editing = null; // id of the card in the form, or null for a new card
  var query = "";

  var fields = {
    front: input("mc-front", "Vorderseite", "Wort, Ausdruck oder Satz mit Lücke", true),
    back: input("mc-back", "Antwort", "Was du wissen willst, z. B. mit Präposition und Kasus", true),
    hint: input("mc-hint", "Erklärung in einfachem Deutsch", "Bedeutung mit eigenen Worten"),
    example: input("mc-example", "Beispielsatz", "Ein Satz, in dem der Ausdruck vorkommt"),
    note: input("mc-note", "Notiz", "Formen, Synonyme, wo du es gehört hast")
  };
  var level = el("select", { id: "mc-level" }, ["B1", "B2", "C1"].map(function (l) { return el("option", { value: l }, l); }));
  level.value = "C1";
  var status = el("p", { class: "small muted", role: "status" });
  var submit = el("button", { class: "btn primary", type: "submit" }, "Karte speichern");
  var cancel = el("button", { class: "btn quiet", type: "button", hidden: true, onclick: function () { fill(null); } }, "Abbrechen");
  var bulk = el("textarea", { id: "mc-bulk", rows: "6", spellcheck: "false",
    placeholder: "sich abfinden | sich abfinden mit + Dat. | etwas Unangenehmes akzeptieren | Damit will sie sich nicht abfinden." });
  var list = el("div");

  function input(id, label, placeholder, required) {
    var node = el("input", { type: "text", id: id, placeholder: placeholder, required: required || false, autocomplete: "off", lang: "de" });
    node.labelText = label + (required ? "" : " (freiwillig)");
    return node;
  }
  function field(node) { return el("div", { class: "field wide" }, el("label", { for: node.id }, node.labelText), node); }
  function clean(value) { return String(value || "").replace(/\s+/g, " ").trim(); }

  function fill(card) {
    editing = card ? card.id : null;
    Object.keys(fields).forEach(function (k) { fields[k].value = card ? card[k] || "" : ""; });
    if (card) level.value = card.level;
    submit.textContent = card ? "Änderung speichern" : "Karte speichern";
    cancel.hidden = !card;
    if (card) fields.front.focus();
  }

  function onSubmit(e) {
    e.preventDefault();
    var cards = Decks.myCards();
    var data = { level: level.value };
    Object.keys(fields).forEach(function (k) { data[k] = clean(fields[k].value); });
    if (!data.front || !data.back) { status.textContent = "Vorderseite und Antwort dürfen nicht leer sein."; return; }
    var twin = cards.filter(function (c) { return c.front.toLowerCase() === data.front.toLowerCase() && c.id !== editing; })[0];
    if (twin) { status.textContent = "Eine Karte mit dieser Vorderseite gibt es schon."; return; }
    if (editing) {
      cards = cards.map(function (c) { return c.id === editing ? Decks.makeCard(data, c.id) : c; });
    } else {
      cards.push(Decks.makeCard(data));
    }
    if (!Decks.saveMyCards(cards)) { status.textContent = "Die Karte konnte nicht gespeichert werden. Ist der Browser-Speicher voll?"; return; }
    status.textContent = editing ? "Karte geändert." : "Karte gespeichert. Sie kommt als neue Karte in deine Lernrunde.";
    fill(null);
    fields.front.focus();
    renderList();
  }

  /** One card per line: Vorderseite | Antwort | Erklärung | Beispiel (tab or semicolon also work). */
  function importBulk() {
    var cards = Decks.myCards(), known = {}, added = 0, skipped = 0;
    cards.forEach(function (c) { known[c.front.toLowerCase()] = true; });
    bulk.value.split(/\r?\n/).forEach(function (line) {
      if (!clean(line)) return;
      var sep = line.indexOf("\t") !== -1 ? "\t" : line.indexOf("|") !== -1 ? "|" : ";";
      var parts = line.split(sep).map(clean);
      if (!parts[0] || !parts[1] || known[parts[0].toLowerCase()]) { skipped++; return; }
      known[parts[0].toLowerCase()] = true;
      cards.push(Decks.makeCard({ front: parts[0], back: parts[1], hint: parts[2], example: parts[3], note: parts[4], level: level.value }));
      added++;
    });
    if (added && !Decks.saveMyCards(cards)) { status.textContent = "Die Karten konnten nicht gespeichert werden."; return; }
    if (added) bulk.value = "";
    status.textContent = added + (added === 1 ? " Karte" : " Karten") + " hinzugefügt" +
      (skipped ? ", " + skipped + " Zeilen übersprungen (unvollständig oder schon vorhanden)." : ".");
    renderList();
  }

  function removeCard(card) {
    if (!confirm("Die Karte „" + card.front + "“ und ihren Lernstand löschen?")) return;
    Decks.saveMyCards(Decks.myCards().filter(function (c) { return c.id !== card.id; }));
    var prog = Decks.progress();
    delete prog[card.id];
    Decks.saveProgress(prog);
    if (editing === card.id) fill(null);
    renderList();
  }

  function renderList() {
    var cards = Decks.myCards(), prog = Decks.progress(), q = query.toLowerCase();
    var shown = cards.filter(function (c) {
      return !q || [c.front, c.back, c.hint, c.example].join(" ").toLowerCase().indexOf(q) !== -1;
    }).reverse();
    list.textContent = "";
    if (!cards.length) {
      list.appendChild(el("p", { class: "muted" }, "Noch keine eigenen Karten. Die erste dauert eine halbe Minute."));
      return;
    }
    list.appendChild(el("p", { class: "muted small" }, shown.length === cards.length
      ? cards.length + (cards.length === 1 ? " Karte" : " Karten")
      : shown.length + " von " + cards.length + " Karten"));
    list.appendChild(el("ul", { class: "card-list" }, shown.map(function (c) {
      var st = prog[c.id];
      return el("li", null,
        el("div", { class: "card-text" },
          el("b", { lang: "de" }, c.front), el("span", { lang: "de" }, c.back),
          c.hint ? el("small", { class: "muted" }, c.hint) : null),
        el("div", { class: "chips" },
          el("span", { class: "chip" }, c.level),
          el("span", { class: "chip" }, !st || !st.st ? "neu" : st.st === FSRS.REVIEW ? "in " + FSRS.label(st.due, Date.now()) : "im Lernen")),
        el("div", { class: "btn-row" },
          el("button", { class: "btn quiet", type: "button", onclick: function () { fill(c); window.scrollTo(0, 0); } }, "Bearbeiten"),
          el("button", { class: "btn quiet", type: "button", onclick: function () { removeCard(c); } }, "Löschen")));
    })));
  }

  app.textContent = "";
  app.appendChild(el("div", { class: "study-head" },
    el("h1", null, "Meine Karten"),
    el("a", { href: "cards.html", class: "small" }, "Alle Stapel")));
  app.appendChild(el("p", { class: "lead" },
    "Wörter aus dem Kurs, aus Texten oder Gesprächen: Trag sie hier ein, und sie werden wie alle anderen Karten mit FSRS wiederholt."));
  app.appendChild(el("form", { class: "panel c-rose", onsubmit: onSubmit },
    el("div", { class: "fields" },
      field(fields.front), field(fields.back), field(fields.hint), field(fields.example), field(fields.note),
      el("div", { class: "field" }, el("label", { for: "mc-level" }, "Niveau"), level)),
    el("p", { class: "small muted" },
      "Tipp: Eine Karte fragt nur eine Sache ab. Schreib die Erklärung auf Deutsch, dann denkst du beim Wiederholen nicht in deiner Muttersprache."),
    el("div", { class: "btn-row" }, submit, cancel,
      el("a", { class: "btn", href: "cards.html?deck=eigene" }, "Meine Karten lernen")),
    status));
  app.appendChild(el("details", { class: "panel" },
    el("summary", null, "Mehrere Karten auf einmal einfügen"),
    el("p", { class: "small muted" },
      "Eine Karte pro Zeile: Vorderseite | Antwort | Erklärung | Beispielsatz. Die letzten beiden Teile sind freiwillig. " +
      "Statt | geht auch ein Tabulator (zum Beispiel aus einer Tabelle kopiert) oder ein Semikolon. Das Niveau kommt aus dem Feld oben."),
    el("div", { class: "field wide" }, el("label", { for: "mc-bulk" }, "Liste"), bulk),
    el("div", { class: "btn-row", style: "margin-top:0.8rem" },
      el("button", { class: "btn", type: "button", onclick: importBulk }, "Liste hinzufügen"))));
  app.appendChild(el("p", { class: "notice", style: "margin-top:1rem" },
    "Deine Karten liegen nur in diesem Browser. Lade unter „Karten“ regelmäßig eine Sicherung herunter, damit sie nicht verloren gehen."));

  var search = el("input", { type: "text", id: "mc-search", placeholder: "Suchen …", autocomplete: "off",
    oninput: function () { query = clean(search.value); renderList(); } });
  app.appendChild(el("h2", null, "Deine Karten"));
  app.appendChild(el("div", { class: "fields" }, el("div", { class: "field" }, el("label", { for: "mc-search" }, "Suche"), search)));
  app.appendChild(list);
  renderList();
})();
