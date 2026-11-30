'use strict';

import { setupAuth } from './auth.js';
import { setupLobby } from './lobby.js';
import { setupRoom } from './room.js';

const statusEl = document.getElementById('connection-status');
const statusTextEl = document.getElementById('connection-text');
const socket = window.io();

function setStatus(text, state) {
  statusTextEl.textContent = text;
  statusEl.dataset.state = state;
}

socket.on('connect', () => setStatus('Připojeno k serveru', 'online'));
socket.on('disconnect', () => setStatus('Odpojeno od serveru', 'offline'));
socket.on('connect_error', () => setStatus('Chyba připojení', 'error'));

setupAuth();
setupLobby(socket);
setupRoom(socket);
