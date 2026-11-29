'use strict';

const { MIN_PLAYERS } = require('./config');
const { normalizeName, normalizeCode } = require('./validation');
const {
  createRoom,
  getRoomBySocket,
  joinRoom,
  setPlayerReady,
  startGame,
  returnToLobby,
  endGame,
  removePlayer,
  deleteRoomIfEmpty,
  buildPublicState,
} = require('./roomManager');

function registerSocketHandlers(io) {
  io.on('connection', (socket) => {
    console.log(`Socket připojen: ${socket.id}`);

    function fail(message) {
      socket.emit('room:error', { message });
    }

    function broadcast(room) {
      io.to(room.code).emit('room:state', buildPublicState(room));
    }

    function enterRoom(room) {
      socket.join(room.code);
      socket.emit('room:joined', { code: room.code, playerId: socket.id });
      broadcast(room);
    }

    function leaveRoom() {
      const result = removePlayer(socket.id);
      if (!result) return;

      const { room, wasPlaying } = result;
      socket.leave(room.code);
      if (deleteRoomIfEmpty(room)) return;

      if (wasPlaying && room.players.size < MIN_PLAYERS) {
        const reason = 'V místnosti zbyl méně než 2 hráči.';
        endGame(room, reason);
        io.to(room.code).emit('game:aborted', { reason });
      }
      broadcast(room);
    }

    socket.on('room:create', ({ name } = {}) => {
      const cleanName = normalizeName(name);
      if (!cleanName) return fail('Zadej přezdívku (1–16 znaků).');
      if (getRoomBySocket(socket.id)) return fail('Už jsi v nějaké místnosti.');
      enterRoom(createRoom(cleanName, socket.id));
    });

    socket.on('room:join', ({ code, name } = {}) => {
      const cleanName = normalizeName(name);
      const cleanCode = normalizeCode(code);
      if (!cleanName) return fail('Zadej přezdívku (1–16 znaků).');
      if (!cleanCode) return fail('Kód místnosti musí mít 6 znaků.');
      if (getRoomBySocket(socket.id)) return fail('Už jsi v nějaké místnosti.');

      const result = joinRoom(cleanCode, cleanName, socket.id);
      if (result.error) return fail(result.error);
      enterRoom(result.room);
    });

    socket.on('player:ready', ({ ready } = {}) => {
      if (typeof ready !== 'boolean') return fail('Neplatná připravenost.');
      const room = getRoomBySocket(socket.id);
      if (!room) return fail('Nejprve se připoj k místnosti.');
      const result = setPlayerReady(room, socket.id, ready);
      if (result.error) return fail(result.error);
      broadcast(room);
    });

    socket.on('game:start', () => {
      const room = getRoomBySocket(socket.id);
      if (!room) return fail('Nejprve se připoj k místnosti.');
      const result = startGame(room, socket.id);
      if (result.error) return fail(result.error);
      broadcast(room);
    });

    socket.on('game:lobby', () => {
      const room = getRoomBySocket(socket.id);
      if (!room) return fail('Nejprve se připoj k místnosti.');
      const result = returnToLobby(room, socket.id);
      if (result.error) return fail(result.error);
      broadcast(room);
    });

    socket.on('room:leave', () => {
      leaveRoom();
      socket.emit('room:left');
    });

    socket.on('disconnect', () => {
      console.log(`Socket odpojen: ${socket.id}`);
      leaveRoom();
    });
  });
}

module.exports = { registerSocketHandlers };
