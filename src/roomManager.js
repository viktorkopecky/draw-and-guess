'use strict';

const { randomInt } = require('node:crypto');
const { MIN_PLAYERS, MAX_PLAYERS, ROOM_CODE_LENGTH } = require('./config');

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
  return { id: socketId, name, ready: false, joinedAt: Date.now() };
}

function resetReadiness(room) {
  for (const player of room.players.values()) player.ready = false;
}

function createRoom(name, socketId) {
  const room = {
    code: generateCode(),
    hostId: socketId,
    phase: 'waiting',
    endReason: null,
    players: new Map([[socketId, makePlayer(socketId, name)]]),
    createdAt: Date.now(),
  };
  rooms.set(room.code, room);
  return room;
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
  room.phase = 'playing';
  room.endReason = null;
  resetReadiness(room);
  return { room };
}

function returnToLobby(room, socketId) {
  if (room.hostId !== socketId) return { error: 'Do čekárny může vrátit pouze zakladatel místnosti.' };
  if (room.phase === 'waiting') return { error: 'Hra už je v čekárně.' };
  room.phase = 'waiting';
  room.endReason = null;
  resetReadiness(room);
  return { room };
}

function endGame(room, reason) {
  room.phase = 'ended';
  room.endReason = reason;
  resetReadiness(room);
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
  rooms.delete(room.code);
  return true;
}

function buildPublicState(room) {
  const players = Array.from(room.players.values(), (player) => ({
    id: player.id,
    name: player.name,
    ready: player.ready,
  }));
  const ready = players.filter((player) => player.ready).length;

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
  };
}

module.exports = {
  createRoom,
  getRoom,
  getRoomBySocket,
  joinRoom,
  setPlayerReady,
  startGame,
  returnToLobby,
  endGame,
  removePlayer,
  deleteRoomIfEmpty,
  buildPublicState,
};
