/* Klondike solver, used to find out how many of our deals can be won at all.
   Deals are built exactly as the game builds them (same RNG, same dealing
   order), so what it solves is what a player is handed.

   A solved deal is proof: the solver found a winning line. A deal it fails on
   is "unknown", not "dead" - this search omits foundation-to-tableau moves and
   runs on a node budget, so it under-claims by design rather than lying. */
window.__kl = (function () {
  var RK = function (c) { return c >> 2; }, ST = function (c) { return c & 3; };
  var RED = function (c) { return (c & 3) === 1 || (c & 3) === 2; };

  function deal(seed) {
    var d = [], s, r;
    for (s = 0; s < 4; s++) for (r = 1; r <= 13; r++) d.push(r * 4 + s);
    CG.shuffle(d, CG.rngFor(seed));
    var tab = [];
    for (var col = 0; col < 7; col++) {
      var pile = { down: [], up: [] };
      for (var i = 0; i <= col; i++) {
        var c = d.pop();
        if (i === col) pile.up.push(c); else pile.down.push(c);
      }
      tab.push(pile);
    }
    return { tab: tab, stock: d, waste: [], found: [0, 0, 0, 0] };
  }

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

  function survey(from, count, drawN, cap) {
    var out = { solved: 0, unknown: 0, unknownSeeds: [], ms: 0, nodes: [] };
    var t0 = performance.now();
    for (var i = from; i < from + count; i++) {
      var r = solve(deal('sol-' + i), drawN, cap || 200000);
      out[r.result]++;
      if (r.result === 'unknown') out.unknownSeeds.push(i);
      else out.nodes.push(r.nodes);
    }
    out.ms = Math.round(performance.now() - t0);
    out.nodes.sort(function (a, b) { return a - b; });
    out.medianNodes = out.nodes.length ? out.nodes[Math.floor(out.nodes.length / 2)] : null;
    delete out.nodes;
    return out;
  }
  return { deal: deal, solve: solve, survey: survey };
})();
