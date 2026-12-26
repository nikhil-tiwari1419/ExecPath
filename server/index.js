import http from 'node:http';
import app from './src/app.js';
import config from './config/config.js';
import { connectDb, disconnectDb } from './config/db.js';
import { initQueueProducer, startWorker, stopQueueAndWorker } from './queues/executionQueue.js';
import { initSocketServer } from './sockets/socket.js';
import { logger } from './utils/logger.js';

async function startServer() {
  await connectDb();
  await initQueueProducer();

  const httpServer = http.createServer(app);
  initSocketServer(httpServer);

  if (config.EMBED_WORKER) {
    await startWorker();
  }

  httpServer.listen(config.PORT, () => {
    logger.info(
      { port: config.PORT, env: config.NODE_ENV, embeddedWorker: config.EMBED_WORKER },
      `ExecPath API listening at http://localhost:${config.PORT}`
    );
  });

  const shutdown = async (signal) => {
    logger.info({ signal }, 'Shutting down ExecPath API gracefully');
    httpServer.close(async () => {
      await stopQueueAndWorker();
      await disconnectDb();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err) => {
  logger.error({ err: err.message }, 'Fatal error starting ExecPath API');
  process.exit(1);
});
