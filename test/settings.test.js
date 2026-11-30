'use strict';

const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const game = require('../src/game');
const { createRoom, updateSettings, startGame, buildPublicState } = require('../src/roomManager');

beforeEach(() => {
  game.events.removeAllListeners();
});

function addReadyPlayer(room, id, name) {
  room.players.set(id, { id, name, ready: true, score: 0 });
  room.players.get(room.hostId).ready = true;
}

test('nová místnost má výchozí 60 s a 2 kola na hráče', () => {
  const room = createRoom('Alfa', 's1');
  const state = buildPublicState(room);

  assert.deepEqual(state.settings, { roundSeconds: 60, roundsPerPlayer: 2 });
  assert.equal(state.settingsEditable, true);
  assert.equal(state.totalRounds, 2);
});

test('zakladatel může změnit délku kola i počet kol, změny se promítnou do stavu', () => {
  const room = createRoom('Alfa', 's1');

  const changed = updateSettings(room, 's1', { roundSeconds: 90, roundsPerPlayer: 4 });
  assert.ok(!changed.error);
  assert.deepEqual(room.settings, { roundSeconds: 90, roundsPerPlayer: 4 });
  assert.deepEqual(buildPublicState(room).settings, { roundSeconds: 90, roundsPerPlayer: 4 });

  updateSettings(room, 's1', { roundSeconds: 45 });
  assert.deepEqual(room.settings, { roundSeconds: 45, roundsPerPlayer: 4 });

  updateSettings(room, 's1', { roundsPerPlayer: 5 });
  assert.deepEqual(room.settings, { roundSeconds: 45, roundsPerPlayer: 5 });
});

test('hraniční hodnoty nastavení jsou povolené', () => {
  const room = createRoom('Alfa', 's1');

  assert.ok(!updateSettings(room, 's1', { roundSeconds: 30, roundsPerPlayer: 1 }).error);
  assert.deepEqual(room.settings, { roundSeconds: 30, roundsPerPlayer: 1 });
  assert.ok(!updateSettings(room, 's1', { roundSeconds: 180, roundsPerPlayer: 5 }).error);
  assert.deepEqual(room.settings, { roundSeconds: 180, roundsPerPlayer: 5 });
});

test('neplatné hodnoty server odmítne a nastavení zůstane beze změny', () => {
  const room = createRoom('Alfa', 's1');
  updateSettings(room, 's1', { roundSeconds: 60, roundsPerPlayer: 2 });

  for (const roundSeconds of [29, 31, 181, 60.5, 0, -15, '60', NaN, null]) {
    assert.ok(updateSettings(room, 's1', { roundSeconds }).error, `má odmítnout ${roundSeconds}`);
    assert.deepEqual(room.settings, { roundSeconds: 60, roundsPerPlayer: 2 });
  }

  for (const roundsPerPlayer of [0, 6, 1.5, '3', NaN, null]) {
    assert.ok(updateSettings(room, 's1', { roundsPerPlayer }).error, `má odmítnout ${roundsPerPlayer}`);
    assert.deepEqual(room.settings, { roundSeconds: 60, roundsPerPlayer: 2 });
  }
});

test('nastavení nemůže měnit jiný hráč než zakladatel', () => {
  const room = createRoom('Alfa', 's1');
  addReadyPlayer(room, 's2', 'Beta');

  const result = updateSettings(room, 's2', { roundSeconds: 90 });
  assert.match(result.error, /zakladatel/);
  assert.deepEqual(room.settings, { roundSeconds: 60, roundsPerPlayer: 2 });
});

test('po zahájení hry je nastavení zamčené', () => {
  const room = createRoom('Alfa', 's1');
  addReadyPlayer(room, 's2', 'Beta');
  updateSettings(room, 's1', { roundSeconds: 30, roundsPerPlayer: 3 });

  assert.ok(!startGame(room, 's1').error);
  assert.equal(room.phase, 'playing');

  const result = updateSettings(room, 's1', { roundSeconds: 180 });
  assert.match(result.error, /čekárně/);
  assert.deepEqual(room.settings, { roundSeconds: 30, roundsPerPlayer: 3 });

  game.cleanup(room);
});

test('hra převezme nastavení: celkový počet kol i délka kola', (t) => {
  const room = createRoom('Alfa', 's1');
  addReadyPlayer(room, 's2', 'Beta');
  addReadyPlayer(room, 's3', 'Gamma');
  updateSettings(room, 's1', { roundSeconds: 45, roundsPerPlayer: 3 });
  t.after(() => game.cleanup(room));

  assert.ok(!startGame(room, 's1').error);

  assert.equal(room.game.totalRounds, 9);
  assert.equal(room.game.roundSeconds, 45);
  const remaining = room.game.endsAt - Date.now();
  assert.ok(remaining > 43_000 && remaining <= 45_000);

  const view = game.buildView(room);
  assert.equal(view.totalRounds, 9);
  assert.equal(view.roundSeconds, 45);
  assert.ok(view.timeLeft > 42 && view.timeLeft <= 45);
});

test('hra bez uloženého nastavení použije výchozí 60 s a 2 kola', (t) => {
  const room = createRoom('Alfa', 's1');
  addReadyPlayer(room, 's2', 'Beta');
  delete room.settings;
  t.after(() => game.cleanup(room));

  assert.ok(!startGame(room, 's1').error);
  assert.equal(room.game.totalRounds, 4);
  assert.equal(room.game.roundSeconds, 60);
});
