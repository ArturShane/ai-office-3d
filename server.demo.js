// Публичная демо-версия: запускает сервер в демо-режиме.
// DEMO_MODE=0 node server.js — обычный режим.
process.env.DEMO_MODE = process.env.DEMO_MODE || '1';
require('./server.js');
