/* ============================================================
   Minesweeper
   Difficulties: Beginner · Intermediate · Expert · Custom
   Modes: Classic · Blitz (clock pressure, bonus XP) · Zen (no
   loss — mistakes just cost you a life) · Daily (seeded board)
   First click is always safe. Chord with double-click.
   ============================================================ */
(function () {
  'use strict';

  var LEVELS = {
    beginner:     { label: 'Beginner',     w: 9,  h: 9,  m: 10, xp: 30 },
    intermediate: { label: 'Intermediate', w: 16, h: 16, m: 40, xp: 70 },
    expert:       { label: 'Expert',       w: 30, h: 16, m: 99, xp: 130 },
    custom:       { label: 'Custom',       w: 12, h: 12, m: 22, xp: 50 }
  };
  var MODES = {
    classic: { label: 'Classic', desc: 'One mistake and it’s over.' },
    blitz:   { label: 'Blitz',   desc: 'Clear it fast — big time bonus, no safety net.' },
    zen:     { label: 'Zen',     desc: 'Three lives, no timer pressure. Half XP.' }
  };

  var B = null, tick = null, root = null;

  function newBoard(levelKey, modeKey, seed) {
    var L = LEVELS[levelKey];
    return {
      level: levelKey, mode: modeKey, seed: seed || null,
      w: L.w, h: L.h, mines: L.m,
      cells: [],            // {mine, open, flag, n}
      placed: false, over: false, won: false,
      opened: 0, flags: 0, lives: modeKey === 'zen' ? 3 : 1,
      started: 0, elapsed: 0, flagsUsed: 0
    };
  }
  function idx(b, x, y) { return y * b.w + x; }
  function inB(b, x, y) { return x >= 0 && y >= 0 && x < b.w && y < b.h; }
  function cell(b, x, y) { return b.cells[idx(b, x, y)]; }

  function countAll(b) {
    for (var yy = 0; yy < b.h; yy++) for (var xx = 0; xx < b.w; xx++) {
      var c = cell(b, xx, yy);
      if (c.mine) { c.n = 0; continue; }
      var n = 0;
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        if (inB(b, xx + dx, yy + dy) && cell(b, xx + dx, yy + dy).mine) n++;
      }
      c.n = n;
    }
  }
  function emptyCells(b) {
    var n = b.w * b.h, out = [];
    for (var i = 0; i < n; i++) out.push({ mine: false, open: false, flag: false, n: 0 });
    return out;
  }
  function scatter(b, spots, rand) {
    CG.shuffle(spots, rand);
    var count = Math.min(b.mines, spots.length);
    for (var i = 0; i < count; i++) b.cells[spots[i]].mine = true;
    b.mines = count;
    countAll(b);
    b.placed = true;
  }

  // daily board: the mines are fixed by the seed before anyone touches it,
  // so every player gets the identical board no matter where they click first
  function buildSeeded(b) {
    b.cells = emptyCells(b);
    var spots = [];
    for (var i = 0; i < b.w * b.h; i++) spots.push(i);
    scatter(b, spots, CG.rngFor(b.seed));
  }
  // ...and if that first click lands on a mine, the mine steps aside, deterministically
  function relocateMine(b, from) {
    for (var j = 0; j < b.cells.length; j++) {
      if (j !== from && !b.cells[j].mine) {
        b.cells[from].mine = false;
        b.cells[j].mine = true;
        countAll(b);
        return;
      }
    }
  }

  // ordinary board: mines avoid the first click and its neighbours entirely
  function build(b, safeX, safeY) {
    b.cells = emptyCells(b);
    var spots = [];
    for (var i = 0; i < b.w * b.h; i++) {
      var x = i % b.w, y = Math.floor(i / b.w);
      if (Math.abs(x - safeX) <= 1 && Math.abs(y - safeY) <= 1) continue;
      spots.push(i);
    }
    scatter(b, spots, Math.random);
  }

  function open(x, y) {
    if (B.over || !inB(B, x, y)) return;
    if (!B.placed) { build(B, x, y); startTimer(); }
    else if (!B.started) {
      if (B.seed && cell(B, x, y).mine) relocateMine(B, idx(B, x, y));
      startTimer();
    }
    var c = cell(B, x, y);
    if (c.open || c.flag) return;

    if (c.mine) {
      c.open = true;
      B.lives--;
      if (B.lives > 0) {
        c.flag = true; c.open = false; B.flags++;
        CG.sfx.bad();
        CG.toast({ e: '💔', title: 'Mine! (' + B.lives + ' ' + (B.lives === 1 ? 'life' : 'lives') + ' left)', sub: 'Flagged it for you — keep going.' });
        render(); return;
      }
      return lose(x, y);
    }

    // flood fill, iterative
    var stack = [[x, y]];
    while (stack.length) {
      var p = stack.pop(), cx = p[0], cy = p[1];
      if (!inB(B, cx, cy)) continue;
      var cc = cell(B, cx, cy);
      if (cc.open || cc.flag || cc.mine) continue;
      cc.open = true; B.opened++;
      if (cc.n === 0) {
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          stack.push([cx + dx, cy + dy]);
        }
      }
    }
    CG.sfx.tap();
    render();
    checkWin();
  }

  function flag(x, y) {
    if (B.over || !inB(B, x, y)) return;
    var c = cell(B, x, y);
    if (c.open) return;
    c.flag = !c.flag;
    B.flags += c.flag ? 1 : -1;
    if (c.flag) B.flagsUsed++;
    CG.sfx.flip();
    render();
  }

  // double-click a number with the right flag count -> open its neighbours
  function chord(x, y) {
    if (B.over) return;
    var c = cell(B, x, y);
    if (!c.open || !c.n) return;
    var f = 0, dx, dy;
    for (dy = -1; dy <= 1; dy++) for (dx = -1; dx <= 1; dx++) {
      if (inB(B, x + dx, y + dy) && cell(B, x + dx, y + dy).flag) f++;
    }
    if (f !== c.n) return;
    for (dy = -1; dy <= 1; dy++) for (dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      if (inB(B, x + dx, y + dy)) {
        var t = cell(B, x + dx, y + dy);
        if (!t.flag && !t.open) open(x + dx, y + dy);
        if (B.over) return;
      }
    }
  }

  function lose(bx, by) {
    B.over = true; stopTimer(); CG.sfx.bad();
    B.cells.forEach(function (c) { if (c.mine) c.open = true; });
    if (bx != null) cell(B, bx, by).boom = true;
    render();
    CG.recordResult({ id: 'minesweeper', won: false, seconds: B.elapsed, xp: 8, reason: 'Minesweeper attempt' });
    CG.modal({
      e: '💥', title: 'Boom.',
      text: 'That one was a mine. ' + (B.mode === 'classic' ? 'Zen mode gives you three lives if you want a softer ride.' : ''),
      rows: [['Revealed', B.opened + ' / ' + (B.w * B.h - B.mines)], ['Time', CG.fmtTime(B.elapsed)]],
      actions: [
        { label: 'Again', cls: 'primary', fn: function () { start(B.level, B.mode, null); } },
        { label: 'Back to games', fn: function () { location.hash = '#/hub'; } }
      ]
    });
  }

  function checkWin() {
    if (B.over) return false;
    if (B.opened < B.w * B.h - B.mines) return false;
    B.over = true; B.won = true; stopTimer(); CG.sfx.win();
    B.cells.forEach(function (c) { if (c.mine && !c.flag) { c.flag = true; } });
    render();

    var L = LEVELS[B.level], secs = B.elapsed;
    var xp = L.xp, bonus = [];
    if (B.mode === 'blitz') {
      var par = L.w * L.h / 4;                      // rough par in seconds
      if (secs < par) { xp = Math.round(xp * 1.8); bonus.push('Blitz par beaten ×1.8'); }
      else { xp = Math.round(xp * 1.2); bonus.push('Blitz ×1.2'); }
    }
    if (B.mode === 'zen') { xp = Math.round(xp * 0.5); bonus.push('Zen ×0.5'); }
    if (B.flagsUsed === 0) { xp += 25; bonus.push('No flags +25'); }
    if (B.seed) { xp += 50; bonus.push('Daily board +50'); }

    CG.recordResult({
      id: 'minesweeper', won: true, seconds: secs, xp: xp,
      reason: 'Minesweeper — ' + L.label, daily: B.seed || null,
      flags: {
        ms_expert_win: B.level === 'expert' && B.mode !== 'zen',
        ms_noflag_win: B.flagsUsed === 0
      }
    });
    CG.modal({
      e: '🚩', title: 'Board cleared!',
      text: bonus.length ? bonus.join(' · ') : 'Clean sweep.',
      rows: [['Time', CG.fmtTime(secs)], ['Size', B.w + '×' + B.h + ' · ' + B.mines + ' mines'], ['XP earned', '+' + xp]],
      actions: [
        { label: 'Again', cls: 'primary', fn: function () { start(B.level, B.mode, null); } },
        { label: 'Back to games', fn: function () { location.hash = '#/hub'; } }
      ]
    });
    return true;
  }

  function startTimer() {
    if (B.started) return;
    B.started = Date.now();
    tick = setInterval(function () {
      if (!B || B.over) return;
      B.elapsed = Math.floor((Date.now() - B.started) / 1000);
      paintStats();
    }, 500);
  }
  function stopTimer() { if (tick) { clearInterval(tick); tick = null; } }

  function paintStats() {
    if (!root || !B) return;
    var t = root.querySelector('#ms-time'), m = root.querySelector('#ms-mines'), l = root.querySelector('#ms-lives');
    if (t) t.textContent = CG.fmtTime(B.elapsed);
    if (m) m.textContent = Math.max(0, (B.placed ? B.mines : LEVELS[B.level].m) - B.flags);
    if (l) l.textContent = B.mode === 'zen' ? '❤️'.repeat(Math.max(0, B.lives)) : '—';
  }

  function render() {
    if (!root || !B) return;
    var wrap = root.querySelector('#ms-grid');
    var size = Math.max(22, Math.min(42, Math.floor((Math.min(window.innerWidth - 60, 1100)) / B.w) - 3));
    wrap.style.setProperty('--cell', size + 'px');
    wrap.style.gridTemplateColumns = 'repeat(' + B.w + ', ' + size + 'px)';
    var html = '';
    for (var y = 0; y < B.h; y++) {
      for (var x = 0; x < B.w; x++) {
        var c = B.placed ? cell(B, x, y) : { open: false, flag: false, n: 0 };
        var cls = 'cell', txt = '';
        if (c.flag && !c.open) { cls += ' flag'; txt = '🚩'; }
        else if (c.open) {
          cls += ' open';
          if (c.mine) { cls += c.boom ? ' mine' : ' wrong'; txt = '💣'; }
          else if (c.n) { cls += ' n' + c.n; txt = c.n; }
        }
        html += '<button class="' + cls + '" data-x="' + x + '" data-y="' + y + '">' + txt + '</button>';
      }
    }
    wrap.innerHTML = html;
    paintStats();
  }

  function start(levelKey, modeKey, seed) {
    stopTimer();
    if (levelKey === 'custom') {
      LEVELS.custom.w = clamp(+(root.querySelector('#ms-w') || {}).value || 12, 5, 40);
      LEVELS.custom.h = clamp(+(root.querySelector('#ms-h') || {}).value || 12, 5, 24);
      var maxM = LEVELS.custom.w * LEVELS.custom.h - 10;
      LEVELS.custom.m = clamp(+(root.querySelector('#ms-m') || {}).value || 22, 1, maxM);
      LEVELS.custom.xp = Math.round(20 + LEVELS.custom.m * 1.1);
    }
    B = newBoard(levelKey, modeKey, seed);
    if (seed) buildSeeded(B);
    render();
    if (seed) CG.toast({ e: '📅', title: 'Daily board', sub: 'Same mines for everyone today · +50 XP' });
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  function onDown(ev) {
    var b = ev.target.closest ? ev.target.closest('.cell') : null;
    if (!b) return;
    if (ev.button === 2 || ev.button === 1) { ev.preventDefault(); flag(+b.dataset.x, +b.dataset.y); }
  }
  function onClick(ev) {
    var b = ev.target.closest ? ev.target.closest('.cell') : null;
    if (!b) return;
    var x = +b.dataset.x, y = +b.dataset.y;
    if (flagMode) flag(x, y); else open(x, y);
  }
  function onDbl(ev) {
    var b = ev.target.closest ? ev.target.closest('.cell') : null;
    if (!b) return;
    chord(+b.dataset.x, +b.dataset.y);
  }
  function onCtx(ev) {
    if (ev.target.closest && ev.target.closest('.ms-grid')) ev.preventDefault();
  }

  // long-press to flag on touch
  var pressTimer = null, flagMode = false;
  function onTouchStart(ev) {
    var b = ev.target.closest ? ev.target.closest('.cell') : null;
    if (!b) return;
    pressTimer = setTimeout(function () {
      flag(+b.dataset.x, +b.dataset.y);
      pressTimer = 'done';
    }, 380);
  }
  function onTouchEnd(ev) {
    if (pressTimer === 'done') { ev.preventDefault(); pressTimer = null; return; }
    if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
  }

  CG.register({
    id: 'minesweeper',
    name: 'Minesweeper',
    icon: '\uD83D\uDCA3',
    tagline: 'Four sizes, three modes, a safe first click and no nonsense.',
    mount: function (view) {
      root = view;
      view.innerHTML =
        '<div class="gamebar">' +
          '<h2>\uD83D\uDCA3 Minesweeper</h2>' +
          '<select id="ms-level"></select>' +
          '<div class="seg" id="ms-modes"></div>' +
          '<button class="btn primary" id="ms-new">New board</button>' +
          '<button class="btn" id="ms-daily">\uD83D\uDCC5 Daily</button>' +
          '<button class="btn" id="ms-flagmode" title="Tap-to-flag (or just right-click / long-press)">\uD83D\uDEA9 Flag mode: off</button>' +
          '<div class="spacer"></div>' +
          '<div class="stat"><b id="ms-mines">10</b><span>Mines</span></div>' +
          '<div class="stat"><b id="ms-time">0:00</b><span>Time</span></div>' +
          '<div class="stat"><b id="ms-lives">\u2014</b><span>Lives</span></div>' +
        '</div>' +
        '<div id="ms-custom" style="display:none;margin:-6px 0 14px;gap:8px;align-items:center" class="gamebar">' +
          '<span class="empty-note">Width</span><input type="number" id="ms-w" value="12" min="5" max="40" style="width:76px">' +
          '<span class="empty-note">Height</span><input type="number" id="ms-h" value="12" min="5" max="24" style="width:76px">' +
          '<span class="empty-note">Mines</span><input type="number" id="ms-m" value="22" min="1" max="300" style="width:76px">' +
          '<button class="btn" id="ms-apply">Apply</button>' +
        '</div>' +
        '<div class="ms-wrap"><div class="ms-grid" id="ms-grid"></div></div>' +
        '<p class="empty-note" style="margin-top:18px;text-align:center">Left-click reveals · right-click (or long-press) flags · double-click a number to clear around it.</p>';

      var selLvl = view.querySelector('#ms-level');
      Object.keys(LEVELS).forEach(function (k) {
        var o = document.createElement('option');
        o.value = k;
        o.textContent = LEVELS[k].label + (k === 'custom' ? '' : ' · ' + LEVELS[k].w + '×' + LEVELS[k].h + ' · ' + LEVELS[k].m);
        selLvl.appendChild(o);
      });
      var savedLvl = CG.state.flags.msLevel || 'beginner';
      var savedMode = CG.state.flags.msMode || 'classic';
      selLvl.value = savedLvl;
      selLvl.onchange = function () {
        CG.state.flags.msLevel = selLvl.value; CG.save();
        view.querySelector('#ms-custom').style.display = selLvl.value === 'custom' ? 'flex' : 'none';
        start(selLvl.value, currentMode(), null);
      };
      view.querySelector('#ms-custom').style.display = savedLvl === 'custom' ? 'flex' : 'none';

      var seg = view.querySelector('#ms-modes');
      Object.keys(MODES).forEach(function (k) {
        var b = CG.el('button', k === savedMode ? 'on' : '', MODES[k].label);
        b.dataset.mode = k; b.title = MODES[k].desc;
        b.onclick = function () {
          CG.state.flags.msMode = k; CG.save();
          seg.querySelectorAll('button').forEach(function (x) { x.classList.remove('on'); });
          b.classList.add('on');
          start(selLvl.value, k, null);
        };
        seg.appendChild(b);
      });
      function currentMode() {
        var on = seg.querySelector('button.on');
        return on ? on.dataset.mode : 'classic';
      }

      view.querySelector('#ms-new').onclick = function () { start(selLvl.value, currentMode(), null); };
      view.querySelector('#ms-apply').onclick = function () { start('custom', currentMode(), null); };
      view.querySelector('#ms-daily').onclick = function () {
        var key = 'ms-' + CG.todayKey();
        if (CG.state.dailyDone[key]) CG.toast({ e: '\u2705', title: 'Daily already cleared', sub: 'Replaying for fun — no bonus XP.' });
        selLvl.value = 'intermediate';
        start('intermediate', 'classic', key);
      };
      var fm = view.querySelector('#ms-flagmode');
      fm.onclick = function () {
        flagMode = !flagMode;
        fm.textContent = '\uD83D\uDEA9 Flag mode: ' + (flagMode ? 'ON' : 'off');
        fm.classList.toggle('primary', flagMode);
      };

      if (location.search.indexOf('dev=1') >= 0) window.__ms = { state: function () { return B; } };

      view.addEventListener('click', onClick);
      view.addEventListener('dblclick', onDbl);
      view.addEventListener('mousedown', onDown);
      view.addEventListener('contextmenu', onCtx);
      view.addEventListener('touchstart', onTouchStart, { passive: true });
      view.addEventListener('touchend', onTouchEnd);
      window.addEventListener('resize', render);

      flagMode = false;
      start(savedLvl, savedMode, null);
    },
    unmount: function () {
      stopTimer();
      window.removeEventListener('resize', render);
      B = null; root = null;
    }
  });
})();
