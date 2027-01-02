/* Shared helpers used by every page. Exposed as the global `App`. */
(function () {
  "use strict";

  var PREFIX = "c1:"; // all localStorage keys start with this

  /** Read a JSON value from localStorage; returns `fallback` if missing or unreadable. */
  function load(key, fallback) {
    try {
      var raw = localStorage.getItem(PREFIX + key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  /** Save a JSON value to localStorage. Returns false if storage is unavailable or full. */
  function save(key, value) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  function remove(key) {
    try { localStorage.removeItem(PREFIX + key); } catch (e) { /* ignore */ }
  }

  /**
   * Create an element.
   *   el("p", { class: "muted", lang: "de" }, "Text", childNode, ...)
   * Attributes starting with "on" are added as event listeners. Strings become text nodes,
   * so content from the data files is never interpreted as HTML.
   */
  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k.slice(0, 2) === "on") node.addEventListener(k.slice(2), v);
        else if (k === "class") node.className = v;
        else if (v === true) node.setAttribute(k, "");
        else node.setAttribute(k, v);
      });
    }
    for (var i = 2; i < arguments.length; i++) append(node, arguments[i]);
    return node;
  }

  function append(node, child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) child.forEach(function (c) { append(node, c); });
    else node.appendChild(typeof child === "object" ? child : document.createTextNode(String(child)));
  }

  /** Turn "para one\n\npara two" into <p> elements; single \n stays a line break. */
  function paragraphs(text, attrs) {
    return String(text).split(/\n\s*\n/).map(function (p) {
      return el("p", Object.assign({ class: "line" }, attrs || {}), p.trim());
    });
  }

  /** Fetch a JSON data file (path relative to the page). Rejects with a readable message. */
  function loadJSON(path) {
    return fetch(path, { cache: "no-cache" }).then(function (res) {
      if (!res.ok) throw new Error(path + " konnte nicht geladen werden (HTTP " + res.status + ").");
      return res.json();
    }).catch(function (err) {
      var hint = location.protocol === "file:"
        ? " Du hast die Seite als Datei geöffnet. Starte stattdessen einen lokalen Server: python3 -m http.server"
        : "";
      throw new Error((err && err.message ? err.message : path + " konnte nicht geladen werden.") + hint);
    });
  }

  /** Show a loading error inside `container`. */
  function showError(container, err) {
    container.textContent = "";
    container.appendChild(el("div", { class: "error", role: "alert" },
      el("strong", null, "Etwas ist schiefgegangen. "), err && err.message ? err.message : String(err)));
  }

  /** Offer `text` as a file download. */
  function download(filename, text, mime) {
    var blob = new Blob([text], { type: mime || "text/plain;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = el("a", { href: url, download: filename });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  // ---- Icons ------------------------------------------------------------------

  var ICONS = {
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    star: '<path d="M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.9 6.6 19.8l1.1-6.1L3.2 9.4l6.1-.8z"/>',
    cards: '<rect x="3" y="7" width="14" height="13" rx="2.5"/><path d="M7 4h11a3 3 0 0 1 3 3v10"/>',
    pencil: '<path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/>',
    play: '<path d="M8 5l11 7-11 7z"/>',
    book: '<path d="M12 6c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-13c-3-.5-6 0-8 1.5zM12 6v13"/>',
    sound: '<path d="M4 10v4h4l5 4V6L8 10H4zM16.5 9a4 4 0 0 1 0 6"/>',
    story: '<path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><path d="M8 10h8M8 13h5"/>',
    grammar: '<path d="M9 4H6a2 2 0 0 0-2 2v3.5a2 2 0 0 1-1.5 2 2 2 0 0 1 1.5 2V18a2 2 0 0 0 2 2h3M15 4h3a2 2 0 0 1 2 2v3.5a2 2 0 0 0 1.5 2 2 2 0 0 0-1.5 2V18a2 2 0 0 1-2 2h-3"/>',
    headphones: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4.5" height="6" rx="2"/><rect x="16.5" y="14" width="4.5" height="6" rx="2"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
    speak: '<path d="M4 5h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H10l-4 3.5V15H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><path d="M21 9v7a2 2 0 0 1-2 2h-1"/>',
    blocks: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><path d="M17 14v6M14 17h6"/>',
    gap: '<path d="M4 7h7M15 7h5M4 12h3M11 12h9M4 17h9"/><path d="M11.5 8.5h3M7.5 13.5h3M13.5 18.5h6.5" stroke-dasharray="1.5 2"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    order: '<path d="M10 6h10M10 12h10M10 18h10"/><path d="M4 5l1.5-1v4M3.8 11.2a1.4 1.4 0 0 1 2.5.8c0 1-2.5 2-2.5 3h2.7M4 17h2.2l-1.4 1.6a1.3 1.3 0 1 1-1 2"/>',
    ear: '<path d="M7 9a5 5 0 0 1 10 0c0 3-3 3.5-3 6.5a3 3 0 0 1-5.5 1.5"/><path d="M10 9.5a2 2 0 0 1 4 0c0 1.2-1 1.5-1.5 2.5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3L7 7M17 17l1.7 1.7M18.7 5.3L17 7M7 17l-1.7 1.7"/>',
    flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
    map: '<path d="M9 4L3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5L9 4zM9 4v13.5M15 6.5V20"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    game: '<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1"/><circle cx="15.5" cy="15.5" r="1"/><circle cx="15.5" cy="8.5" r="1"/><circle cx="8.5" cy="15.5" r="1"/><circle cx="12" cy="12" r="1"/>',
    chat: '<path d="M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path d="M7 11c1.2-2 2.3-2 3.5 0s2.300 2 3.500 0 2.300-2 3.500 0"/>',
    spark: '<path d="M12 3l1.800 5.200L19 10l-5.200 1.800L12 17l-1.800-5.200L5 10l5.200-1.800zM19 16l.700 2.300L22 19l-2.300.700L19 22l-.700-2.300L16 19l2.300-.700z"/>'
  };

  /** A small line icon. The markup comes from the fixed table above, never from data. */
  function icon(name) {
    var span = el("span", { class: "icon", "aria-hidden": "true" });
    span.innerHTML = '<svg viewBox="0 0 24 24">' + (ICONS[name] || "") + "</svg>";
    return span;
  }

  // ---- Small UI pieces -------------------------------------------------------------

  /** A progress bar with a caption: meter(12, 40, "12 von 40 begonnen"). */
  function meter(value, max, left, right) {
    var pct = max ? Math.min(100, Math.round(value / max * 100)) : 0;
    return el("div", { class: "meter" },
      el("div", { class: "track", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(max),
        "aria-valuenow": String(value), "aria-label": left },
        el("div", { style: "width:" + pct + "%" })),
      el("div", { class: "caption" }, el("span", null, left), el("span", null, right === undefined ? pct + " %" : right)));
  }

  /** A tile for one exercise set. Used on the home and exercise pages. */
  function exerciseTile(set) {
    var streaks = load("ex:" + set.id, {});
    var mastered = set.items.filter(function (it) { return streaks[it.id] >= 2; }).length;
    return el("article", { class: "tile c-" + set.color },
      el("h3", null, set.title),
      el("p", null, set.description),
      meter(mastered, set.items.length, mastered + " von " + set.items.length + " Sätzen gemeistert"),
      el("div", { class: "btn-row" },
        el("a", { class: "btn tinted", href: "exercises.html?set=" + encodeURIComponent(set.id) }, "Üben")));
  }

  /** The tile that leads to the writing training. */
  function writingTile(texts) {
    return el("article", { class: "tile c-mint" },
      el("h3", null, "Schreibtraining"),
      el("p", null, "Kurze Texte schreiben und dabei Ausdrücke aus deinen Karten aktiv verwenden."),
      el("div", { class: "chips" }, el("span", { class: "chip tinted" }, texts + (texts === 1 ? " Text geschrieben" : " Texte geschrieben"))),
      el("div", { class: "btn-row" }, el("a", { class: "btn tinted", href: "schreiben.html" }, "Schreiben")));
  }

  /** The tile that leads to the reading texts: `done` of `total` essays worked through. */
  function readingTile(done, total) {
    return el("article", { class: "tile c-sky" },
      el("h3", null, "Lesetexte"),
      el("p", null, "Texte über Indien mit Ausdrücken aus deinen Karten, dazu Aufgaben zu Leseverstehen, Grammatik und Wortschatz."),
      meter(done, total, done + " von " + total + " Texten bearbeitet"),
      el("div", { class: "btn-row" }, el("a", { class: "btn tinted", href: "lesen.html" }, "Lesen")));
  }

  /** A circular progress display with a number in the middle. */
  function ring(value, max, caption) {
    var pct = max ? Math.min(100, Math.round(value / max * 100)) : 0;
    return el("div", { class: "ring" + (pct >= 100 ? " full" : ""), style: "--p:" + pct, role: "img",
      "aria-label": value + " von " + max + " " + caption },
      el("div", null, el("b", null, String(value)), el("span", null, "von " + max), el("span", null, " " + caption)));
  }

  /** A short message that fades out by itself. */
  function toast(text, iconName) {
    var node = el("div", { class: "toast", role: "status" }, icon(iconName || "star"), text);
    document.body.appendChild(node);
    setTimeout(function () { node.remove(); }, 3600);
  }

  // ---- Sprachbrücke: the same idea in English and in Tamil ---------------------------------

  /** How far what the learner knows from another language carries over: the values of `transfer`. */
  var TRANSFER = {
    gleich: { label: "Kannst du schon", color: "mint" },
    aehnlich: { label: "Ähnlich", color: "sky" },
    anders: { label: "Vorsicht, anders", color: "butter" },
    fehlt: { label: "Gibt es dort nicht", color: "rose" }
  };

  /**
   * The bridge box of a step, a card type or an exercise topic: what English and Tamil do in the same
   * place, whether the skill carries over, and what to hold on to. opts.closed folds it, opts.title names it.
   */
  function bridge(data, opts) {
    if (!data || !data.en || !data.ta) return null;
    opts = opts || {};
    function side(name, lang, part) {
      var t = TRANSFER[part.transfer] || TRANSFER.aehnlich;
      return el("div", { class: "bridge-side c-" + t.color },
        el("div", { class: "bridge-lang" }, el("b", { lang: lang }, name), el("span", { class: "chip hot" }, t.label)),
        el("p", { lang: lang }, part.text),
        part.example ? el("p", { class: "bridge-ex", lang: lang }, part.example) : null);
    }
    var box = el("details", { class: "panel bridge" + (opts.small ? " small-bridge" : "") },
      el("summary", null, icon("link"), el("span", null, opts.title || "Sprachbrücke: Englisch und Tamil")),
      el("div", { class: "bridge-sides" }, side("English", "en", data.en), side("தமிழ்", "ta", data.ta)),
      data.merke ? el("p", { class: "bridge-merke", lang: "de" }, el("b", null, "Das nimmst du mit: "), data.merke) : null);
    box.open = !opts.closed;
    return box;
  }

  window.App = {
    load: load, save: save, remove: remove,
    el: el, paragraphs: paragraphs, bridge: bridge,
    loadJSON: loadJSON, showError: showError, download: download,
    icon: icon,
    meter: meter, exerciseTile: exerciseTile, writingTile: writingTile, readingTile: readingTile, ring: ring, toast: toast
  };
})();
