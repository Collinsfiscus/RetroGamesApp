# ♣ Card Table

A tiny, ad-free arcade that runs in one browser tab: **FreeCell**, **Klondike Solitaire**,
**Minesweeper** and **2048**, wrapped in a shared profile with XP, levels, achievements and
daily challenges.

No ads. No trackers. No accounts. No build step, no npm, no dependencies — just HTML, CSS and
plain JavaScript. Your progress lives in `localStorage` on your own machine.

## Play it

- **Locally:** double-click `index.html`. That's the whole install.
- **On the web:** push this repo to GitHub, then Settings → Pages → Deploy from branch → `main` / root.
  Your site appears at `https://<you>.github.io/<repo>/`.

## The games

### ♣ FreeCell — the headline
Every card is face up from the deal, so there is no luck left to blame. Four free cells, eight
columns, and nearly every deal is winnable.

- **Modes:** Classic (4 cells) · Tight (3 cells, much harder, much more XP) · Relaxed (5 cells)
- Proper **supermoves** — a run of `(free cells + 1) × 2^(empty columns)` cards travels at once
- **Safe auto-play**: aces and cards nothing else needs fly home by themselves
- **Numbered deals** — hit `#` to play or replay a specific deal, so you can retry the one that beat you
- Laid out like the FreeCell you already know: four home cells left, four free cells right, eight columns below
- Unlimited undo, three hints per deal, auto-finish, and a "you're stuck" detector that offers an undo

### ♠ Klondike Solitaire
The classic. **Draw 1**, **Draw 3**, or **Speedrun** (clear it inside five minutes).
Undo, hints, auto-finish, standard Klondike scoring.

### 💣 Minesweeper
Beginner / Intermediate / Expert / Custom, in three modes: **Classic**, **Blitz** (time bonus
XP) and **Zen** (three lives, no heartbreak). The first click is always safe, chording works
(double-click a number), and long-press flags on touch.

### 🔢 2048
Tiny 3×3, Classic 4×4 or Big 5×5. Arrow keys, WASD or swipe, with one undo.

## Levels, XP and achievements

Every finished game pays XP — more for harder modes, fast finishes, daily deals and wins with no
undo or hints. Levels run on a rising curve with titles from *Rookie* up to *Table Boss*, and
there are 23 achievements to collect. Your profile screen (🏆 in the top bar) has per-game
records, win rates and a reset button.

**Daily challenges** give everyone the same FreeCell deal, Klondike shuffle and Minesweeper board
each day, seeded from the date — the daily minefield is fixed before you touch it, so where you
click first can't change it. First clear of each is worth +50 XP.

## Controls

| | |
|---|---|
| Card games | **Drag** a card or a run anywhere you like — legal landing spots light up |
| | **Tap** it instead and it stacks itself: home if it fits, otherwise onto a card that takes it. A tap never spends a free cell or an empty column — those are deliberate, so you drag them |
| | `U` undo · `H` hint · `A` auto-finish · `N` new deal · `space` draws in Klondike |
| Minesweeper | Left-click reveals · right-click or long-press flags · double-click a number to chord |
| 2048 | Arrow keys / WASD / swipe · `Z` undoes |

## Adding another game

The hub is a registry — a game is one self-contained file that calls `CG.register()`:

```js
CG.register({
  id: 'mygame',
  name: 'My Game',
  icon: '🎲',
  tagline: 'One line for the hub tile.',
  mount: function (view) { /* build your UI inside `view` */ },
  unmount: function () { /* clear timers and document listeners */ }
});
```

Then add `<script src="js/mygame.js"></script>` to `index.html`. When a game ends, call:

```js
CG.recordResult({ id: 'mygame', won: true, seconds: 92, score: 400, xp: 80, reason: 'My Game' });
```

and the hub handles stats, XP, levels, toasts and achievements for you. New achievements go in
the `ACHIEVEMENTS` array in `js/core.js`.

## Files

```
index.html          markup + script tags
css/style.css       the whole theme
js/core.js          profile, XP, levels, achievements, toasts, modals, seeded RNG, sound
js/dnd.js           shared card dragging and smart-tap handling
js/freecell.js      FreeCell
js/solitaire.js     Klondike
js/minesweeper.js   Minesweeper
js/twenty48.js      2048
js/app.js           hub, router, profile screen
```

Append `?dev=1` to the URL to expose `window.__fc` / `window.__sol` / `window.__ms` for poking at a live game
from the console.

## Licence

MIT — do whatever you like with it.
