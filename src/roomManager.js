'use strict';

const { randomInt } = require('node:crypto');
const {
  MIN_PLAYERS,
  MAX_PLAYERS,
  ROOM_CODE_LENGTH,
  ROUND_SECONDS_MIN,
  ROUND_SECONDS_MAX,
  ROUND_SECONDS_STEP,
  ROUND_SECONDS_DEFAULT,
  ROUNDS_PER_PLAYER_MIN,
  ROUNDS_PER_PLAYER_MAX,
  ROUNDS_PER_PLAYER_DEFAULT,
} = require('./config');
const { normalizeRoundSeconds, normalizeRoundsPerPlayer } = require('./validation');
const game = require('./game');

// Bez znaků, které se snadno pletou (0/O, 1/I).
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rooms = new Map();

function generateCode() {
  let code;
  do {
    code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
      code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    }
  } while (rooms.has(code));
  return code;
}

function makePlayer(socketId, name) {
  return { id: socketId, name, ready: false, joinedAt: Date.now(), score: 0 };
}

function defaultSettings() {
  return {
    roundSeconds: ROUND_SECONDS_DEFAULT,
    roundsPerPlayer: ROUNDS_PER_PLAYER_DEFAULT,
  };
}

function getSettings(room) {
  return room.settings || defaultSettings();
}

function createRoom(name, socketId) {
  const room = {
    code: generateCode(),
    hostId: socketId,
    phase: 'waiting',
    endReason: null,
    players: new Map([[socketId, makePlayer(socketId, name)]]),
    settings: defaultSettings(),
    createdAt: Date.now(),
    game: null,
  };
  rooms.set(room.code, room);
  return room;
}

// Nastavení smí měnit jen zakladatel a jen před zahájením hry.
function updateSettings(room, socketId, patch) {
  if (room.phase !== 'waiting') {
    return { error: 'Nastavení lze měnit jen v čekárně před zahájením hry.' };
  }
  if (room.hostId !== socketId) {
    return { error: 'Nastavení může měnit pouze zakladatel místnosti.' };
  }

  const current = getSettings(room);
  const changes = patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {};
  let roundSeconds = current.roundSeconds;
  let roundsPerPlayer = current.roundsPerPlayer;

  if (changes.roundSeconds !== undefined) {
    roundSeconds = normalizeRoundSeconds(changes.roundSeconds);
    if (roundSeconds === null) {
      return {
        error: `Délka kola musí být celé číslo ${ROUND_SECONDS_MIN}–${ROUND_SECONDS_MAX} s po ${ROUND_SECONDS_STEP} s.`,
      };
    }
  }
  if (changes.roundsPerPlayer !== undefined) {
    roundsPerPlayer = normalizeRoundsPerPlayer(changes.roundsPerPlayer);
    if (roundsPerPlayer === null) {
      return {
        error: `Počet kol na hráče musí být celé číslo ${ROUNDS_PER_PLAYER_MIN}–${ROUNDS_PER_PLAYER_MAX}.`,
      };
    }
  }

  room.settings = { roundSeconds, roundsPerPlayer };
  return { room };
}

function getRoom(code) {
  return rooms.get(code) || null;
}

function getRoomBySocket(socketId) {
  for (const room of rooms.values()) {
    if (room.players.has(socketId)) return room;
  }
  return null;
}

function joinRoom(code, name, socketId) {
  const room = getRoom(code);
  if (!room) return { error: 'Místnost s tímto kódem neexistuje.' };
  if (room.players.size >= MAX_PLAYERS) return { error: 'Místnost je plná (maximum 6 hráčů).' };

  const wanted = name.toLocaleLowerCase('cs');
  for (const player of room.players.values()) {
    if (player.name.toLocaleLowerCase('cs') === wanted) {
      return { error: 'Hráč s touto přezdívkou už v místnosti je.' };
    }
  }

  room.players.set(socketId, makePlayer(socketId, name));
  return { room };
}

function readyCount(room) {
  let count = 0;
  for (const player of room.players.values()) {
    if (player.ready) count += 1;
  }
  return count;
}

function setPlayerReady(room, socketId, ready) {
  if (room.phase !== 'waiting') return { error: 'Připravenost lze měnit jen v čekárně.' };
  const player = room.players.get(socketId);
  if (!player) return { error: 'V místnosti jsi nebyl nalezen.' };
  player.ready = ready;
  return { room };
}

function startGame(room, socketId) {
  if (room.phase !== 'waiting') return { error: 'Hra už probíhá nebo je ukončená.' };
  if (room.hostId !== socketId) return { error: 'Hru může spustit pouze zakladatel místnosti.' };
  if (readyCount(room) < MIN_PLAYERS) {
    return { error: `Hru lze spustit až při ${MIN_PLAYERS} připravených hráčích.` };
  }
  return game.beginGame(room);
}

function returnToLobby(room, socketId) {
  if (room.hostId !== socketId) return { error: 'Do čekárny může vrátit pouze zakladatel místnosti.' };
  if (room.phase === 'waiting') return { error: 'Hra už je v čekárně.' };
  return game.resetToLobby(room);
}

function endGame(room, reason) {
  return game.endGame(room, reason);
}

function removePlayer(socketId) {
  for (const room of rooms.values()) {
    if (!room.players.has(socketId)) continue;
    const player = room.players.get(socketId);
    const wasPlaying = room.phase === 'playing';
    room.players.delete(socketId);

    if (room.players.size > 0 && room.hostId === socketId) {
      room.hostId = room.players.values().next().value.id;
    }
    return { room, player, wasPlaying };
  }
  return null;
}

function deleteRoomIfEmpty(room) {
  if (room.players.size > 0) return false;
  game.cleanup(room);
  rooms.delete(room.code);
  return true;
}

function buildPublicState(room) {
  const players = Array.from(room.players.values(), (player) => ({
    id: player.id,
    name: player.name,
    ready: player.ready,
    score: player.score || 0,
  }));
  const ready = players.filter((player) => player.ready).length;
  const settings = getSettings(room);

  return {
    code: room.code,
    hostId: room.hostId,
    phase: room.phase,
    endReason: room.endReason,
    players,
    playerCount: players.length,
    readyCount: ready,
    minPlayers: MIN_PLAYERS,
    maxPlayers: MAX_PLAYERS,
    canStart: room.phase === 'waiting' && ready >= MIN_PLAYERS,
    settings: {
      roundSeconds: settings.roundSeconds,
      roundsPerPlayer: settings.roundsPerPlayer,
    },
    settingsEditable: room.phase === 'waiting',
    totalRounds: players.length * settings.roundsPerPlayer,
    game: game.buildView(room),
  };
}

module.exports = {
  createRoom,
  getRoom,
  getRoomBySocket,
  joinRoom,
  setPlayerReady,
  updateSettings,
  startGame,
  returnToLobby,
  endGame,
  removePlayer,
  deleteRoomIfEmpty,
  buildPublicState,
};
