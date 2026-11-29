'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const drawing = require('../src/drawing');
const { parseStroke } = require('../src/validation');

function makeRoom(phase = 'drawing') {
  const players = new Map([
    ['p0', { id: 'p0', name: 'Alfa', score: 0 }],
    ['p1', { id: 'p1', name: 'Beta', score: 0 }],
    ['p2', { id: 'p2', name: 'Gamma', score: 0 }],
  ]);
  return {
    code: 'DRAW01',
    phase: 'playing',
    players,
    game: { phase, roundIndex: 0, drawerId: 'p0' },
  };
}

function stroke(overrides = {}) {
  return {
    round: 1,
    strokeId: 7,
    points: [{ x: 0.12345, y: 0.5 }, { x: 0.6, y: 0.75 }],
    color: '#FF00AA',
    width: 0.01,
    erase: false,
    ...overrides,
  };
}

test('parseStroke sanitizuje barvu, souřadnice a vynutí barvu gumy', () => {
  const parsed = parseStroke(stroke());
  assert.equal(parsed.color, '#ff00aa');
  assert.equal(parsed.width, 0.01);
  assert.deepEqual(parsed.points, [{ x: 0.1235, y: 0.5 }, { x: 0.6, y: 0.75 }]);

  const erased = parseStroke(stroke({ erase: true }));
  assert.equal(erased.color, '#000000');
  assert.equal(erased.erase, true);
});

test('parseStroke odmítne špatné souřadnice, barvu, tloušťku i příliš velký payload', () => {
  assert.equal(parseStroke(stroke({ points: [{ x: 1.2, y: 0.5 }] })), null);
  assert.equal(parseStroke(stroke({ points: [{ x: NaN, y: 0.5 }] })), null);
  assert.equal(parseStroke(stroke({ points: Array.from({ length: 13 }, () => ({ x: 0.1, y: 0.2 })) })), null);
  assert.equal(parseStroke(stroke({ color: 'red' })), null);
  assert.equal(parseStroke(stroke({ width: 0 })), null);
  assert.equal(parseStroke(stroke({ width: 1 })), null);
  assert.equal(parseStroke(stroke({ erase: 'ano' })), null);
  assert.equal(parseStroke(stroke({ padding: 'x'.repeat(3000) })), null);
});

test('kreslit smí jen kreslíř v aktivním kole se správným číslem kola', () => {
  const room = makeRoom();
  drawing.startRound(room, 1);

  assert.ok(drawing.handleStroke(null, 'p0', stroke()).error);
  assert.ok(drawing.handleStroke(room, 'p1', stroke()).error);
  assert.ok(drawing.handleStroke(room, 'p0', stroke({ round: 2 })).error);
  assert.ok(drawing.handleStroke(room, 'p0', stroke({ points: [{ x: 3, y: 0 }] })).error);

  const allowed = drawing.handleStroke(room, 'p0', stroke());
  assert.ok(allowed.value);
  assert.equal(allowed.value.playerId, 'p0');
  assert.equal(allowed.value.color, '#ff00aa');

  room.game.phase = 'reveal';
  assert.ok(drawing.handleStroke(room, 'p0', stroke({ strokeId: 8 })).error);
  room.game.phase = 'drawing';
  room.game.roundIndex = 1;
  assert.ok(drawing.handleStroke(room, 'p0', stroke({ round: 1, strokeId: 9 })).error);
});

test('server omezí frekvenci tahů a vymazání', () => {
  const room = makeRoom();
  room.players.set('limit0', { id: 'limit0', name: 'Delta', score: 0 });
  room.game.drawerId = 'limit0';
  drawing.startRound(room, 1);

  assert.ok(drawing.handleStroke(room, 'limit0', stroke()).value);
  assert.ok(drawing.handleStroke(room, 'limit0', stroke({ strokeId: 8 })).error);

  assert.ok(drawing.handleClear(room, 'limit0', { round: 1 }).value);
  assert.ok(drawing.handleClear(room, 'limit0', { round: 1 }).error);
  assert.ok(drawing.handleClear(room, 'p1', { round: 1 }).error);
  assert.ok(drawing.handleClear(room, 'limit0', { round: 2 }).error);
});

test('historie pro pozdějšího hráče se čistí při vymazání i novém kole', () => {
  const room = makeRoom();
  room.players.set('sync0', { id: 'sync0', name: 'Delta', score: 0 });
  room.game.drawerId = 'sync0';
  drawing.startRound(room, 1);
  drawing.handleStroke(room, 'sync0', stroke());
  assert.equal(drawing.buildSync(room).batches.length, 1);

  drawing.handleClear(room, 'sync0', { round: 1 });
  assert.equal(drawing.buildSync(room).batches.length, 0);

  drawing.handleStroke(room, 'sync0', stroke({ strokeId: 2 }));
  room.game.phase = 'reveal';
  assert.equal(drawing.buildSync(room), null);

  room.game.phase = 'drawing';
  room.game.roundIndex = 1;
  drawing.startRound(room, 2);
  assert.equal(drawing.buildSync(room).batches.length, 0);
  drawing.stopRound(room, 2);
  assert.equal(drawing.buildSync(room), null);
});
