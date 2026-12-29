import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './config/prisma.js';
import { gameManager } from './game-engine/game-manager.js';
import { attachRealtimeServer } from './realtime/socket.js';

const app = createApp();
const httpServer = http.createServer(app);

export const io = attachRealtimeServer(httpServer);

httpServer.listen(env.PORT, () => {
  console.log(
    `[doodle-clash-api] listening on http://localhost:${env.PORT} (${env.NODE_ENV})`,
  );
});

async function shutdown(signal: string): Promise<void> {
  console.log(`[doodle-clash-api] received ${signal}, shutting down gracefully...`);
  gameManager.shutdown();
  io.close();
  httpServer.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});
process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
