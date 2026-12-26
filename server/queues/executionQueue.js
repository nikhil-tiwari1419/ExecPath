import os from 'node:os';
import config from '../config/config.js';
import { logger } from '../utils/logger.js';
import { JobQueueItemModel } from '../models/integration.model.js';
import { executeWorkflowRun } from '../engine/executor.js';

let bullQueue = null;
let bullWorker = null;
let mongoPollTimer = null;
let activeJobs = 0;
let stopping = false;
const workerId = `${os.hostname()}-${process.pid}`;

export function getQueueMode() {
  return bullQueue ? 'redis-bullmq' : 'mongodb-durable';
}

export async function initQueueProducer() {
  if (config.REDIS_URL) {
    try {
      const { Queue } = await import('bullmq');
      const IORedis = (await import('ioredis')).default;
      const connection = new IORedis(config.REDIS_URL, { maxRetriesPerRequest: null });
      bullQueue = new Queue('workflow-executions', {
        connection,
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 1000 },
          removeOnComplete: { age: 86400, count: 500 },
          removeOnFail: { age: 604800, count: 500 },
        },
      });
      logger.info({ mode: 'redis-bullmq' }, 'Execution queue initialized (Redis + BullMQ)');
      return;
    } catch (err) {
      logger.warn({ err: err.message }, 'Redis/BullMQ unavailable; falling back to durable MongoDB queue');
      bullQueue = null;
    }
  }
  logger.info({ mode: 'mongodb-durable' }, 'Execution queue initialized (MongoDB durable queue)');
}

export async function enqueueExecution({ executionId, workspaceId, correlationId }) {
  if (bullQueue) {
    await bullQueue.add(
      'run-workflow',
      {
        executionId: String(executionId),
        workspaceId: String(workspaceId),
        correlationId: correlationId || null,
      },
      { jobId: `exec-${String(executionId)}` }
    );
    return { mode: 'redis-bullmq' };
  }

  await JobQueueItemModel.create({
    queue: 'workflow-executions',
    executionId,
    workspaceId,
    correlationId: correlationId || null,
    status: 'waiting',
    attempts: 0,
    maxAttempts: 3,
    runAfter: new Date(),
  });

  // Trigger immediate pickup when worker is embedded in same process
  if (mongoPollTimer && !stopping) {
    setImmediate(() => {
      drainMongoQueue().catch((err) => logger.warn({ err: err.message }, 'Queue drain error'));
    });
  }

  return { mode: 'mongodb-durable' };
}

async function claimNextMongoJob() {
  const now = new Date();
  const lockExpiry = new Date(now.getTime() + config.MAX_EXECUTION_DURATION_MS + 30000);
  return JobQueueItemModel.findOneAndUpdate(
    {
      queue: 'workflow-executions',
      $or: [
        { status: 'waiting', runAfter: { $lte: now } },
        { status: 'active', lockedUntil: { $lt: now } },
      ],
    },
    {
      $set: {
        status: 'active',
        lockedBy: workerId,
        lockedUntil: lockExpiry,
      },
      $inc: { attempts: 1 },
    },
    { sort: { runAfter: 1 }, new: true }
  );
}

async function processMongoJob(job) {
  try {
    await executeWorkflowRun(job.executionId);
    job.status = 'completed';
    job.lockedBy = null;
    job.lockedUntil = null;
    await job.save();
  } catch (err) {
    logger.error({ err: err.message, executionId: String(job.executionId) }, 'Worker job failed');
    job.lastError = err.message;
    job.lockedBy = null;
    job.lockedUntil = null;
    if (job.attempts >= job.maxAttempts) {
      job.status = 'dead';
    } else {
      job.status = 'waiting';
      job.runAfter = new Date(Date.now() + 1000 * 2 ** (job.attempts - 1));
    }
    await job.save();
  }
}

async function drainMongoQueue() {
  if (stopping) return;
  while (activeJobs < config.WORKER_CONCURRENCY && !stopping) {
    const job = await claimNextMongoJob();
    if (!job) break;
    activeJobs++;
    processMongoJob(job).finally(() => {
      activeJobs--;
    });
  }
}

export async function startWorker() {
  stopping = false;
  if (config.REDIS_URL && bullQueue) {
    try {
      const { Worker } = await import('bullmq');
      const IORedis = (await import('ioredis')).default;
      const connection = new IORedis(config.REDIS_URL, { maxRetriesPerRequest: null });
      bullWorker = new Worker(
        'workflow-executions',
        async (job) => {
          await executeWorkflowRun(job.data.executionId);
        },
        { connection, concurrency: config.WORKER_CONCURRENCY }
      );
      bullWorker.on('failed', (job, err) => {
        logger.error({ jobId: job?.id, err: err.message }, 'BullMQ worker job failed');
      });
      logger.info({ concurrency: config.WORKER_CONCURRENCY, workerId }, 'BullMQ workflow worker started');
      return;
    } catch (err) {
      logger.warn({ err: err.message }, 'Failed to start BullMQ worker; using MongoDB polling worker');
    }
  }

  mongoPollTimer = setInterval(() => {
    drainMongoQueue().catch((err) => logger.warn({ err: err.message }, 'Mongo worker poll error'));
  }, config.WORKER_POLL_MS);
  mongoPollTimer.unref?.();
  logger.info({ concurrency: config.WORKER_CONCURRENCY, pollMs: config.WORKER_POLL_MS, workerId }, 'MongoDB workflow worker started');
}

export async function stopQueueAndWorker() {
  stopping = true;
  if (mongoPollTimer) {
    clearInterval(mongoPollTimer);
    mongoPollTimer = null;
  }
  if (bullWorker) {
    await bullWorker.close();
    bullWorker = null;
  }
  if (bullQueue) {
    await bullQueue.close();
    bullQueue = null;
  }
}
