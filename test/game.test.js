'use strict';

const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const game = require('../src/game');

beforeEach(() => {
  game.events.removeAllListeners();
});

function makeRoom(names, settings = { roundSeconds: 60, roundsPerPlayer: 1 }) {
  const players = new Map();
  names.forEach((name, index) => {
    const id = `p${index}`;
    players.set(id, { id, name, ready: false, score: 0 });
  });
  return {
    code: 'TEST12',
    hostId: 'p0',
    phase: 'waiting',
    endReason: null,
    players,
    settings,
    createdAt: Date.now(),
    game: null,
  };
}

function playWholeGame(room) {
  game.beginGame(room);
  while (room.phase === 'playing') {
    if (room.game.phase === 'reveal') {
      game.advanceAfterReveal(room);
      continue;
    }
    const word = room.game.word;
    for (const id of room.players.keys()) {
      if (id !== room.game.drawerId) game.handleGuess(room, id, word);
    }
  }
}

test('začátek hry: pořadí, slovo jen kreslíři, ostatní vidí masku', (t) => {
  const room = makeRoom(['Alfa', 'Beta', 'Gamma']);
  t.after(() => game.cleanup(room));

  const words = [];
  game.events.on('word', ({ playerId, word, round }) => words.push({ playerId, word, round }));
  game.beginGame(room);

  assert.equal(room.phase, 'playing');
  assert.equal(room.game.totalRounds, 3);
  assert.deepEqual(room.game.order, ['p0', 'p1', 'p2']);
  assert.equal(room.game.drawerId, 'p0');
  assert.equal(words.length, 1);
  assert.equal(words[0].playerId, 'p0');
  assert.equal(words[0].round, 1);

  const view = game.buildView(room);
  assert.equal(view.drawerId, 'p0');
  assert.equal(view.phase, 'drawing');
  assert.ok(!Object.hasOwn(view, 'word'));
  assert.equal(view.hint.length, room.game.word.length);
  Array.from(room.game.word).forEach((char, index) => {
    assert.equal(view.hint[index], /[\p{L}]/u.test(char) ? '_' : char);
  });
});

test('nápovědy: maska se odhalí po první a druhé třetině času kola', (t) => {
  const room = makeRoom(['Alfa', 'Beta', 'Gamma'], { roundSeconds: 60, roundsPerPlayer: 1 });
  t.after(() => game.cleanup(room));
  game.beginGame(room);

  const gameState = room.game;
  gameState.word = 'JABLKO';
  gameState.normalizedWord = 'jablko';
  gameState.hintPositions = [2, 1];
  gameState.hintsRevealed = 0;
  gameState.endsAt = Date.now() + 60_000;

  assert.equal(game.buildView(room).hint, '______');

  gameState.endsAt = Date.now() + 40_000;
  assert.equal(game.buildView(room).hint, '__B___');

  gameState.endsAt = Date.now() + 20_000;
  assert.equal(game.buildView(room).hint, '_AB___');
});

test('nápovědy: server pošle jen masku a nikdy celé slovo', (t) => {
  const room = makeRoom(['Alfa', 'Beta'], { roundSeconds: 60, roundsPerPlayer: 1 });
  t.after(() => game.cleanup(room));
  const hints = [];
  game.events.on('hint', ({ payload }) => hints.push(payload));
  game.beginGame(room);

  const gameState = room.game;
  gameState.word = 'JABLKO';
  gameState.normalizedWord = 'jablko';
  gameState.hintPositions = [2, 1];
  gameState.hintsRevealed = 0;
  gameState.endsAt = Date.now() - 1;

  assert.equal(game.syncHints(room), 2);
  assert.equal(hints.length, 2);
  assert.deepEqual(hints.map((hint) => hint.hint), ['__B___', '_AB___']);
  assert.deepEqual(hints.map((hint) => hint.revealed), [1, 2]);
  for (const hint of hints) {
    assert.ok(!Object.hasOwn(hint, 'word'));
    assert.ok(hint.hint.includes('_'));
    assert.notEqual(hint.hint, gameState.word);
  }
});

