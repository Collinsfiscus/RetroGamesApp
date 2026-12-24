/* Klondike solvability check.

   Random Klondike is genuinely brutal: a shuffled deal often cannot be won by
   anybody, which is why other solitaire apps quietly deal from solvable decks.
   This game used to deal a true shuffle and say nothing, so a run of dead
   boards felt like the game was unfair. It was.

   Measured here with this search: of 60 draw-1 deals, under half could be won
   within its budget; of 50 draw-3 deals, about the same. The split is sharp -
   a winnable deal usually falls in a few hundred nodes, while the rest blow
   past a hundred thousand. That gap is what the difficulty setting rides on:
   a deal the solver wins instantly is a deal that flows for a person too.

   A solved deal is proof, since the solver found a line. A deal it fails on is
   reported "unknown", never "dead": this search leaves out foundation-back-to-
   tableau moves and runs on a budget, so it under-claims rather than lying. */
(function () {
  'use strict';
  var RK = function (c) { return c >> 2; }, ST = function (c) { return c & 3; };
  var RED = function (c) { return (c & 3) === 1 || (c & 3) === 2; };

  function solve(start, drawN, nodeCap, maxDepth) {
    nodeCap = nodeCap || 200000; maxDepth = maxDepth || 400;
    var nodes = 0, seen = new Set(), truncated = false;

    function key(S) {
      var a = [], i;
      for (i = 0; i < 7; i++) a.push(S.tab[i].down.length + ':' + S.tab[i].up.join(','));
      a.sort();
      return a.join('|') + '#' + S.found.join(',') + '#' + S.stock.join(',') + '#' + S.waste.join(',');
    }
    function copy(S) {
      return {
        tab: S.tab.map(function (p) { return { down: p.down.slice(), up: p.up.slice() }; }),
        stock: S.stock.slice(), waste: S.waste.slice(), found: S.found.slice()
      };
    }
    function canHome(S, c) { return S.found[ST(c)] === RK(c) - 1; }
    function safe(S, c) {
      if (RK(c) <= 2) return true;
      var a = RED(c) ? Math.min(S.found[0], S.found[3]) : Math.min(S.found[1], S.found[2]);
      return RK(c) <= a + 1;
    }
    function fits(S, c, col) {
      var p = S.tab[col];
      if (!p.up.length && !p.down.length) return RK(c) === 13;
      if (!p.up.length) return false;
      var t = p.up[p.up.length - 1];
      return RED(t) !== RED(c) && RK(t) === RK(c) + 1;
    }
    function flip(p) { if (!p.up.length && p.down.length) p.up.push(p.down.pop()); }
    function autoplay(S) {
      var did = true;
      while (did) {
        did = false;
        for (var i = 0; i < 7; i++) {
          var p = S.tab[i];
          if (!p.up.length) continue;
          var c = p.up[p.up.length - 1];
          if (canHome(S, c) && safe(S, c)) { S.found[ST(c)] = RK(c); p.up.pop(); flip(p); did = true; }
        }
        if (S.waste.length) {
          var w = S.waste[S.waste.length - 1];
          if (canHome(S, w) && safe(S, w)) { S.found[ST(w)] = RK(w); S.waste.pop(); did = true; }
        }
      }
    }
    function won(S) { return S.found[0] + S.found[1] + S.found[2] + S.found[3] === 52; }

    function moves(S) {
      var out = [], i, d, p;
      // to the foundations
      for (i = 0; i < 7; i++) {
        p = S.tab[i];
        if (p.up.length && canHome(S, p.up[p.up.length - 1])) out.push({ t: 'tf', i: i, pri: 0 });
      }
      if (S.waste.length && canHome(S, S.waste[S.waste.length - 1])) out.push({ t: 'wf', pri: 0 });
      // tableau to tableau: any run starting at a face-up card
      for (i = 0; i < 7; i++) {
        p = S.tab[i];
        for (var k = 0; k < p.up.length; k++) {
          var head = p.up[k];
          var movesWhole = (k === 0);
          for (d = 0; d < 7; d++) {
            if (d === i) continue;
            if (!fits(S, head, d)) continue;
            // moving a whole pile off a column that has nothing underneath is
            // just shuffling a king between holes
            if (movesWhole && !p.down.length && !S.tab[d].up.length && !S.tab[d].down.length) continue;
            var pri = 8;
            if (movesWhole && p.down.length) pri = 1;      // turns a card over
            else if (movesWhole) pri = 6;                  // empties a column
            out.push({ t: 'tt', i: i, k: k, d: d, pri: pri });
          }
        }
      }
      // waste onto the tableau
      if (S.waste.length) {
        var w = S.waste[S.waste.length - 1];
        for (d = 0; d < 7; d++) if (fits(S, w, d)) out.push({ t: 'wt', d: d, pri: 3 });
      }
      // turn the stock over
      if (S.stock.length) out.push({ t: 'draw', pri: 10 });
      else if (S.waste.length) out.push({ t: 'redeal', pri: 12 });
      out.sort(function (a, b) { return a.pri - b.pri; });
      return out;
    }

    function apply(S, m) {
      var p, c, i;
      if (m.t === 'tf') { p = S.tab[m.i]; c = p.up.pop(); S.found[ST(c)] = RK(c); flip(p); }
      else if (m.t === 'wf') { c = S.waste.pop(); S.found[ST(c)] = RK(c); }
      else if (m.t === 'tt') {
        p = S.tab[m.i];
        var run = p.up.splice(m.k);
        S.tab[m.d].up = S.tab[m.d].up.concat(run);
        flip(p);
      } else if (m.t === 'wt') { c = S.waste.pop(); S.tab[m.d].up.push(c); }
      else if (m.t === 'draw') {
        for (i = 0; i < drawN && S.stock.length; i++) S.waste.push(S.stock.pop());
      } else if (m.t === 'redeal') {
        while (S.waste.length) S.stock.push(S.waste.pop());
      }
    }

    function dfs(S, depth) {
      if (++nodes > nodeCap) return 'cap';
      if (depth > maxDepth) { truncated = true; return false; }
      autoplay(S);
      if (won(S)) return true;
      var k = key(S);
      if (seen.has(k)) return false;
      seen.add(k);
      var ms = moves(S);
      for (var i = 0; i < ms.length; i++) {
        var nx = copy(S);
        apply(nx, ms[i]);
        var r = dfs(nx, depth + 1);
        if (r === true || r === 'cap') return r;
      }
      return false;
    }

    var S = copy(start);
    var res = dfs(S, 0);
    return { result: res === true ? 'solved' : 'unknown', nodes: nodes, truncated: truncated };
  }


  // Take the game's own board and ask whether it can be won from here.
  CG.klSolve = function (g, drawN, cap, depth) {
    var tab = g.tab.map(function (pile) {
      var out = { down: [], up: [] };
      pile.forEach(function (c) { (c.up ? out.up : out.down).push(c.r * 4 + c.s); });
      return out;
    });
    var stock = g.stock.map(function (c) { return c.r * 4 + c.s; });
    var waste = (g.waste || []).map(function (c) { return c.r * 4 + c.s; });
    return solve({ tab: tab, stock: stock, waste: waste, found: [0, 0, 0, 0] },
                 drawN, cap || 60000, depth || 2000);
  };
})();
