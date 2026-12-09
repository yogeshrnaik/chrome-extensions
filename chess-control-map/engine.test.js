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
const position = (...placements) => parsePieces(placements.map(p => {
    const [color, type, square] = [p[0], p[1], p.slice(2)];
    return `piece ${color}${type} square-${'abcdefgh'.indexOf(square[0]) + 1}${square[1]}`;
}));
const { attackersOf, exchange, safeLandings, inspect } = require('./engine');
const names = list => list.map(a => `${a.type}${'abcdefgh'[a.file]}${a.rank + 1}`);

assert.deepStrictEqual(names(attackersOf(parsePieces(start), ...sq('f3'), 'w')), ['pe2', 'pg2', 'ng1'], 'cheapest attacker first');

const hanging = exchange(position('wne5', 'bpd6'), ...sq('e5'), 'b');
assert.strictEqual(hanging.net, 3, 'undefended knight attacked by a pawn');

const pawnForKnight = exchange(position('wne5', 'bpd6', 'wpd4'), ...sq('e5'), 'b');
assert.strictEqual(pawnForKnight.net, 2, 'knight defended by a pawn still loses 3 for 1');
assert.strictEqual(pawnForKnight.line.length, 2);

const protectedPawn = exchange(position('wpe5', 'bnc6', 'wpd4'), ...sq('e5'), 'b');
assert.strictEqual(protectedPawn.net, -2, 'knight takes pawn, pawn takes knight');

const withoutBattery = exchange(position('wne4', 'bre6', 'wre1'), ...sq('e4'), 'b');
assert.strictEqual(withoutBattery.net, -2, 'rook takes knight, rook takes rook');
const withBattery = exchange(position('wne4', 'bre6', 'bre8', 'wre1'), ...sq('e4'), 'b');
assert.strictEqual(withBattery.net, 3, 'the second black rook x-rays in, so white cannot recapture profitably');
assert.strictEqual(exchange(position('wne4', 'brd8'), ...sq('e4'), 'b').attacked, false);

assert.deepStrictEqual(safeLandings(position('bpd6'), ...sq('e5'), 'w'), [], 'attacked by a pawn, undefended');
assert.deepStrictEqual(safeLandings(position('bpd6', 'wpd4'), ...sq('e5'), 'w'), ['p'], 'defended: only a pawn trades evenly');
assert.deepStrictEqual(safeLandings(position('wkh1'), ...sq('e5'), 'w'), ['p', 'n', 'r', 'q'], 'nobody attacks it');

const inspected = inspect(position('wne5', 'bpd6', 'wpd4'), ...sq('e5'));
assert.strictEqual(inspected.capture.by, 'b');
assert.strictEqual(inspected.attackers.b.length, 1);
assert.strictEqual(inspected.attackers.w.length, 1);
const arrows = require('./engine').allArrows(position('wne5', 'bpd6', 'wpd4', 'wbc3', 'bpf7'));
const kindsAt = (square, from) => arrows.filter(a => a.to.rank === sq(square)[0] && a.to.file === sq(square)[1] && `${a.from.type}${'abcdefgh'[a.from.file]}${a.from.rank + 1}` === from).map(a => a.kind);
assert.deepStrictEqual(kindsAt('f7', 'ne5'), ['attack'], 'knight attacks the pawn on f7');
assert.deepStrictEqual(kindsAt('e5', 'pd4'), ['protect'], 'pawn d4 protects the knight on e5');
assert.deepStrictEqual(kindsAt('e5', 'pd6'), ['attack'], 'pawn d6 attacks the knight on e5');
assert.deepStrictEqual(kindsAt('g4', 'ne5'), ['control'], 'knight controls the empty g4');
assert.ok(!arrows.some(a => a.from.type === 'p' && a.from.file === sq('d4')[1] && a.to.file === sq('d4')[1]), 'pawns do not attack straight ahead');

const { filterArrows } = require('./engine');
const describeArrow = a => `${a.from.type}${'abcdefgh'[a.from.file]}${a.from.rank + 1}>${'abcdefgh'[a.to.file]}${a.to.rank + 1}`;
const names2 = list => list.map(describeArrow);
const contested = names2(filterArrows(arrows, { kinds: 'contested' }));
assert.ok(contested.includes('pd4>e5'), 'protection of an attacked knight stays');
assert.ok(contested.includes('pd6>e5'), 'the attack itself stays');
assert.ok(!contested.includes('bc3>d4'), 'protection of an unattacked pawn is hidden');
assert.ok(filterArrows(arrows, { kinds: 'attacks' }).every(a => a.kind !== 'protect'));
assert.ok(filterArrows(arrows, { kinds: 'protects' }).every(a => a.kind === 'protect'));
assert.ok(filterArrows(arrows, { side: 'w' }).every(a => a.from.color === 'w'));
assert.ok(filterArrows(arrows, { targets: 'pieces' }).every(a => a.kind !== 'control'));
assert.ok(filterArrows(arrows, { targets: 'squares' }).some(a => a.kind === 'control'));
const whiteOnly = names2(filterArrows(arrows, { side: 'w', kinds: 'contested' }));
assert.ok(whiteOnly.includes('pd4>e5') && !whiteOnly.includes('pd6>e5'), 'side filter uses all attacks to decide what is contested');

console.log('engine tests passed');
