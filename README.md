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
- **Every deal can be won.** Each one is solved before it is dealt, and a deal proved dead is skipped.
  That matters most in Tight: with three cells, roughly one deal in sixty is genuinely unwinnable
  (measured: 2 of 120). With four, a random deal essentially always is (300 of 300). The deal number's
  caption tells you so, and rates it Easy, Tricky or Hard
- Laid out like the FreeCell you already know: four home cells left, four free cells right, eight columns below
- **Cards you can't lift are greyed out** — buried cards, and runs longer than your free cells and
  empty columns allow. The greying updates as you play, so what's in play is always obvious
- A **Home** counter tracks cards sent up, and **Restart** replays the exact deal you are on
- Unlimited undo, three hints per deal, auto-finish, and a "you're stuck" detector that offers an undo

### Difficulty
Both card games carry a **difficulty slider**, because a true shuffle is not a fair fight.

- **Gentle** — winnable, and the win is easy to find
- **Standard** — always winnable; you may have to hunt for it
- **Wild** — a true shuffle, unchecked. Some of these cannot be won by anybody

That last line is the whole point. Random Klondike is brutal: measured with the solver here,
fewer than half of shuffled deals could be won within its search budget. Other solitaire apps
deal from solvable decks and never mention it, which is why this game felt harder than they do.
Now it screens too — and the board tells you which deal you are on and whether it is known
to be winnable.

### ♠ Klondike Solitaire
The classic. **Draw 1**, **Draw 3**, or **Speedrun** (clear it inside five minutes).
Undo, hints, auto-finish, standard Klondike scoring.

### 💣 Minesweeper
Beginner / Steady / Intermediate / Expert / Custom, in three modes that actually play differently — and
the app says which is which, in words, right under the toolbar:

- **Classic** — untimed. The clock only keeps score. One mine ends it.
- **Blitz** — the same board against a real countdown. Run out and you lose. Pays 1.8× XP plus
  a point for every second left on the clock.
- **Zen** — three lives instead of one; a mine just gets flagged for you. Half XP.

The first click is always safe, chording works (double-click a number), and long-press flags on
touch.

**When the game ends the whole board opens up**, so you can see what you were actually dealing
with. The mine that went off is ringed, mines you had flagged go green, mines you never spotted
stay red, a flag on a safe square is called out, and squares you never opened sit dim so what you
did reads apart from what was there. A legend names only the colours actually on that board, and
the end panel tells you how many mines you really flagged and how many flags were wrong. **On a phone the wide boards stand up tall** rather than running off the side: Expert
deals as 16×30 instead of 30×16, and cells shrink to fit the screen you are on. Square boards
are never rotated, so the daily board is identical on every device.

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
| | Cards **slide to where they land** — tapped cards, aces flying home, undo, auto-finish and the Klondike draw |
| | **Tap** it instead and it places itself: home if it fits, else onto a card that takes it, else up into a free cell. Empty columns stay drag-only — they are worth more than a cell, so that call is yours |
| | `U` undo · `H` hint · `A` auto-finish · `N` new deal · `R` restarts the FreeCell deal · `space` draws in Klondike |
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
js/solver.js        FreeCell search, used to screen deals before dealing them
js/sol-solver.js    Klondike search, same job for the Klondike deals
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
