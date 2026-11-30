'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');

function makeElement(tag = 'div') {
  const classes = new Set();
  const listeners = new Map();
  const attributes = new Map();
  const element = {
    tagName: tag.toUpperCase(),
    children: [],
    value: '',
    dataset: {},
    scrollTop: 0,
    scrollHeight: 0,
    style: { setProperty(name, value) { this[name] = value; } },
    addEventListener(name, fn) {
      if (!listeners.has(name)) listeners.set(name, []);
      listeners.get(name).push(fn);
    },
    dispatch(name, event = {}) {
      for (const fn of listeners.get(name) || []) fn(event);
    },
    append(...nodes) {
      for (const node of nodes) this.children.push(node);
    },
    replaceChildren(...nodes) {
      this.children = [];
      this.append(...nodes);
    },
    setAttribute(name, value) { attributes.set(name, String(value)); },
    getAttribute(name) { return attributes.get(name) ?? null; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 600, height: 400 }; },
    clientWidth: 600,
    clientHeight: 400,
    setPointerCapture() {},
    hasPointerCapture() { return true; },
    releasePointerCapture() {},
    getContext() {
      return new Proxy({}, {
        get(_target, key) {
          return key === 'arc' || key === 'lineTo' || key === 'moveTo' || key === 'fill' || key === 'stroke' || key === 'clearRect'
            ? () => {}
            : () => {};
        },
        set() { return true; },
      });
    },
  };

  let text = '';
  Object.defineProperty(element, 'className', {
    get() { return [...classes].join(' '); },
    set(value) {
      classes.clear();
      String(value).split(/\s+/).filter(Boolean).forEach((name) => classes.add(name));
    },
  });
  element.classList = {
    add: (...names) => names.forEach((name) => classes.add(name)),
    remove: (...names) => names.forEach((name) => classes.delete(name)),
    contains: (name) => classes.has(name),
    toggle: (name, force) => {
      const on = force === undefined ? !classes.has(name) : Boolean(force);
      if (on) classes.add(name);
      else classes.delete(name);
      return on;
    },
  };
  Object.defineProperty(element, 'textContent', {
    get() { return text + this.children.map((child) => child.textContent).join(''); },
    set(value) { text = String(value); this.children = []; },
  });
  Object.defineProperty(element, 'firstElementChild', { get() { return this.children[0] || null; } });
  return element;
}

function installDom() {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const elements = new Map();
  for (const match of html.matchAll(/<(\w+)([^>]*)>/g)) {
    const idMatch = match[2].match(/\bid="([^"]+)"/);
    if (!idMatch) continue;
    const element = makeElement(match[1]);
    const classMatch = match[2].match(/\bclass="([^"]+)"/);
    if (classMatch) element.className = classMatch[1];
    elements.set(idMatch[1], element);
  }

  globalThis.document = {
    getElementById: (id) => elements.get(id) || null,
    createElement: (tag) => makeElement(tag),
  };
  globalThis.window = { devicePixelRatio: 1, addEventListener() {} };
  return elements;
}

function waitingState(readyCount = 0) {
  const players = [
    { id: 'p0', name: 'Alfa', ready: readyCount > 0, score: 0 },
    { id: 'p1', name: 'Beta', ready: readyCount > 1, score: 0 },
  ];
  return {
    code: 'ABC123', hostId: 'p0', phase: 'waiting', endReason: null,
    players, playerCount: 2, readyCount, minPlayers: 2, maxPlayers: 6,
    canStart: readyCount >= 2,
    settings: { roundSeconds: 60, roundsPerPlayer: 2 },
    settingsEditable: true,
    totalRounds: 4,
    game: null,
  };
}

function playingState(guessedIds = []) {
  return {
    ...waitingState(2),
    phase: 'playing',
    game: {
      round: 1, totalRounds: 2, phase: 'drawing', drawerId: 'p0', timeLeft: 60,
      hint: '____', lastWord: null, lastReason: null, guessedCount: guessedIds.length,
      guessedIds,
      ranking: [
        { id: 'p0', name: 'Alfa', score: 1 },
        { id: 'p1', name: 'Beta', score: 2 },
      ],
    },
  };
}

