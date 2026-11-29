'use strict';

export function setupLobby(socket) {
  const lobbyScreen = document.getElementById('lobby-screen');
  const nicknameEl = document.getElementById('nickname');
  const createBtn = document.getElementById('create-room');
  const joinForm = document.getElementById('join-form');
  const codeEl = document.getElementById('room-code');
  const errorEl = document.getElementById('lobby-error');

  function showError(message) {
    errorEl.textContent = message;
  }

  codeEl.addEventListener('input', () => {
    codeEl.value = codeEl.value.toUpperCase();
  });

  function readNickname() {
    const name = nicknameEl.value.trim();
    if (!name) {
      showError('Zadej přezdívku.');
      return null;
    }
    return name;
  }

  createBtn.addEventListener('click', () => {
    const name = readNickname();
    if (!name) return;
    showError('');
    socket.emit('room:create', { name });
  });

  joinForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = readNickname();
    if (!name) return;

    const code = codeEl.value.trim();
    if (code.length !== 6) {
      showError('Kód místnosti musí mít 6 znaků.');
      return;
    }

    showError('');
    socket.emit('room:join', { code, name });
  });

  socket.on('room:error', ({ message } = {}) => {
    if (!lobbyScreen.classList.contains('hidden')) showError(message || 'Neplatný požadavek.');
  });

  socket.on('room:joined', () => {
    showError('');
  });
}
