/* ============================================================
   2048 — the third game, and the template for adding more.
   Modes: Classic 4×4 · Tiny 3×3 (brutal) · Big 5×5 (roomy)
   Arrow keys / WASD / swipe. One undo per move.
   ============================================================ */
(function () {
  'use strict';

  var SIZES = {
    tiny:    { label: 'Tiny 3\u00D73',  n: 3, xp: 1.4 },
    classic: { label: 'Classic 4\u00D74', n: 4, xp: 1.0 },
    big:     { label: 'Big 5\u00D75',   n: 5, xp: 0.7 }
  };

  var T = null, root = null, prev = null;

  function newGame(sizeKey) {
    var n = SIZES[sizeKey].n;
    var t = { size: sizeKey, n: n, g: [], score: 0, best: CG.game('twenty48').best || 0, over: false, won: false, moves: 0, popped: {} };
    for (var i = 0; i < n * n; i++) t.g.push(0);
    addTile(t); addTile(t);
    return t;
  }
  function addTile(t) {
    var free = [];
    for (var i = 0; i < t.g.length; i++) if (!t.g[i]) free.push(i);
    if (!free.length) return false;
    var i2 = free[Math.floor(Math.random() * free.length)];
    t.g[i2] = Math.random() < 0.9 ? 2 : 4;
    t.popped[i2] = true;
    return true;
  }

  function slide(t, dir) {
    // dir: 0 left, 1 up, 2 right, 3 down
    var n = t.n, moved = false, gained = 0;
    var lines = [];
    for (var i = 0; i < n; i++) {
      var line = [];
      for (var j = 0; j < n; j++) {
        var x, y;
        if (dir === 0) { x = j; y = i; }
        else if (dir === 2) { x = n - 1 - j; y = i; }
        else if (dir === 1) { x = i; y = j; }
        else { x = i; y = n - 1 - j; }
        line.push({ x: x, y: y, v: t.g[y * n + x] });
      }
      lines.push(line);
    }
    lines.forEach(function (line) {
      var vals = line.map(function (c) { return c.v; }).filter(function (v) { return v; });
      var out = [];
      for (var k = 0; k < vals.length; k++) {
        if (k + 1 < vals.length && vals[k] === vals[k + 1]) {
          out.push(vals[k] * 2); gained += vals[k] * 2; k++;
        } else out.push(vals[k]);
      }
      while (out.length < line.length) out.push(0);
      line.forEach(function (c, k2) {
        if (t.g[c.y * t.n + c.x] !== out[k2]) moved = true;
        t.g[c.y * t.n + c.x] = out[k2];
      });
    });
    if (moved) { t.score += gained; t.moves++; }
    return moved;
  }

  function maxTile(t) { return Math.max.apply(null, t.g); }
  function canMove(t) {
    for (var i = 0; i < t.g.length; i++) if (!t.g[i]) return true;
    for (var y = 0; y < t.n; y++) for (var x = 0; x < t.n; x++) {
      var v = t.g[y * t.n + x];
      if (x + 1 < t.n && t.g[y * t.n + x + 1] === v) return true;
      if (y + 1 < t.n && t.g[(y + 1) * t.n + x] === v) return true;
    }
    return false;
  }

  function move(dir) {
    if (!T || T.over) return;
    var before = JSON.stringify({ g: T.g, score: T.score, moves: T.moves });
    T.popped = {};
    if (!slide(T, dir)) return;
    prev = before;
    addTile(T);
    CG.sfx.tap();
    if (!T.won && maxTile(T) >= 2048) {
      T.won = true;
      CG.sfx.win();
      CG.recordResult({ id: 'twenty48', won: true, score: T.score, xp: 300, reason: '2048 reached!', flags: {} });
      CG.modal({
        e: '👑', title: '2048!', text: 'You actually did it. Keep sliding for a bigger score.',
        rows: [['Score', T.score], ['Moves', T.moves]],
        actions: [{ label: 'Keep going', cls: 'primary' }, { label: 'New game', fn: function () { start(T.size); } }]
      });
    }
    render();
    if (!canMove(T)) end();
  }

  function end() {
    T.over = true; CG.sfx.bad();
    var mult = SIZES[T.size].xp;
    var xp = Math.round(Math.min(220, (maxTile(T) / 8) * mult + T.score / 120));
    CG.recordResult({
      id: 'twenty48', won: T.won, score: T.score, xp: xp,
      reason: '2048 — best tile ' + maxTile(T)
    });
    CG.modal({
      e: '🧩', title: 'No moves left',
      text: 'Best tile this run: ' + maxTile(T) + '.',
      rows: [['Score', T.score], ['Moves', T.moves], ['All-time best tile', CG.game('twenty48').best], ['XP earned', '+' + xp]],
      actions: [
        { label: 'New game', cls: 'primary', fn: function () { start(T.size); } },
        { label: 'Back to games', fn: function () { location.hash = '#/hub'; } }
      ]
    });
  }

  function undo() {
    if (!prev || !T) return;
    var s = JSON.parse(prev);
    T.g = s.g; T.score = s.score; T.moves = s.moves; T.over = false;
    prev = null; CG.sfx.flip(); render();
  }

  function render() {
    if (!root || !T) return;
    var grid = root.querySelector('#tt-grid');
    grid.style.setProperty('--n', T.n);
    var html = '';
    for (var i = 0; i < T.g.length; i++) {
      var v = T.g[i];
      var cls = 'tile' + (v ? ' v' + Math.min(v, 2048) : '') + (v >= 1024 ? ' big' : '') + (T.popped[i] ? ' pop' : '');
      html += '<div class="' + cls + '">' + (v || '') + '</div>';
    }
    grid.innerHTML = html;
    var sc = root.querySelector('#tt-score'), bt = root.querySelector('#tt-best'), mv = root.querySelector('#tt-max');
    if (sc) sc.textContent = T.score;
    if (bt) bt.textContent = CG.game('twenty48').best || 0;
    if (mv) mv.textContent = maxTile(T);
    var u = root.querySelector('#tt-undo'); if (u) u.disabled = !prev;
  }

  function start(sizeKey) { prev = null; T = newGame(sizeKey); render(); }

  var KEYS = {
    ArrowLeft: 0, ArrowUp: 1, ArrowRight: 2, ArrowDown: 3,
    a: 0, w: 1, d: 2, s: 3, A: 0, W: 1, D: 2, S: 3
  };
  function onKey(ev) {
    if (ev.key === 'z' && prev) { undo(); return; }
    if (!(ev.key in KEYS)) return;
    ev.preventDefault();
    move(KEYS[ev.key]);
  }
  var tStart = null;
  function onTS(ev) { var t = ev.touches[0]; tStart = [t.clientX, t.clientY]; }
  function onTE(ev) {
    if (!tStart) return;
    var t = ev.changedTouches[0];
    var dx = t.clientX - tStart[0], dy = t.clientY - tStart[1];
    tStart = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 26) return;
    if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 2 : 0); else move(dy > 0 ? 3 : 1);
  }

  CG.register({
    id: 'twenty48',
    name: '2048',
    icon: '\uD83D\uDD22',
    tagline: 'Slide, merge, regret. Three board sizes and one undo.',
    mount: function (view) {
      root = view;
      var size = CG.state.flags.ttSize || 'classic';
      view.innerHTML =
        '<div class="gamebar">' +
          '<h2>\uD83D\uDD22 2048</h2>' +
          '<div class="seg" id="tt-sizes"></div>' +
          '<button class="btn primary" id="tt-new">New game</button>' +
          '<button class="btn" id="tt-undo">\u21A9 Undo</button>' +
          '<div class="spacer"></div>' +
          '<div class="stat"><b id="tt-score">0</b><span>Score</span></div>' +
          '<div class="stat"><b id="tt-max">2</b><span>Best tile</span></div>' +
          '<div class="stat"><b id="tt-best">0</b><span>Record</span></div>' +
        '</div>' +
        '<div class="tt-wrap"><div class="tt-grid" id="tt-grid"></div></div>' +
        '<p class="empty-note" style="margin-top:18px;text-align:center">Arrow keys or WASD · swipe on touch · <b>Z</b> undoes the last move.</p>';

      var seg = view.querySelector('#tt-sizes');
      Object.keys(SIZES).forEach(function (k) {
        var b = CG.el('button', k === size ? 'on' : '', SIZES[k].label);
        b.onclick = function () {
          CG.state.flags.ttSize = k; CG.save();
          seg.querySelectorAll('button').forEach(function (x) { x.classList.remove('on'); });
          b.classList.add('on');
          start(k);
        };
        seg.appendChild(b);
      });
      view.querySelector('#tt-new').onclick = function () { start(T ? T.size : size); };
      view.querySelector('#tt-undo').onclick = undo;

      document.addEventListener('keydown', onKey);
      view.addEventListener('touchstart', onTS, { passive: true });
      view.addEventListener('touchend', onTE);

      start(size);
    },
    unmount: function () {
      document.removeEventListener('keydown', onKey);
      T = null; root = null; prev = null;
    }
  });
})();