test('nápovědy: pozice jsou náhodné, unikátní a vždy zůstane skryté písmeno', () => {
  const variants = new Set();
  for (let i = 0; i < 60; i += 1) {
    const positions = game.chooseHintPositions('JABLKO');
    assert.ok(positions.length >= 1 && positions.length <= 2);
    assert.equal(new Set(positions).size, positions.length);
    for (const index of positions) assert.ok(index >= 0 && index < 6);
    variants.add(positions.join(','));
  }
  assert.ok(variants.size > 1, 'náhodný výběr má dát různé pozice');

  assert.equal(game.chooseHintPositions('A').length, 0);
  assert.ok(game.chooseHintPositions('LOĎ').length <= 2);
  assert.ok(game.chooseHintPositions('A B').every((index) => index !== 1));
});

test('nápovědy respektují délku kola a zachovají mezery i jiné znaky', (t) => {
  for (const roundSeconds of [30, 45, 120]) {
    const room = makeRoom(['Alfa', 'Beta'], { roundSeconds, roundsPerPlayer: 1 });
    t.after(() => game.cleanup(room));
    game.beginGame(room);
    const gameState = room.game;
    gameState.word = 'A B';
    gameState.normalizedWord = 'ab';
    gameState.hintPositions = [0];
    gameState.hintsRevealed = 0;

    const totalMs = roundSeconds * 1000;
    gameState.endsAt = Date.now() + totalMs;
    assert.equal(game.buildView(room).hint, '_ _');

    gameState.endsAt = Date.now() + (totalMs * 2) / 3;
    assert.equal(game.buildView(room).hint, 'A _');

    // Druhá nápověda se nekoná, protože by odhalila celé slovo.
    gameState.endsAt = Date.now() + totalMs / 3;
    assert.equal(game.buildView(room).hint, 'A _');
  }
});

test('nápovědy se zruší při předčasném konci kola', (t) => {
  const room = makeRoom(['Alfa', 'Beta', 'Gamma'], { roundSeconds: 90, roundsPerPlayer: 1 });
  t.after(() => game.cleanup(room));
  const hints = [];
  game.events.on('hint', ({ payload }) => hints.push(payload));
  game.beginGame(room);

  const gameState = room.game;
  assert.ok(gameState.hintTimerId);
  const word = gameState.word;
  game.handleGuess(room, 'p1', word);
  game.handleGuess(room, 'p2', word);

  assert.equal(gameState.phase, 'reveal');
  assert.equal(gameState.hintTimerId, null);
  assert.equal(game.syncHints(room), 0);
  assert.equal(hints.length, 0);
});

test('nápovědy se v dalším kole vynulují a použije se nové slovo', (t) => {
  const room = makeRoom(['Alfa', 'Beta', 'Gamma'], { roundSeconds: 30, roundsPerPlayer: 1 });
  t.after(() => game.cleanup(room));
  game.beginGame(room);

  const gameState = room.game;
  const firstWord = gameState.word;
  gameState.endsAt = Date.now() - 1;
  game.syncHints(room);
  assert.ok(gameState.hintsRevealed > 0);

  game.tick(room);
  game.advanceAfterReveal(room);

  assert.equal(gameState.roundIndex, 1);
  assert.equal(gameState.hintsRevealed, 0);
  assert.notEqual(gameState.word, firstWord);
  assert.ok(gameState.hintTimerId);
  const expected = Array.from(gameState.word, (char) => (/[\p{L}]/u.test(char) ? '_' : char)).join('');
  assert.equal(game.buildView(room).hint, expected);
});

test('nápovědy nikdy neodhalí všechna písmena před koncem kola', (t) => {
  const room = makeRoom(['Alfa', 'Beta'], { roundSeconds: 30, roundsPerPlayer: 1 });
  t.after(() => game.cleanup(room));
  game.beginGame(room);

  room.game.endsAt = Date.now() - 1;
  const view = game.buildView(room);

  assert.ok(view.hint.includes('_'));
  assert.notEqual(view.hint, room.game.word);
  assert.ok(!Object.hasOwn(view, 'word'));
});