test('hlavní obrazovky: lobby, čekárna, hra a výsledky', async () => {
  const elements = installDom();
  const { setupRoom } = await import('../public/js/room.js');
  const socket = new EventEmitter();
  setupRoom(socket);

  assert.ok(!elements.get('lobby-screen').classList.contains('hidden'));
  assert.ok(elements.get('room-screen').classList.contains('hidden'));

  socket.emit('room:joined', { playerId: 'p0', code: 'ABC123' });
  assert.ok(elements.get('lobby-screen').classList.contains('hidden'));
  assert.ok(!elements.get('waiting-panel').classList.contains('hidden'));

  socket.emit('room:state', waitingState(1));
  assert.equal(elements.get('room-code-display').textContent, 'ABC123');
  assert.match(elements.get('player-list').textContent, /Alfa/);
  assert.match(elements.get('player-list').textContent, /Připraven/);
  assert.match(elements.get('player-list').textContent, /Čeká/);
  assert.equal(elements.get('ready-button').textContent, 'Zrušit připravenost');
  assert.ok(!elements.get('start-button').classList.contains('hidden'));
  assert.equal(elements.get('start-button').disabled, true);

  socket.emit('room:state', waitingState(2));
  assert.ok(!elements.get('start-button').classList.contains('hidden'));
  assert.equal(elements.get('start-button').disabled, false);

  assert.equal(elements.get('round-seconds-select').value, '60');
  assert.equal(elements.get('round-seconds-select').disabled, false);
  assert.equal(elements.get('rounds-per-player-select').value, '2');
  assert.match(elements.get('settings-note').textContent, /celkem 4 kol/);

  const settingsEvents = [];
  socket.on('room:settings', (payload) => settingsEvents.push(payload));
  elements.get('round-seconds-select').value = '90';
  elements.get('rounds-per-player-select').value = '3';
  elements.get('round-seconds-select').dispatch('change');
  assert.deepEqual(settingsEvents, [{ roundSeconds: 90, roundsPerPlayer: 3 }]);

  // Nezakladatel vidí hodnoty jen pro čtení a změnu neodešle.
  socket.emit('room:joined', { playerId: 'p1', code: 'ABC123' });
  socket.emit('room:state', waitingState(2));
  assert.equal(elements.get('round-seconds-select').disabled, true);
  assert.equal(elements.get('settings-badge').textContent, 'Jen zakladatel');
  elements.get('round-seconds-select').value = '120';
  elements.get('round-seconds-select').dispatch('change');
  assert.equal(settingsEvents.length, 1);

  socket.emit('room:joined', { playerId: 'p0', code: 'ABC123' });
  socket.emit('word:assign', { word: 'Kůň' });
  socket.emit('room:state', playingState());
  assert.ok(!elements.get('game-panel').classList.contains('hidden'));
  assert.ok(elements.get('waiting-panel').classList.contains('hidden'));
  assert.equal(elements.get('timer-value').textContent, '60');
  assert.equal(elements.get('word-display').textContent, 'Slovo: Kůň');
  assert.match(elements.get('game-player-list').textContent, /Kreslí/);
  assert.ok(elements.get('guess-form').classList.contains('hidden'));

  socket.emit('room:joined', { playerId: 'p1', code: 'ABC123' });
  socket.emit('room:state', playingState(['p0']));
  assert.equal(elements.get('word-hint').textContent, '____');
  assert.equal(elements.get('word-count').textContent, '4 písmen');
  assert.match(elements.get('game-player-list').textContent, /Uhodl/);
  assert.ok(!elements.get('guess-form').classList.contains('hidden'));

  socket.emit('game:message', { name: 'Alfa', text: 'kůň', type: 'guess' });
  assert.match(elements.get('game-feed').textContent, /Alfa:kůň/);

  const reveal = playingState(['p2']);
  socket.emit('game:roundEnd', { word: 'Kůň', reason: 'Všichni uhádli.' });
  socket.emit('room:state', {
    ...reveal,
    game: { ...reveal.game, phase: 'reveal', timeLeft: 0, lastWord: 'Kůň', lastReason: 'Všichni uhádli.' },
  });
  assert.equal(elements.get('word-display').textContent, 'Slovo bylo: Kůň');

  socket.emit('room:joined', { playerId: 'p0', code: 'ABC123' });
  socket.emit('room:state', {
    ...waitingState(2),
    phase: 'ended',
    endReason: 'Všechna kola dokončena.',
    game: {
      phase: 'finished', round: 2, totalRounds: 2, drawerId: null, timeLeft: 0,
      hint: '', lastWord: 'Kůň', lastReason: 'Všechna kola dokončena.',
      guessedIds: [], guessedCount: 0,
      ranking: [
        { id: 'p1', name: 'Beta', score: 6 },
        { id: 'p0', name: 'Alfa', score: 4 },
      ],
    },
  });
  assert.ok(!elements.get('result-panel').classList.contains('hidden'));
  assert.ok(elements.get('game-panel').classList.contains('hidden'));
  assert.equal(elements.get('result-winner').textContent, 'Vítěz: Beta — 6 b');
  assert.match(elements.get('ranking-list').textContent, /Beta/);
  assert.match(elements.get('ranking-list').textContent, /6 b/);
  assert.ok(!elements.get('result-lobby-button').classList.contains('hidden'));
});
