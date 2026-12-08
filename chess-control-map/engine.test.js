const assert = require('assert');
const { parsePieces, computeControl } = require('./engine');

const back = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
const start = [];
back.forEach((t, i) => {
    start.push(`piece w${t} square-${i + 1}1`, `piece wp square-${i + 1}2`);
    start.push(`piece b${t} square-${i + 1}8`, `piece bp square-${i + 1}7`);
});

const sq = name => [Number(name[1]) - 1, 'abcdefgh'.indexOf(name[0])];
const control = computeControl(parsePieces(start));
const count = (side, name) => { const [r, f] = sq(name); return control[side][r][f]; };

assert.strictEqual(start.length, 32);
assert.strictEqual(count('w', 'f3'), 3, 'f3: e2, g2, Ng1');
assert.strictEqual(count('b', 'f6'), 3, 'f6: e7, g7, Ng8');
assert.strictEqual(count('w', 'e2'), 4, 'e2: Qd1, Ke1, Bf1, Ng1');
assert.strictEqual(count('b', 'f3'), 0);
assert.strictEqual(count('w', 'e4'), 0);
assert.strictEqual(count('w', 'a3'), 2, 'a3: b2 pawn, Nb1... Nb1 hits a3,c3,d2 plus Bc1 blocked');
console.log('engine tests passed');
