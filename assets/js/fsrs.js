/* FSRS-5 scheduler (Free Spaced Repetition Scheduler), the algorithm Anki uses.
   Exposed as the global `FSRS`. No dependencies.

   A card's memory state is two numbers:
     s  stability   days until the chance of recall falls to 90 %
     d  difficulty  1 (easy) to 10 (hard)
   After each answer both are updated, and the next review is set for the day
   the predicted recall drops to the desired retention.

   Stored card state: { st, s, d, due, last, ivl, reps, lapses }
     st    0 new, 1 learning, 2 review, 3 relearning
     due   timestamp (ms) from which the card may be shown
     last  timestamp of the last answer
     ivl   current interval in days (0 while learning) */
(function () {
  "use strict";

  // Default FSRS-5 parameters. Anki's "Optimize" fits these to a person's own
  // review history; the defaults are the average over many learners.
  var W = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575,
           0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621];
  var DECAY = -0.5;
  var FACTOR = 19 / 81;      // makes R(t = s) exactly 0.9
  var S_MIN = 0.01;
  var MAX_INTERVAL = 36500;  // days
  var MINUTE = 60 * 1000;

  var NEW = 0, LEARNING = 1, REVIEW = 2, RELEARNING = 3;
  var AGAIN = 1, HARD = 2, GOOD = 3, EASY = 4;

  // Same-day steps, in minutes, before a card moves on to day-based reviews.
  var STEPS = { newAgain: 1, newHard: 5, newGood: 10, again: 5, hard: 10 };

  function clamp(x, lo, hi) { return Math.min(Math.max(x, lo), hi); }

  function startOfDay(ts) { var d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); }

  /** Calendar days from timestamp a to timestamp b (local time). */
  function daysBetween(a, b) { return Math.round((startOfDay(b) - startOfDay(a)) / 864e5); }

  /** Start of the day `days` days after `ts` (safe across daylight-saving changes). */
  function addDays(ts, days) {
    var d = new Date(ts);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
  }

  /** Probability of recall after `t` days for a card with stability `s`. */
  function retrievability(t, s) { return Math.pow(1 + FACTOR * t / s, DECAY); }

  /** Days until recall falls to `retention`. */
  function interval(s, retention) {
    var days = s / FACTOR * (Math.pow(retention, 1 / DECAY) - 1);
    return clamp(Math.round(days), 1, MAX_INTERVAL);
  }

  function initStability(g) { return Math.max(W[g - 1], S_MIN); }
  function initDifficulty(g) { return clamp(W[4] - Math.exp(W[5] * (g - 1)) + 1, 1, 10); }

  function nextDifficulty(d, g) {
    var moved = d - W[6] * (g - 3) * (10 - d) / 9;                 // damped near 10
    return clamp(W[7] * initDifficulty(EASY) + (1 - W[7]) * moved, 1, 10); // mean reversion
  }

  function recallStability(d, s, r, g) {
    var hard = g === HARD ? W[15] : 1;
    var easy = g === EASY ? W[16] : 1;
    return s * (1 + Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp((1 - r) * W[10]) - 1) * hard * easy);
  }

  function forgetStability(d, s, r) {
    var f = W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp((1 - r) * W[14]);
    return Math.min(f, s);
  }

  /** Stability change for a second answer on the same day. */
  function shortTermStability(s, g) { return s * Math.exp(W[17] * (g - 3 + W[18])); }

  function longTermStability(card, g, t) {
    var r = retrievability(t, card.s);
    return g === AGAIN ? forgetStability(card.d, card.s, r) : recallStability(card.d, card.s, r, g);
  }

  function step(out, state, minutes, now) {
    out.st = state; out.ivl = 0; out.due = now + minutes * MINUTE;
  }
  function graduate(out, days, now) {
    out.st = REVIEW; out.ivl = days; out.due = addDays(now, days);
  }

  /**
   * The state a card moves to when answered with grade g (1 Again .. 4 Easy).
   * `card` is the stored state, or null/undefined for a new card. Does not modify `card`.
   */
  function next(card, g, now, retention) {
    var c = card && card.st ? card : null;
    var out = { reps: (c ? c.reps : 0) + 1, lapses: c ? c.lapses : 0, last: now };

    if (!c) {
      out.s = initStability(g);
      out.d = initDifficulty(g);
      if (g === AGAIN) step(out, LEARNING, STEPS.newAgain, now);
      else if (g === HARD) step(out, LEARNING, STEPS.newHard, now);
      else if (g === GOOD) step(out, LEARNING, STEPS.newGood, now);
      else graduate(out, interval(out.s, retention), now);
      return out;
    }

    var t = Math.max(0, daysBetween(c.last, now));
    out.d = nextDifficulty(c.d, g);

    if (c.st === REVIEW) {
      out.s = Math.max(longTermStability(c, g, t), S_MIN);
      if (g === AGAIN) {
        out.lapses += 1;
        step(out, RELEARNING, STEPS.again, now);
      } else {
        // Keep the three intervals in order: Hard <= Good < Easy.
        var hardI = interval(longTermStability(c, HARD, t), retention);
        var goodI = interval(longTermStability(c, GOOD, t), retention);
        var easyI = interval(longTermStability(c, EASY, t), retention);
        hardI = Math.min(hardI, goodI);
        goodI = Math.max(goodI, hardI + 1);
        easyI = Math.max(easyI, goodI + 1);
        graduate(out, g === HARD ? hardI : g === GOOD ? goodI : easyI, now);
      }
      return out;
    }

    // Learning or relearning.
    var stab = function (grade) {
      return Math.max(t < 1 ? shortTermStability(c.s, grade) : longTermStability(c, grade, t), S_MIN);
    };
    out.s = stab(g);
    if (g === AGAIN) step(out, c.st, STEPS.again, now);
    else if (g === HARD) step(out, c.st, STEPS.hard, now);
    else {
      var good = interval(stab(GOOD), retention);
      graduate(out, g === GOOD ? good : Math.max(interval(stab(EASY), retention), good + 1), now);
    }
    return out;
  }

  /** Short German label for the wait until `due`: "1 Min.", "3 Tage", "2,5 Monate", "1,2 Jahre". */
  function label(due, now) {
    var ms = due - now;
    if (ms < 60 * MINUTE) return Math.max(1, Math.round(ms / MINUTE)) + " Min.";
    var days = Math.max(1, daysBetween(now, due));
    if (days < 31) return days + (days === 1 ? " Tag" : " Tage");
    if (days < 365) return String(Math.round(days / 30.4 * 10) / 10).replace(".", ",") + " Monate";
    return String(Math.round(days / 365 * 10) / 10).replace(".", ",") + " Jahre";
  }

  window.FSRS = {
    NEW: NEW, LEARNING: LEARNING, REVIEW: REVIEW, RELEARNING: RELEARNING,
    next: next, label: label, retrievability: retrievability, interval: interval,
    daysBetween: daysBetween, startOfDay: startOfDay
  };
})();
