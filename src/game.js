'use strict';

const { EventEmitter } = require('node:events');
const { randomInt } = require('node:crypto');
const {
  MIN_PLAYERS,
  REVEAL_SECONDS,
  ROUND_SECONDS_DEFAULT,
  ROUNDS_PER_PLAYER_DEFAULT,
} = require('./config');
const WORDS = require('./words');

const events = new EventEmitter();

const HINTS_PER_ROUND = 2;
const HINT_THRESHOLDS = [1 / 3, 2 / 3];

function clearTimers(gameState) {
  if (!gameState) return;
  if (gameState.timerId) clearInterval(gameState.timerId);
  if (gameState.revealTimerId) clearTimeout(gameState.revealTimerId);
  if (gameState.hintTimerId) clearTimeout(gameState.hintTimerId);
  gameState.timerId = null;
  gameState.revealTimerId = null;
  gameState.hintTimerId = null;
  gameState.endsAt = null;
}

function emitUpdate(room) {
  events.emit('update', { room });
}

function emitMessage(room, text, type = 'info', name = 'Systém') {
  events.emit('message', { room, payload: { name, text, type } });
}

function normalize(value) {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('cs')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

function isLetter(char) {
  return /[\p{L}]/u.test(char);
}

// Pozice písmen, ze kterých se náhodně vybírají nápovědy.
function letterPositions(word) {
  const positions = [];
  Array.from(word).forEach((char, index) => {
    if (isLetter(char)) positions.push(index);
  });
  return positions;
}

function chooseHintPositions(word) {
  const positions = letterPositions(word);
  // Alespoň jedno písmeno zůstane skryté, aby se před koncem kola neprozradilo celé slovo.
  const maxHints = Math.max(0, Math.min(HINTS_PER_ROUND, positions.length - 1));
  for (let i = positions.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [positions[i], positions[j]] = [positions[j], positions[i]];
  }
  return positions.slice(0, maxHints);
}

function buildHint(word, positions = [], revealed = 0) {
  const visible = new Set(positions.slice(0, revealed));
  return Array.from(word, (char, index) => {
    if (!isLetter(char)) return char;
    return visible.has(index) ? char : '_';
  }).join('');
}

function dueHints(gameState, now = Date.now()) {
  if (!gameState || gameState.phase !== 'drawing' || !gameState.endsAt) return 0;
  const totalMs = (gameState.roundSeconds || ROUND_SECONDS_DEFAULT) * 1000;
  if (totalMs <= 0) return 0;
  const elapsed = totalMs - (gameState.endsAt - now);
  let count = 0;
  for (const threshold of HINT_THRESHOLDS) {
    if (elapsed >= totalMs * threshold) count += 1;
  }
  return count;
}

function syncHints(room) {
  const gameState = room.game;
  if (!gameState || room.phase !== 'playing' || gameState.phase !== 'drawing') return 0;

  const target = Math.min(dueHints(gameState), gameState.hintPositions.length);
  let emitted = 0;
  while (gameState.hintsRevealed < target) {
    gameState.hintsRevealed += 1;
    emitted += 1;
    events.emit('hint', {
      room,
      payload: {
        round: gameState.roundIndex + 1,
        hint: buildHint(gameState.word, gameState.hintPositions, gameState.hintsRevealed),
        revealed: gameState.hintsRevealed,
        total: gameState.hintPositions.length,
      },
    });
  }
  return emitted;
}

function scheduleHint(room) {
  const gameState = room.game;
  if (!gameState || gameState.phase !== 'drawing' || !gameState.endsAt) return;
  if (gameState.hintTimerId) {
    clearTimeout(gameState.hintTimerId);
    gameState.hintTimerId = null;
  }
  if (gameState.hintsRevealed >= gameState.hintPositions.length) return;

  const totalMs = gameState.roundSeconds * 1000;
  const thresholdMs = totalMs * HINT_THRESHOLDS[gameState.hintsRevealed];
  const elapsed = totalMs - (gameState.endsAt - Date.now());
  const delay = Math.max(0, thresholdMs - elapsed);
  const roundToken = gameState.roundIndex;

  gameState.hintTimerId = setTimeout(() => {
    gameState.hintTimerId = null;
    // Pojistka: nápověda se nesmí zobrazit v jiném kole ani po skončení kola.
    if (room.phase !== 'playing' || gameState.phase !== 'drawing' || gameState.roundIndex !== roundToken) {
      return;
    }
    syncHints(room);
    scheduleHint(room);
  }, delay);
}

function computeRanking(room) {
  return Array.from(room.players.values(), (player) => ({
    id: player.id,
    name: player.name,
    score: player.score || 0,
  })).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'cs'));
}

