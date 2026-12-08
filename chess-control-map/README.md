# Chess.com Square Control Map

Shows how many white and black pieces attack each square, as dots at the bottom of the square.

- White dots, bottom-left: number of white pieces attacking that square
- Black dots, bottom-right: number of black pieces attacking that square (capped at 6 dots)
- Updates automatically when the board changes (moves, clicking through the move list, flipping the board)

## Install

1. Open `chrome://extensions` and enable Developer mode
2. Click "Load unpacked" and select this folder
3. Open a finished game or analysis on chess.com, click the extension icon, and tick "Show square control" (or press Alt+Shift+C)

Off by default. It runs on review and analysis pages and on bot games (`/play/computer`). It never runs on
`/play/online`, because showing attacked squares during a game against a person counts as outside assistance
under Chess.com's fair play rules.

## How "control" is counted

A piece controls every square it attacks, including squares holding its own pieces (that is defending).
Pawns attack diagonally only. Sliding pieces stop at the first piece they meet.
Pins and x-rays are not considered.

## Files

- `engine.js` reads piece classes (`piece wp square-52`) and counts attackers per square
- `content.js` draws the overlay and re-renders on board changes
- `engine.test.js` run with `node engine.test.js`