test('bodování: 2 body hádajícímu, 1 kreslíři, bez duplicit', (t) => {
  const room = makeRoom(['Alfa', 'Beta', 'Gamma']);
  t.after(() => game.cleanup(room));
  game.beginGame(room);
  const word = room.game.word;

  game.handleGuess(room, 'p1', ` ${word.toUpperCase()} `);
  assert.equal(room.players.get('p1').score, 2);
  assert.equal(room.players.get('p0').score, 1);
  assert.deepEqual(game.buildView(room).guessedIds, ['p1']);

  game.handleGuess(room, 'p1', word);
  assert.equal(room.players.get('p1').score, 2);
  assert.equal(room.players.get('p0').score, 1);

  game.handleGuess(room, 'p2', 'určitě špatně');
  assert.equal(room.players.get('p2').score, 0);

  game.handleGuess(room, 'p0', word);
  assert.equal(room.players.get('p0').score, 1);
});

test('všichni uhádli: kolo končí předčasně a slovo se odhalí', (t) => {
  const room = makeRoom(['Alfa', 'Beta', 'Gamma']);
  t.after(() => game.cleanup(room));

  let ended = 0;
  game.events.on('roundEnd', ({ payload }) => {
    ended += 1;
    assert.equal(payload.reason, 'Všichni uhádli.');
  });
  game.beginGame(room);
  const word = room.game.word;

  game.handleGuess(room, 'p1', word);
  game.handleGuess(room, 'p2', word);

  assert.equal(ended, 1);
  assert.equal(room.game.phase, 'reveal');
  assert.equal(room.game.lastWord, word);
  assert.equal(room.game.timerId, null);
  assert.equal(game.buildView(room).lastWord, word);
});

test('vypršení času odhalí slovo', (t) => {
  const room = makeRoom(['Alfa', 'Beta']);
  t.after(() => game.cleanup(room));
  game.beginGame(room);
  const word = room.game.word;

  room.game.endsAt = Date.now() - 1;
  game.tick(room);

  assert.equal(room.game.phase, 'reveal');
  assert.equal(room.game.lastWord, word);
  assert.equal(room.game.timerId, null);
  assert.equal(room.game.hintTimerId, null);
});

test('běžný tik časovače neposílá celý stav, jen ukončí kolo po vypršení', (t) => {
  const room = makeRoom(['Alfa', 'Beta']);
  t.after(() => game.cleanup(room));
  game.beginGame(room);

  let updates = 0;
  game.events.on('update', () => { updates += 1; });

  const view = game.buildView(room);
  assert.equal(view.endsAt, room.game.endsAt);
  assert.ok(Number.isFinite(view.serverNow));

  game.tick(room);
  assert.equal(updates, 0);

  room.game.endsAt = Date.now() - 1;
  game.tick(room);
  assert.equal(updates, 1);
  assert.equal(room.game.phase, 'reveal');
});

test('odpojení kreslíře přeskočí jeho kolo', (t) => {
  const room = makeRoom(['Alfa', 'Beta', 'Gamma']);
  t.after(() => game.cleanup(room));
  game.beginGame(room);

  room.players.delete('p0');
  game.handlePlayerLeft(room, 'p0', 'Alfa');

  assert.equal(room.game.roundIndex, 1);
  assert.equal(room.game.drawerId, 'p1');
  assert.equal(room.game.phase, 'drawing');
  assert.equal(room.game.totalRounds, 3);
  assert.equal(room.game.hintsRevealed, 0);
  assert.ok(room.game.hintTimerId);
});

test('pokles pod dva hráče ukončí hru a vyčistí časovače', (t) => {
  const room = makeRoom(['Alfa', 'Beta']);
  t.after(() => game.cleanup(room));

  let aborted = false;
  game.events.on('aborted', () => { aborted = true; });
  game.beginGame(room);

  room.players.delete('p1');
  game.handlePlayerLeft(room, 'p1', 'Beta');

  assert.equal(room.phase, 'ended');
  assert.equal(room.game.phase, 'finished');
  assert.equal(aborted, true);
  assert.equal(room.game.timerId, null);
  assert.equal(room.game.revealTimerId, null);
  assert.equal(room.game.hintTimerId, null);
});

