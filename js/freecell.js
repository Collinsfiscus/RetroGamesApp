/* ============================================================
   FreeCell — the headline solitaire.
   Every card face up from the start: no luck, just thinking.
   Modes: Classic (4 cells) · Tight (3 cells) · Relaxed (5 cells)
   Supermoves, safe auto-play, undo, hints, numbered deals.
   ============================================================ */
(function () {
  'use strict';

  var SUITS = ['\u2660', '\u2665', '\u2666', '\u2663'];
  var RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

  var MODES = {
    classic: { label: 'Classic', cells: 4, xp: 95,  desc: '4 free cells — the standard game. Almost every deal is winnable.' },
    tight:   { label: 'Tight',   cells: 3, xp: 150, desc: '3 free cells. Much harder, much more XP.' },
    relaxed: { label: 'Relaxed', cells: 5, xp: 60,  desc: '5 free cells. A gentle warm-up.' }
  };

  var F = null, tick = null, root = null, detachDnd = null, measuredAt = -1;

  /* ---------------- model ---------------- */
  function isRed(c) { return c.s === 1 || c.s === 2; }
  function top(a) { return a.length ? a[a.length - 1] : null; }

  // animation keys, shuffled per deal and unrelated to what the card is
  function tagCards(deck) {
    var ids = [];
    for (var i = 0; i < deck.length; i++) ids.push(i);
    CG.shuffle(ids);
    for (i = 0; i < deck.length; i++) deck[i].k = ids[i];
  }

  function layout(dealNo) {
    var deck = [], s, r;
    for (s = 0; s < 4; s++) for (r = 1; r <= 13; r++) deck.push({ r: r, s: s, up: true });
    CG.shuffle(deck, CG.rngFor('fc-' + dealNo));
    var tab = [[], [], [], [], [], [], [], []];
    for (var k = 0; k < 52; k++) tab[k % 8].push(deck[k]);
    return { deck: deck, tab: tab };
  }

  function rate(v) {
    if (!v) return '';
    if (v.result !== 'solved') return 'Hard';
    if (v.nodes < 2500) return 'Easy';
    if (v.nodes < 30000) return 'Tricky';
    return 'Hard';
  }

  /* Every FreeCell deal here is winnable already, so difficulty is about how
     hard the win is to find. The solver's node count says that directly: a deal
     it cracks in a moment is a deal that opens up for a person too. Wild keeps
     the first winnable deal whatever its shape, which is what the game did
     before this setting existed. */
  function atDifficulty(dealNo, cells, diff) {
    if (diff === 'wild') return winnableFrom(dealNo, cells);
    var want = diff === 'gentle'
      ? function (v) { return v && v.result === 'solved' && v.nodes < 2500; }
      : function (v) { return v && v.result === 'solved' && v.nodes >= 2500; };
    /* Each probe gets a small budget rather than the full screening one. A
       single hard deal can occupy the solver for most of a second, so without
       this one slow probe sails straight past the time box and the player
       waits for the cards. A deal that outruns the small budget is simply
       rated Hard, which is what it is. */
    var t0 = Date.now(), n = dealNo, PROBE = 20000;
    for (var tries = 0; tries < 60 && Date.now() - t0 < 220; tries++, n++) {
      var pick = winnableFrom(n, cells, PROBE);
      if (want(pick.rating)) return pick;
      n = pick.deal;
    }
    return winnableFrom(dealNo, cells, PROBE);
  }

  // Walk forward from the asked-for deal to the first one that can actually be
  // won with this mode's cells. Deterministic, so a deal number, the daily and
  // Restart all land on the same board on every device.
  function winnableFrom(dealNo, cells, cap) {
    for (var n = 0; n < 40; n++) {
      var L = layout(dealNo + n);
      if (!CG.fcSolve) return { L: L, deal: dealNo + n, skipped: n, rating: null };
      var v = CG.fcSolve(L.tab, cells, cap);
      if (v.result !== 'unsolvable') return { L: L, deal: dealNo + n, skipped: n, rating: v };
    }
    return { L: layout(dealNo), deal: dealNo, skipped: 0, rating: null };
  }

  function newGame(modeKey, dealNo) {
    var mode = MODES[modeKey] || MODES.classic;
    var asked = dealNo;
    if (!dealNo) dealNo = 1 + Math.floor(Math.random() * 1000000);
    var pick = asked ? winnableFrom(dealNo, mode.cells)
                     : atDifficulty(dealNo, mode.cells, CG.difficulty('freecell'));
    if (asked && pick.skipped) {
      CG.toast({ e: '\uD83D\uDD0E', title: 'Deal #' + asked + ' cannot be won',
                 sub: 'Not with ' + mode.cells + ' free cells \u2014 dealt #' + pick.deal + ' instead.' });
    }
    dealNo = pick.deal;

    var f = {
      mode: modeKey, cellCount: mode.cells, deal: dealNo, daily: null, rating: '',
      cells: [], found: [[], [], [], []], tab: [[], [], [], [], [], [], [], []],
      moves: 0, started: 0, elapsed: 0, over: false, won: false,
      undos: [], undoCount: 0, hintsLeft: 3, hintUsed: 0
    };
    for (var i = 0; i < mode.cells; i++) f.cells.push(null);
    f.tab = pick.L.tab;
    f.rating = rate(pick.rating);
    tagCards(pick.L.deck);
    return f;
  }

  function snapshot() {
    F.undos.push(JSON.stringify({ cells: F.cells, found: F.found, tab: F.tab, moves: F.moves }));
    if (F.undos.length > 500) F.undos.shift();
  }
  function undo() {
    if (!F || !F.undos.length || F.over) return;
    var before = CG.flipCapture(root);
    var s = JSON.parse(F.undos.pop());
    F.cells = s.cells; F.found = s.found; F.tab = s.tab; F.moves = s.moves;
    F.undoCount++; CG.sfx.flip();
    render(); CG.flipPlay(root, before);
  }

  /* ---------------- rules ---------------- */
  function pileRef(key) {
    if (key[0] === 'c') return null;                 // cells are single slots, handled apart
    if (key[0] === 'f') return F.found[+key.slice(1)];
    if (key[0] === 't') return F.tab[+key.slice(1)];
    return null;
  }
  function cardAt(key, idx) {
    if (key[0] === 'c') return F.cells[+key.slice(1)];
    var p = pileRef(key);
    return p ? p[idx] : null;
  }
  function canPlace(card, destKey) {
    if (!card) return false;
    if (destKey[0] === 'c') return F.cells[+destKey.slice(1)] === null;
    if (destKey[0] === 'f') {
      var t = top(F.found[+destKey.slice(1)]);
      if (!t) return card.r === 1;
      return t.s === card.s && t.r === card.r - 1;
    }
    if (destKey[0] === 't') {
      var tt = top(F.tab[+destKey.slice(1)]);
      if (!tt) return true;                          // any card into an empty column
      return isRed(tt) !== isRed(card) && tt.r === card.r + 1;
    }
    return false;
  }
  function runOk(colIdx, idx) {
    var col = F.tab[colIdx];
    if (!col[idx]) return false;
    for (var i = idx; i < col.length - 1; i++) {
      var a = col[i], b = col[i + 1];
      if (isRed(a) === isRed(b) || a.r !== b.r + 1) return false;
    }
    return true;
  }
  function freeCells() { var n = 0; for (var i = 0; i < F.cells.length; i++) if (!F.cells[i]) n++; return n; }
  function emptyCols(exceptIdx) {
    var n = 0;
    for (var i = 0; i < 8; i++) if (!F.tab[i].length && i !== exceptIdx) n++;
    return n;
  }
  function liftCap() { return (freeCells() + 1) * Math.pow(2, emptyCols(-1)); }
  // index of the first card in a column that can actually be picked up
  function liveFrom(col) {
    var cards = F.tab[col];
    if (!cards.length) return 0;
    var i = cards.length - 1;
    while (i > 0) {
      var a = cards[i - 1], b = cards[i];
      if (isRed(a) !== isRed(b) && a.r === b.r + 1) i--; else break;
    }
    return Math.max(i, cards.length - liftCap());
  }

  // how many cards can travel at once
  function maxMove(destKey) {
    var exc = (destKey && destKey[0] === 't' && !F.tab[+destKey.slice(1)].length) ? +destKey.slice(1) : -1;
    return (freeCells() + 1) * Math.pow(2, emptyCols(exc));
  }

  function doMove(fromKey, idx, destKey) {
    if (fromKey === destKey) return false;
    var moving;
    if (fromKey[0] === 'c') {
      var cc = F.cells[+fromKey.slice(1)];
      if (!cc) return false;
      moving = [cc];
    } else {
      var p = pileRef(fromKey);
      if (!p || !p.length) return false;
      if (fromKey[0] === 'f') moving = [top(p)];
      else {
        if (!runOk(+fromKey.slice(1), idx)) return false;
        moving = p.slice(idx);
      }
    }
    if (destKey[0] !== 't' && moving.length > 1) return false;
    if (destKey[0] === 't' && moving.length > maxMove(destKey)) {
      CG.toast({ e: '\u270B', title: 'Not enough room', sub: 'You can move ' + maxMove(destKey) + ' card(s) at once — free a cell or a column.' });
      return false;
    }
    if (!canPlace(moving[0], destKey)) return false;

    snapshot();
    // remove
    if (fromKey[0] === 'c') F.cells[+fromKey.slice(1)] = null;
    else {
      var src = pileRef(fromKey);
      if (fromKey[0] === 't') src.length = idx; else src.pop();
    }
    // place
    if (destKey[0] === 'c') F.cells[+destKey.slice(1)] = moving[0];
    else {
      var dst = pileRef(destKey);
      for (var i = 0; i < moving.length; i++) dst.push(moving[i]);
    }
    F.moves++;
    if (!F.started) startTimer();
    CG.sfx.place();
    return true;
  }

  function sendHome(fromKey, idx) {
    var card = (fromKey[0] === 'c') ? F.cells[+fromKey.slice(1)] : null;
    if (fromKey[0] !== 'c') {
      var p = pileRef(fromKey);
      if (!p || !p.length || idx !== p.length - 1) return false;
      card = top(p);
    }
    if (!card) return false;
    for (var f = 0; f < 4; f++) if (canPlace(card, 'f' + f)) return doMove(fromKey, idx, 'f' + f);
    return false;
  }

  // a card is safe to send home automatically when nothing still needs it
  function safeHome(card) {
    if (card.r <= 2) return true;
    var minOpp = 99, i, t;
    for (i = 0; i < 4; i++) {
      if (isRed({ s: i }) === isRed(card)) continue;
      t = top(F.found[i]);
      minOpp = Math.min(minOpp, t ? t.r : 0);
    }
    return card.r <= minOpp + 1;
  }
  function autoPlaySafe() {
    var did = true, any = false;
    while (did) {
      did = false;
      for (var c = 0; c < F.cells.length; c++) {
        if (F.cells[c] && safeHome(F.cells[c]) && sendHome('c' + c, 0)) { did = any = true; }
      }
      for (var t = 0; t < 8; t++) {
        var col = F.tab[t];
        if (col.length && safeHome(top(col)) && sendHome('t' + t, col.length - 1)) { did = any = true; }
      }
    }
    return any;
  }

  function sortedBoard() {
    for (var t = 0; t < 8; t++) if (F.tab[t].length && !runOk(t, 0)) return false;
    return true;
  }
  function canAutoFinish() { return F && !F.over && sortedBoard(); }
  function autoFinish() {
    if (!canAutoFinish()) return;
    var step = function () {
      if (!F || F.over) return;
      var before = CG.flipCapture(root);
      var did = false, i;
      for (i = 0; i < F.cells.length && !did; i++) if (F.cells[i]) did = sendHome('c' + i, 0);
      for (i = 0; i < 8 && !did; i++) if (F.tab[i].length) did = sendHome('t' + i, F.tab[i].length - 1);
      render(); CG.flipPlay(root, before, 150);
      if (did && !checkWin()) setTimeout(step, 110);
      else checkWin();
    };
    step();
  }

  function findHint() {
    var i, f, c, col, idx;
    // anything that can go home
    for (i = 0; i < 8; i++) {
      col = F.tab[i];
      if (!col.length) continue;
      for (f = 0; f < 4; f++) if (canPlace(top(col), 'f' + f)) return { from: 't' + i, idx: col.length - 1, to: 'f' + f };
    }
    for (i = 0; i < F.cells.length; i++) {
      if (!F.cells[i]) continue;
      for (f = 0; f < 4; f++) if (canPlace(F.cells[i], 'f' + f)) return { from: 'c' + i, idx: 0, to: 'f' + f };
    }
    // best tableau move: prefer the longest run onto a real card
    var best = null;
    for (i = 0; i < 8; i++) {
      col = F.tab[i];
      for (idx = 0; idx < col.length; idx++) {
        if (!runOk(i, idx)) continue;
        var len = col.length - idx;
        for (var d = 0; d < 8; d++) {
          if (d === i || !F.tab[d].length) continue;        // ignore empty columns here
          if (!canPlace(col[idx], 't' + d)) continue;
          if (len > maxMove('t' + d)) continue;
          var score = len * 10 + (idx === 0 ? 5 : 0);
          if (!best || score > best.score) best = { from: 't' + i, idx: idx, to: 't' + d, score: score };
        }
        break;
      }
    }
    if (best) return best;
    // cell -> tableau
    for (i = 0; i < F.cells.length; i++) {
      if (!F.cells[i]) continue;
      for (var t2 = 0; t2 < 8; t2++) if (F.tab[t2].length && canPlace(F.cells[i], 't' + t2)) return { from: 'c' + i, idx: 0, to: 't' + t2 };
    }
    // park something in a free cell
    if (freeCells()) {
      for (i = 0; i < 8; i++) if (F.tab[i].length > 1) {
        for (var ci = 0; ci < F.cells.length; ci++) if (!F.cells[ci]) return { from: 't' + i, idx: F.tab[i].length - 1, to: 'c' + ci };
      }
    }
    return null;
  }

  function hint() {
    if (!F || F.over) return;
    if (F.hintsLeft <= 0) { CG.toast({ e: '\uD83D\uDE48', title: 'Out of hints', sub: 'Three per deal. Undo is still free.' }); return; }
    var h = findHint();
    if (!h) { CG.toast({ e: '\uD83E\uDD37', title: 'Nothing obvious left', sub: 'Undo a few moves, or try a fresh deal.' }); return; }
    F.hintsLeft--; F.hintUsed++; render();
    var a = root.querySelector('[data-pile="' + h.from + '"][data-idx="' + h.idx + '"]') || root.querySelector('[data-pile="' + h.from + '"]');
    var b = root.querySelector('[data-pile="' + h.to + '"]');
    [a, b].forEach(function (n) {
      if (!n) return;
      n.classList.add('hint');
      setTimeout(function () { n.classList.remove('hint'); }, 1600);
    });
  }

  // findHint() is advice: it skips empty columns and pointless shuffles on purpose.
  // "Are you stuck?" is a different question and needs every legal move counted,
  // or the game can declare a dead end while moves remain.
  function anyMoveLeft() {
    var i, i2, f, c, col, idx;
    // a card sitting in a cell: home, or back onto a column?
    for (i = 0; i < F.cells.length; i++) {
      if (!F.cells[i]) continue;
      for (f = 0; f < 4; f++) if (canPlace(F.cells[i], 'f' + f)) return true;
      for (i2 = 0; i2 < 8; i2++) if (canPlace(F.cells[i], 't' + i2)) return true;
    }
    for (col = 0; col < 8; col++) {
      c = top(F.tab[col]);
      if (!c) continue;
      for (f = 0; f < 4; f++) if (canPlace(c, 'f' + f)) return true;
      // a single card can always go to a spare cell
      for (i = 0; i < F.cells.length; i++) if (!F.cells[i]) return true;
      // any legal run onto any column, empty ones included
      for (idx = 0; idx < F.tab[col].length; idx++) {
        if (!runOk(col, idx)) continue;
        var len = F.tab[col].length - idx;
        for (var d = 0; d < 8; d++) {
          if (d === col) continue;
          if (!F.tab[d].length && F.tab[col].length === len) continue;  // hole to hole is not progress
          if (canPlace(F.tab[col][idx], 't' + d) && len <= maxMove('t' + d)) return true;
        }
        break;
      }
    }
    return false;
  }

  /* ---------------- win ---------------- */
  function checkWin() {
    if (!F || F.over) return false;
    var done = F.found.reduce(function (n, f) { return n + f.length; }, 0);
    if (done < 52) return false;
    F.over = true; F.won = true; stopTimer(); CG.sfx.win();

    var secs = F.elapsed, mode = MODES[F.mode], xp = mode.xp, bonus = [];
    if (secs && secs < 180) { xp += 45; bonus.push('Under 3 min +45'); }
    else if (secs && secs < 360) { xp += 20; bonus.push('Under 6 min +20'); }
    if (F.undoCount === 0 && F.hintUsed === 0) { xp += 45; bonus.push('No undo / no hints +45'); }
    if (F.daily) { xp += 50; bonus.push('Daily deal +50'); }

    CG.recordResult({
      id: 'freecell', won: true, seconds: secs, score: Math.max(0, 2000 - F.moves * 4), xp: xp,
      reason: 'FreeCell — ' + mode.label, daily: F.daily,
      flags: {
        fc_tight_win: F.mode === 'tight',
        fc_pure_win: F.undoCount === 0 && F.hintUsed === 0
      }
    });
    CG.modal({
      e: '\uD83C\uDFC6', title: 'Solved it.',
      text: bonus.length ? bonus.join(' \u00B7 ') : 'All 52 home. Clean work.',
      rows: [['Deal', '#' + F.deal], ['Time', CG.fmtTime(secs)], ['Moves', F.moves], ['XP earned', '+' + xp]],
      actions: [
        { label: 'New deal', cls: 'primary', fn: function () { start(F.mode, null); } },
        { label: 'Replay this deal', fn: function () { start(F.mode, F.deal); } },
        { label: 'Back to games', fn: function () { location.hash = '#/hub'; } }
      ]
    });
    return true;
  }

  function startTimer() {
    if (F.started) return;
    F.started = Date.now();
    tick = setInterval(function () {
      if (!F || F.over) return;
      F.elapsed = Math.floor((Date.now() - F.started) / 1000);
      paintStats();
    }, 500);
  }
  function stopTimer() { if (tick) { clearInterval(tick); tick = null; } }

  /* ---------------- view ---------------- */
  function start(modeKey, dealNo, dailyKey) {
    stopTimer(); measuredAt = -1;
    F = newGame(modeKey, dealNo);
    F.daily = dailyKey || null;
    autoPlaySafe();            // aces sitting on top go home before the clock starts
    stopTimer();
    F.moves = 0; F.started = 0; F.elapsed = 0; F.undos = [];
    render();
    if (dailyKey) CG.toast({ e: '\uD83D\uDCC5', title: 'Daily deal #' + F.deal, sub: 'Same deal for everyone today \u00B7 +50 XP' });
  }

  function paintStats() {
    if (!root || !F) return;
    set('#fc-time', CG.fmtTime(F.elapsed));
    set('#fc-moves', F.moves);
    set('#fc-free', freeCells() + '/' + F.cellCount);
    set('#fc-home', F.found.reduce(function (n, p) { return n + p.length; }, 0) + '/52');
    set('#fc-deal', '#' + F.deal);
    var rt = root.querySelector('#fc-rating');
    if (rt) { rt.textContent = F.rating ? ('Winnable \u00B7 ' + F.rating) : 'Winnable'; rt.className = 'rating r-' + (F.rating || 'Easy').toLowerCase(); }
  }
  function set(q, v) { var n = root.querySelector(q); if (n) n.textContent = v; }

  /* ---------------- view ----------------
     The board is built as one HTML string and handed to the parser in a
     single assignment: 52 separate createElement calls per move was the
     thing eating frames. Card offsets ride on CSS custom properties, so
     nothing has to be measured or positioned card by card afterwards. */
  function cardHtml(c, pileKey, idx, extra, dead) {
    return '<div class="card' + (dead ? ' dead' : ' playable') + (isRed(c) ? ' red' : '') +
      '" data-c="' + c.k + '" data-pile="' + pileKey + '" data-idx="' + idx + '"' +
      (extra ? ' style="' + extra + '"' : '') +
      ' aria-label="' + RANKS[c.r] + SUITS[c.s] + '">' +
      '<div class="corner"><b>' + RANKS[c.r] + '</b><i>' + SUITS[c.s] + '</i></div>' +
      '<div class="pip">' + SUITS[c.s] + '</div></div>';
  }

  function render() {
    if (!root || !F) return;
    var board = root.querySelector('#fc-board');
    var step = window.innerWidth < 860 ? 0.58 : 0.46;   // overlap, in card widths
    var slots = Math.max(8, F.cellCount + 4);
    var h = '<div class="row-free" style="grid-template-columns:repeat(' + slots + ',1fr)">';
    var f, i, k, tc;

    for (f = 0; f < 4; f++) {                            // home cells on the left
      tc = top(F.found[f]);
      h += '<div class="pile slot found' + (tc ? ' filled' : '') + '" data-pile="f' + f + '">';
      if (tc) h += cardHtml(tc, 'f' + f, F.found[f].length - 1);
      h += '</div>';
    }
    for (i = 0; i < F.cellCount; i++) {                  // free cells on the right
      h += '<div class="pile slot cell" data-pile="c' + i + '">';
      if (F.cells[i]) h += cardHtml(F.cells[i], 'c' + i, 0);
      h += '</div>';
    }
    h += '</div><div class="tableau8">';
    for (var col = 0; col < 8; col++) {
      var cards = F.tab[col], live = liveFrom(col);
      h += '<div class="pile col' + (cards.length ? '' : ' slot') + '" data-pile="t' + col +
           '" style="--fmax:' + (Math.max(0, cards.length - 1) * step).toFixed(3) + '">';
      for (k = 0; k < cards.length; k++) {
        h += cardHtml(cards[k], 't' + col, k, '--f:' + (k * step).toFixed(3) + ';z-index:' + (k + 1), k < live);
      }
      h += '</div>';
    }
    board.innerHTML = h + '</div>';
    if (measuredAt < 0) {                  // first paint and after a resize only
      var p0 = board.querySelector('.tableau8 .pile');
      if (p0) {
        var cw = p0.clientWidth;
        root.style.setProperty('--card-w', cw + 'px');
        root.style.setProperty('--card-h', (cw * 1.4) + 'px');
        measuredAt = 1;
      }
    }

    paintStats();
    var un = root.querySelector('#fc-undo'); if (un) un.disabled = !F.undos.length || F.over;
    var af = root.querySelector('#fc-auto'); if (af) af.disabled = !canAutoFinish();
    var hn = root.querySelector('#fc-hint'); if (hn) hn.textContent = '\uD83D\uDCA1 Hint (' + F.hintsLeft + ')';
  }

  var resizeTimer = null;
  function onResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { measuredAt = -1; render(); }, 120);
  }

  /* ---------------- input: drag, or one smart tap ---------------- */
  function afterMove(before) {
    autoPlaySafe();
    render();
    CG.flipPlay(root, before);
    if (!checkWin() && !anyMoveLeft()) deadEnd();
  }
  function deadEnd() {
    F.over = true; stopTimer(); CG.sfx.bad();
    CG.recordResult({ id: 'freecell', won: false, seconds: F.elapsed, xp: 12, reason: 'FreeCell attempt' });
    CG.modal({
      e: '\uD83E\uDDF1', title: 'Stuck \u2014 no moves left',
      text: 'Undo your way back out, or take a fresh deal.',
      rows: [['Deal', '#' + F.deal], ['Cards home', F.found.reduce(function (n, x) { return n + x.length; }, 0) + ' / 52'], ['Moves', F.moves]],
      actions: [
        { label: 'Undo last move', cls: 'primary', fn: function () { F.over = false; undo(); } },
        { label: 'New deal', fn: function () { start(F.mode, null); } }
      ]
    });
  }

  function cardOf(pileKey, idx) {
    if (pileKey[0] === 'c') return F.cells[+pileKey.slice(1)];
    if (pileKey[0] === 't') return F.tab[+pileKey.slice(1)][idx];
    return null;
  }
  function tableauTargets(card, len, fromKey) {
    var out = [];
    for (var d = 0; d < 8; d++) {
      var key = 't' + d;
      if (key === fromKey) continue;
      if (canPlace(card, key) && len <= maxMove(key)) out.push(key);
    }
    return out;
  }

  // one tap = the move you almost certainly meant
  function smartMove(fromKey, idx) {
    if (F.over) return false;
    var card = cardOf(fromKey, idx), len = 1, i;
    if (!card) return false;
    if (fromKey[0] === 't') {
      if (!runOk(+fromKey.slice(1), idx)) return false;
      len = F.tab[+fromKey.slice(1)].length - idx;
    }
    // 1. straight home
    if (len === 1) for (i = 0; i < 4; i++) if (canPlace(card, 'f' + i)) return doMove(fromKey, idx, 'f' + i);
    // 2. stack it on a card that takes it
    var opts = tableauTargets(card, len, fromKey);
    for (i = 0; i < opts.length; i++) {
      if (F.tab[+opts[i].slice(1)].length) return doMove(fromKey, idx, opts[i]);
    }
    // 3. nothing fits: park a single card up in a free cell
    if (len === 1 && fromKey[0] !== 'c') {
      for (i = 0; i < F.cells.length; i++) if (!F.cells[i]) return doMove(fromKey, idx, 'c' + i);
    }
    // an empty column stays drag-only: it is worth more than a cell, so it is your call
    return false;
  }

  function dndApi() {
    return {
      dragInfo: function (cardEl) {
        if (!F || F.over) return null;
        var key = cardEl.dataset.pile;
        if (!key || key[0] === 'f') return null;
        var idx = +cardEl.dataset.idx;
        if (key[0] === 'c') return { pile: key, idx: 0, nodes: [cardEl] };
        if (!runOk(+key.slice(1), idx)) return null;
        if (F.tab[+key.slice(1)].length - idx > liftCap()) {
          CG.toast({ e: '\u270B', title: 'Too many to lift', sub: 'You can move ' + liftCap() + ' at once \u2014 free a cell or a column first.' });
          return null;
        }
        var nodes = [], all = root.querySelectorAll('[data-pile="' + key + '"]');
        for (var i = 0; i < all.length; i++) if (+all[i].dataset.idx >= idx) nodes.push(all[i]);
        return { pile: key, idx: idx, nodes: nodes };
      },
      validTargets: function (info) {
        var card = cardOf(info.pile, info.idx), len = info.nodes.length, out = [], i;
        if (!card) return out;
        if (len === 1) {
          for (i = 0; i < 4; i++) if (canPlace(card, 'f' + i)) out.push('f' + i);
          for (i = 0; i < F.cells.length; i++) if (info.pile !== 'c' + i && canPlace(card, 'c' + i)) out.push('c' + i);
        }
        return out.concat(tableauTargets(card, len, info.pile));
      },
      drop: function (info, destKey) {
        var moved = cardOf(info.pile, info.idx);
        var before = CG.flipCapture(root);
        // the dropped card is already under the pointer, so it should not fly
        // in from where it started; anything auto-played after it still does
        if (moved) delete before[moved.k];
        if (!doMove(info.pile, info.idx, destKey)) return false;
        afterMove(before); return true;
      },
      tap: function (pile, idx) {
        var before = CG.flipCapture(root);
        if (!smartMove(pile, idx)) return false;
        afterMove(before); return true;
      }
    };
  }

  function onKey(ev) {
    if (!F) return;
    if (ev.key === 'u' || (ev.ctrlKey && ev.key === 'z')) { ev.preventDefault(); undo(); }
    else if (ev.key === 'h') hint();
    else if (ev.key === 'a' && canAutoFinish()) autoFinish();
    else if (ev.key === 'n') start(F.mode, null);
    else if (ev.key === 'r') start(F.mode, F.deal, F.daily);
  }

  CG.register({
    id: 'freecell',
    name: 'FreeCell',
    icon: '\u2663\uFE0F',
    tagline: 'Every card face up. Nearly every deal is winnable — so it is all on you.',
    mount: function (view) {
      root = view;
      var mode = MODES[CG.state.flags.fcMode] ? CG.state.flags.fcMode : 'classic';
      view.innerHTML =
        '<div class="gamebar">' +
          '<h2>\u2663\uFE0F FreeCell</h2>' +
          '<div class="seg" id="fc-modes"></div>' +
          '<span id="fc-diff"></span>' +
          '<button class="btn primary" id="fc-new">New deal</button>' +
          '<button class="btn" id="fc-daily">\uD83D\uDCC5 Daily</button>' +
          '<button class="btn" id="fc-pick" title="Play a numbered deal">#</button>' +
          '<button class="btn" id="fc-restart" title="Replay this exact deal from the start">\u21BA Restart</button>' +
          '<button class="btn" id="fc-undo">\u21A9 Undo</button>' +
          '<button class="btn" id="fc-hint">\uD83D\uDCA1 Hint (3)</button>' +
          '<button class="btn" id="fc-auto">\u2B07 Auto-finish</button>' +
          '<div class="spacer"></div>' +
          '<div class="stat"><b id="fc-deal">#1</b><span id="fc-rating" class="rating r-easy">Winnable</span></div>' +
          '<div class="stat"><b id="fc-home">0</b><span>Home</span></div>' +
          '<div class="stat"><b id="fc-free">4/4</b><span>Free</span></div>' +
          '<div class="stat"><b id="fc-time">0:00</b><span>Time</span></div>' +
          '<div class="stat"><b id="fc-moves">0</b><span>Moves</span></div>' +
        '</div>' +
        '<div class="board" id="fc-board"></div>';

      var dbox = view.querySelector('#fc-diff');
      if (dbox) dbox.appendChild(CG.difficultySlider('freecell', function () { start(mode, null); }));

      var seg = view.querySelector('#fc-modes');
      Object.keys(MODES).forEach(function (k) {
        var b = CG.el('button', k === mode ? 'on' : '', MODES[k].label + ' \u00B7 ' + MODES[k].cells);
        b.title = MODES[k].desc;
        b.onclick = function () {
          CG.state.flags.fcMode = k; CG.save();
          seg.querySelectorAll('button').forEach(function (x) { x.classList.remove('on'); });
          b.classList.add('on');
          start(k, null);
        };
        seg.appendChild(b);
      });

      view.querySelector('#fc-new').onclick = function () { start(F ? F.mode : mode, null); };
      view.querySelector('#fc-restart').onclick = function () {
        if (F) start(F.mode, F.deal, F.daily);
      };
      view.querySelector('#fc-undo').onclick = undo;
      view.querySelector('#fc-hint').onclick = hint;
      view.querySelector('#fc-auto').onclick = autoFinish;
      view.querySelector('#fc-daily').onclick = function () {
        var key = 'fc-' + CG.todayKey();
        if (CG.state.dailyDone[key]) CG.toast({ e: '\u2705', title: 'Daily already solved', sub: 'Replaying for fun \u2014 no bonus XP.' });
        var n = 1 + Math.floor(CG.rngFor(key)() * 32000);
        start('classic', n, key);
      };
      view.querySelector('#fc-pick').onclick = function () {
        var n = prompt('Deal number (1 - 1000000):', F ? F.deal : 1);
        n = parseInt(n, 10);
        if (n > 0) start(F ? F.mode : mode, n);
      };

      detachDnd = CG.dnd.attach(view, dndApi());
      document.addEventListener('keydown', onKey);
      window.addEventListener('resize', onResize);

      if (location.search.indexOf('dev=1') >= 0) window.__fc = { state: function () { return F; }, render: render, start: start, winnableFrom: winnableFrom };
      start(mode, null);
    },
    unmount: function () {
      stopTimer();
      if (detachDnd) { detachDnd(); detachDnd = null; }
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      F = null; root = null;
    }
  });
})();
