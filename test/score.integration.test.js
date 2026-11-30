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

function waitFor(socket, event, predicate = () => true, timeoutMs = 4000) {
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

test('nová hra v místnosti vynuluje skóre všem a ostatní místnosti neovlivní', async (t) => {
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

  const hostA = await openClient(url);
  const guestA = await openClient(url);
  const hostB = await openClient(url);
  const guestB = await openClient(url);
  clients.push(hostA, guestA, hostB, guestB);

  const joinedA = waitFor(hostA, 'room:joined');
  hostA.emit('room:create', { name: 'Alfa' });
  const { code: codeA, playerId: hostAId } = await joinedA;
  const guestAJoined = waitFor(guestA, 'room:joined');
  guestA.emit('room:join', { code: codeA, name: 'Beta' });
  const { playerId: guestAId } = await guestAJoined;

  const joinedB = waitFor(hostB, 'room:joined');
  hostB.emit('room:create', { name: 'Delta' });
  const { code: codeB, playerId: hostBId } = await joinedB;
  const guestBJoined = waitFor(guestB, 'room:joined');
  guestB.emit('room:join', { code: codeB, name: 'Epsilon' });
  const { playerId: guestBId } = await guestBJoined;

  const wordsA = new Map();
  const wordsB = new Map();
  for (const socket of [hostA, guestA]) {
    socket.on('word:assign', ({ round, word }) => wordsA.set(round, word));
  }
  for (const socket of [hostB, guestB]) {
    socket.on('word:assign', ({ round, word }) => wordsB.set(round, word));
  }

  async function prepareAndStart(host, guest) {
    const changed = waitFor(host, 'room:state', (state) => state.settings.roundSeconds === 30);
    host.emit('room:settings', { roundSeconds: 30, roundsPerPlayer: 1 });
    await changed;

    const ready = waitFor(host, 'room:state', (state) => state.readyCount === 2);
    host.emit('player:ready', { ready: true });
    guest.emit('player:ready', { ready: true });
    await ready;

    const hostStarted = waitFor(host, 'room:state', (state) => state.phase === 'playing' && state.game?.phase === 'drawing');
    const guestStarted = waitFor(guest, 'room:state', (state) => state.phase === 'playing' && state.game?.phase === 'drawing');
    host.emit('game:start');
    const [hostState] = await Promise.all([hostStarted, guestStarted]);
    return hostState;
  }

  function scoreRound(playing, host, guest, hostId, guestId, words) {
    const drawerId = playing.game.drawerId;
    const guesser = drawerId === hostId ? guest : host;
    const guesserId = drawerId === hostId ? guestId : hostId;
    const word = words.get(playing.game.round);
    assert.ok(word, 'kreslíř musí dostat slovo');

    const scored = waitFor(host, 'room:state', (state) => {
      const guessed = state.players.find((player) => player.id === guesserId);
      const drawer = state.players.find((player) => player.id === drawerId);
      return guessed?.score === 2 && drawer?.score === 1;
    });
    guesser.emit('game:guess', { text: word });
    return scored;
  }

  const playingA = await prepareAndStart(hostA, guestA);
  const playingB = await prepareAndStart(hostB, guestB);
  await Promise.all([
    scoreRound(playingA, hostA, guestA, hostAId, guestAId, wordsA),
    scoreRound(playingB, hostB, guestB, hostBId, guestBId, wordsB),
  ]);

  const scoresB = Array.from(getRoom(codeB).players.values(), (player) => player.score).sort((a, b) => b - a);
  assert.deepEqual(scoresB, [2, 1]);

  // Výsledková obrazovka musí mít správné pořadí a body před novou hrou.
  const ended = waitFor(hostA, 'room:state', (state) => state.phase === 'ended');
  game.endGame(getRoom(codeA), 'Testovací konec.');
  const endedState = await ended;
  assert.deepEqual(endedState.game.ranking.map((player) => player.score), [2, 1]);

  // Návrat do čekárny body nemění.
  const lobby = waitFor(hostA, 'room:state', (state) => state.phase === 'waiting');
  hostA.emit('game:lobby');
  await lobby;
  assert.deepEqual(
    Array.from(getRoom(codeA).players.values(), (player) => player.score).sort((a, b) => b - a),
    [2, 1],
  );
  assert.deepEqual(
    Array.from(getRoom(codeB).players.values(), (player) => player.score).sort((a, b) => b - a),
    scoresB,
  );

  // Nová hra v místnosti A: oba klienti ihned dostanou nulové skóre.
  const readyAgain = waitFor(hostA, 'room:state', (state) => state.readyCount === 2);
  hostA.emit('player:ready', { ready: true });
  guestA.emit('player:ready', { ready: true });
  await readyAgain;

  const newHostGame = waitFor(hostA, 'room:state', (state) => state.phase === 'playing' && state.game?.phase === 'drawing');
  const newGuestGame = waitFor(guestA, 'room:state', (state) => state.phase === 'playing' && state.game?.phase === 'drawing');
  hostA.emit('game:start');
  const [newHostState, newGuestState] = await Promise.all([newHostGame, newGuestGame]);

  assert.deepEqual(newHostState.players.map((player) => player.score), [0, 0]);
  assert.deepEqual(newGuestState.players.map((player) => player.score), [0, 0]);
  assert.deepEqual(
    Array.from(getRoom(codeB).players.values(), (player) => player.score).sort((a, b) => b - a),
    scoresB,
  );

  // Body se v nové hře zase správně přičítají.
  await scoreRound(newHostState, hostA, guestA, hostAId, guestAId, wordsA);
  assert.equal(getRoom(codeA).players.get(guestAId).score + getRoom(codeA).players.get(hostAId).score, 3);
});
