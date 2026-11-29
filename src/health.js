'use strict';

function registerHealthRoutes(app) {
  app.get('/health/live', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.get('/health/ready', (_req, res) => {
    // Zatím žádná závislost, která by bránila příjmu provozu.
    res.status(200).json({ status: 'ready' });
  });
}

module.exports = { registerHealthRoutes };
