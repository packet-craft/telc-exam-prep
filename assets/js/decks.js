/* Deck data, saved progress and settings, shared by the home, flashcard and Anki pages.
   Exposed as the global `Decks`. Needs common.js and fsrs.js. */
(function () {
  "use strict";

  var DEFAULTS = { retention: 0.9, newPerDay: 10 };

  /** Load every deck listed in data/decks/index.json. Each card gets a `deck` back-reference. */
  function loadAll() {
    return App.loadJSON("data/decks/index.json").then(function (index) {
      return Promise.all(index.decks.map(function (file) { return App.loadJSON("data/decks/" + file); }));
    }).then(function (decks) {
      decks.push(myDeck());
      decks.forEach(function (deck) {
        deck.cards.forEach(function (card) { card.deck = deck; });
      });
      return decks;
    });
  }

  // ---- The learner's own cards ---------------------------------------------

  /** Cards the learner added, stored in the browser. Same fields as the cards in data/decks/. */
  function myCards() {
    var list = App.load("mycards", []);
    return Array.isArray(list) ? list.filter(function (c) { return c && c.id && c.front && c.back; }) : [];
  }
  function saveMyCards(list) { return App.save("mycards", list); }

  /** Build a card from form or import data; keeps `id` when editing. */
  function makeCard(data, id) {
    var card = {
      id: id || "my-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6),
      type: "eigene",
      level: ["B1", "B2", "C1"].indexOf(data.level) !== -1 ? data.level : "C1",
      front: data.front, back: data.back
    };
    ["hint", "example", "note"].forEach(function (k) { if (data[k]) card[k] = data[k]; });
    return card;
  }

  function myDeck() {
    return { id: "eigene", custom: true, title: "Meine Karten", color: "rose",
      description: "Deine eigenen Wörter und Ausdrücke aus Kurs, Beruf und Alltag.",
      types: { eigene: "Eigene Karte" }, cards: myCards() };
  }

  function settings() {
    var s = App.load("settings", {});
    var retention = Number(s.retention), newPerDay = Number(s.newPerDay);
    return {
      retention: retention >= 0.7 && retention <= 0.97 ? retention : DEFAULTS.retention,
      newPerDay: newPerDay >= 0 && newPerDay <= 200 ? Math.round(newPerDay) : DEFAULTS.newPerDay
    };
  }
  function saveSettings(s) { return App.save("settings", s); }

  /** Progress: an object mapping card id -> FSRS state (see fsrs.js). */
  function progress() { return App.load("progress", {}); }
  function saveProgress(p) { return App.save("progress", p); }

  function dayKey(ts) {
    var d = new Date(ts);
    return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
  }

  /** Today's activity: { day, new: { deckId: count }, reviews: count }. Resets at midnight. */
  function today(now) {
    var t = App.load("today", null);
    if (!t || t.day !== dayKey(now)) t = { day: dayKey(now), new: {}, reviews: 0 };
    return t;
  }
  function saveToday(t) { return App.save("today", t); }

  /** How many new cards of this deck may still be introduced today. */
  function newLeft(deck, now) {
    return Math.max(0, settings().newPerDay - (today(now).new[deck.id] || 0));
  }

  /**
   * Counts for a list of cards.
   *   fresh     never studied
   *   learning  in same-day steps (due now or within minutes)
   *   due       day-based reviews due today
   *   young / mature  reviewed cards with an interval under / from 21 days
   */
  function counts(cards, prog, now) {
    var c = { total: cards.length, fresh: 0, learning: 0, due: 0, young: 0, mature: 0 };
    cards.forEach(function (card) {
      var st = prog[card.id];
      if (!st || !st.st) { c.fresh++; return; }
      if (st.st === FSRS.REVIEW) {
        if (st.due <= now) c.due++;
        if (st.ivl >= 21) c.mature++; else c.young++;
      } else {
        c.learning++;
      }
    });
    return c;
  }

  /** What is waiting in one deck right now: { due, learning, fresh } with the daily new limit applied. */
  function waiting(deck, prog, now) {
    var c = counts(deck.cards, prog, now);
    return { due: c.due, learning: c.learning, fresh: Math.min(c.fresh, newLeft(deck, now)), counts: c };
  }

  // ---- Anki export -------------------------------------------------------

  function esc(text) {
    return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/[\t\r\n]+/g, " ");
  }

  /**
   * Tab-separated text for Anki's File > Import. The "#" header lines tell Anki how to
   * read the file. Columns: Front, Back, Tags, Deck.
   */
  function ankiExport(decks) {
    var lines = ["#separator:tab", "#html:true", "#notetype:Basic", "#tags column:3", "#deck column:4"];
    decks.forEach(function (deck) {
      deck.cards.forEach(function (card) {
        var back = "<b>" + esc(card.back) + "</b>";
        if (card.example) back += "<br><br><i>" + esc(card.example) + "</i>";
        if (card.note) back += "<br><small>" + esc(card.note) + "</small>";
        if (card.en) back += "<br><small>EN: " + esc(card.en) + "</small>";
        if (card.ta) back += "<br><small>TA: " + esc(card.ta) + "</small>";
        if (card.register) back += "<br><small>" + esc(REGISTERS[card.register].label + ". " + (card.usage || "")) +
          (card.alt && card.alt.length ? " Im Gespräch eher: " + esc(card.alt.join(" · ")) : "") + "</small>";
        var tags = ["deutsch-c1", deck.id, card.type, card.level].concat(card.lesson ? ["lektion-" + card.lesson] : []).join(" ");
        var front = esc(card.front) + (card.hint ? "<br><small>" + esc(card.hint) + "</small>" : "");
        lines.push([front, back, tags, "Deutsch C1::" + esc(deck.title)].join("\t"));
      });
    });
    return lines.join("\n") + "\n";
  }

  /** A tile (pastel box) for one deck: progress bar, what is waiting, and a study button. */
  function tile(deck, prog, now) {
    var el = App.el, w = waiting(deck, prog, now), c = w.counts;
    var review = w.due + w.learning, started = c.total - c.fresh;
    var nothing = review + w.fresh === 0;
    return el("article", { class: "tile c-" + deck.color },
      el("h3", null, deck.title),
      el("p", null, deck.description),
      App.meter(started, c.total, started + " von " + c.total + " Karten begonnen"),
      el("div", { class: "chips" },
        el("span", { class: "chip " + (review ? "hot" : "tinted") }, review + " zu wiederholen"),
        el("span", { class: "chip tinted" }, w.fresh + " neu heute"),
        c.mature ? el("span", { class: "chip tinted" }, c.mature + " gefestigt") : null),
      el("div", { class: "btn-row" },
        c.total ? el("a", { class: "btn tinted", href: "cards.html?deck=" + encodeURIComponent(deck.id) },
          nothing ? "Stapel öffnen" : review ? "Wiederholen" : "Lernen") : null,
        deck.custom ? el("a", { class: "btn" + (c.total ? "" : " tinted"), href: "eigene.html" }, c.total ? "Verwalten" : "Erste Karte anlegen") : null));
  }

  /** How a card's expression lives in spoken German: the three values of a card's `register` field. */
  var REGISTERS = {
    gesprochen: { label: "Im Gespräch ganz normal", color: "mint" },
    neutral: { label: "Gesprochen und geschrieben üblich", color: "sky" },
    geschrieben: { label: "Eher geschrieben und formell", color: "rose" }
  };

  /** The part of a card's back that says whether people say this, what they say instead, the English and Tamil meaning, and the bridge of its type. */
  function spokenInfo(card) {
    var el = App.el, r = REGISTERS[card.register];
    var typeBridge = card.deck && card.deck.bruecken && card.deck.bruecken[card.type];
    if (!r && !card.en && !card.ta) return null;
    return el("div", { class: "card-extra" },
      r ? el("p", { class: "register c-" + r.color },
        el("span", { class: "chip hot" }, App.icon("chat"), r.label),
        card.usage ? el("span", { lang: "de" }, card.usage) : null) : null,
      card.alt && card.alt.length ? el("p", { class: "alt", lang: "de" }, el("b", null, "Im Gespräch eher: "), card.alt.join(" · ")) : null,
      card.en ? el("p", { class: "en", lang: "en" }, el("b", { lang: "de" }, "Englisch: "), card.en) : null,
      card.ta ? el("p", { class: "ta", lang: "ta" }, el("b", { lang: "de" }, "Tamil: "), card.ta) : null,
      typeBridge ? App.bridge(typeBridge, { closed: true, small: true,
        title: "Sprachbrücke: " + (card.deck.types[card.type] || "diese Art von Ausdruck") }) : null);
  }

  window.Decks = {
    REGISTERS: REGISTERS, spokenInfo: spokenInfo,
    loadAll: loadAll, settings: settings, saveSettings: saveSettings,
    progress: progress, saveProgress: saveProgress,
    today: today, saveToday: saveToday, newLeft: newLeft,
    myCards: myCards, saveMyCards: saveMyCards, makeCard: makeCard,
    counts: counts, waiting: waiting, ankiExport: ankiExport, tile: tile
  };
})();
