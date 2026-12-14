/* Anki page: one export button per deck, plus one for everything. */
(function () {
  "use strict";
  var el = App.el, box = document.getElementById("exports");

  Decks.loadAll().then(function (decks) {
    box.textContent = "";
    var total = decks.reduce(function (n, d) { return n + d.cards.length; }, 0);
    box.appendChild(el("button", { class: "btn primary", type: "button", onclick: function () {
      App.download("deutsch-c1-alle-stapel.txt", Decks.ankiExport(decks));
    } }, "Alle Stapel (" + total + " Karten)"));
    decks.forEach(function (deck) {
      box.appendChild(el("button", { class: "btn", type: "button", lang: "de", onclick: function () {
        App.download("deutsch-c1-" + deck.id + ".txt", Decks.ankiExport([deck]));
      } }, deck.title + " (" + deck.cards.length + ")"));
    });
  }).catch(function (err) { App.showError(box, err); });
})();
