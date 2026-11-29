'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const express = require('express');
const { Server } = require('socket.io');
const { registerSocketHandlers } = require('../src/sockets');

// Socket.IO v着自己的ho klienta pro prohlížeč; v Node 22 funguje s globálním WebSocketem.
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

test('tři hráči: tahy kreslíře, odmítnutí cizího tahu a vymazání všem', async (t) => {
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

  for (let i = 0; i < 3; i += 1) clients.push(await openClient(url));
  const [drawer, guesserA, guesserB] = clients;

  const hostJoined = waitFor(drawer, 'room:joined');
  drawer.emit('room:create', { name: 'Kreslír' });
  const { code } = await hostJoined;

  for (const [index, name] of ['Hádáč A', 'Hádáč B'].entries()) {
    const joined = waitFor(clients[index + 1], 'room:joined');
    clients[index + 1].emit('room:join', { code, name });
    await joined;
  }

  const allReady = waitFor(drawer, 'room:state', (state) => state.readyCount === 3);
  for (const client of clients) client.emit('player:ready', { ready: true });
  await allReady;

  const started = waitFor(drawer, 'room:state', (state) => state.phase === 'playing' && state.game?.phase === 'drawing');
  drawer.emit('game:start');
  const state = await started;
  assert.equal(state.game.drawerId, drawer.id);
  const round = state.game.round;

  const batch = {
    round,
    strokeId: 1,
    points: [{ x: 0.1, y: 0.25 }, { x: 0.5, y: 0.75 }],
    color: '#123ABC',
    width: 0.012,
    erase: false,
  };
  const echoes = [];
  drawer.on('draw:stroke', (payload) => echoes.push(payload));
  const toA = waitFor(guesserA, 'draw:stroke');
  const toB = waitFor(guesserB, 'draw:stroke');
  drawer.emit('draw:stroke', batch);
  const [receivedA, receivedB] = await Promise.all([toA, toB]);

  assert.deepEqual(receivedA.points, batch.points);
  assert.equal(receivedA.color, '#123abc');
  assert.equal(receivedA.width, batch.width);
  assert.equal(receivedA.playerId, drawer.id);
  assert.deepEqual(receivedB, receivedA);
  await delay(80);
  assert.deepEqual(echoes, [], 'kreslíř dostává svůj tah jen lokálně');
  drawer.off('draw:stroke', echoes);

  const witnessStrokes = [];
  guesserA.on('draw:stroke', (payload) => witnessStrokes.push(payload));
  const rejected = waitFor(guesserA, 'draw:reject');
  guesserA.emit('draw:stroke', { ...batch, strokeId: 2, color: '#ff0000' });
  const refusal = await rejected;
  assert.match(refusal.message, /jiný hráč/);
  await delay(80);
  assert.deepEqual(witnessStrokes, [], 'cizí tah se nešíří dál');
  guesserA.off('draw:stroke', witnessStrokes);

  const invalid = waitFor(drawer, 'draw:reject');
  drawer.emit('draw:stroke', { ...batch, strokeId: 3, points: [{ x: 2, y: 0.5 }] });
  assert.match((await invalid).message, /Neplatné/);

  const lateClient = await openClient(url);
  clients.push(lateClient);
  const lateJoined = waitFor(lateClient, 'room:joined');
  const sync = waitFor(lateClient, 'draw:sync');
  lateClient.emit('room:join', { code, name: 'Pozdě' });
  await lateJoined;
  const history = await sync;
  assert.equal(history.round, round);
  assert.equal(history.batches.length, 1);
  assert.deepEqual(history.batches[0].points, batch.points);

  const clears = clients.map((client) => waitFor(client, 'draw:clear', (payload) => payload.round === round));
  drawer.emit('draw:clear', { round });
  const cleared = await Promise.all(clears);
  assert.equal(cleared.length, 4);
  assert.ok(cleared.every((payload) => payload.playerId === drawer.id));
});