test('každý hráč kreslí jednou a po všech kolech je výsledné pořadí', (t) => {
  const room = makeRoom(['Alfa', 'Beta', 'Gamma']);
  t.after(() => game.cleanup(room));
  game.beginGame(room);

  const drawers = [];
  for (let round = 0; round < room.game.totalRounds; round += 1) {
    drawers.push(room.game.drawerId);
    const word = room.game.word;
    for (const id of room.players.keys()) {
      if (id !== room.game.drawerId) game.handleGuess(room, id, word);
    }
    assert.equal(room.game.phase, 'reveal');
    game.advanceAfterReveal(room);
  }

  assert.deepEqual(drawers, ['p0', 'p1', 'p2']);
  assert.equal(room.phase, 'ended');
  const view = game.buildView(room);
  assert.equal(view.ranking.length, 3);
  assert.deepEqual(view.ranking.map((player) => player.score), [6, 6, 6]);
});

test('dvě kola na hráče: každý hráč kreslí dvakrát za sebou v opakovaném pořadí', (t) => {
  const room = makeRoom(['Alfa', 'Beta', 'Gamma'], { roundSeconds: 60, roundsPerPlayer: 2 });
  t.after(() => game.cleanup(room));
  game.beginGame(room);

  assert.equal(room.game.totalRounds, 6);
  const drawers = [];
  for (let round = 0; round < room.game.totalRounds; round += 1) {
    drawers.push(room.game.drawerId);
    const word = room.game.word;
    for (const id of room.players.keys()) {
      if (id !== room.game.drawerId) game.handleGuess(room, id, word);
    }
    assert.equal(room.game.phase, 'reveal');
    game.advanceAfterReveal(room);
  }

  assert.deepEqual(drawers, ['p0', 'p1', 'p2', 'p0', 'p1', 'p2']);
  assert.equal(room.phase, 'ended');
  const scores = game.buildView(room).ranking.map((player) => player.score);
  assert.deepEqual(scores, [12, 12, 12]);
});

test('nová hra ve stejné místnosti vynuluje skóre, ostatní místnosti nechá být', (t) => {
  const roomA = makeRoom(['Alfa', 'Beta', 'Gamma']);
  const roomB = makeRoom(['Delta', 'Epsilon', 'Zeta']);
  t.after(() => {
    game.cleanup(roomA);
    game.cleanup(roomB);
  });

  playWholeGame(roomA);
  playWholeGame(roomB);
  assert.deepEqual(game.buildView(roomA).ranking.map((player) => player.score), [6, 6, 6]);
  assert.deepEqual(game.buildView(roomB).ranking.map((player) => player.score), [6, 6, 6]);

  // Výsledky předchozí hry zůstávají dostupné i po návratu do čekárny.
  game.resetToLobby(roomA);
  assert.deepEqual(Array.from(roomA.players.values(), (player) => player.score), [6, 6, 6]);
  assert.deepEqual(Array.from(roomB.players.values(), (player) => player.score), [6, 6, 6]);

  // Teprve zahájení nové hry v místnosti A skóre vynuluje.
  game.beginGame(roomA);
  assert.deepEqual(Array.from(roomA.players.values(), (player) => player.score), [0, 0, 0]);
  assert.deepEqual(game.buildView(roomA).ranking.map((player) => player.score), [0, 0, 0]);
  assert.deepEqual(Array.from(roomB.players.values(), (player) => player.score), [6, 6, 6]);

  // Bodování nové hry navazuje od nuly.
  const word = roomA.game.word;
  const guesserId = Array.from(roomA.players.keys()).find((id) => id !== roomA.game.drawerId);
  game.handleGuess(roomA, guesserId, word);
  assert.equal(roomA.players.get(guesserId).score, 2);
  assert.equal(roomA.players.get(roomA.game.drawerId).score, 1);
});

test('počet kol odpovídá hráčům a nastavení, i když je jiné než výchozí', (t) => {
  const room = makeRoom(['Alfa', 'Beta', 'Gamma'], { roundSeconds: 120, roundsPerPlayer: 4 });
  t.after(() => game.cleanup(room));
  game.beginGame(room);

  assert.equal(room.game.totalRounds, 12);
  assert.equal(room.game.roundSeconds, 120);
  const remaining = room.game.endsAt - Date.now();
  assert.ok(remaining > 118_000 && remaining <= 120_000);
});

test('slovník obsahuje dostatek unikátních českých slov', () => {
  const words = require('../src/words');
  assert.ok(words.length >= 100);
  assert.equal(new Set(words).size, words.length);
  assert.ok(words.every((word) => typeof word === 'string' && word.length > 1));
});
