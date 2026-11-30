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