function pickWord(gameState) {
  let available = WORDS.filter((word) => !gameState.usedWords.has(word));
  if (available.length === 0) {
    gameState.usedWords.clear();
    available = WORDS;
  }
  const word = available[randomInt(available.length)];
  gameState.usedWords.add(word);
  return word;
}

function beginGame(room) {
  const settings = room.settings || {};
  const roundSeconds = settings.roundSeconds || ROUND_SECONDS_DEFAULT;
  const roundsPerPlayer = settings.roundsPerPlayer || ROUNDS_PER_PLAYER_DEFAULT;
  const playerIds = Array.from(room.players.keys());
  // Pořadí kreslících se opakuje, aby každý hráč kreslil přesně roundsPerPlayer krát.
  const order = Array.from({ length: roundsPerPlayer }, () => playerIds).flat();
  room.phase = 'playing';
  room.endReason = null;
  for (const player of room.players.values()) {
    player.ready = false;
    // Skóre je lokální pro aktuální hru v místnosti; výsledky staré hry
    // zůstávají zachované až do tohoto bodu.
    player.score = 0;
  }

  room.game = {
    order,
    roundSeconds,
    roundsPerPlayer,
    totalRounds: order.length,
    roundIndex: 0,
    phase: 'idle',
    drawerId: null,
    word: null,
    normalizedWord: null,
    guessed: new Set(),
    scored: new Set(),
    usedWords: new Set(),
    endsAt: null,
    timerId: null,
    revealTimerId: null,
    hintPositions: [],
    hintsRevealed: 0,
    hintTimerId: null,
    lastWord: null,
    lastReason: null,
  };

  startRound(room);
  return { room };
}

function startRound(room) {
  const gameState = room.game;
  if (!gameState || room.phase !== 'playing') return;
  clearTimers(gameState);

  while (gameState.roundIndex < gameState.totalRounds && !room.players.has(gameState.order[gameState.roundIndex])) {
    emitMessage(room, `Kolo hráče ${gameState.order[gameState.roundIndex]} přeskočeno – hráč odešel.`);
    gameState.roundIndex += 1;
  }
  if (gameState.roundIndex >= gameState.totalRounds) {
    endGame(room, 'Všechna kola dokončena.');
    return;
  }

  gameState.drawerId = gameState.order[gameState.roundIndex];
  gameState.word = pickWord(gameState);
  gameState.normalizedWord = normalize(gameState.word);
  gameState.guessed = new Set();
  gameState.hintPositions = chooseHintPositions(gameState.word);
  gameState.hintsRevealed = 0;
  gameState.phase = 'drawing';
  gameState.lastWord = null;
  gameState.lastReason = null;
  gameState.endsAt = Date.now() + gameState.roundSeconds * 1000;
  scheduleHint(room);
  gameState.timerId = setInterval(() => tick(room), 1000);

  events.emit('word', {
    room,
    playerId: gameState.drawerId,
    word: gameState.word,
    round: gameState.roundIndex + 1,
  });
  emitMessage(room, `Kolo ${gameState.roundIndex + 1}/${gameState.totalRounds} – nyní kreslí ${room.players.get(gameState.drawerId).name}.`);
  emitUpdate(room);
}

function tick(room) {
  const gameState = room.game;
  if (!gameState || room.phase !== 'playing' || gameState.phase !== 'drawing') return;

  // Běžný tik pouze kontroluje konec kola. Celý stav se neposílá; klient
  // dopočítává zbývající čas z endsAt a server zůstává autoritou ukončení.
  if (gameState.endsAt - Date.now() <= 0) endRound(room, 'Čas vypršel.');
}

function endRound(room, reason) {
  const gameState = room.game;
  if (!gameState || gameState.phase !== 'drawing') return;

  clearTimers(gameState);
  gameState.phase = 'reveal';
  gameState.lastWord = gameState.word;
  gameState.lastReason = reason;

  events.emit('roundEnd', {
    room,
    payload: {
      round: gameState.roundIndex + 1,
      word: gameState.word,
      reason,
      ranking: computeRanking(room),
    },
  });
  emitMessage(room, `Slovo bylo: ${gameState.word}`, 'reveal');
  emitUpdate(room);

  gameState.revealTimerId = setTimeout(() => {
    gameState.revealTimerId = null;
    advanceAfterReveal(room);
  }, REVEAL_SECONDS * 1000);
}

function advanceAfterReveal(room) {
  const gameState = room.game;
  if (!gameState || gameState.phase !== 'reveal') return;
  if (gameState.revealTimerId) clearTimeout(gameState.revealTimerId);
  gameState.revealTimerId = null;
  gameState.roundIndex += 1;
  startRound(room);
}

