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
    flame: '<path d="M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0V4zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8"/>',
    star: '<path d="M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.9 6.6 19.8l1.1-6.1L3.2 9.4l6.1-.8z"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    cards: '<rect x="3" y="7" width="14" height="13" rx="2.5"/><path d="M7 4h11a3 3 0 0 1 3 3v10"/>',
    pencil: '<path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/>',
    play: '<path d="M8 5l11 7-11 7z"/>',
    book: '<path d="M12 6c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-13c-3-.5-6 0-8 1.5zM12 6v13"/>',
    sound: '<path d="M4 10v4h4l5 4V6L8 10H4zM16.5 9a4 4 0 0 1 0 6"/>'
  };

  /** A small line icon. The markup comes from the fixed table above, never from data. */
  function icon(name) {
    var span = el("span", { class: "icon", "aria-hidden": "true" });
    span.innerHTML = '<svg viewBox="0 0 24 24">' + (ICONS[name] || "") + "</svg>";
    return span;
  }

  // ---- Activity: daily goal, streak, week ----------------------------------------
  // Stored as { "2026-01-31": { cards: 12, ex: 10, write: 10, read: 15 }, ... } under the key "activity".

  function pad(n) { return n < 10 ? "0" + n : String(n); }
  function dayKey(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function shift(d, days) { var c = new Date(d.getFullYear(), d.getMonth(), d.getDate()); c.setDate(c.getDate() + days); return c; }
  function count(day) { return day ? (day.cards || 0) + (day.ex || 0) + (day.write || 0) + (day.read || 0) : 0; }

  /** Answers the learner wants to give per day (cards and exercise sentences together). */
  function goal() {
    var g = Number(load("settings", {}).dailyGoal);
    return g >= 5 && g <= 500 ? Math.round(g) : 20;
  }

  /**
   * Record `n` answers (default 1) of kind "cards", "ex", "write" or "read" for today.
   * Returns { today, goal, reached, first }: `reached` is true for the answer that completes
   * the daily goal, `first` for the first answer of the day.
   */
  function logActivity(kind, n) {
    n = n || 1;
    var log = load("activity", {}), now = new Date(), key = dayKey(now);
    var day = log[key] || {}, before = count(day), g = goal();
    day[kind] = (day[kind] || 0) + n;
    log[key] = day;
    var oldest = dayKey(shift(now, -730));
    Object.keys(log).forEach(function (k) { if (k < oldest) delete log[k]; });
    save("activity", log);
    refreshStreak();
    return { today: before + n, goal: g, reached: before < g && before + n >= g, first: before === 0 };
  }

  /**
   * Summary of the activity log.
   *   today, goal   answers today and the daily goal
   *   streak        days in a row with at least one answer (still alive if yesterday was the last one)
   *   best          longest streak so far
   *   total         all answers
   *   goalDays      days on which the goal was reached
   *   week          the last seven days, oldest first: { label, count, today }
   */
  function stats() {
    var log = load("activity", {}), now = new Date(), g = goal();
    var s = { today: count(log[dayKey(now)]), goal: g, streak: 0, best: 0, total: 0, goalDays: 0, week: [] };
    var d = s.today ? now : shift(now, -1);
    while (count(log[dayKey(d)]) > 0) { s.streak++; d = shift(d, -1); }
    var run = 0, prev = null;
    Object.keys(log).sort().forEach(function (k) {
      var c = count(log[k]);
      if (!c) return;
      s.total += c;
      if (c >= g) s.goalDays++;
      var parts = k.split("-"), date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      run = prev && dayKey(shift(prev, 1)) === k ? run + 1 : 1;
      prev = date;
      if (run > s.best) s.best = run;
    });
    var names = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
    for (var i = 6; i >= 0; i--) {
      var w = shift(now, -i);
      s.week.push({ label: names[w.getDay()], count: count(log[dayKey(w)]), today: i === 0 });
    }
    return s;
  }

  /** The streak counter in the app bar. */
  function refreshStreak() {
    var pill = document.getElementById("streak-pill");
    if (!pill) return;
    var s = stats();
    pill.textContent = "";
    pill.appendChild(icon("flame"));
    pill.appendChild(document.createTextNode(String(s.streak)));
    pill.className = "streak-pill" + (s.today ? " on" : "");
    pill.setAttribute("aria-label", s.streak === 1 ? "1 Tag in Folge gelernt" : s.streak + " Tage in Folge gelernt");
    pill.setAttribute("title", s.today ? "Heute schon gelernt" : "Heute noch nicht gelernt");
    pill.hidden = false;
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

  /** Feedback after an answer was logged: daily goal reached, or the streak continues. */
  function cheer(result) {
    if (result.reached) return toast("Tagesziel erreicht: " + result.goal + " Antworten. Stark!", "target");
    if (result.first) {
      var s = stats();
      if (s.streak > 1) toast("Tag " + s.streak + " in Folge. Weiter so!", "flame");
    }
  }

  document.addEventListener("DOMContentLoaded", refreshStreak);

  window.App = {
    load: load, save: save, remove: remove,
    el: el, paragraphs: paragraphs,
    loadJSON: loadJSON, showError: showError, download: download,
    icon: icon, goal: goal, logActivity: logActivity, stats: stats, refreshStreak: refreshStreak,
    meter: meter, exerciseTile: exerciseTile, writingTile: writingTile, readingTile: readingTile, ring: ring, toast: toast, cheer: cheer
  };
})();
