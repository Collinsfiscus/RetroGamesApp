/* ============================================================
   Klondike Solitaire
   Modes: Draw 1 · Draw 3 · Speedrun (5:00 countdown) · Daily deal
   Click a card to pick it up, click where it goes. Double-click
   sends a card home. Undo, hints (3) and auto-finish included.
   ============================================================ */
(function () {
  'use strict';

  var SUITS = ['\u2660', '\u2665', '\u2666', '\u2663'];   // S H D C
  var RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  var SPEEDRUN_SECS = 300;

  var MODES = {
    draw1:    { label: 'Draw 1',   draw: 1, xp: 55,  desc: 'One card at a time. Relaxed.' },
    draw3:    { label: 'Draw 3',   draw: 3, xp: 95,  desc: 'Three at a time — the real deal.' },
    speedrun: { label: 'Speedrun', draw: 1, xp: 120, desc: 'Beat the clock: 5 minutes.', timed: true }
  };

  var G = null;        // live game state
  var tick = null;     // timer interval
  var root = null;     // view element
  var detachDnd = null;
  var measuredAt = -1;

  /* ---------------- model ---------------- */
  function freshDeck(rand) {
    var d = [];
    for (var s = 0; s < 4; s++) for (var r = 1; r <= 13; r++) d.push({ r: r, s: s, up: false });
    return CG.shuffle(d, rand);
  }
  function isRed(c) { return c.s === 1 || c.s === 2; }

  // animation keys, shuffled per deal: a face-down card can travel on screen
  // without revealing what it is to anyone reading the DOM
  function tagCards(g) {
    var all = g.stock.slice();
    for (var c = 0; c < 7; c++) all = all.concat(g.tab[c]);
    var ids = [];
    for (var i = 0; i < all.length; i++) ids.push(i);
    CG.shuffle(ids);
    for (i = 0; i < all.length; i++) all[i].k = ids[i];
  }

  function layout(modeKey, seed, dealNo) {
    var mode = MODES[modeKey] || MODES.draw1;
    var deck = freshDeck(CG.rngFor(seed || ('sol-' + dealNo)));
    var g = {
      mode: modeKey, draw: mode.draw, timed: !!mode.timed, seed: seed || null, deal: dealNo,
      stock: [], waste: [], found: [[], [], [], []], tab: [[], [], [], [], [], [], []],
      moves: 0, score: 0, started: 0, elapsed: 0, over: false, won: false,
      undos: [], undoCount: 0, hintsLeft: 3, hintUsed: 0, recycles: 0
    };
    for (var col = 0; col < 7; col++) {
      for (var i = 0; i <= col; i++) {
        var c = deck.pop(); c.up = (i === col); g.tab[col].push(c);
      }
    }
    g.stock = deck;
    tagCards(g);
    return g;
  }

  /* Find a deal worth playing.

     A true Klondike shuffle is often unwinnable by anyone, which is the real
     reason this game felt harder than other solitaire apps - they deal from
     solvable decks and do not mention it. Gentle and Standard ask the solver
     first; Wild is the honest true shuffle for anyone who wants it.

     Searching is cheap where it matters: a winnable deal usually falls in a
     few hundred nodes, so most deals are accepted on the first try. The whole
     hunt is also bounded by a stopwatch, because no setting is worth a visible
     pause before the cards appear. */
  function pickDeal(modeKey, seed, dealNo, diff) {
    var mode = MODES[modeKey] || MODES.draw1;
    if (seed) {                                    // the daily is the daily
      var d = layout(modeKey, seed, dealNo);
      d.verdict = null;
      return d;
    }
    if (diff === 'wild' || !CG.klSolve) {
      var w = layout(modeKey, null, dealNo);
      w.verdict = 'wild';
      return w;
    }
    /* Budget choice matters more than it looks. A first attempt gave Standard
       a 60k-node budget, so only two or three deals fitted in the time box;
       with roughly half of shuffles unwinnable, that fell through to an
       unchecked deal about once in three - breaking the very promise the
       setting makes. A smaller budget tries far more deals in the same time,
       and since winnable deals almost always fall in a few hundred nodes, it
       loses almost nothing. */
    var cap = diff === 'gentle' ? 3000 : 12000;
    var t0 = Date.now(), n = dealNo;
    for (var tries = 0; tries < 80 && Date.now() - t0 < 400; tries++, n++) {
      var g = layout(modeKey, null, n);
      var v = CG.klSolve(g, mode.draw, cap);
      if (v.result !== 'solved') continue;
      g.verdict = v;
      return g;
    }
    var any = layout(modeKey, null, dealNo);
    any.verdict = 'unchecked';
    return any;
  }

  function newGame(modeKey, seed) {
    var dealNo = 1 + Math.floor(Math.random() * 1000000);
    return pickDeal(modeKey, seed, dealNo, CG.difficulty('solitaire'));
  }

  function snapshot() {
    if (!G) return;
    G.undos.push(JSON.stringify({
      stock: G.stock, waste: G.waste, found: G.found, tab: G.tab,
      score: G.score, moves: G.moves, recycles: G.recycles
    }));
    if (G.undos.length > 400) G.undos.shift();
  }
  function undo() {
    if (!G || !G.undos.length || G.over) return;
    var before = CG.flipCapture(root);
    var s = JSON.parse(G.undos.pop());
    G.stock = s.stock; G.waste = s.waste; G.found = s.found; G.tab = s.tab;
    G.score = s.score; G.moves = s.moves; G.recycles = s.recycles;
    G.undoCount++;
    CG.sfx.flip(); render(); CG.flipPlay(root, before);
  }

  /* ---------------- rules ---------------- */
  function pileRef(key) {
    if (key === 'w') return G.waste;
    if (key[0] === 'f') return G.found[+key[1]];
    if (key[0] === 't') return G.tab[+key[1]];
    return null;
  }
  function top(a) { return a.length ? a[a.length - 1] : null; }

  function canStack(card, destKey) {
    var p = pileRef(destKey);
    if (destKey[0] === 'f') {
      var t = top(p);
      if (!t) return card.r === 1 && card.s === +destKey[1];
      return t.s === card.s && t.r === card.r - 1;
    }
    if (destKey[0] === 't') {
      var tt = top(p);
      if (!tt) return card.r === 13;
      return tt.up && isRed(tt) !== isRed(card) && tt.r === card.r + 1;
    }
    return false;
  }
  // is the run starting at idx a legal movable sequence?
  function runOk(colIdx, idx) {
    var col = G.tab[colIdx];
    if (!col[idx] || !col[idx].up) return false;
    for (var i = idx; i < col.length - 1; i++) {
      var a = col[i], b = col[i + 1];
      if (!b.up || isRed(a) === isRed(b) || a.r !== b.r + 1) return false;
    }
    return true;
  }

  function doMove(fromKey, idx, destKey) {
    var from = pileRef(fromKey), dest = pileRef(destKey);
    if (!from || !dest) return false;
    var moving = (fromKey[0] === 't') ? from.slice(idx) : [from[from.length - 1]];
    if (!moving.length) return false;
    if (destKey[0] === 'f' && moving.length > 1) return false;
    if (!canStack(moving[0], destKey)) return false;

    snapshot();
    if (fromKey[0] === 't') from.length = idx; else from.pop();
    for (var i = 0; i < moving.length; i++) dest.push(moving[i]);

    // flip the newly exposed card
    if (fromKey[0] === 't') {
      var t = top(from);
      if (t && !t.up) { t.up = true; G.score += 5; CG.sfx.flip(); }
    }
    // scoring
    if (destKey[0] === 'f') G.score += 10;
    else if (fromKey === 'w') G.score += 5;
    else if (fromKey[0] === 'f') G.score -= 15;
    G.score = Math.max(0, G.score);

    G.moves++;
    if (!G.started) startTimer();
    CG.sfx.place();
    return true;
  }

  function drawStock() {
    if (G.over) return;
    var before = CG.flipCapture(root);
    if (!G.stock.length) {
      if (!G.waste.length) return;
      snapshot();
      while (G.waste.length) { var c = G.waste.pop(); c.up = false; G.stock.push(c); }
      G.recycles++;
      if (G.draw === 1) G.score = Math.max(0, G.score - 100);
      G.moves++; CG.sfx.flip();
    } else {
      snapshot();
      for (var i = 0; i < G.draw && G.stock.length; i++) {
        var k = G.stock.pop(); k.up = true; G.waste.push(k);
      }
      G.moves++; CG.sfx.tap();
    }
    if (!G.started) startTimer();
    render(); CG.flipPlay(root, before);
  }

  function sendHome(fromKey, idx) {
    var p = pileRef(fromKey);
    if (!p || !p.length) return false;
    if (fromKey[0] === 't' && idx !== p.length - 1) return false;
    var card = top(p);
    for (var f = 0; f < 4; f++) if (canStack(card, 'f' + f)) return doMove(fromKey, p.length - 1, 'f' + f);
    return false;
  }

  function allUp() {
    for (var c = 0; c < 7; c++) for (var i = 0; i < G.tab[c].length; i++) if (!G.tab[c][i].up) return false;
    return true;
  }
  function canAutoFinish() { return !G.over && allUp() && !G.stock.length && G.waste.length <= 1; }

  function autoFinish() {
    if (!canAutoFinish()) return;
    var step = function () {
      if (G.over) return;
      var before = CG.flipCapture(root);
      var did = false;
      var keys = ['w', 't0', 't1', 't2', 't3', 't4', 't5', 't6'];
      for (var i = 0; i < keys.length && !did; i++) {
        var p = pileRef(keys[i]);
        if (p && p.length) did = sendHome(keys[i], p.length - 1);
      }
      render(); CG.flipPlay(root, before, 150);
      if (did && !checkWin()) setTimeout(step, 110);
      else checkWin();
    };
    step();
  }

  function findHint() {
    // tableau / waste -> foundation
    var keys = ['w', 't0', 't1', 't2', 't3', 't4', 't5', 't6'], i, f, c;
    for (i = 0; i < keys.length; i++) {
      var p = pileRef(keys[i]); c = top(p);
      if (c && c.up) for (f = 0; f < 4; f++) if (canStack(c, 'f' + f)) return { from: keys[i], idx: p.length - 1, to: 'f' + f };
    }
    // tableau -> tableau (prefer moves that free a face-down card or empty a column)
    var best = null;
    for (var col = 0; col < 7; col++) {
      var cards = G.tab[col];
      for (var idx = 0; idx < cards.length; idx++) {
        if (!cards[idx].up || !runOk(col, idx)) continue;
        for (var d = 0; d < 7; d++) {
          if (d === col) continue;
          if (!canStack(cards[idx], 't' + d)) continue;
          var frees = idx > 0 && !cards[idx - 1].up;
          var emptiesCol = idx === 0;
          var pointless = emptiesCol && !G.tab[d].length;      // king shuffling between holes
          if (pointless) continue;
          var mv = { from: 't' + col, idx: idx, to: 't' + d, rank: frees ? 3 : (emptiesCol ? 1 : 2) };
          if (!best || mv.rank > best.rank) best = mv;
        }
        break; // only the longest legal run per column matters most
      }
    }
    if (best) return best;
    // waste -> tableau
    c = top(G.waste);
    if (c) for (var t = 0; t < 7; t++) if (canStack(c, 't' + t)) return { from: 'w', idx: G.waste.length - 1, to: 't' + t };
    if (G.stock.length || G.waste.length > 1) return { from: 'stock' };
    return null;
  }

  function hint() {
    if (!G || G.over) return;
    if (G.hintsLeft <= 0) { CG.toast({ e: '🙈', title: 'Out of hints', sub: 'Three per deal — you’ve got this.' }); return; }
    var h = findHint();
    if (!h) { CG.toast({ e: '🤷', title: 'No moves left', sub: 'Try a new deal or undo a few steps.' }); return; }
    G.hintsLeft--; G.hintUsed++;
    render();
    if (h.from === 'stock') {
      var sEl = root.querySelector('[data-pile="stock"]');
      if (sEl) { sEl.classList.add('hint'); setTimeout(function () { sEl.classList.remove('hint'); }, 1300); }
      CG.toast({ e: '💡', title: 'Draw a card', sub: 'Nothing on the board right now.' });
      return;
    }
    var a = root.querySelector('[data-pile="' + h.from + '"][data-idx="' + h.idx + '"]');
    var b = root.querySelector('[data-pile="' + h.to + '"]');
    [a, b].forEach(function (n) {
      if (!n) return;
      n.classList.add('hint');
      setTimeout(function () { n.classList.remove('hint'); }, 1600);
    });
  }

  /* ---------------- win / lose ---------------- */
  function checkWin() {
    if (G.over) return false;
    var done = G.found.reduce(function (n, f) { return n + f.length; }, 0);
    if (done < 52) return false;
    G.over = true; G.won = true; stopTimer();
    CG.sfx.win();

    var secs = G.elapsed;
    var mode = MODES[G.mode];
    var xp = mode.xp;
    var bonus = [];
    if (secs && secs < 180) { xp += 40; bonus.push('Under 3 min +40'); }
    else if (secs && secs < 300) { xp += 20; bonus.push('Under 5 min +20'); }
    if (G.undoCount === 0 && G.hintUsed === 0) { xp += 35; bonus.push('No undo / no hints +35'); }
    if (G.seed) { xp += 50; bonus.push('Daily deal +50'); }

    CG.recordResult({
      id: 'solitaire', won: true, seconds: secs, score: G.score, xp: xp,
      reason: 'Solitaire — ' + mode.label, daily: G.seed ? G.seed : null,
      flags: {
        sol_draw3_win: G.mode === 'draw3',
        sol_pure_win: G.undoCount === 0 && G.hintUsed === 0
      }
    });
    CG.modal({
      e: '🏆', title: 'You cleared the table!',
      text: bonus.length ? bonus.join(' · ') : 'Nicely played.',
      rows: [['Time', CG.fmtTime(secs)], ['Moves', G.moves], ['Score', G.score], ['XP earned', '+' + xp]],
      actions: [
        { label: 'Play again', cls: 'primary', fn: function () { start(G.mode, null); } },
        { label: 'Back to games', fn: function () { location.hash = '#/hub'; } }
      ]
    });
    return true;
  }

  function timeOut() {
    G.over = true; stopTimer(); CG.sfx.bad();
    CG.recordResult({ id: 'solitaire', won: false, seconds: SPEEDRUN_SECS, score: G.score, xp: 10, reason: 'Speedrun attempt' });
    CG.modal({
      e: '⏰', title: 'Time!', text: 'The 5 minutes ran out — so close.',
      rows: [['Cards home', G.found.reduce(function (n, f) { return n + f.length; }, 0) + ' / 52'], ['Moves', G.moves]],
      actions: [
        { label: 'Try again', cls: 'primary', fn: function () { start('speedrun', null); } },
        { label: 'Switch to Draw 1', fn: function () { start('draw1', null); } }
      ]
    });
  }

  /* ---------------- timer ---------------- */
  function startTimer() {
    if (G.started) return;
    G.started = Date.now();
    tick = setInterval(function () {
      if (!G || G.over) return;
      G.elapsed = Math.floor((Date.now() - G.started) / 1000);
      paintStats();
      if (G.timed && G.elapsed >= SPEEDRUN_SECS) timeOut();
    }, 500);
  }
  function stopTimer() { if (tick) { clearInterval(tick); tick = null; } }

  /* ---------------- view ---------------- */
  function start(modeKey, seed) {
    stopTimer(); measuredAt = -1;
    G = newGame(modeKey, seed);
    render();
    if (seed) CG.toast({ e: '📅', title: 'Daily deal', sub: 'Same cards for everyone today · +50 XP' });
  }

  function paintStats() {
    if (!root || !G) return;
    var t = root.querySelector('#sol-time'), m = root.querySelector('#sol-moves'), s = root.querySelector('#sol-score');
    if (t) t.textContent = G.timed ? CG.fmtTime(Math.max(0, SPEEDRUN_SECS - G.elapsed)) : CG.fmtTime(G.elapsed);
    if (m) m.textContent = G.moves;
    if (s) s.textContent = G.score;
    var d = root.querySelector('#sol-deal'), v = root.querySelector('#sol-verdict');
    if (d) d.textContent = G.seed ? 'Daily' : ('#' + G.deal);
    if (v) {
      // say plainly whether this deal is known to be winnable
      var vd = G.verdict;
      if (vd && vd.result === 'solved') { v.textContent = 'Winnable'; v.className = 'rating r-easy'; }
      else if (vd === 'wild') { v.textContent = 'Unchecked'; v.className = 'rating r-hard'; }
      else if (vd === 'unchecked') { v.textContent = 'Unchecked'; v.className = 'rating r-hard'; }
      else { v.textContent = 'Deal'; v.className = ''; }
    }
  }

  /* ---------------- view ----------------
     One HTML string per render, card offsets carried on CSS variables, so
     a move costs a single parse instead of rebuilding 52 elements. */
  function cardHtml(c, pileKey, idx, extra) {
    if (!c.up) {
      return '<div class="card down" data-c="' + c.k + '"' +
             (pileKey ? ' data-pile="' + pileKey + '" data-idx="' + idx + '"' : '') +
             (extra ? ' style="' + extra + '"' : '') + '></div>';
    }
    return '<div class="card playable' + (isRed(c) ? ' red' : '') +
      '" data-c="' + c.k + '" data-pile="' + pileKey + '" data-idx="' + idx + '"' +
      (extra ? ' style="' + extra + '"' : '') +
      ' aria-label="' + RANKS[c.r] + SUITS[c.s] + '">' +
      '<div class="corner"><b>' + RANKS[c.r] + '</b><i>' + SUITS[c.s] + '</i></div>' +
      '<div class="pip">' + SUITS[c.s] + '</div></div>';
  }

  function render() {
    if (!root || !G) return;
    var board = root.querySelector('#sol-board');
    var narrow = window.innerWidth < 860;
    var upStep = narrow ? 0.58 : 0.46, downStep = narrow ? 0.26 : 0.21;   // in card widths
    var fan = narrow ? 7 : 13, i, f, tc;

    /* stock, waste, gap, four foundations */
    var h = '<div class="row-top"><div class="pile slot stockpile" data-pile="stock">';
    h += G.stock.length ? cardHtml(G.stock[G.stock.length - 1], '', -1, '')
                        : '<div class="stock-empty">' + (G.waste.length ? '\u21BB' : '\u00D7') + '</div>';
    h += '</div><div class="pile" data-pile="w">';
    var show = G.waste.slice(-3);
    for (i = 0; i < show.length; i++) {
      var wi = G.waste.length - show.length + i;
      h += cardHtml(show[i], 'w', wi, 'left:' + (i * fan) + '%;z-index:' + (10 + i));
    }
    h += '</div><div></div>';
    for (f = 0; f < 4; f++) {
      tc = top(G.found[f]);
      h += '<div class="pile slot found' + (tc ? ' filled' : '') + '" data-pile="f' + f + '" data-suit="' + SUITS[f] + '">';
      if (tc) h += cardHtml(tc, 'f' + f, G.found[f].length - 1);
      h += '</div>';
    }
    h += '</div><div class="tableau">';
    for (var col = 0; col < 7; col++) {
      var cards = G.tab[col], y = 0, tops = [];
      for (i = 0; i < cards.length; i++) { tops.push(y); y += cards[i].up ? upStep : downStep; }
      h += '<div class="pile col' + (cards.length ? '' : ' slot') + '" data-pile="t' + col +
           '" style="--fmax:' + (tops.length ? tops[tops.length - 1].toFixed(3) : 0) + '">';
      for (i = 0; i < cards.length; i++) {
        h += cardHtml(cards[i], 't' + col, i, '--f:' + tops[i].toFixed(3) + ';z-index:' + (i + 1));
      }
      h += '</div>';
    }
    board.innerHTML = h + '</div>';
    if (measuredAt < 0) {                  // first paint and after a resize only
      var p0 = board.querySelector('.tableau .pile');
      if (p0) {
        var cw = p0.clientWidth;
        root.style.setProperty('--card-w', cw + 'px');
        root.style.setProperty('--card-h', (cw * 1.4) + 'px');
        measuredAt = 1;
      }
    }

    paintStats();
    var af = root.querySelector('#sol-auto'); if (af) af.disabled = !canAutoFinish();
    var un = root.querySelector('#sol-undo'); if (un) un.disabled = !G.undos.length || G.over;
    var hn = root.querySelector('#sol-hint'); if (hn) hn.textContent = '\uD83D\uDCA1 Hint (' + G.hintsLeft + ')';
  }

  var resizeTimer = null;
  function onResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { measuredAt = -1; render(); }, 120);
  }
  function onBoardClick(ev) {                 // the stock is the one pile you still click
    var p = ev.target.closest ? ev.target.closest('[data-pile="stock"]') : null;
    if (p) drawStock();
  }

  /* ---------------- input: drag, or one smart tap ---------------- */
  function cardOf(pileKey, idx) {
    var p = pileRef(pileKey);
    return p ? p[idx] : null;
  }
  function tableauTargets(card, fromKey) {
    var out = [];
    for (var d = 0; d < 7; d++) {
      var key = 't' + d;
      if (key === fromKey) continue;
      if (canStack(card, key)) out.push(key);
    }
    return out;
  }

  // one tap = the move you almost certainly meant
  function smartMove(fromKey, idx) {
    if (G.over) return false;
    var card = cardOf(fromKey, idx), len = 1, i;
    if (!card || !card.up) return false;
    if (fromKey[0] === 't') {
      if (!runOk(+fromKey[1], idx)) return false;
      len = G.tab[+fromKey[1]].length - idx;
    } else if (fromKey === 'w' && idx !== G.waste.length - 1) return false;

    if (len === 1) for (i = 0; i < 4; i++) if (canStack(card, 'f' + i)) return doMove(fromKey, idx, 'f' + i);
    // stack onto a real card only; moving into an empty column is a drag
    var opts = tableauTargets(card, fromKey);
    for (i = 0; i < opts.length; i++) {
      if (G.tab[+opts[i][1]].length) return doMove(fromKey, idx, opts[i]);
    }
    return false;
  }

  function dndApi() {
    return {
      dragInfo: function (cardEl) {
        if (!G || G.over) return null;
        var key = cardEl.dataset.pile;
        if (!key || key[0] === 'f') return null;
        var idx = +cardEl.dataset.idx;
        var card = cardOf(key, idx);
        if (!card || !card.up) return null;
        if (key === 'w') {
          if (idx !== G.waste.length - 1) return null;
          return { pile: key, idx: idx, nodes: [cardEl] };
        }
        if (!runOk(+key[1], idx)) return null;
        var nodes = [], all = root.querySelectorAll('[data-pile="' + key + '"]');
        for (var i = 0; i < all.length; i++) if (+all[i].dataset.idx >= idx) nodes.push(all[i]);
        return { pile: key, idx: idx, nodes: nodes };
      },
      validTargets: function (info) {
        var card = cardOf(info.pile, info.idx), out = [], i;
        if (!card) return out;
        if (info.nodes.length === 1) for (i = 0; i < 4; i++) if (canStack(card, 'f' + i)) out.push('f' + i);
        return out.concat(tableauTargets(card, info.pile));
      },
      drop: function (info, destKey) {
        var moved = cardOf(info.pile, info.idx);
        var before = CG.flipCapture(root);
        if (moved) delete before[moved.k];      // it is already where the pointer left it
        if (!doMove(info.pile, info.idx, destKey)) return false;
        render(); CG.flipPlay(root, before); checkWin(); return true;
      },
      tap: function (pile, idx) {
        var before = CG.flipCapture(root);
        if (!smartMove(pile, idx)) return false;
        render(); CG.flipPlay(root, before); checkWin(); return true;
      }
    };
  }

  function onKey(ev) {
    if (!G) return;
    if (ev.key === ' ') { ev.preventDefault(); drawStock(); }
    else if (ev.key === 'u' || (ev.ctrlKey && ev.key === 'z')) { ev.preventDefault(); undo(); }
    else if (ev.key === 'h') hint();
    else if (ev.key === 'a' && canAutoFinish()) autoFinish();
    else if (ev.key === 'n') start(G.mode, null);
  }

  // dev helper: open index.html?dev=1 to poke at the live game from the console
  if (location.search.indexOf('dev=1') >= 0) {
    window.__sol = { state: function () { return G; }, render: render, win: checkWin };
  }

  /* ---------------- registration ---------------- */
  CG.register({
    id: 'solitaire',
    name: 'Klondike Solitaire',
    icon: '\u2660\uFE0F',
    tagline: 'The classic. Three modes, daily deals, zero ads.',
    mount: function (view) {
      root = view;
      var mode = (CG.state.flags.solMode && MODES[CG.state.flags.solMode]) ? CG.state.flags.solMode : 'draw1';

      view.innerHTML =
        '<div class="gamebar">' +
          '<h2>\u2660\uFE0F Solitaire</h2>' +
          '<div class="seg" id="sol-modes"></div>' +
          '<span id="sol-diff"></span>' +
          '<button class="btn primary" id="sol-new">New deal</button>' +
          '<button class="btn" id="sol-daily">\uD83D\uDCC5 Daily</button>' +
          '<button class="btn" id="sol-undo">\u21A9 Undo</button>' +
          '<button class="btn" id="sol-hint">\uD83D\uDCA1 Hint (3)</button>' +
          '<button class="btn" id="sol-auto">\u2B07 Auto-finish</button>' +
          '<div class="spacer"></div>' +
          '<div class="stat"><b id="sol-deal">#1</b><span id="sol-verdict">Deal</span></div>' +
          '<div class="stat"><b id="sol-time">0:00</b><span>Time</span></div>' +
          '<div class="stat"><b id="sol-moves">0</b><span>Moves</span></div>' +
          '<div class="stat"><b id="sol-score">0</b><span>Score</span></div>' +
        '</div>' +
        '<div class="board" id="sol-board"></div>';

      var dbox = view.querySelector('#sol-diff');
      if (dbox) dbox.appendChild(CG.difficultySlider('solitaire', function () { start(mode, null); }));

      var seg = view.querySelector('#sol-modes');
      Object.keys(MODES).forEach(function (k) {
        var b = CG.el('button', k === mode ? 'on' : '', MODES[k].label);
        b.title = MODES[k].desc;
        b.onclick = function () {
          CG.state.flags.solMode = k; CG.save();
          seg.querySelectorAll('button').forEach(function (x) { x.classList.remove('on'); });
          b.classList.add('on');
          start(k, null);
        };
        seg.appendChild(b);
      });

      view.querySelector('#sol-new').onclick = function () { start(G ? G.mode : mode, null); };
      view.querySelector('#sol-daily').onclick = function () {
        var key = CG.todayKey();
        if (CG.state.dailyDone['sol-' + key]) CG.toast({ e: '\u2705', title: 'Daily already cleared', sub: 'Replaying for fun — no bonus XP.' });
        start('draw1', 'sol-' + key);
      };
      view.querySelector('#sol-undo').onclick = undo;
      view.querySelector('#sol-hint').onclick = hint;
      view.querySelector('#sol-auto').onclick = autoFinish;

      detachDnd = CG.dnd.attach(view, dndApi());
      document.addEventListener('keydown', onKey);
      window.addEventListener('resize', onResize);
      view.addEventListener('click', onBoardClick);

      start(mode, null);
    },
    unmount: function () {
      stopTimer();
      if (detachDnd) { detachDnd(); detachDnd = null; }
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      G = null; root = null;
    }
  });
})();
