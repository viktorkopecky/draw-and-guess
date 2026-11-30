'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const express = require('express');
const { Server } = require('socket.io');
const { registerSocketHandlers } = require('../src/sockets');
const { getRoom } = require('../src/roomManager');
const game = require('../src/game');

const { io: connectClient } = require(
  path.join(__dirname, '..', 'node_modules', 'socket.io', 'client-dist', 'socket.io.js'),
);

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function waitFor(socket, event, predicate = () => true, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Časový limit pro událost ${event}`));
    }, timeoutMs);
    function handler(payload) {
      if (!predicate(payload)) return;
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(payload);
    }
    socket.on(event, handler);
  });
}

function openClient(url) {
  return new Promise((resolve, reject) => {
    const socket = connectClient(url, { transports: ['websocket'], reconnection: false, forceNew: true });
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

test('nápovědy: server rozešle všem stejnou masku a nikdy celé slovo', async (t) => {
  const app = express();
  const httpServer = http.createServer(app);
  const io = new Server(httpServer);
  registerSocketHandlers(io);
  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${httpServer.address().port}`;

  const clients = [];
  t.after(async () => {
    for (const client of clients) client.disconnect();
    await delay(50);
    await new Promise((resolve) => io.close(resolve));
  });

  const host = await openClient(url);
  const guest = await openClient(url);
  clients.push(host, guest);

  const joined = waitFor(host, 'room:joined');
  host.emit('room:create', { name: 'Zakladatel' });
  const { code } = await joined;

  const guestJoined = waitFor(guest, 'room:joined');
  guest.emit('room:join', { code, name: 'Hádající' });
  await guestJoined;

  const ready = waitFor(host, 'room:state', (state) => state.readyCount === 2);
  host.emit('player:ready', { ready: true });
  guest.emit('player:ready', { ready: true });
  await ready;

  const started = waitFor(host, 'room:state', (state) => state.phase === 'playing' && state.game?.phase === 'drawing');
  host.emit('game:start');
  await started;

  const room = getRoom(code);
  assert.ok(room && room.game);
  const totalMs = room.game.roundSeconds * 1000;

  const hostFirst = waitFor(host, 'game:hint', (hint) => hint.round === 1 && hint.revealed === 1);
  const guestFirst = waitFor(guest, 'game:hint', (hint) => hint.round === 1 && hint.revealed === 1);
  room.game.endsAt = Date.now() + totalMs / 2;
  assert.equal(game.syncHints(room), 1);
  const [hostHint, guestHint] = await Promise.all([hostFirst, guestFirst]);

  assert.equal(hostHint.hint, guestHint.hint);
  assert.ok(hostHint.hint.includes('_'));
  assert.notEqual(hostHint.hint, room.game.word);
  assert.ok(!Object.hasOwn(hostHint, 'word'));

  const hostSecond = waitFor(host, 'game:hint', (hint) => hint.revealed === 2);
  const guestSecond = waitFor(guest, 'game:hint', (hint) => hint.revealed === 2);
  room.game.endsAt = Date.now() - 1;
  assert.equal(game.syncHints(room), 1);
  const [secondHost, secondGuest] = await Promise.all([hostSecond, guestSecond]);

  assert.equal(secondHost.hint, secondGuest.hint);
  assert.equal(secondHost.revealed, 2);
  assert.ok(secondHost.hint.includes('_'));
  assert.notEqual(secondHost.hint, room.game.word);
  assert.notEqual(secondHost.hint, hostHint.hint);
});
