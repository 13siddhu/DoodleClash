import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './config/prisma.js';
import { gameManager } from './game-engine/game-manager.js';
import { tournamentsService } from './modules/tournaments/tournaments.service.js';
import { attachRealtimeServer } from './realtime/socket.js';

const app = createApp();
const httpServer = http.createServer(app);

gameManager.setCallbacks({
  onTournamentGameCompleted: async (payload) => {
    try {
      await tournamentsService.recordGameResult({
        companyId: payload.companyId,
        tournamentId: payload.tournamentId,
        leaderboard: payload.leaderboard,
      });
    } catch (error) {
      console.error('[tournaments] failed to record game result:', error);
    }
  },
});

export const io = attachRealtimeServer(httpServer);

const HOST = '0.0.0.0';

httpServer.listen(env.PORT, HOST, () => {
  console.log(
    `[doodle-clash-api] listening on http://${HOST}:${env.PORT} (${env.NODE_ENV})`,
  );
});

let isShuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`[doodle-clash-api] received ${signal}, shutting down gracefully...`);

  const forceTimer = setTimeout(() => {
    console.error('[doodle-clash-api] graceful shutdown timed out; forcing exit');
    process.exit(1);
  }, 10_000);
  forceTimer.unref();

  gameManager.shutdown();
  io.close();

  httpServer.close(async () => {
    try {
      await prisma.$disconnect();
    } catch (error) {
      console.error('[doodle-clash-api] prisma disconnect failed:', error);
    } finally {
      clearTimeout(forceTimer);
      process.exit(0);
    }
  });
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});
process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
