/* ============================================================
   Card Table — core engine
   Profile, XP/levels, achievements, stats, toasts, sound, RNG.
   No dependencies. Everything lives in localStorage.
   ============================================================ */
var CG = (function () {
  'use strict';

  var KEY = 'cardtable.save.v1';

  /* ---------- level curve ---------- */
  function xpForNext(level) { return 100 + (level - 1) * 60; }
  var TITLES = [
    [1, 'Rookie'], [3, 'Shuffler'], [5, 'Card Sharp'], [8, 'Sweeper'],
    [12, 'Tactician'], [16, 'High Roller'], [21, 'Ace'], [27, 'Grandmaster'],
    [35, 'Legend'], [50, 'Table Boss']
  ];
  function titleFor(level) {
    var t = TITLES[0][1];
    for (var i = 0; i < TITLES.length; i++) if (level >= TITLES[i][0]) t = TITLES[i][1];
    return t;
  }

  /* ---------- achievements ---------- */
  var ACHIEVEMENTS = [
    { id: 'first_win',   e: '\uD83C\uDF89', name: 'First Blood',      desc: 'Win any game.',                       test: function (s) { return total(s, 'wins') >= 1; } },
    { id: 'fc_1',        e: '\u2663\uFE0F', name: 'Cell Block',       desc: 'Win a game of FreeCell.',             test: function (s) { return g(s,'freecell').wins >= 1; } },
    { id: 'fc_10',       e: '\uD83E\uDDE9', name: 'Free Thinker',     desc: 'Win 10 games of FreeCell.',           test: function (s) { return g(s,'freecell').wins >= 10; } },
    { id: 'fc_tight',    e: '\uD83E\uDEA2', name: 'Three Cells Only', desc: 'Win FreeCell on Tight (3 cells).',    test: function (s) { return !!s.flags.fc_tight_win; } },
    { id: 'fc_pure',     e: '\uD83E\uDDD8', name: 'Pure Solve',       desc: 'Win FreeCell with no undo or hints.', test: function (s) { return !!s.flags.fc_pure_win; } },
    { id: 'fc_fast',     e: '\uD83C\uDFCE\uFE0F', name: 'Cell Sprint', desc: 'Win FreeCell in under 3 minutes.',   test: function (s) { return g(s,'freecell').bestTime && g(s,'freecell').bestTime <= 180; } },
    { id: 'sol_1',       e: '\uD83C\uDCCF', name: 'Patience Pays',    desc: 'Win a game of Klondike.',             test: function (s) { return g(s,'solitaire').wins >= 1; } },
    { id: 'sol_10',      e: '\u2660\uFE0F', name: 'Card Sharp',       desc: 'Win 10 games of Klondike.',           test: function (s) { return g(s,'solitaire').wins >= 10; } },
    { id: 'sol_fast',    e: '\u26A1', name: 'Speed Dealer',           desc: 'Win Klondike in under 3 minutes.',    test: function (s) { return g(s,'solitaire').bestTime && g(s,'solitaire').bestTime <= 180; } },
    { id: 'sol_draw3',   e: '\uD83C\uDFA9', name: 'The Hard Way',     desc: 'Win Klondike on Draw 3.',             test: function (s) { return !!s.flags.sol_draw3_win; } },
    { id: 'sol_nohint',  e: '\uD83E\uDDE0', name: 'No Help Needed',   desc: 'Win Klondike with no undo or hints.', test: function (s) { return !!s.flags.sol_pure_win; } },
    { id: 'ms_1',        e: '\uD83D\uDCA3', name: 'Defused',          desc: 'Clear any Minesweeper board.',        test: function (s) { return g(s,'minesweeper').wins >= 1; } },
    { id: 'ms_expert',   e: '\u2622\uFE0F', name: 'Bomb Squad',       desc: 'Clear Expert Minesweeper.',           test: function (s) { return !!s.flags.ms_expert_win; } },
    { id: 'ms_flawless', e: '\uD83C\uDFAF', name: 'Flawless Sweep',   desc: 'Clear a board without a single flag.',test: function (s) { return !!s.flags.ms_noflag_win; } },
    { id: 'tt_512',      e: '\uD83D\uDD22', name: 'Halfway There',    desc: 'Reach the 512 tile in 2048.',         test: function (s) { return g(s,'twenty48').best >= 512; } },
    { id: 'tt_2048',     e: '\uD83D\uDC51', name: '2048!',            desc: 'Reach the 2048 tile.',                test: function (s) { return g(s,'twenty48').best >= 2048; } },
    { id: 'streak_3',    e: '\uD83D\uDD25', name: 'On a Heater',      desc: 'Win 3 games in a row.',               test: function (s) { return s.bestStreak >= 3; } },
    { id: 'streak_7',    e: '\uD83C\uDF0B', name: 'Unstoppable',      desc: 'Win 7 games in a row.',               test: function (s) { return s.bestStreak >= 7; } },
    { id: 'daily_1',     e: '\uD83D\uDCC5', name: 'Daily Grind',      desc: 'Beat a daily challenge.',             test: function (s) { return s.dailyWins >= 1; } },
    { id: 'daily_7',     e: '\uD83D\uDDD3\uFE0F', name: 'Week Streak', desc: 'Beat 7 daily challenges.',           test: function (s) { return s.dailyWins >= 7; } },
    { id: 'lvl_5',       e: '\u2B50', name: 'Level 5',                desc: 'Reach level 5.',                      test: function (s) { return s.level >= 5; } },
    { id: 'lvl_15',      e: '\uD83C\uDF1F', name: 'Level 15',         desc: 'Reach level 15.',                     test: function (s) { return s.level >= 15; } },
    { id: 'played_50',   e: '\uD83C\uDFC5', name: 'Regular',          desc: 'Play 50 games.',                      test: function (s) { return total(s, 'played') >= 50; } }
  ];
  function g(s, id) { return s.games[id] || blankGame(); }
  function total(s, field) {
    var n = 0; for (var k in s.games) n += s.games[k][field] || 0; return n;
  }

  /* ---------- state ---------- */
  function blankGame() {
    return { played: 0, wins: 0, bestTime: 0, best: 0, totalTime: 0, streak: 0 };
  }
  function blank() {
    return {
      level: 1, xp: 0, totalXp: 0,
      streak: 0, bestStreak: 0,
      dailyWins: 0, lastDaily: '', dailyDone: {},
      sound: true,
      games: {}, unlocked: {}, flags: {},
      created: Date.now()
    };
  }
  var S = load();

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return blank();
      var s = JSON.parse(raw), b = blank();
      for (var k in b) if (!(k in s)) s[k] = b[k];
      return s;
    } catch (e) { return blank(); }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {}
  }
  function game(id) {
    if (!S.games[id]) S.games[id] = blankGame();
    return S.games[id];
  }

  /* ---------- xp ---------- */
  function addXp(amount, reason) {
    amount = Math.max(0, Math.round(amount));
    if (!amount) return;
    S.xp += amount; S.totalXp += amount;
    var ups = 0;
    while (S.xp >= xpForNext(S.level)) { S.xp -= xpForNext(S.level); S.level++; ups++; }
    save(); renderXp();
    toast({ e: '\u2728', title: '+' + amount + ' XP', sub: reason || '', cls: 'xp' });
    if (ups) {
      beep(880, .08); setTimeout(function () { beep(1320, .12); }, 90);
      toast({ e: '\uD83C\uDF96\uFE0F', title: 'Level ' + S.level + ' \u2014 ' + titleFor(S.level), sub: 'Keep going!', cls: 'ach', ms: 4200 });
    }
    checkAchievements();
  }

  function checkAchievements() {
    var fresh = [];
    ACHIEVEMENTS.forEach(function (a) {
      if (!S.unlocked[a.id] && a.test(S)) { S.unlocked[a.id] = Date.now(); fresh.push(a); }
    });
    if (fresh.length) {
      save();
      fresh.forEach(function (a, i) {
        setTimeout(function () {
          toast({ e: a.e, title: a.name, sub: a.desc, cls: 'ach', ms: 4600 });
          beep(1046, .09);
        }, 450 + i * 600);
      });
    }
    return fresh;
  }

  /* ---------- results ---------- */
  /* res = { id, won, seconds, score, xp, daily, reason, flags } */
  function recordResult(res) {
    var st = game(res.id);
    st.played++;
    if (res.seconds) st.totalTime += res.seconds;
    if (res.score && res.score > (st.best || 0)) st.best = res.score;

    if (res.won) {
      st.wins++; st.streak++;
      S.streak++;
      if (S.streak > S.bestStreak) S.bestStreak = S.streak;
      if (res.seconds && (!st.bestTime || res.seconds < st.bestTime)) st.bestTime = res.seconds;
      if (res.daily && !S.dailyDone[res.daily]) { S.dailyDone[res.daily] = true; S.dailyWins++; }
    } else {
      st.streak = 0; S.streak = 0;
    }
    if (res.flags) for (var f in res.flags) if (res.flags[f]) S.flags[f] = true;
    save();
    if (res.xp) addXp(res.xp, res.reason); else { renderXp(); checkAchievements(); }
  }

  /* ---------- seeded RNG (daily challenges, numbered deals) ---------- */
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function hashStr(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function todayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function rngFor(seedStr) { return mulberry32(hashStr(String(seedStr))); }
  function shuffle(arr, rand) {
    rand = rand || Math.random;
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rand() * (i + 1)); var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  /* ---------- sound (tiny WebAudio blips, no files) ---------- */
  var actx = null;
  function beep(freq, dur, type, vol) {
    if (!S.sound) return;
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      var o = actx.createOscillator(), gn = actx.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      gn.gain.setValueAtTime(vol || 0.07, actx.currentTime);
      gn.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + (dur || 0.1));
      o.connect(gn); gn.connect(actx.destination);
      o.start(); o.stop(actx.currentTime + (dur || 0.1) + 0.02);
    } catch (e) {}
  }
  var SFX = {
    tap: function () { beep(420, .05, 'triangle', .05); },
    place: function () { beep(560, .07, 'triangle', .06); },
    flip: function () { beep(300, .05, 'square', .035); },
    good: function () { beep(760, .09, 'sine', .07); setTimeout(function(){beep(1014,.1,'sine',.06);},80); },
    bad:  function () { beep(170, .22, 'sawtooth', .07); },
    win:  function () { [523,659,784,1046].forEach(function (f, i) { setTimeout(function () { beep(f, .16, 'sine', .07); }, i * 110); }); }
  };
  function toggleSound() { S.sound = !S.sound; save(); if (S.sound) SFX.good(); renderSound(); return S.sound; }
  function renderSound() {
    var b = document.getElementById('btn-sound'); if (!b) return;
    b.textContent = S.sound ? '\uD83D\uDD0A' : '\uD83D\uDD08';
    b.classList.toggle('off', !S.sound);
  }

  /* ---------- UI helpers ---------- */
  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec));
    var m = Math.floor(sec / 60), s = sec % 60;
    if (m >= 60) return Math.floor(m / 60) + ':' + pad(m % 60) + ':' + pad(s);
    return m + ':' + pad(s);
  }

  function toast(o) {
    var host = document.getElementById('toasts'); if (!host) return;
    var t = el('div', 'toast ' + (o.cls || ''));
    t.innerHTML = '<span class="e">' + (o.e || '\u2728') + '</span><div><b>' + o.title +
      '</b>' + (o.sub ? '<small>' + o.sub + '</small>' : '') + '</div>';
    host.appendChild(t);
    setTimeout(function () {
      t.classList.add('out');
      setTimeout(function () { t.remove(); }, 320);
    }, o.ms || 2600);
  }

  function modal(o) {
    closeModal();
    var root = document.getElementById('modal-root');
    var bg = el('div', 'modal-bg');
    var m = el('div', 'modal');
    var rows = '';
    (o.rows || []).forEach(function (r) {
      rows += '<div><span>' + r[0] + '</span><span>' + r[1] + '</span></div>';
    });
    m.innerHTML = '<div class="big">' + (o.e || '\uD83C\uDF89') + '</div><h3>' + o.title + '</h3>' +
      (o.text ? '<p>' + o.text + '</p>' : '') +
      (rows ? '<div class="rows">' + rows + '</div>' : '') + '<div class="acts"></div>';
    var acts = m.querySelector('.acts');
    (o.actions || [{ label: 'OK' }]).forEach(function (a) {
      var b = el('button', 'btn ' + (a.cls || ''), a.label);
      b.onclick = function () { closeModal(); if (a.fn) a.fn(); };
      acts.appendChild(b);
    });
    bg.appendChild(m);
    bg.addEventListener('click', function (ev) { if (ev.target === bg && o.dismissable !== false) closeModal(); });
    root.appendChild(bg);
    return bg;
  }
  function closeModal() {
    var root = document.getElementById('modal-root');
    if (root) root.innerHTML = '';
  }

  function renderXp() {
    var need = xpForNext(S.level);
    var f = document.getElementById('xp-fill');
    if (f) f.style.width = Math.min(100, (S.xp / need) * 100) + '%';
    set('lvl-num', S.level);
    set('lvl-title', titleFor(S.level));
    set('xp-text', S.xp + ' / ' + need + ' XP');
  }
  function set(id, v) { var n = document.getElementById(id); if (n) n.textContent = v; }

  /* ---------- card movement (FLIP) ----------
     The board is re-rendered wholesale on every move, so a card's element is
     never the same object twice. Instead: note where every card was, let the
     re-render happen, then start each card from where it used to be and let
     it travel to where it now is. Only transforms animate, so it composites
     on the GPU rather than re-laying anything out mid-flight. */
  var FLIP_MS = 190;
  function flipCapture(root) {
    var map = {}, nodes = root.querySelectorAll('.card[data-c]');
    for (var i = 0; i < nodes.length; i++) map[nodes[i].dataset.c] = nodes[i].getBoundingClientRect();
    return map;
  }
  function flipPlay(root, first, ms) {
    if (!first) return;
    ms = ms || FLIP_MS;
    var nodes = root.querySelectorAll('.card[data-c]'), moved = [];
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i], a = first[n.dataset.c];
      if (!a) continue;
      var b = n.getBoundingClientRect();
      var dx = a.left - b.left, dy = a.top - b.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      n.style.transition = 'none';
      n.style.transform = 'translate3d(' + dx + 'px,' + dy + 'px,0)';
      n.dataset.z = n.style.zIndex || '';
      n.style.zIndex = 50;                     // travel above the rest of the table
      moved.push(n);
    }
    if (!moved.length) return;
    requestAnimationFrame(function () {
      moved.forEach(function (n) {
        n.style.transition = 'transform ' + ms + 'ms cubic-bezier(.25,.8,.3,1)';
        n.style.transform = '';
      });
      setTimeout(function () {
        moved.forEach(function (n) {
          n.style.transition = '';
          n.style.zIndex = n.dataset.z || '';   // put back the stacking order the renderer gave it
          delete n.dataset.z;
        });
      }, ms + 40);
    });
  }

  /* ---------- how hard a deal should be ----------
     Kept here rather than in each game so the setting reads the same way in
     both, and so it survives a reload like everything else. */
  var DIFFS = [
    { id: 'gentle',   label: 'Gentle',   blurb: 'Winnable, and the win is easy to find.' },
    { id: 'standard', label: 'Standard', blurb: 'Always winnable. You may have to hunt for it.' },
    { id: 'wild',     label: 'Wild',     blurb: 'A true shuffle, unchecked \u2014 some cannot be won at all.' }
  ];
  function difficulty(gameId) {
    S.diff = S.diff || {};
    return S.diff[gameId] || 'standard';
  }
  function setDifficulty(gameId, id) {
    S.diff = S.diff || {};
    S.diff[gameId] = id;
    save();
  }

  // The control itself, so both games present it identically.
  function difficultySlider(gameId, onChange) {
    var cur = difficulty(gameId);
    var idx = 0;
    for (var i = 0; i < DIFFS.length; i++) if (DIFFS[i].id === cur) idx = i;
    var wrap = el('div', 'diffbox');
    wrap.innerHTML =
      '<input type="range" min="0" max="' + (DIFFS.length - 1) + '" step="1" value="' + idx + '" ' +
      'class="diff" aria-label="Deal difficulty">' +
      '<span class="diff-lbl"><b></b><i></i></span>';
    var input = wrap.querySelector('input'), lbl = wrap.querySelector('.diff-lbl');
    function paint() {
      var d = DIFFS[+input.value];
      lbl.querySelector('b').textContent = d.label;
      lbl.querySelector('i').textContent = d.blurb;
      wrap.dataset.level = d.id;
    }
    input.addEventListener('input', paint);
    input.addEventListener('change', function () {
      var d = DIFFS[+input.value];
      setDifficulty(gameId, d.id);
      paint();
      if (onChange) onChange(d.id);
    });
    paint();
    return wrap;
  }

  /* ---------- game registry ---------- */
  var GAMES = [];
  function register(def) { GAMES.push(def); }

  function resetProfile() {
    S = blank(); save(); renderXp(); renderSound();
  }

  return {
    get state() { return S; },
    GAMES: GAMES, ACHIEVEMENTS: ACHIEVEMENTS,
    register: register, game: game, save: save,
    addXp: addXp, recordResult: recordResult, checkAchievements: checkAchievements,
    xpForNext: xpForNext, titleFor: titleFor, total: total,
    rngFor: rngFor, shuffle: shuffle, todayKey: todayKey,
    difficulty: difficulty, setDifficulty: setDifficulty, DIFFS: DIFFS,
    difficultySlider: difficultySlider,
    el: el, fmtTime: fmtTime, pad: pad, toast: toast, modal: modal, closeModal: closeModal,
    flipCapture: flipCapture, flipPlay: flipPlay, FLIP_MS: FLIP_MS,
    renderXp: renderXp, renderSound: renderSound, toggleSound: toggleSound,
    sfx: SFX, resetProfile: resetProfile
  };
})();
