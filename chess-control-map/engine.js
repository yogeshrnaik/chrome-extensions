(function (root) {
    const SIZE = 8;
    const KNIGHT_STEPS = [[2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [1, -2], [-1, 2], [-1, -2]];
    const DIAGONALS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
    const STRAIGHTS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

    function emptyGrid() {
        return Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
    }

    function emptyCounts() {
        return Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
    }

    // grid[rank][file], both 0-indexed from white's side: grid[0][0] is a1.
    // classNames look like "piece wp square-52" (file 5, rank 2).
    function parsePieces(classNames) {
        const grid = emptyGrid();
        classNames.forEach(className => {
            const piece = /\b([wb])([pnbrqk])\b/.exec(className);
            const square = /\bsquare-(\d)(\d)\b/.exec(className);
            if (!piece || !square) return;
            const file = Number(square[1]) - 1;
            const rank = Number(square[2]) - 1;
            if (file < 0 || file >= SIZE || rank < 0 || rank >= SIZE) return;
            grid[rank][file] = { color: piece[1], type: piece[2] };
        });
        return grid;
    }

    function isOnBoard(rank, file) {
        return rank >= 0 && rank < SIZE && file >= 0 && file < SIZE;
    }

    function attackedSquares(grid, rank, file) {
        const { color, type } = grid[rank][file];
        const targets = [];

        const step = offsets => offsets.forEach(([dr, df]) => {
            if (isOnBoard(rank + dr, file + df)) targets.push([rank + dr, file + df]);
        });

        const slide = directions => directions.forEach(([dr, df]) => {
            let r = rank + dr;
            let f = file + df;
            while (isOnBoard(r, f)) {
                targets.push([r, f]);
                if (grid[r][f]) break;
                r += dr;
                f += df;
            }
        });

        if (type === 'p') {
            const forward = color === 'w' ? 1 : -1;
            step([[forward, 1], [forward, -1]]);
        } else if (type === 'n') {
            step(KNIGHT_STEPS);
        } else if (type === 'k') {
            step(DIAGONALS.concat(STRAIGHTS));
        } else if (type === 'b') {
            slide(DIAGONALS);
        } else if (type === 'r') {
            slide(STRAIGHTS);
        } else {
            slide(DIAGONALS.concat(STRAIGHTS));
        }
        return targets;
    }

    // Returns { w, b } where w[rank][file] is the number of white pieces attacking that square.
    function computeControl(grid) {
        const control = { w: emptyCounts(), b: emptyCounts() };
        for (let rank = 0; rank < SIZE; rank++) {
            for (let file = 0; file < SIZE; file++) {
                if (!grid[rank][file]) continue;
                const side = grid[rank][file].color;
                attackedSquares(grid, rank, file).forEach(([r, f]) => { control[side][r][f]++; });
            }
        }
        return control;
    }

    const api = { parsePieces, computeControl, attackedSquares };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.ChessControlEngine = api;
})(typeof self !== 'undefined' ? self : this);
