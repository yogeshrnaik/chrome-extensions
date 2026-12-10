# SquareSense: Chess Square Control Map

Shows how many white and black pieces attack each square.

- White marker, bottom-left: number of white pieces attacking that square
- Black marker, bottom-right: number of black pieces attacking that square (dots cap at 6)
- Updates automatically when the board changes (moves, clicking through the move list, flipping the board)

## Install

1. Open `chrome://extensions` and enable Developer mode
2. Click "Load unpacked" and select this folder
3. Open a finished game or analysis on chess.com, click the extension icon, and switch SquareSense on (or press Alt+Shift+C)

Off by default. It runs on review and analysis pages and on bot games (`/play/computer`). It never runs on
`/play/online`, because showing attacked squares during a game against a person counts as outside assistance
under Chess.com's fair play rules.

## Display options (in the popup)

Markers and tint combine freely:

- Markers: dots (one per attacker), numbers, or none
- Square tint: off, or a gradient where black-controlled squares get darker and white-controlled squares lighter
  (strength grows with the difference, full at 3; equal control is a mid grey)

Dots with tint off is the default. Tint alone (markers none) is the cleanest look; tint with numbers gives the most information.

## Square inspector

Shift+click any square (a normal click still moves pieces). A panel opens at the bottom right with:

- who attacks the square, cheapest piece first
- arrows from every attacking piece to the square, white arrows for white and dark for black (see Arrows below)
- a verdict. On an occupied square it plays out the capture sequence and says whether the piece is hanging, an even
  trade, or safe (for example "Hanging: Black wins 3 points, pawn d6 takes knight"). On an empty square it says
  which piece types each side could drop there without losing material.

Shift+click the same square again, press Esc, or click the x to close it. The panel follows the position as you move
through the game. The exchange uses piece values 1, 3, 3, 5, 9, lets either side stop when continuing loses material,
and counts pieces that line up behind a capturer. Pins and checks are ignored, so treat it as a teaching guide, not an engine.

## Arrows

The "Arrows" setting in the popup has three modes:

- Off: no arrows
- Inspected square only (default): arrows from each attacker to the square you Shift+clicked
- All pieces: thin arrows from every piece to every square it covers, without clicking anything

Solid arrows mean attacking an enemy piece (or controlling an empty square); dashed arrows mean protecting your own piece.
In All pieces mode, "side" limits it to white or black, and "to" chooses pieces only (attacks and protection, the
readable default) or every square (adds the empty squares each piece controls, which gets busy). Alt+Shift+A flips
All pieces on and off from the keyboard. Arrows from an inspected square are drawn thicker and on top.

### Keeping a busy board readable

All pieces mode can get crowded in the middlegame. Three settings fix that, and they combine:

- Hover focus (on by default): move the mouse over any square and only the arrows that start or end there stay bright;
  the rest fade out. Off the board you get a faint overview.
- Arrow types: all, attacks only, protection only, or contested pieces (the attacks, plus protection of pieces that are
  being attacked right now, so what is left is where the tension is).
- Side and targets: one colour at a time, and pieces only versus every square.

## Keyboard shortcuts

All shortcuts work on chess.com pages while the extension is on, except when you are typing in a text box.
A small message at the top of the page confirms each change. On a Mac, Alt is Option.

| Keys | What it does |
| --- | --- |
| Alt+Shift+C | Turn the overlay on or off |
| Alt+Shift+M | Cycle markers: dots, numbers, none |
| Alt+Shift+T | Square tint on or off |
| Alt+Shift+A | All-piece arrows on or off |
| Alt+Shift+F | Hover focus on or off |
| Alt+Shift+K | Cycle arrow types: all, attacks, protection, contested pieces |
| Alt+Shift+S | Cycle arrow side: both, white, black |
| Alt+Shift+P | Cycle arrow targets: pieces only, every square |
| Shift+click | Inspect a square |
| Esc | Close the inspector |

The popup shows the same settings, a shortcut badge on each, and a "?" button that explains each setting with a small
picture. Side and target are greyed out unless Arrows is set to All pieces.

## How "control" is counted

A piece controls every square it attacks, including squares holding its own pieces (that is defending).
Pawns attack diagonally only. Sliding pieces stop at the first piece they meet.
Pins and x-rays are not considered.

## Files

- `engine.js` reads piece classes (`piece wp square-52`) and counts attackers per square
- `content.js` draws the overlay and re-renders on board changes
- `icon.svg` is the logo source (heat board with pieces); `icon-16.png`, `icon-48.png` and `icon-128.png` are exported from it
- `engine.test.js` run with `node engine.test.js`
