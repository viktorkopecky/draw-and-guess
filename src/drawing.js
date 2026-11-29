'use strict';

const {
  DRAW_MIN_EVENT_INTERVAL_MS,
  DRAW_MAX_EVENTS_PER_SECOND,
  DRAW_MIN_CLEAR_INTERVAL_MS,
  DRAW_MAX_HISTORY_BATCHES,
} = require('./config');
const { isRoundNumber, parseStroke } = require('./validation');

// Historie tahů slouží jen pro hráče, který se připojí až během kola.
const histories = new Map();
const limits = new Map();

function currentRound(room) {
  if (!room || room.phase !== 'playing' || !room.game) return null;
  return room.game.roundIndex + 1;
}

function authorize(room, socketId, round) {
  const activeRound = currentRound(room);
  if (!room || !room.players.has(socketId)) return { error: 'Nejprve se připoj k místnosti.' };
  if (!activeRound || room.game.phase !== 'drawing') return { error: 'Kreslení je povoleno jen během kola.' };
  if (room.game.drawerId !== socketId) return { error: 'Právě kreslí jiný hráč.' };
  if (!isRoundNumber(round) || round !== activeRound) return { error: 'Neplatné kolo.' };
  return { round: activeRound };
}

function getLimit(socketId) {
  let entry = limits.get(socketId);
  if (!entry) {
    entry = { lastStrokeAt: 0, lastClearAt: 0, windowStart: 0, count: 0 };
    limits.set(socketId, entry);
  }
  return entry;
}

function allowStroke(entry, now) {
  if (now - entry.lastStrokeAt < DRAW_MIN_EVENT_INTERVAL_MS) return false;
  if (now - entry.windowStart >= 1000) {
    entry.windowStart = now;
    entry.count = 0;
  }
  if (entry.count >= DRAW_MAX_EVENTS_PER_SECOND) return false;
  entry.lastStrokeAt = now;
  entry.count += 1;
  return true;
}

function record(roomCode, round, batch) {
  let history = histories.get(roomCode);
  if (!history || history.round !== round) {
    history = { round, batches: [] };
    histories.set(roomCode, history);
  }
  history.batches.push(batch);
  if (history.batches.length > DRAW_MAX_HISTORY_BATCHES) {
    history.batches.splice(0, history.batches.length - DRAW_MAX_HISTORY_BATCHES);
  }
}

function startRound(room, round) {
  histories.set(room.code, { round, batches: [] });
}

function stopRound(room, round) {
  if (histories.get(room.code)?.round === round) histories.delete(room.code);
}

function cleanupRoom(room) {
  histories.delete(room.code);
}

function forgetSocket(socketId) {
  limits.delete(socketId);
}

function buildSync(room) {
  const history = histories.get(room.code);
  if (!history || currentRound(room) !== history.round || room.game.phase !== 'drawing') return null;
  return { round: history.round, batches: history.batches.slice() };
}

function handleStroke(room, socketId, payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { error: 'Neplatná data tahu.' };
  }
  const auth = authorize(room, socketId, payload.round);
  if (auth.error) return auth;

  const stroke = parseStroke(payload);
  if (!stroke) return { error: 'Neplatné souřadnice, barva nebo tloušťka štětce.' };

  const entry = getLimit(socketId);
  const now = Date.now();
  if (!allowStroke(entry, now)) return { error: 'Příliš mnoho kreslicích událostí.' };

  const batch = { ...stroke, playerId: socketId };
  record(room.code, auth.round, batch);
  return { value: batch };
}

function handleClear(room, socketId, payload) {
  const auth = authorize(room, socketId, payload?.round);
  if (auth.error) return auth;

  const entry = getLimit(socketId);
  const now = Date.now();
  if (now - entry.lastClearAt < DRAW_MIN_CLEAR_INTERVAL_MS) {
    return { error: 'Příliš časté vymazávání plochy.' };
  }
  entry.lastClearAt = now;

  const history = histories.get(room.code);
  if (history && history.round === auth.round) history.batches = [];
  return { value: { round: auth.round, playerId: socketId } };
}

module.exports = {
  startRound,
  stopRound,
  cleanupRoom,
  forgetSocket,
  buildSync,
  handleStroke,
  handleClear,
};
