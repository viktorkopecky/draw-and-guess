'use strict';

import { setupCanvas } from './canvas.js';

export function setupRoom(socket) {
  const lobbyScreen = document.getElementById('lobby-screen');
  const roomScreen = document.getElementById('room-screen');
  const waitingPanel = document.getElementById('waiting-panel');
  const gamePanel = document.getElementById('game-panel');
  const resultPanel = document.getElementById('result-panel');
  const codeEl = document.getElementById('room-code-display');
  const statusEl = document.getElementById('room-status');
  const countEl = document.getElementById('player-count');
  const listEl = document.getElementById('player-list');
  const roundSecondsSelect = document.getElementById('round-seconds-select');
  const roundsPerPlayerSelect = document.getElementById('rounds-per-player-select');
  const settingsNoteEl = document.getElementById('settings-note');
  const settingsBadgeEl = document.getElementById('settings-badge');
  const gamePlayerListEl = document.getElementById('game-player-list');
  const messageEl = document.getElementById('room-message');
  const errorEl = document.getElementById('room-error');
  const readyBtn = document.getElementById('ready-button');
  const startBtn = document.getElementById('start-button');
  const lobbyBtn = document.getElementById('lobby-button');
  const leaveBtn = document.getElementById('leave-room');
  const roundInfoEl = document.getElementById('round-info');
  const timeLeftEl = document.getElementById('time-left');
  const timerValueEl = document.getElementById('timer-value');
  const wordLabelEl = document.getElementById('word-label');
  const wordDisplay = document.getElementById('word-display');
  const wordHintEl = document.getElementById('word-hint');
  const wordCountEl = document.getElementById('word-count');
  const guessForm = document.getElementById('guess-form');
  const guessInput = document.getElementById('guess-input');
  const feedEl = document.getElementById('game-feed');
  const rankingEl = document.getElementById('ranking-list');
  const resultReasonEl = document.getElementById('result-reason');
  const resultWinnerEl = document.getElementById('result-winner');
  const resultLobbyBtn = document.getElementById('result-lobby-button');
  const resultNoteEl = document.getElementById('result-note');
  const canvas = setupCanvas(socket);

  let state = null;
  let myId = null;
  let assignedWord = '';
  let playedGame = false;
  let lastHintKey = '';
  let lastHintRound = '';
  let lastWaitingPlayersKey = '';
  let lastGamePlayersKey = '';
  let timerId = null;
  let clockOffset = 0;

  function setText(element, value) {
    const text = String(value ?? '');
    if (element.textContent !== text) element.textContent = text;
  }

  function stopTimer() {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function updateTimer() {
    if (!state || !state.game) return;
    const game = state.game;
    if (state.phase !== 'playing' || game.phase !== 'drawing') return;

    const serverNow = Date.now() + clockOffset;
    const remaining = Number.isFinite(game.endsAt)
      ? Math.max(0, Math.ceil((game.endsAt - serverNow) / 1000))
      : Math.max(0, Number(game.timeLeft) || 0);
    setText(timerValueEl, remaining);
    const low = String(remaining <= 10);
    if (timeLeftEl.dataset.low !== low) timeLeftEl.dataset.low = low;
  }

  function startTimer() {
    if (timerId !== null) return;
    timerId = setInterval(updateTimer, 1000);
    if (typeof timerId.unref === 'function') timerId.unref();
  }

  function renderTimer(game) {
    if (!game) {
      stopTimer();
      return;
    }
    if (Number.isFinite(game.serverNow)) clockOffset = game.serverNow - Date.now();
    if (state.phase === 'playing' && game.phase === 'drawing') {
      updateTimer();
      startTimer();
    } else {
      stopTimer();
      setText(timerValueEl, Math.max(0, Number(game.timeLeft) || 0));
      if (timeLeftEl.dataset.low !== 'false') timeLeftEl.dataset.low = 'false';
    }
  }

  function showScreen(inRoom) {
    lobbyScreen.classList.toggle('hidden', inRoom);
    roomScreen.classList.toggle('hidden', !inRoom);
  }

  function setView(view) {
    waitingPanel.classList.toggle('hidden', view !== 'waiting');
    gamePanel.classList.toggle('hidden', view !== 'playing');
    resultPanel.classList.toggle('hidden', view !== 'ended');
  }

  function resetToLobby() {
    stopTimer();
    state = null;
    myId = null;
    assignedWord = '';
    playedGame = false;
    lastHintKey = '';
    lastHintRound = '';
    lastWaitingPlayersKey = '';
    lastGamePlayersKey = '';
    clockOffset = 0;
    errorEl.textContent = '';
    messageEl.textContent = '';
    wordDisplay.textContent = '';
    wordDisplay.classList.add('hidden');
    wordHintEl.textContent = '';
    wordHintEl.classList.add('hidden');
    wordCountEl.textContent = '';
    wordCountEl.classList.add('hidden');
    guessForm.classList.add('hidden');
    guessInput.value = '';
    feedEl.replaceChildren();
    rankingEl.replaceChildren();
    resultWinnerEl.textContent = '';
    resultReasonEl.textContent = '';
    canvas.reset();
    canvas.update({ active: false, canDraw: false, round: 0, drawerName: '' });
    setView('waiting');
    showScreen(false);
  }

  function makeBadge(text, className) {
    const badge = document.createElement('span');
    badge.className = `badge ${className}`;
    badge.textContent = text;
    return badge;
  }

  function makeName(player) {
    const name = document.createElement('span');
    name.className = 'player-name';
    name.textContent = player.id === myId ? `${player.name} (ty)` : player.name;
    return name;
  }

  function renderWaitingPlayer(player) {
    const item = document.createElement('li');
    item.className = 'player';
    const badges = document.createElement('span');
    badges.className = 'player-badges';
    if (player.id === state.hostId) badges.append(makeBadge('Zakladatel', 'badge-host'));
    badges.append(
      makeBadge(player.ready ? 'Připraven' : 'Čeká', player.ready ? 'badge-ready' : 'badge-wait'),
    );
    item.append(makeName(player), badges);
    return item;
  }

  function renderGamePlayer(player, game) {
    const item = document.createElement('li');
    item.className = 'player';
    const guessed = Array.isArray(game.guessedIds) && game.guessedIds.includes(player.id);
    const drawing = player.id === game.drawerId;
    if (drawing) item.classList.add('is-drawing');
    if (guessed) item.classList.add('is-guessed');

    const badges = document.createElement('span');
    badges.className = 'player-badges';
    if (drawing) badges.append(makeBadge('Kreslí', 'badge-drawing'));
    if (guessed) badges.append(makeBadge('Uhodl', 'badge-guessed'));
    const score = document.createElement('span');
    score.className = 'player-score';
    score.textContent = `${player.score || 0} b`;
    badges.append(score);

    item.append(makeName(player), badges);
    return item;
  }

  function appendChat(name, text, type) {
    const item = document.createElement('li');
    const variant = { info: 'system', reveal: 'reveal', correct: 'correct', guess: '' };
    item.className = `chat-line${variant[type] ? ` chat-line--${variant[type]}` : ''}`;
    if (name && type !== 'info') {
      const label = document.createElement('span');
      label.className = 'chat-name';
      label.textContent = `${name}:`;
      item.append(label);
    }
    const body = document.createElement('span');
    body.textContent = text || '';
    item.append(body);
    feedEl.append(item);
    while (feedEl.children.length > 40) feedEl.firstElementChild.remove();
    feedEl.scrollTop = feedEl.scrollHeight;
  }

  function renderRanking(ranking) {
    if (!Array.isArray(ranking)) return;
    rankingEl.replaceChildren(
      ...ranking.map((player, index) => {
        const item = document.createElement('li');
        item.className = `ranking-row${index === 0 ? ' is-winner' : ''}`;
        const position = document.createElement('span');
        position.className = 'rank-position';
        position.textContent = String(index + 1);
        const name = document.createElement('span');
        name.className = 'rank-name';
        name.textContent = player.id === myId ? `${player.name} (ty)` : player.name;
        const score = document.createElement('span');
        score.className = 'rank-score';
        score.textContent = `${player.score} b`;
        item.append(position, name, score);
        return item;
      }),
    );
    const winner = ranking[0];
    resultWinnerEl.textContent = winner ? `Vítěz: ${winner.name} — ${winner.score} b` : '';
  }

  function renderSettings() {
    if (!state.settings) return;
    const isHost = state.hostId === myId;
    const editable = state.settingsEditable === true && isHost;
    const roundValue = String(state.settings.roundSeconds);
    const roundsValue = String(state.settings.roundsPerPlayer);
    if (roundSecondsSelect.value !== roundValue) roundSecondsSelect.value = roundValue;
    if (roundsPerPlayerSelect.value !== roundsValue) roundsPerPlayerSelect.value = roundsValue;
    roundSecondsSelect.disabled = !editable;
    roundsPerPlayerSelect.disabled = !editable;
    const totalRounds = state.totalRounds || state.playerCount * state.settings.roundsPerPlayer;
    setText(settingsNoteEl, `${state.settings.roundSeconds} s na kolo · ${state.settings.roundsPerPlayer}× na hráče · celkem ${totalRounds} kol`);
    if (settingsBadgeEl) {
      setText(settingsBadgeEl, editable ? 'Můžeš upravit' : 'Jen zakladatel');
    }
  }

  function renderWaiting() {
    setText(countEl, `(${state.playerCount}/${state.maxPlayers})`);
    renderSettings();
    const playersKey = `${state.hostId}#${myId}#${state.players
      .map((player) => `${player.id}:${player.name}:${player.ready ? 1 : 0}`)
      .join('|')}`;
    if (playersKey !== lastWaitingPlayersKey) {
      lastWaitingPlayersKey = playersKey;
      listEl.replaceChildren(...state.players.map(renderWaitingPlayer));
    }
    setText(readyBtn, state.players.some((player) => player.id === myId && player.ready)
      ? 'Zrušit připravenost'
      : 'Připraven/a');
    setText(startBtn, playedGame ? 'Spustit novou hru' : 'Spustit hru');
    startBtn.disabled = !state.canStart;
    readyBtn.disabled = state.phase !== 'waiting';
    setText(messageEl, `Připraveno ${state.readyCount}/${state.playerCount}. Pro start je třeba alespoň ${state.minPlayers} hráčů.`);
  }

  function countHintLetters(hint) {
    return Array.from(hint).filter((char) => char === '_' || /[\p{L}]/u.test(char)).length;
  }

  function hintCharStyle(char) {
    if (char === '_') return { className: 'hint-char is-hidden', text: '_' };
    if (/[\p{L}]/u.test(char)) return { className: 'hint-char is-revealed', text: char };
    return { className: 'hint-char is-fixed', text: char };
  }

  function renderHint(hint, round) {
    const key = `${round}|${hint}`;
    if (key === lastHintKey) return;

    const chars = Array.from(hint);
    // U stejného kola jen změň znaky, které se skutečně odhalily. Díky tomu
    // zůstanou už odhalená písmena v DOM stabilní a animuje se jen nové.
    if (round === lastHintRound && wordHintEl.children.length === chars.length) {
      lastHintKey = key;
      chars.forEach((char, index) => {
        const span = wordHintEl.children[index];
        const style = hintCharStyle(char);
        if (span.className !== style.className) span.className = style.className;
        if (span.textContent !== style.text) span.textContent = style.text;
      });
      return;
    }

    lastHintKey = key;
    lastHintRound = round;
    wordHintEl.replaceChildren(
      ...chars.map((char) => {
        const style = hintCharStyle(char);
        const span = document.createElement('span');
        span.className = style.className;
        span.textContent = style.text;
        return span;
      }),
    );
  }

  function renderGame(me) {
    const game = state.game;
    const isDrawer = game.drawerId === myId;
    const drawing = state.phase === 'playing' && game.phase === 'drawing';
    const drawer = state.players.find((player) => player.id === game.drawerId);

    const playersKey = `${myId}#${game.round}#${game.phase}#${game.drawerId}#${(game.guessedIds || []).join(',')}#${state.players
      .map((player) => `${player.id}:${player.name}:${player.score || 0}`)
      .join('|')}`;
    if (playersKey !== lastGamePlayersKey) {
      lastGamePlayersKey = playersKey;
      gamePlayerListEl.replaceChildren(...state.players.map((player) => renderGamePlayer(player, game)));
    }

    setText(roundInfoEl, `Kolo ${game.round}/${game.totalRounds}`);
    renderTimer(game);

    canvas.update({
      active: drawing,
      canDraw: drawing && isDrawer,
      round: game.round,
      drawerName: drawer ? drawer.name : '',
    });

    wordHintEl.classList.add('hidden');
    wordCountEl.classList.add('hidden');
    wordDisplay.classList.remove('hidden');

    if (drawing) {
      setText(wordLabelEl, 'Hledané slovo');
      if (isDrawer) {
        setText(wordDisplay, assignedWord ? `Slovo: ${assignedWord}` : 'Čekám na slovo…');
        setText(messageEl, 'Kresli slovo. Ostatní ho hádají v chatu.');
      } else {
        setText(wordDisplay, '');
        wordDisplay.classList.add('hidden');
        renderHint(game.hint || '', game.round);
        wordHintEl.classList.remove('hidden');
        const letters = countHintLetters(game.hint || '');
        setText(wordCountEl, `${letters} písmen`);
        wordCountEl.classList.remove('hidden');
        setText(messageEl, 'Sleduj kresbu a napiš svůj tip do chatu.');
      }
      guessForm.classList.toggle('hidden', !me || isDrawer);
    } else {
      setText(wordLabelEl, 'Kolo skončilo');
      setText(wordDisplay, game.lastWord ? `Slovo bylo: ${game.lastWord}` : '');
      setText(messageEl, game.lastReason ? `Důvod: ${game.lastReason}` : '');
      guessForm.classList.add('hidden');
    }
  }

  function renderResults() {
    const game = state.game;
    resultReasonEl.textContent = state.endReason
      ? `Hra byla ukončena: ${state.endReason}`
      : 'Všechna kola jsou dohrána.';
    renderRanking(game && game.ranking ? game.ranking : []);
    resultLobbyBtn.classList.toggle('hidden', state.hostId !== myId);
    resultNoteEl.textContent = state.hostId === myId
      ? 'V čekárně můžeš připravit novou hru.'
      : 'Zakladatel místnosti připraví novou hru.';
  }

  function render() {
    if (!state) return;
    if (state.phase !== 'playing') stopTimer();
    const me = state.players.find((player) => player.id === myId) || null;
    const isHost = state.hostId === myId;
    setText(codeEl, state.code);
    statusEl.dataset.state = state.phase === 'ended' ? 'offline' : 'online';
    readyBtn.classList.toggle('hidden', state.phase !== 'waiting');
    startBtn.classList.toggle('hidden', state.phase !== 'waiting' || !isHost);

    if (state.phase === 'waiting') {
      setView('waiting');
      setText(statusEl, 'Čekárna');
      renderWaiting();
      canvas.update({ active: false, canDraw: false, round: 0, drawerName: '' });
    } else if (state.phase === 'playing') {
      setView('playing');
      setText(statusEl, 'Hra probíhá');
      playedGame = true;
      renderGame(me);
    } else {
      setView('ended');
      setText(statusEl, 'Hra skončila');
      playedGame = true;
      renderResults();
      canvas.update({ active: false, canDraw: false, round: 0, drawerName: '' });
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

  function commitSettings() {
    if (!state || state.settingsEditable !== true || state.hostId !== myId) return;
    const roundSeconds = Number(roundSecondsSelect.value);
    const roundsPerPlayer = Number(roundsPerPlayerSelect.value);
    if (!Number.isSafeInteger(roundSeconds) || !Number.isSafeInteger(roundsPerPlayer)) return;
    errorEl.textContent = '';
    socket.emit('room:settings', { roundSeconds, roundsPerPlayer });
  }

  roundSecondsSelect.addEventListener('change', commitSettings);
  roundsPerPlayerSelect.addEventListener('change', commitSettings);

  lobbyBtn.addEventListener('click', () => {
    errorEl.textContent = '';
    socket.emit('game:lobby');
  });

  resultLobbyBtn.addEventListener('click', () => {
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
    setView('waiting');
    showScreen(true);
  });

  socket.on('room:state', (nextState) => {
    state = nextState;
    render();
  });

  socket.on('word:assign', ({ word } = {}) => {
    if (!word || roomScreen.classList.contains('hidden')) return;
    assignedWord = word;
    if (state) render();
  });

  socket.on('game:hint', ({ round, hint } = {}) => {
    if (roomScreen.classList.contains('hidden')) return;
    if (!state || !state.game || state.game.round !== round) return;
    if (state.phase !== 'playing' || state.game.phase !== 'drawing') return;
    state.game.hint = hint || '';
    if (state.game.drawerId !== myId) {
      renderHint(state.game.hint, round);
      wordHintEl.classList.remove('hidden');
    }
  });

  socket.on('game:message', ({ name, text, type } = {}) => {
    if (roomScreen.classList.contains('hidden')) return;
    appendChat(type === 'info' || type === 'reveal' ? '' : name, text, type);
  });

  socket.on('game:roundEnd', ({ word, reason } = {}) => {
    if (roomScreen.classList.contains('hidden')) return;
    appendChat('', `Kolo skončilo (${reason}). Slovo: ${word}`, 'reveal');
    assignedWord = '';
    if (state) render();
  });

  socket.on('game:over', ({ ranking } = {}) => {
    if (roomScreen.classList.contains('hidden')) return;
    appendChat('', 'Konec hry.', 'info');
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
    if (roomScreen.classList.contains('hidden')) return;
    errorEl.textContent = `Hra ukončena: ${reason || 'Málo hráčů.'}`;
    appendChat('', `Hra ukončena: ${reason || 'Málo hráčů.'}`, 'info');
  });

  socket.on('room:left', resetToLobby);
  socket.on('disconnect', resetToLobby);
}
