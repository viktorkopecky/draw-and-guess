'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const express = require('express');
const { Server } = require('socket.io');
const { registerSocketHandlers } = require('../src/sockets');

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

test('nastavení místnosti: synchronizace, oprávnění, uzamčení a časovač', async (t) => {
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
  const guestInitialState = waitFor(guest, 'room:state', (state) => state.readyCount === 0);
  guest.emit('room:join', { code, name: 'Host' });
  await guestJoined;

  const defaults = await guestInitialState;
  assert.deepEqual(defaults.settings, { roundSeconds: 60, roundsPerPlayer: 2 });
  assert.equal(defaults.settingsEditable, true);

  // Neoprávněná změna: hostitel je 'host', takže guest nesmí uspět.
  const forbidden = waitFor(guest, 'room:error');
  guest.emit('room:settings', { roundSeconds: 30, roundsPerPlayer: 1 });
  assert.match((await forbidden).message, /zakladatel/);

  // Platná změna zakladatele se okamžitě propíše oběma hráčům.
  const hostChanged = waitFor(host, 'room:state', (state) => state.settings.roundSeconds === 90);
  const guestChanged = waitFor(guest, 'room:state', (state) => state.settings.roundsPerPlayer === 3);
  host.emit('room:settings', { roundSeconds: 90, roundsPerPlayer: 3 });
  const [hostState, guestState] = await Promise.all([hostChanged, guestChanged]);

  assert.deepEqual(hostState.settings, { roundSeconds: 90, roundsPerPlayer: 3 });
  assert.deepEqual(guestState.settings, { roundSeconds: 90, roundsPerPlayer: 3 });
  assert.equal(guestState.totalRounds, 6);

  // Neplatná hodnota je odmítnuta serverem.
  const invalid = waitFor(host, 'room:error');
  host.emit('room:settings', { roundSeconds: 61, roundsPerPlayer: 3 });
  assert.match((await invalid).message, /Délka kola/);

  const allReady = waitFor(host, 'room:state', (state) => state.readyCount === 2);
  host.emit('player:ready', { ready: true });
  guest.emit('player:ready', { ready: true });
  await allReady;

  const started = waitFor(host, 'room:state', (state) => state.phase === 'playing' && state.game?.phase === 'drawing');
  host.emit('game:start');
  const playing = await started;

  assert.equal(playing.game.totalRounds, 6);
  assert.equal(playing.game.roundSeconds, 90);
  assert.ok(playing.game.timeLeft > 85 && playing.game.timeLeft <= 90, `timeLeft=${playing.game.timeLeft}`);
  assert.ok(Number.isFinite(playing.game.endsAt));
  assert.ok(Number.isFinite(playing.game.serverNow));

  // Po startu už nastavení měnit nelze.
  const locked = waitFor(host, 'room:error');
  host.emit('room:settings', { roundSeconds: 30, roundsPerPlayer: 1 });
  assert.match((await locked).message, /čekárně/);

  // Běžný tik časovače nesmí posílat celý stav místnosti každou sekundu.
  let periodicStates = 0;
  const countState = () => { periodicStates += 1; };
  host.on('room:state', countState);
  await delay(1200);
  host.off('room:state', countState);
  assert.equal(periodicStates, 0);
});
