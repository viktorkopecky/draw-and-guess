'use strict';

const { MAX_GUESS_LENGTH } = require('./config');
const { normalizeName, normalizeCode } = require('./validation');
const game = require('./game');
const drawing = require('./drawing');
const {
  createRoom,
  getRoomBySocket,
  joinRoom,
  setPlayerReady,
  updateSettings,
  startGame,
  returnToLobby,
  removePlayer,
  deleteRoomIfEmpty,
  buildPublicState,
} = require('./roomManager');

const lastReject = new Map();

function registerSocketHandlers(io) {
  game.events.on('update', ({ room }) => {
    io.to(room.code).emit('room:state', buildPublicState(room));
  });
  game.events.on('word', ({ room, playerId, word, round }) => {
    drawing.startRound(room, round);
    io.to(room.code).emit('draw:clear', { round });
    io.to(playerId).emit('word:assign', { word, round });
  });
  game.events.on('message', ({ room, payload }) => {
    io.to(room.code).emit('game:message', payload);
  });
  game.events.on('hint', ({ room, payload }) => {
    io.to(room.code).emit('game:hint', payload);
  });
  game.events.on('roundEnd', ({ room, payload }) => {
    drawing.stopRound(room, payload.round);
    io.to(room.code).emit('draw:clear', { round: payload.round });
    io.to(room.code).emit('game:roundEnd', payload);
  });
  game.events.on('over', ({ room, payload }) => {
    const round = room.game ? room.game.roundIndex + 1 : 0;
    drawing.stopRound(room, round);
    io.to(room.code).emit('draw:clear', { round });
    io.to(room.code).emit('game:over', payload);
  });
  game.events.on('aborted', ({ room, payload }) => {
    io.to(room.code).emit('game:aborted', payload);
  });

  io.on('connection', (socket) => {
    console.log(`Socket připojen: ${socket.id}`);

    function fail(message) {
      socket.emit('room:error', { message });
    }

    function rejectDraw(message) {
      const now = Date.now();
      if (now - (lastReject.get(socket.id) || 0) < 500) return;
      lastReject.set(socket.id, now);
      socket.emit('draw:reject', { message });
    }

    function broadcast(room) {
      io.to(room.code).emit('room:state', buildPublicState(room));
    }

    function enterRoom(room) {
      socket.join(room.code);
      socket.emit('room:joined', { code: room.code, playerId: socket.id });
      broadcast(room);
      const sync = drawing.buildSync(room);
      if (sync) socket.emit('draw:sync', sync);
    }

    function leaveRoom() {
      const result = removePlayer(socket.id);
      if (!result) return;

      const { room, player } = result;
      socket.leave(room.code);
      if (deleteRoomIfEmpty(room)) {
        drawing.cleanupRoom(room);
        return;
      }

      game.handlePlayerLeft(room, player.id, player.name);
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

    socket.on('room:settings', (payload) => {
      const room = getRoomBySocket(socket.id);
      if (!room) return fail('Nejprve se připoj k místnosti.');
      const result = updateSettings(room, socket.id, payload);
      if (result.error) return fail(result.error);
      broadcast(room);
    });

    socket.on('game:start', () => {
      const room = getRoomBySocket(socket.id);
      if (!room) return fail('Nejprve se připoj k místnosti.');
      const result = startGame(room, socket.id);
      if (result.error) return fail(result.error);
    });

    socket.on('game:guess', ({ text } = {}) => {
      if (typeof text !== 'string') return fail('Tip musí být text.');
      const guess = text.trim();
      if (!guess) return fail('Zadej tip.');
      if (guess.length > MAX_GUESS_LENGTH) return fail(`Tip může mít nejvýše ${MAX_GUESS_LENGTH} znaků.`);
      const room = getRoomBySocket(socket.id);
      if (!room) return fail('Nejprve se připoj k místnosti.');
      game.handleGuess(room, socket.id, guess);
    });

    socket.on('game:lobby', () => {
      const room = getRoomBySocket(socket.id);
      if (!room) return fail('Nejprve se připoj k místnosti.');
      const round = room.game ? room.game.roundIndex + 1 : 0;
      const result = returnToLobby(room, socket.id);
      if (result.error) return fail(result.error);
      drawing.stopRound(room, round);
      io.to(room.code).emit('draw:clear', { round });
    });

    socket.on('draw:stroke', (payload) => {
      const room = getRoomBySocket(socket.id);
      const result = drawing.handleStroke(room, socket.id, payload);
      if (result.error) return rejectDraw(result.error);
      socket.to(room.code).emit('draw:stroke', result.value);
    });

    socket.on('draw:clear', (payload) => {
      const room = getRoomBySocket(socket.id);
      const result = drawing.handleClear(room, socket.id, payload);
      if (result.error) return rejectDraw(result.error);
      io.to(room.code).emit('draw:clear', result.value);
    });

    socket.on('room:leave', () => {
      leaveRoom();
      socket.emit('room:left');
    });

    socket.on('disconnect', () => {
      console.log(`Socket odpojen: ${socket.id}`);
      leaveRoom();
      drawing.forgetSocket(socket.id);
      lastReject.delete(socket.id);
    });
  });
}

module.exports = { registerSocketHandlers };
