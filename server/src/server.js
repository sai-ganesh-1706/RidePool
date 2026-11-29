import http from 'node:http';
import { Server } from 'socket.io';
import app from './app.js';
import { env } from './config/env.js';
import { prisma } from './config/prisma.js';
import { startRideExpiryJob } from './jobs/expireRides.js';
import { registerChatSocket } from './modules/chat/chat.socket.js';

const server = http.createServer(app);
server.requestTimeout = 30_000;
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

const io = new Server(server, {
  cors: { origin: env.CLIENT_ORIGIN === '*' ? true : env.CLIENT_ORIGIN.split(',') },
  maxHttpBufferSize: 16 * 1024,
  pingTimeout: 20_000,
  pingInterval: 25_000,
});

registerChatSocket(io);
const expiryTimer = startRideExpiryJob();

server.listen(env.PORT, () => {
  console.log(`Ryvo API listening on port ${env.PORT} (${env.NODE_ENV})`);
});

let shuttingDown = false;
async function shutdown(signal, exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, shutting down`);

  clearInterval(expiryTimer);
  const forceExit = setTimeout(() => {
    console.error('Forced shutdown after timeout');
    process.exit(1);
  }, 10_000);
  forceExit.unref();

  io.close();
  server.close(async () => {
    try {
      await prisma.$disconnect();
    } finally {
      process.exit(exitCode);
    }
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err);
  shutdown('uncaughtException', 1);
});
