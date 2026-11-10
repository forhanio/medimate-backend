require('dotenv').config();

const app = require('./app');

const PORT = Number(process.env.PORT) || 5000;
const HOST = process.env.HOST || '127.0.0.1';

const server = app.listen(PORT, HOST, () => {
  console.log(`MediMate API running at http://${HOST}:${PORT}`);
});

const shutdown = () => {
  server.close(() => {
    console.log('MediMate API stopped');
    process.exit(0);
  });
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
