import { connectDb, disconnectDb } from './config/db.js';
import { initQueueProducer, startWorker, stopQueueAndWorker } from './queues/executionQueue.js';
import { logger } from './utils/logger.js';

async function main() {
  await connectDb();
  await initQueueProducer();
  await startWorker();
  logger.info('ExecPath standalone worker running');

  const shutdown = async (signal) => {
    logger.info({ signal }, 'Shutting down standalone worker');
    await stopQueueAndWorker();
    await disconnectDb();
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.error({ err: err.message }, 'Fatal error starting worker');
  process.exit(1);
});
