'use strict';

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

  let state = null;
  let myId = null;

  function showScreen(inRoom) {
    lobbyScreen.classList.toggle('hidden', inRoom);
    roomScreen.classList.toggle('hidden', !inRoom);
  }

  function resetToLobby() {
    state = null;
    myId = null;
    errorEl.textContent = '';
    messageEl.textContent = '';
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
      messageEl.textContent = 'Základ místnosti je připraven; herní logika přibude v další etapě.';
    } else {
      statusEl.textContent = 'Hra ukončena';
      statusEl.dataset.state = 'offline';
      messageEl.textContent = state.endReason
        ? `Hra byla ukončena: ${state.endReason}`
        : 'Hra byla ukončena.';
    }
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

  socket.on('room:joined', ({ playerId } = {}) => {
    myId = playerId;
    errorEl.textContent = '';
    showScreen(true);
  });

  socket.on('room:state', (nextState) => {
    state = nextState;
    render();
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
