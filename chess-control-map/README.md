# Chess.com Square Control Map

Shows how many white and black pieces attack each square.

- White marker, bottom-left: number of white pieces attacking that square
- Black marker, bottom-right: number of black pieces attacking that square (dots cap at 6)
- Updates automatically when the board changes (moves, clicking through the move list, flipping the board)

## Install

1. Open `chrome://extensions` and enable Developer mode
2. Click "Load unpacked" and select this folder
3. Open a finished game or analysis on chess.com, click the extension icon, and tick "Show square control" (or press Alt+Shift+C)

Off by default. It runs on review and analysis pages and on bot games (`/play/computer`). It never runs on
`/play/online`, because showing attacked squares during a game against a person counts as outside assistance
under Chess.com's fair play rules.

## Display options (in the popup)

Markers and tint combine freely:

- Markers: dots (one per attacker), numbers, or none
- Square tint: off, or a gradient where black-controlled squares get darker and white-controlled squares lighter
  (strength grows with the difference, full at 3; equal control is a mid grey)

Dots with tint off is the default. Tint alone (markers none) is the cleanest look; tint with numbers gives the most information.

## How "control" is counted

A piece controls every square it attacks, including squares holding its own pieces (that is defending).
Pawns attack diagonally only. Sliding pieces stop at the first piece they meet.
Pins and x-rays are not considered.

## Files

- `engine.js` reads piece classes (`piece wp square-52`) and counts attackers per square
- `content.js` draws the overlay and re-renders on board changes
- `icon.svg` is the logo source (heat board with pieces); `icon-16.png`, `icon-48.png` and `icon-128.png` are exported from it
- `engine.test.js` run with `node engine.test.js`
