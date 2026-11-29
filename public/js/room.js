'use strict';

import { setupCanvas } from './canvas.js';

export function setupRoom(socket) {
  const lobbyScreen = document.getElementById('lobby-screen');
  const roomScreen = document.getElementById('room-screen');
  const codeEl = document.getElementById('room-code-display');
  const statusEl = document.getElementById('room-status');
  const countEl = document.getElementById('player-count');
  const listEl = document.getElementById('player-list');
  const messageEl = document.getElementById('room-message');
  const errorEl = document.getElementById('room-error');
  const readyBtn = document.getElementById('ready-button');
  const startBtn = document.getElementById('start-button');
  const lobbyBtn = document.getElementById('lobby-button');
  const leaveBtn = document.getElementById('leave-room');
  const gamePanel = document.getElementById('game-panel');
  const roundInfoEl = document.getElementById('round-info');
  const timeLeftEl = document.getElementById('time-left');
  const wordDisplay = document.getElementById('word-display');
  const wordHintEl = document.getElementById('word-hint');
  const guessForm = document.getElementById('guess-form');
  const guessInput = document.getElementById('guess-input');
  const feedEl = document.getElementById('game-feed');
  const rankingEl = document.getElementById('ranking-list');
  const canvas = setupCanvas(socket);

  let state = null;
  let myId = null;
  let lastPhase = null;

  function showScreen(inRoom) {
    lobbyScreen.classList.toggle('hidden', inRoom);
    roomScreen.classList.toggle('hidden', !inRoom);
  }

  function resetToLobby() {
    state = null;
    myId = null;
    lastPhase = null;
    errorEl.textContent = '';
    messageEl.textContent = '';
    wordDisplay.textContent = '';
    wordDisplay.classList.add('hidden');
    wordHintEl.textContent = '';
    wordHintEl.classList.add('hidden');
    guessForm.classList.add('hidden');
    guessInput.value = '';
    feedEl.replaceChildren();
    rankingEl.replaceChildren();
    gamePanel.classList.add('hidden');
    canvas.reset();
    showScreen(false);
  }

  function makeBadge(text, className) {
    const badge = document.createElement('span');
    badge.className = `badge ${className}`;
    badge.textContent = text;
    return badge;
  }

  function renderPlayer(player) {
    const item = document.createElement('li');
    item.className = 'player';

    const name = document.createElement('span');
    name.className = 'player-name';
    name.textContent = player.name;

    const badges = document.createElement('span');
    badges.className = 'player-badges';
    if (player.id === state.hostId) badges.append(makeBadge('Zakladatel', 'badge-host'));
    badges.append(
      makeBadge(player.ready ? 'Připraven' : 'Čeká', player.ready ? 'badge-ready' : 'badge-wait'),
    );

    item.append(name, badges);
    return item;
  }

  function appendFeed(text) {
    const item = document.createElement('li');
    item.textContent = text;
    feedEl.append(item);
    while (feedEl.children.length > 30) feedEl.firstElementChild.remove();
  }

  function renderRanking(ranking) {
    if (!Array.isArray(ranking)) return;
    rankingEl.replaceChildren(
      ...ranking.map((player, index) => {
        const item = document.createElement('li');
        item.textContent = `${index + 1}. ${player.name} — ${player.score} b`;
        return item;
      }),
    );
    rankingEl.classList.remove('hidden');
  }

  function renderGame(me) {
    const game = state.game;
    const inGame = state.phase === 'playing' || state.phase === 'ended';
    gamePanel.classList.toggle('hidden', !inGame);
    if (!inGame || !game) {
      wordDisplay.classList.add('hidden');
      wordHintEl.classList.add('hidden');
      rankingEl.classList.add('hidden');
      canvas.update({ active: false, canDraw: false, round: 0, drawerName: '' });
      lastPhase = state.phase;
      return;
    }

    if (lastPhase !== 'playing' && state.phase === 'playing') {
      feedEl.replaceChildren();
      rankingEl.classList.add('hidden');
      wordDisplay.textContent = '';
    }
    lastPhase = state.phase;

    roundInfoEl.textContent = `Kolo ${game.round}/${game.totalRounds}`;
    const isDrawer = game.drawerId === myId;
    const drawer = state.players.find((player) => player.id === game.drawerId);
    const activeDrawing = state.phase === 'playing' && game.phase === 'drawing';
    canvas.update({
      active: activeDrawing,
      canDraw: activeDrawing && isDrawer,
      round: game.round,
      drawerName: drawer ? drawer.name : '',
    });

    if (game.phase === 'drawing') {
      timeLeftEl.textContent = `Zbývá ${game.timeLeft} s`;
      if (isDrawer) {
        wordHintEl.classList.add('hidden');
      } else {
        wordDisplay.classList.add('hidden');
        wordDisplay.textContent = '';
        wordHintEl.classList.remove('hidden');
        wordHintEl.textContent = game.hint;
      }
      guessForm.classList.toggle('hidden', !me || isDrawer);
    } else {
      timeLeftEl.textContent = game.lastWord ? `Slovo: ${game.lastWord}` : '';
      wordDisplay.classList.add('hidden');
      wordHintEl.classList.add('hidden');
      guessForm.classList.add('hidden');
    }

    renderRanking(game.ranking);
  }

  function render() {
    if (!state) return;

    const me = state.players.find((player) => player.id === myId) || null;
    const isHost = state.hostId === myId;

    codeEl.textContent = state.code;
    countEl.textContent = `(${state.playerCount}/${state.maxPlayers})`;
    listEl.replaceChildren(...state.players.map(renderPlayer));

    readyBtn.classList.toggle('hidden', state.phase !== 'waiting' || !me);
    readyBtn.disabled = state.phase !== 'waiting';
    readyBtn.textContent = me && me.ready ? 'Zrušit připravenost' : 'Připraven/a';

    startBtn.classList.toggle('hidden', !isHost || state.phase !== 'waiting');
    startBtn.disabled = !state.canStart;
    lobbyBtn.classList.toggle('hidden', !isHost || state.phase === 'waiting');

    if (state.phase === 'waiting') {
      statusEl.textContent = `Čekárna · ${state.playerCount}/${state.maxPlayers} hráčů`;
      statusEl.dataset.state = 'online';
      messageEl.textContent = `Pro spuštění musí být připraveni alespoň ${state.minPlayers} hráči.`;
    } else if (state.phase === 'playing') {
      statusEl.textContent = 'Hra probíhá';
      statusEl.dataset.state = 'online';
      messageEl.textContent = 'Kreslící hráč kreslí, ostatní hádají.';
    } else {
      statusEl.textContent = 'Hra ukončena';
      statusEl.dataset.state = 'offline';
      messageEl.textContent = state.endReason
        ? `Hra byla ukončena: ${state.endReason}`
        : 'Hra byla ukončena.';
    }

    renderGame(me);
  }

  readyBtn.addEventListener('click', () => {
    const me = state && state.players.find((player) => player.id === myId);
    if (!me) return;
    errorEl.textContent = '';
    socket.emit('player:ready', { ready: !me.ready });
  });

  startBtn.addEventListener('click', () => {
    errorEl.textContent = '';
    socket.emit('game:start');
  });

  lobbyBtn.addEventListener('click', () => {
    errorEl.textContent = '';
    socket.emit('game:lobby');
  });

  leaveBtn.addEventListener('click', () => {
    socket.emit('room:leave');
    resetToLobby();
  });

  guessForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = guessInput.value.trim();
    if (!text) return;
    errorEl.textContent = '';
    socket.emit('game:guess', { text });
    guessInput.value = '';
  });

  socket.on('room:joined', ({ playerId } = {}) => {
    myId = playerId;
    errorEl.textContent = '';
    showScreen(true);
  });

  socket.on('room:state', (nextState) => {
    state = nextState;
    render();
  });

  socket.on('word:assign', ({ word } = {}) => {
    if (!word || roomScreen.classList.contains('hidden')) return;
    wordDisplay.textContent = `Slovo: ${word}`;
    wordDisplay.classList.remove('hidden');
    wordHintEl.classList.add('hidden');
  });

  socket.on('game:message', ({ name, text, type } = {}) => {
    if (roomScreen.classList.contains('hidden')) return;
    appendFeed(type === 'info' || type === 'reveal' ? text : `${name}: ${text}`);
  });

  socket.on('game:roundEnd', ({ word, reason } = {}) => {
    if (roomScreen.classList.contains('hidden')) return;
    appendFeed(`Kolo skončilo (${reason}). Slovo: ${word}`);
    wordHintEl.textContent = word || '';
    wordHintEl.classList.remove('hidden');
  });

  socket.on('game:over', ({ ranking } = {}) => {
    if (roomScreen.classList.contains('hidden')) return;
    appendFeed('Konec hry.');
    renderRanking(ranking);
  });

  socket.on('draw:stroke', (batch) => canvas.applyBatch(batch));
  socket.on('draw:clear', () => canvas.clear());
  socket.on('draw:sync', ({ batches } = {}) => {
    if (Array.isArray(batches)) canvas.replay(batches);
  });
  socket.on('draw:reject', ({ message } = {}) => {
    canvas.setStatus(message || 'Kreslení bylo odmítnuto serverem.');
  });

  socket.on('room:error', ({ message } = {}) => {
    if (!roomScreen.classList.contains('hidden')) errorEl.textContent = message || 'Neplatný požadavek.';
  });

  socket.on('game:aborted', ({ reason } = {}) => {
    if (!roomScreen.classList.contains('hidden')) {
      errorEl.textContent = `Hra ukončena: ${reason || 'Málo hráčů.'}`;
    }
  });

  socket.on('room:left', resetToLobby);
  socket.on('disconnect', resetToLobby);
}
