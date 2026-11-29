'use strict';

const http = require('node:http');
const path = require('node:path');
const express = require('express');
const { Server } = require('socket.io');

const { HOST, PORT } = require('./src/config');
const { registerHealthRoutes } = require('./src/health');
const { registerSocketHandlers } = require('./src/sockets');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

registerHealthRoutes(app);
app.use(express.static(path.join(__dirname, 'public')));
registerSocketHandlers(io);

server.listen(PORT, HOST, () => {
  console.log(`SketchDuel běží na http://${HOST}:${PORT}`);
});