function handleGuess(room, socketId, text) {
  const gameState = room.game;
  if (!gameState || room.phase !== 'playing' || gameState.phase !== 'drawing') return;
  if (!room.players.has(socketId) || socketId === gameState.drawerId) return;

  const guess = String(text).trim();
  if (!guess) return;
  const guesser = room.players.get(socketId);
  const scoreKey = `${socketId}|${gameState.word}`;

  if (normalize(guess) === gameState.normalizedWord) {
    if (gameState.guessed.has(socketId) || gameState.scored.has(scoreKey)) return;
    gameState.guessed.add(socketId);
    gameState.scored.add(scoreKey);
    guesser.score = (guesser.score || 0) + 2;

    const drawer = room.players.get(gameState.drawerId);
    if (drawer) drawer.score = (drawer.score || 0) + 1;

    emitMessage(room, `${guesser.name} uhádl/a slovo!`, 'correct', guesser.name);
    emitUpdate(room);

    const guessers = Array.from(room.players.keys()).filter((id) => id !== gameState.drawerId);
    if (guessers.length > 0 && guessers.every((id) => gameState.guessed.has(id))) {
      endRound(room, 'Všichni uhádli.');
    }
    return;
  }

  emitMessage(room, guess, 'guess', guesser.name);
}

function handlePlayerLeft(room, playerId, name = 'Hráč') {
  const gameState = room.game;
  if (!gameState || room.phase !== 'playing') return false;

  if (room.players.size < MIN_PLAYERS) {
    endGame(room, 'V místnosti zbyl méně než 2 hráči.', true);
    return true;
  }

  if (gameState.phase === 'drawing') {
    if (playerId === gameState.drawerId) {
      emitMessage(room, `Kreslíř ${name} odešel, kolo se přeskočí.`);
      clearTimers(gameState);
      gameState.roundIndex += 1;
      startRound(room);
      return true;
    }

    const guessers = Array.from(room.players.keys()).filter((id) => id !== gameState.drawerId);
    if (guessers.length > 0 && guessers.every((id) => gameState.guessed.has(id))) {
      endRound(room, 'Všichni zbylí hráči uhádli.');
    } else {
      emitUpdate(room);
    }
  } else {
    emitUpdate(room);
  }
  return true;
}

function endGame(room, reason, aborted = false) {
  const gameState = room.game;
  if (room.phase === 'ended' && (!gameState || gameState.phase === 'finished')) return { room };
  if (gameState) clearTimers(gameState);

  if (gameState) gameState.phase = 'finished';
  room.phase = 'ended';
  room.endReason = reason;

  const payload = { reason, ranking: computeRanking(room) };
  if (aborted) events.emit('aborted', { room, payload });
  events.emit('over', { room, payload });
  emitUpdate(room);
  return { room };
}

function resetToLobby(room) {
  clearTimers(room.game);
  room.phase = 'waiting';
  room.endReason = null;
  room.game = null;
  for (const player of room.players.values()) player.ready = false;
  emitUpdate(room);
  return { room };
}

function cleanup(room) {
  clearTimers(room.game);
}

function buildView(room) {
  const gameState = room.game;
  if (!gameState || room.phase === 'waiting') return null;

  const now = Date.now();
  const revealed = gameState.phase === 'drawing'
    ? Math.min(dueHints(gameState, now), (gameState.hintPositions || []).length)
    : 0;

  return {
    round: gameState.totalRounds ? gameState.roundIndex + 1 : 0,
    totalRounds: gameState.totalRounds,
    roundSeconds: gameState.roundSeconds || ROUND_SECONDS_DEFAULT,
    phase: gameState.phase,
    drawerId: gameState.drawerId,
    timeLeft: gameState.endsAt ? Math.max(0, Math.ceil((gameState.endsAt - now) / 1000)) : 0,
    endsAt: gameState.endsAt,
    serverNow: now,
    hint: gameState.phase === 'drawing'
      ? buildHint(gameState.word, gameState.hintPositions, revealed)
      : '',
    lastWord: gameState.lastWord,
    lastReason: gameState.lastReason,
    guessedCount: gameState.guessed.size,
    guessedIds: Array.from(gameState.guessed),
    ranking: computeRanking(room),
  };
}

module.exports = {
  events,
  beginGame,
  handleGuess,
  tick,
  handlePlayerLeft,
  advanceAfterReveal,
  endGame,
  resetToLobby,
  cleanup,
  buildView,
  syncHints,
  chooseHintPositions,
};
