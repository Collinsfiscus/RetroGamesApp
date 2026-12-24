/* ============================================================
   Shared card input: drag-and-drop + smart tap.
   Works with mouse, trackpad and touch through pointer events.

   A game attaches it to its view and answers four questions:
     dragInfo(cardEl) -> { pile, idx, nodes } | null   what is being picked up
     validTargets(info) -> ['t3','f0',...]             where it may legally land
     drop(info, destKey) -> bool                       do the move
     tap(pile, idx) -> bool                            one tap: send it somewhere sensible
   ============================================================ */
(function () {
  'use strict';

  var DRAG_SLOP = 6;        // px of movement before a press becomes a drag
  var TAP_GUARD = 260;      // ms — stops a double-tap firing two moves

  CG.dnd = {
    attach: function (root, api) {
      var info = null, ghost = null, dragging = false;
      var startX = 0, startY = 0, grabX = 0, grabY = 0, step = 0, cardW = 0, cardH = 0;
      var targets = [], hot = null, lastTap = 0, lastTapPile = '';

      function onDown(ev) {
        if (ev.button != null && ev.button !== 0) return;
        var cardEl = ev.target.closest ? ev.target.closest('.card') : null;
        if (!cardEl || !root.contains(cardEl)) return;

        info = api.dragInfo(cardEl);
        if (!info) return;

        var r = cardEl.getBoundingClientRect();
        cardW = r.width; cardH = r.height;
        startX = ev.clientX; startY = ev.clientY;
        grabX = ev.clientX - r.left; grabY = ev.clientY - r.top;
        step = 0;
        if (info.nodes.length > 1) {
          step = info.nodes[1].getBoundingClientRect().top - r.top;
        }
        ev.preventDefault();
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onCancel);
      }

      function begin() {
        dragging = true;
        targets = api.validTargets(info) || [];
        targets.forEach(function (k) {
          var p = root.querySelector('[data-pile="' + k + '"]');
          if (p) p.classList.add('drop-ok');
        });
        ghost = document.createElement('div');
        ghost.className = 'drag-ghost';
        ghost.style.width = cardW + 'px';
        ghost.style.height = (cardH + step * (info.nodes.length - 1)) + 'px';
        info.nodes.forEach(function (n, i) {
          var c = n.cloneNode(true);
          c.classList.remove('sel', 'hint');
          c.style.position = 'absolute';
          c.style.left = '0px';
          c.style.top = (i * step) + 'px';
          c.style.width = cardW + 'px';
          c.style.height = cardH + 'px';
          ghost.appendChild(c);
          n.classList.add('dragging');
        });
        document.body.appendChild(ghost);
      }

      var frame = 0, px = 0, py = 0;
      function onMove(ev) {
        if (!info) return;
        if (!dragging) {
          if (Math.abs(ev.clientX - startX) < DRAG_SLOP && Math.abs(ev.clientY - startY) < DRAG_SLOP) return;
          begin();
        }
        px = ev.clientX; py = ev.clientY;
        if (frame) return;                       // one update per animation frame
        frame = requestAnimationFrame(paint);
      }
      function paint() {
        frame = 0;
        if (!dragging || !ghost) return;
        ghost.style.transform = 'translate3d(' + (px - grabX) + 'px,' + (py - grabY) + 'px,0)';
        var over = pileUnder(px, py);
        if (over !== hot) {
          if (hot) hot.classList.remove('drop-hot');
          hot = over;
          if (hot) hot.classList.add('drop-hot');
        }
      }

      function pileUnder(x, y) {
        var el = document.elementFromPoint(x, y);
        var pile = el && el.closest ? el.closest('.pile') : null;
        if (!pile) return null;
        var key = pile.dataset.pile;
        return targets.indexOf(key) >= 0 ? pile : null;
      }

      function onUp(ev) {
        var dropped = false, myInfo = info, wasDragging = dragging, target = hot;
        cleanup();
        if (wasDragging) {
          if (target) dropped = api.drop(myInfo, target.dataset.pile);
          if (!dropped) CG.sfx.flip();
        } else if (myInfo) {
          // a double-tap on the same pile should move one card, not two
          var now = Date.now();
          if (myInfo.pile === lastTapPile && now - lastTap < TAP_GUARD) return;
          if (api.tap(myInfo.pile, myInfo.idx)) { lastTap = now; lastTapPile = myInfo.pile; }
          else shake(myInfo);
        }
      }
      function onCancel() { cleanup(); }

      function shake(myInfo) {
        var n = root.querySelector('[data-pile="' + myInfo.pile + '"][data-idx="' + myInfo.idx + '"]');
        if (!n) return;
        n.classList.add('nope');
        setTimeout(function () { n.classList.remove('nope'); }, 420);
      }

      function cleanup() {
        if (frame) { cancelAnimationFrame(frame); frame = 0; }
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        if (ghost) { ghost.remove(); ghost = null; }
        root.querySelectorAll('.dragging').forEach(function (n) { n.classList.remove('dragging'); });
        root.querySelectorAll('.drop-ok').forEach(function (n) { n.classList.remove('drop-ok'); });
        if (hot) hot.classList.remove('drop-hot');
        hot = null; info = null; dragging = false; targets = [];
      }

      root.addEventListener('pointerdown', onDown);
      return function detach() { cleanup(); root.removeEventListener('pointerdown', onDown); };
    }
  };
})();
