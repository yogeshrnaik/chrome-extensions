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

    const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
    const PIECE_NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
    const LANDING_TYPES = ['p', 'n', 'r', 'q'];

    const opponentOf = color => (color === 'w' ? 'b' : 'w');
    const copyGrid = grid => grid.map(row => row.slice());
    const squareName = (rank, file) => 'abcdefgh'[file] + (rank + 1);
    const pieceName = type => PIECE_NAMES[type];

    // Pieces of `color` that attack the square, cheapest first. Squares holding the mover's own pieces count (defence).
    function attackersOf(grid, rank, file, color) {
        const attackers = [];
        for (let r = 0; r < SIZE; r++) {
            for (let f = 0; f < SIZE; f++) {
                const piece = grid[r][f];
                if (!piece || piece.color !== color) continue;
                const hits = attackedSquares(grid, r, f).some(([tr, tf]) => tr === rank && tf === file);
                if (hits) attackers.push({ color, type: piece.type, rank: r, file: f });
            }
        }
        return attackers.sort((a, b) => PIECE_VALUES[a.type] - PIECE_VALUES[b.type]);
    }

    // Static exchange evaluation: `side` captures the piece on the square, both sides keep recapturing with their
    // cheapest piece and may stop whenever continuing loses material. Pieces behind a capturer join in (x-rays),
    // because attackers are recomputed after each capture. Pins are ignored.
    function exchange(grid, rank, file, side) {
        const board = copyGrid(grid);
        const victims = [];
        const line = [];
        let occupant = board[rank][file];
        let mover = side;
        for (;;) {
            const [attacker] = attackersOf(board, rank, file, mover);
            if (!attacker) break;
            victims.push(PIECE_VALUES[occupant.type]);
            line.push({ attacker, captured: occupant });
            board[attacker.rank][attacker.file] = null;
            occupant = { color: attacker.color, type: attacker.type };
            board[rank][file] = occupant;
            mover = opponentOf(mover);
        }
        if (line.length === 0) return { attacked: false, net: 0, line: [] };

        const best = Array(line.length + 1).fill(0);
        for (let depth = line.length - 1; depth >= 1; depth--) {
            best[depth] = Math.max(0, victims[depth] - best[depth + 1]);
        }
        let played = 1;
        while (played < line.length && best[played] > 0) played++;
        return { attacked: true, net: victims[0] - best[1], line: line.slice(0, played) };
    }

    // Which piece types could `color` drop on this empty square without the opponent winning material?
    function safeLandings(grid, rank, file, color) {
        const board = copyGrid(grid);
        const enemy = opponentOf(color);
        return LANDING_TYPES.filter(type => {
            board[rank][file] = { color, type };
            const result = exchange(board, rank, file, enemy);
            return !result.attacked || result.net <= 0;
        });
    }

    // Every piece to every square it attacks. kind: 'attack' (enemy piece), 'protect' (own piece), 'control' (empty).
    function allArrows(grid) {
        const arrows = [];
        for (let rank = 0; rank < SIZE; rank++) {
            for (let file = 0; file < SIZE; file++) {
                const piece = grid[rank][file];
                if (!piece) continue;
                const from = { color: piece.color, type: piece.type, rank, file };
                attackedSquares(grid, rank, file).forEach(([r, f]) => {
                    const occupant = grid[r][f];
                    const kind = !occupant ? 'control' : occupant.color === piece.color ? 'protect' : 'attack';
                    arrows.push({ from, to: { rank: r, file: f }, kind });
                });
            }
        }
        return arrows;
    }

    // Declutter an arrow list. kinds: 'all', 'attacks' (attacks plus controlled empty squares), 'protects',
    // or 'contested' (attacks, plus protection of pieces that are currently attacked).
    function filterArrows(arrows, { side = 'both', targets = 'pieces', kinds = 'all' } = {}) {
        const key = square => square.rank * SIZE + square.file;
        const attacked = new Set(arrows.filter(arrow => arrow.kind === 'attack').map(arrow => key(arrow.to)));
        return arrows.filter(arrow => {
            if (side !== 'both' && arrow.from.color !== side) return false;
            if (targets === 'pieces' && arrow.kind === 'control') return false;
            if (kinds === 'attacks') return arrow.kind !== 'protect';
            if (kinds === 'protects') return arrow.kind === 'protect';
            if (kinds === 'contested') return arrow.kind === 'attack' || (arrow.kind === 'protect' && attacked.has(key(arrow.to)));
            return true;
        });
    }

    function inspect(grid, rank, file) {
        const piece = grid[rank][file];
        const attackers = { w: attackersOf(grid, rank, file, 'w'), b: attackersOf(grid, rank, file, 'b') };
        if (piece) {
            const by = opponentOf(piece.color);
            return { piece, attackers, capture: { by, ...exchange(grid, rank, file, by) } };
        }
        return { piece: null, attackers, landing: { w: safeLandings(grid, rank, file, 'w'), b: safeLandings(grid, rank, file, 'b') } };
    }

    const api = { parsePieces, computeControl, attackedSquares, attackersOf, exchange, safeLandings, allArrows, filterArrows, inspect, squareName, pieceName, LANDING_TYPES };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.ChessControlEngine = api;
})(typeof self !== 'undefined' ? self : this);
