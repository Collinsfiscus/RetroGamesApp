/* ============================================================
   Minesweeper
   Difficulties: Beginner · Intermediate · Expert · Custom
   Modes: Classic (untimed) · Blitz (real countdown, run out and you
   lose) · Zen (three lives) · Daily (seeded board, same for everyone)
   On a phone the big boards stand up tall instead of running off the
   side of the screen. First click is always safe; chord by double-click.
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
    classic: {
      label: 'Classic', lives: 1, xpMult: 1,
      desc: 'The normal game. Take as long as you like — the clock only keeps score. One mine ends it.'
    },
    blitz: {
      label: 'Blitz', lives: 1, xpMult: 1.8, countdown: true,
      desc: 'Same board, but against a countdown. Clear it before the clock runs out or you lose. Pays 1.8× XP, plus a bonus for every second left.'
    },
    zen: {
      label: 'Zen', lives: 3, xpMult: 0.5,
      desc: 'Three lives instead of one — hit a mine and it just gets flagged for you. No clock pressure, half XP.'
    }
  };
  // how long Blitz gives you: a comfortable pace, not a stunt
  function parFor(w, h, mines) { return Math.round(w * h * 0.85 + mines * 2); }

  // a phone is tall, not wide: stand the wide boards up rather than
  // running them off the edge. Square boards are left alone, so the
  // daily (Intermediate, 16x16) is the same board on every device.
  function dimsFor(L) {
    if (window.innerWidth < 760 && L.w > L.h) return { w: L.h, h: L.w };
    return { w: L.w, h: L.h };
  }

  var B = null, tick = null, root = null;
  var setMode = function () {}, showNote = function () {};

  function newBoard(levelKey, modeKey, seed) {
    var L = LEVELS[levelKey], d = dimsFor(L), M = MODES[modeKey] || MODES.classic;
    return {
      level: levelKey, mode: modeKey, seed: seed || null,
      limit: M.countdown ? parFor(d.w, d.h, L.m) : 0,
      w: d.w, h: d.h, mines: L.m,
      cells: [],            // {mine, open, flag, n}
      placed: false, over: false, won: false,
      opened: 0, flags: 0, lives: M.lives,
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

  // Every modal action closes the modal before running, so this just makes
  // sure the revealed board is actually on screen - on a phone the end panel
  // can sit well above it.
  function showBoardAction() {
    return { label: 'Show board', fn: function () {
      var g = root && root.querySelector('#ms-grid');
      if (g && g.scrollIntoView) g.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } };
  }

  // what your flags were actually worth, for the end-of-game panel
  function flagReport() {
    var right = 0, wrong = 0;
    B.cells.forEach(function (c) {
      if (c.flag && c.mine && !c.auto) right++;
      if (c.flag && !c.mine) wrong++;
    });
    var rows = [['Mines flagged', right + ' / ' + B.mines]];
    if (wrong) rows.push(['Flags on safe squares', String(wrong)]);
    return rows;
  }

  function lose(bx, by) {
    B.over = true; stopTimer(); CG.sfx.bad();
    if (bx != null) cell(B, bx, by).boom = true;
    render();
    CG.recordResult({ id: 'minesweeper', won: false, seconds: B.elapsed, xp: 8, reason: 'Minesweeper attempt' });
    CG.modal({
      e: '💥', title: 'Boom.',
      text: 'That one was a mine. ' + (B.mode === 'classic' ? 'Zen mode gives you three lives if you want a softer ride.' : ''),
      rows: flagReport().concat([['Revealed', B.opened + ' / ' + (B.w * B.h - B.mines)],
                                 ['Time', CG.fmtTime(B.elapsed)]]),
      actions: [
        { label: 'Again', cls: 'primary', fn: function () { start(B.level, B.mode, null); } },
        { label: 'Back to games', fn: function () { location.hash = '#/hub'; } },
        showBoardAction()
      ]
    });
  }

  function timeUp() {
    B.over = true; stopTimer(); CG.sfx.bad();
    render();
    CG.recordResult({ id: 'minesweeper', won: false, seconds: B.elapsed, xp: 10, reason: 'Blitz attempt' });
    CG.modal({
      e: '\u23F0', title: 'Out of time',
      text: 'Blitz gave you ' + CG.fmtTime(B.limit) + ' on this board. Classic has no clock if you would rather think it through.',
      rows: flagReport().concat([['Revealed', B.opened + ' / ' + (B.w * B.h - B.mines)]]),
      actions: [
        { label: 'Try again', cls: 'primary', fn: function () { start(B.level, 'blitz', null); } },
        { label: 'Switch to Classic', fn: function () { setMode('classic'); } },
        showBoardAction()
      ]
    });
  }

  function checkWin() {
    if (B.over) return false;
    if (B.opened < B.w * B.h - B.mines) return false;
    B.over = true; B.won = true; stopTimer(); CG.sfx.win();
    B.cells.forEach(function (c) { if (c.mine && !c.flag) { c.flag = true; c.auto = true; } });
    render();

    var L = LEVELS[B.level], secs = B.elapsed, M = MODES[B.mode];
    var xp = Math.round(L.xp * M.xpMult), bonus = [];
    if (B.mode === 'blitz') {
      bonus.push('Blitz \u00D71.8');
      var left = Math.max(0, B.limit - secs);
      if (left) { xp += left; bonus.push('+' + left + ' for ' + CG.fmtTime(left) + ' left on the clock'); }
    }
    if (B.mode === 'zen') bonus.push('Zen \u00D70.5');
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
        { label: 'Back to games', fn: function () { location.hash = '#/hub'; } },
        showBoardAction()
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
      if (B.limit && B.elapsed >= B.limit) timeUp();
    }, 500);
  }
  function stopTimer() { if (tick) { clearInterval(tick); tick = null; } }

  function paintStats() {
    if (!root || !B) return;
    var t = root.querySelector('#ms-time'), m = root.querySelector('#ms-mines'), l = root.querySelector('#ms-lives');
    var lbl = root.querySelector('#ms-timelbl');
    if (t) {
      t.textContent = B.limit ? CG.fmtTime(Math.max(0, B.limit - B.elapsed)) : CG.fmtTime(B.elapsed);
      t.style.color = (B.limit && B.limit - B.elapsed <= 15 && !B.over) ? 'var(--coral)' : '';
    }
    if (lbl) lbl.textContent = B.limit ? 'Left' : 'Time';
    if (m) m.textContent = Math.max(0, (B.placed ? B.mines : LEVELS[B.level].m) - B.flags);
    if (l) l.textContent = B.mode === 'zen' ? '❤️'.repeat(Math.max(0, B.lives)) : '—';
  }

  // fit the grid to the screen it is actually on, gaps and padding included
  function cellSize(cols) {
    var gap = 3, pad = 20;
    var avail = Math.min(window.innerWidth - 16, 1120);
    var s = Math.floor((avail - pad - (cols - 1) * gap) / cols);
    return Math.max(15, Math.min(42, s));
  }

  /* What a cell looks like. While you are playing you see only what you have
     uncovered; once the game ends the whole board opens up, so you can see what
     you were actually dealing with and where it went wrong. */
  function cellView(c, revealed) {
    var cls = 'cell', txt = '';
    if (!revealed) {
      if (c.flag && !c.open) return { cls: 'cell flag', txt: '🚩' };
      if (!c.open) return { cls: 'cell', txt: '' };
      cls += ' open';
      if (c.n) { cls += ' n' + c.n; txt = c.n; }
      return { cls: cls, txt: txt };
    }
    if (c.mine) {
      if (c.boom) return { cls: 'cell open mine boom', txt: '💥' };            // the one that got you
      if (c.flag) return { cls: 'cell open mine found' + (c.auto ? ' auto' : ''),
                           txt: '🚩' };                                        // you had this one
      return { cls: 'cell open mine missed', txt: '💣' };                      // never spotted
    }
    if (c.flag) return { cls: 'cell open flag-wrong', txt: '\u2715' };                 // flag on a safe square
    cls += ' open' + (c.open ? '' : ' late');                                           // safe, but you never opened it
    if (c.n) { cls += ' n' + c.n; txt = c.n; }
    return { cls: cls, txt: txt };
  }

  // Only explain the colours actually on this board: a won board has no mine
  // that went off and no missed mines, and saying otherwise is just noise.
  function legendHtml() {
    var has = { boom: 0, found: 0, missed: 0, wrongf: 0, late: 0 };
    B.cells.forEach(function (c) {
      if (c.mine && c.boom) has.boom = 1;
      else if (c.mine && c.flag) has.found = 1;
      else if (c.mine) has.missed = 1;
      if (!c.mine && c.flag) has.wrongf = 1;
      if (!c.mine && !c.open && !c.flag) has.late = 1;
    });
    var bits = [];
    if (has.boom) bits.push(['boom', 'the mine that went off']);
    if (has.found) bits.push(['found', 'mines flagged']);
    if (has.missed) bits.push(['missed', 'mines you missed']);
    if (has.wrongf) bits.push(['wrongf', 'flags on safe squares']);
    if (has.late) bits.push(['late', 'safe squares you never opened']);
    return bits.map(function (b) {
      return '<span><span class="lg ' + b[0] + '"></span>' + b[1] + '</span>';
    }).join('');
  }

  function render() {
    if (!root || !B) return;
    var wrap = root.querySelector('#ms-grid');
    var size = cellSize(B.w);
    wrap.style.setProperty('--cell', size + 'px');
    wrap.style.gridTemplateColumns = 'repeat(' + B.w + ', ' + size + 'px)';
    var html = '';
    for (var y = 0; y < B.h; y++) {
      for (var x = 0; x < B.w; x++) {
        var c = B.placed ? cell(B, x, y) : { open: false, flag: false, n: 0 };
        var v = cellView(c, B.over && B.placed);
        html += '<button class="' + v.cls + '" data-x="' + x + '" data-y="' + y + '">' + v.txt + '</button>';
      }
    }
    wrap.innerHTML = html;
    var lg = root.querySelector('#ms-legend');
    if (lg) {
      lg.hidden = !(B.over && B.placed);
      if (!lg.hidden) lg.innerHTML = legendHtml();
    }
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
    showNote();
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
          '<div class="stat"><b id="ms-time">0:00</b><span id="ms-timelbl">Time</span></div>' +
          '<div class="stat"><b id="ms-lives">\u2014</b><span>Lives</span></div>' +
        '</div>' +
        '<div id="ms-custom" style="display:none;margin:-6px 0 14px;gap:8px;align-items:center" class="gamebar">' +
          '<span class="empty-note">Width</span><input type="number" id="ms-w" value="12" min="5" max="40" style="width:76px">' +
          '<span class="empty-note">Height</span><input type="number" id="ms-h" value="12" min="5" max="24" style="width:76px">' +
          '<span class="empty-note">Mines</span><input type="number" id="ms-m" value="22" min="1" max="300" style="width:76px">' +
          '<button class="btn" id="ms-apply">Apply</button>' +
        '</div>' +
        '<p class="mode-note" id="ms-note"></p>' +
        '<div class="ms-wrap"><div class="ms-grid" id="ms-grid"></div></div>' +
        '<p class="ms-legend" id="ms-legend" hidden></p>' +
        '<p class="empty-note" style="margin-top:18px;text-align:center">Left-click reveals · right-click (or long-press) flags · double-click a number to clear around it.</p>';

      var selLvl = view.querySelector('#ms-level');
      Object.keys(LEVELS).forEach(function (k) {
        var o = document.createElement('option');
        o.value = k;
        var d = dimsFor(LEVELS[k]);
        o.textContent = LEVELS[k].label + (k === 'custom' ? '' : ' · ' + d.w + '×' + d.h + ' · ' + LEVELS[k].m + ' mines');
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
        b.onclick = function () { setMode(k); };
        seg.appendChild(b);
      });
      function currentMode() {
        var on = seg.querySelector('button.on');
        return on ? on.dataset.mode : 'classic';
      }
      setMode = function (k) {
        CG.state.flags.msMode = k; CG.save();
        seg.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x.dataset.mode === k); });
        start(selLvl.value, k, null);
      };
      showNote = function () {
        var n = view.querySelector('#ms-note');
        if (!n || !B) return;
        var M = MODES[B.mode];
        n.innerHTML = '<b>' + M.label + '</b> \u2014 ' + M.desc +
          (B.limit ? ' <b>You get ' + CG.fmtTime(B.limit) + ' on this board.</b>' : '');
      };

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
