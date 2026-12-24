/* ============================================================
   Card Table — hub, router and profile screen
   ============================================================ */
(function () {
  'use strict';

  var view = document.getElementById('view');
  var current = null;   // active game def

  function byId(id) { for (var i = 0; i < CG.GAMES.length; i++) if (CG.GAMES[i].id === id) return CG.GAMES[i]; return null; }

  /* ---------------- hub ---------------- */
  function renderHub() {
    var S = CG.state, today = CG.todayKey();
    var h = '<section class="hero">' +
      '<h1>Everything on the table. <em>No ads, ever.</em></h1>' +
      '<p>A handful of perfect time-killers in one tiny page. Win games, earn XP, climb levels, ' +
      'collect achievements. Everything saves to this browser — nothing to sign up for.</p>' +
      '<div class="chips"><span class="chip">Level ' + S.level + ' · ' + CG.titleFor(S.level) + '</span>' +
      '<span class="chip">' + CG.total(S, 'wins') + ' wins</span>' +
      '<span class="chip">' + (S.streak ? '🔥 ' + S.streak + ' win streak' : 'No streak yet') + '</span>' +
      '<span class="chip">' + Object.keys(S.unlocked).length + ' / ' + CG.ACHIEVEMENTS.length + ' achievements</span>' +
      '</div></section>';

    h += '<div class="section-h"><h2>Games</h2><span>pick your poison</span></div><div class="grid">';
    CG.GAMES.forEach(function (g) {
      var st = CG.game(g.id);
      h += '<button class="card-tile" data-nav="#/' + g.id + '">' +
        '<div class="ico">' + g.icon + '</div>' +
        '<h3>' + g.name + '</h3><p>' + g.tagline + '</p>' +
        '<div class="meta"><span>Played <b>' + st.played + '</b></span>' +
        '<span>Won <b>' + st.wins + '</b></span>' +
        (st.bestTime ? '<span>Best <b>' + CG.fmtTime(st.bestTime) + '</b></span>' : '') +
        (st.best ? '<span>Record <b>' + st.best + '</b></span>' : '') +
        '</div></button>';
    });
    h += '<div class="card-tile soon"><div class="ico">➕</div><h3>More coming</h3>' +
      '<p>Spider, Pyramid, Memory… the hub takes a new game in about 100 lines — see README.md.</p></div>';
    h += '</div>';

    /* daily challenges */
    h += '<div class="section-h"><h2>Daily challenges</h2><span>' + today + ' · same deal for everyone · +50 XP</span></div><div class="grid">';
    [['fc-' + today, 'freecell', '♣️', 'FreeCell deal of the day', 'One numbered deal, same for everyone. Solve it for the bonus.'],
     ['sol-' + today, 'solitaire', '♠️', 'Klondike deal of the day', 'A fixed Draw 1 shuffle. Clear it once for the bonus.'],
     ['ms-' + today, 'minesweeper', '💣', 'Minesweeper board of the day', 'Fixed Intermediate board, 16×16, 40 mines.']]
      .forEach(function (d) {
        var done = !!CG.state.dailyDone[d[0]];
        h += '<button class="card-tile" data-nav="#/' + d[1] + '?daily=1">' +
          '<div class="ico">' + d[2] + '</div><h3>' + d[3] + (done ? ' ✅' : '') + '</h3>' +
          '<p>' + d[4] + '</p><div class="meta"><span>' + (done ? 'Cleared today — nice.' : 'Not cleared yet') + '</span></div></button>';
      });
    h += '</div>';

    view.innerHTML = h;
  }

  /* ---------------- profile / stats ---------------- */
  function renderStats() {
    var S = CG.state;
    var playTime = 0; for (var k in S.games) playTime += S.games[k].totalTime || 0;

    var h = '<div class="section-h"><h2>Your profile</h2><span>level ' + S.level + ' · ' + CG.titleFor(S.level) + '</span></div>';
    h += '<div class="panel"><div class="kpis">' +
      kpi(S.level, 'Level') + kpi(S.totalXp, 'Total XP') +
      kpi(CG.total(S, 'wins'), 'Wins') + kpi(CG.total(S, 'played'), 'Games played') +
      kpi(S.bestStreak, 'Best streak') + kpi(S.dailyWins, 'Dailies won') +
      kpi(CG.fmtTime(playTime), 'Time played') +
      '</div></div>';

    h += '<div class="section-h"><h2>Per game</h2></div><div class="panel"><table class="rec"><tr>' +
      '<th>Game</th><th>Played</th><th>Won</th><th>Win %</th><th>Best time</th><th>Record</th></tr>';
    CG.GAMES.forEach(function (g) {
      var st = CG.game(g.id);
      h += '<tr><td>' + g.icon + ' ' + g.name + '</td><td>' + st.played + '</td><td>' + st.wins + '</td>' +
        '<td>' + (st.played ? Math.round(st.wins / st.played * 100) + '%' : '—') + '</td>' +
        '<td>' + (st.bestTime ? CG.fmtTime(st.bestTime) : '—') + '</td>' +
        '<td>' + (st.best || '—') + '</td></tr>';
    });
    h += '</table></div>';

    h += '<div class="section-h"><h2>Achievements</h2><span>' + Object.keys(S.unlocked).length + ' of ' + CG.ACHIEVEMENTS.length + '</span></div>';
    h += '<div class="panel"><div class="ach">';
    CG.ACHIEVEMENTS.forEach(function (a) {
      var got = !!S.unlocked[a.id];
      h += '<div class="ach-i' + (got ? '' : ' locked') + '"><span class="e">' + (got ? a.e : '🔒') + '</span>' +
        '<div><b>' + a.name + '</b><small>' + a.desc + '</small></div></div>';
    });
    h += '</div></div>';

    h += '<div class="panel"><b>Save data</b><p class="empty-note" style="margin:6px 0 14px">' +
      'Everything lives in this browser only (localStorage) — no account, no tracking, no ads. ' +
      'Clearing site data wipes your level.</p>' +
      '<button class="btn" id="st-reset">Reset my profile</button></div>';

    view.innerHTML = h;
    view.querySelector('#st-reset').onclick = function () {
      CG.modal({
        e: '⚠️', title: 'Reset everything?', text: 'Levels, XP, achievements and records will be gone for good.',
        actions: [
          { label: 'Cancel' },
          { label: 'Yes, wipe it', cls: 'primary', fn: function () { CG.resetProfile(); renderStats(); CG.toast({ e: '🧹', title: 'Profile reset' }); } }
        ]
      });
    };
  }
  function kpi(v, label) { return '<div class="kpi"><b>' + v + '</b><span>' + label + '</span></div>'; }

  /* ---------------- router ---------------- */
  function route() {
    var hash = location.hash || '#/hub';
    var path = hash.replace(/^#\//, '');
    var query = '';
    var q = path.indexOf('?');
    if (q >= 0) { query = path.slice(q + 1); path = path.slice(0, q); }

    if (current && current.unmount) current.unmount();
    current = null;
    CG.closeModal();
    window.scrollTo(0, 0);

    if (path === 'stats') { renderStats(); document.title = 'Profile — Card Table'; return; }

    var g = byId(path);
    if (!g) { renderHub(); document.title = 'Card Table — FreeCell, Solitaire, Minesweeper & more'; return; }

    view.innerHTML = '';
    current = g;
    g.mount(view);
    document.title = g.name + ' — Card Table';
    if (query.indexOf('daily=1') >= 0) {
      var btn = view.querySelector('#fc-daily') || view.querySelector('#sol-daily') || view.querySelector('#ms-daily');
      if (btn) btn.click();
    }
  }

  /* ---------------- boot ---------------- */
  document.addEventListener('click', function (ev) {
    var n = ev.target.closest ? ev.target.closest('[data-nav]') : null;
    if (!n) return;
    ev.preventDefault();
    location.hash = n.dataset.nav;
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && document.querySelector('.modal-bg')) CG.closeModal();
  });
  document.getElementById('btn-sound').onclick = function (ev) { ev.stopPropagation(); CG.toggleSound(); };
  document.querySelector('.xpwrap').addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter' || ev.key === ' ') location.hash = '#/stats';
  });

  window.addEventListener('hashchange', route);
  CG.renderXp(); CG.renderSound(); CG.checkAchievements();
  route();
})();
