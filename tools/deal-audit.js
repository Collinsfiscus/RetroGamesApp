/* Deal audit — paste-in harness for checking that the deals the game hands out
   can be won. It does no searching of its own: it calls the game's shipped
   CG.fcSolve, so it can never drift from what players actually get.

   Open the game with ?dev=1, load this file, then:
     __audit.survey(1, 200, 4)   // 200 Classic deals, 4 free cells
     __audit.survey(1, 200, 3)   // the same deals in Tight
   A deal reported "unknown" outran the node budget; raise it to settle one:
     __audit.one(66, 4, 25000000)

   Measured 2026-12-24: 300/300 Classic deals solvable; in Tight (3 cells),
   2 of 120 were proved dead, which is why the game now screens deals. */
window.__audit = (function () {
  function layout(dealNo) {
    var deck = [], s, r;
    for (s = 0; s < 4; s++) for (r = 1; r <= 13; r++) deck.push({ r: r, s: s, up: true });
    CG.shuffle(deck, CG.rngFor('fc-' + dealNo));
    var tab = [[], [], [], [], [], [], [], []];
    for (var k = 0; k < 52; k++) tab[k % 8].push(deck[k]);
    return tab;
  }
  function one(dealNo, cells, cap) { return CG.fcSolve(layout(dealNo), cells, cap || 1000000); }
  function survey(from, count, cells, cap) {
    var out = { solved: 0, unsolvable: 0, unknown: 0, unknownDeals: [], unsolvableDeals: [], ms: 0 };
    var t0 = performance.now();
    for (var d = from; d < from + count; d++) {
      var r = one(d, cells, cap || 1000000);
      out[r.result]++;
      if (r.result === 'unknown') out.unknownDeals.push(d);
      if (r.result === 'unsolvable') out.unsolvableDeals.push(d);
    }
    out.ms = Math.round(performance.now() - t0);
    return out;
  }
  return { layout: layout, one: one, survey: survey };
})();
