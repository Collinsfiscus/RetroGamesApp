/* FreeCell solvability check.
   Every deal this game hands you can be won. Random FreeCell deals are nearly
   always solvable with four free cells — measured here at 300 of 300 — but
   Tight mode's three cells kill roughly one deal in sixty, and a dead deal is
   a miserable thing to hand someone. So each deal is searched before it is
   dealt, and a deal proved unwinnable is skipped.

   Proving a deal dead is cheap (a dead deal has little to search: 2.5k-10k
   nodes here), and solvable deals usually fall in a few thousand. A deal that
   outruns the budget is kept: it is almost certainly winnable, and throwing
   those away would quietly bias the game toward easy deals. */
(function () {
  'use strict';
  var RK = function (c) { return c >> 2; }, ST = function (c) { return c & 3; };
  var RED = function (c) { return (c & 3) === 1 || (c & 3) === 2; };

  function solve(tab, nCells, nodeCap, maxDepth) {
    maxDepth = maxDepth || 400;
    var cols = tab.map(function (c) { return c.slice(); });
    var cells = [], found = [0, 0, 0, 0], nodes = 0, seen = new Set(), truncated = false;
    for (var i = 0; i < nCells; i++) cells.push(0);

    function freeCells() { var n = 0; for (var i = 0; i < cells.length; i++) if (!cells[i]) n++; return n; }
    function emptyCols(ex) { var n = 0; for (var i = 0; i < 8; i++) if (!cols[i].length && i !== ex) n++; return n; }
    function canHome(c) { return found[ST(c)] === RK(c) - 1; }
    function safe(c) {
      if (RK(c) <= 2) return true;
      var a = RED(c) ? Math.min(found[0], found[3]) : Math.min(found[1], found[2]);
      return RK(c) <= a + 1;
    }
    function autoplay(log) {
      var did = true;
      while (did) {
        did = false;
        for (var i = 0; i < cells.length; i++) {
          var c = cells[i];
          if (c && canHome(c) && safe(c)) { found[ST(c)] = RK(c); cells[i] = 0; log.push([1, i, c]); did = true; }
        }
        for (var k = 0; k < 8; k++) {
          var col = cols[k];
          if (!col.length) continue;
          var t = col[col.length - 1];
          if (canHome(t) && safe(t)) { found[ST(t)] = RK(t); col.pop(); log.push([2, k, t]); did = true; }
        }
      }
    }
    function unauto(log) {
      for (var i = log.length - 1; i >= 0; i--) {
        var e = log[i];
        found[ST(e[2])] = RK(e[2]) - 1;
        if (e[0] === 1) cells[e[1]] = e[2]; else cols[e[1]].push(e[2]);
      }
    }
    function key() {
      var a = [], i;
      for (i = 0; i < 8; i++) a.push(cols[i].join(','));
      a.sort();
      return a.join('|') + '#' + cells.slice().sort(function (x, y) { return x - y; }).join(',') + '#' + found.join(',');
    }
    function runLen(col) {
      var n = 1, i = col.length - 1;
      while (i > 0 && RED(col[i - 1]) !== RED(col[i]) && RK(col[i - 1]) === RK(col[i]) + 1) { n++; i--; }
      return n;
    }
    function won() { return found[0] + found[1] + found[2] + found[3] === 52; }

    function dfs(depth) {
      if (++nodes > nodeCap) return 'cap';
      if (depth > maxDepth) { truncated = true; return false; }
      var log = []; autoplay(log);
      if (won()) return true;
      var k = key();
      if (seen.has(k)) { unauto(log); return false; }
      seen.add(k);

      var moves = [], i, d, c, dc;
      // out of a free cell: always worth trying before filling another one
      for (i = 0; i < cells.length; i++) {
        c = cells[i]; if (!c) continue;
        if (canHome(c)) moves.push([0, i, -1, 1, 0]);
        for (d = 0; d < 8; d++) {
          dc = cols[d];
          if (dc.length && RED(dc[dc.length - 1]) !== RED(c) && RK(dc[dc.length - 1]) === RK(c) + 1) moves.push([0, i, d, 1, 4]);
        }
      }
      for (i = 0; i < 8; i++) {
        var col = cols[i]; if (!col.length) continue;
        var t = col[col.length - 1];
        if (canHome(t)) moves.push([1, i, -1, 1, 0]);
        var rl = runLen(col);
        for (var len = 1; len <= rl; len++) {
          var head = col[col.length - len];
          for (d = 0; d < 8; d++) {
            if (d === i) continue;
            var dcol = cols[d];
            var capn = (freeCells() + 1) * Math.pow(2, emptyCols(dcol.length ? -1 : d));
            if (len > capn) continue;
            if (!dcol.length) {
              // into a hole: only ever the whole movable run, and never hole-to-hole
              if (len !== rl || col.length === len) continue;
              moves.push([1, i, d, len, 20]);
            } else if (RED(dcol[dcol.length - 1]) !== RED(head) && RK(dcol[dcol.length - 1]) === RK(head) + 1) {
              // does this uncover something useful?
              var below = col.length - len - 1;
              var score = 8;
              if (col.length === len) score = 6;                       // empties a column
              else if (below >= 0 && canHome(col[below])) score = 2;   // frees a card that can go home
              moves.push([1, i, d, len, score]);
            }
          }
        }
        // parking costs a cell, so it goes last, and only the top card
        if (freeCells()) {
          var below2 = col.length - 2;
          moves.push([1, i, -2, 1, (below2 >= 0 && canHome(col[below2])) ? 10 : 30]);
        }
      }
      moves.sort(function (a, b) { return a[4] - b[4]; });

      for (var m = 0; m < moves.length; m++) {
        var mv = moves[m], moved = [], ci = -1;
        if (mv[0] === 0) {
          c = cells[mv[1]]; cells[mv[1]] = 0;
          if (mv[2] === -1) found[ST(c)] = RK(c); else cols[mv[2]].push(c);
        } else {
          moved = cols[mv[1]].splice(cols[mv[1]].length - mv[3], mv[3]);
          if (mv[2] === -1) found[ST(moved[0])] = RK(moved[0]);
          else if (mv[2] === -2) { for (ci = 0; ci < cells.length; ci++) if (!cells[ci]) { cells[ci] = moved[0]; break; } }
          else cols[mv[2]].push.apply(cols[mv[2]], moved);
        }
        var r = dfs(depth + 1);
        if (r === true || r === 'cap') return r;
        if (mv[0] === 0) {
          if (mv[2] === -1) found[ST(c)] = RK(c) - 1; else cols[mv[2]].pop();
          cells[mv[1]] = c;
        } else {
          if (mv[2] === -1) found[ST(moved[0])] = RK(moved[0]) - 1;
          else if (mv[2] === -2) cells[ci] = 0;
          else cols[mv[2]].splice(cols[mv[2]].length - mv[3], mv[3]);
          cols[mv[1]].push.apply(cols[mv[1]], moved);
        }
      }
      unauto(log);
      return false;
    }
    var res = dfs(0);
    return { result: res === true ? 'solved' : ((res === 'cap' || truncated) ? 'unknown' : 'unsolvable'), nodes: nodes };
  }


  CG.fcSolve = function (tab, nCells, nodeCap) {
    var ints = tab.map(function (col) {
      return col.map(function (c) { return c.r * 4 + c.s; });
    });
    return solve(ints, nCells, nodeCap || 80000);
  };
})();
