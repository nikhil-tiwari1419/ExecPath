import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import config from '../config/config.js';
import { logger } from '../utils/logger.js';
import { WorkspaceMemberModel } from '../models/workspace.model.js';
import { ExecutionModel } from '../models/execution.model.js';
import { setExecutionEmitter } from '../engine/executor.js';

let ioInstance = null;

function parseCookies(cookieHeader = '') {
  const cookies = {};
  for (const part of String(cookieHeader).split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    cookies[key] = val;
  }
  return cookies;
}

export function initSocketServer(httpServer) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: config.CORS_ORIGINS,
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  ioInstance.use((socket, next) => {
    try {
      const cookies = parseCookies(socket.handshake.headers?.cookie);
      const token =
        socket.handshake.auth?.token ||
        (socket.handshake.headers?.authorization?.startsWith('Bearer ')
          ? socket.handshake.headers.authorization.slice(7)
          : null) ||
        cookies.execpath_access;

      if (!token) {
        return next(new Error('Authentication required'));
      }

      const decoded = jwt.verify(token, config.JWT_SECRET);
      socket.userId = String(decoded.sub);
      return next();
    } catch {
      return next(new Error('Invalid or expired session token'));
    }
  });

  ioInstance.on('connection', (socket) => {
    socket.on('subscribe:workspace', async (workspaceId, ack) => {
      try {
        if (!workspaceId || typeof workspaceId !== 'string') {
          ack?.({ ok: false, error: 'Invalid workspaceId' });
          return;
        }
        const member = await WorkspaceMemberModel.findOne({
          workspaceId,
          userId: socket.userId,
          status: 'active',
        }).select('role');
        if (!member) {
          ack?.({ ok: false, error: 'Forbidden' });
          return;
        }
        await socket.join(`workspace:${workspaceId}`);
        ack?.({ ok: true });
      } catch {
        ack?.({ ok: false, error: 'Subscription failed' });
      }
    });

    socket.on('subscribe:execution', async (executionId, ack) => {
      try {
        if (!executionId || typeof executionId !== 'string') {
          ack?.({ ok: false, error: 'Invalid executionId' });
          return;
        }
        const execution = await ExecutionModel.findById(executionId).select('workspaceId');
        if (!execution) {
          ack?.({ ok: false, error: 'Not found' });
          return;
        }
        const member = await WorkspaceMemberModel.findOne({
          workspaceId: execution.workspaceId,
          userId: socket.userId,
          status: 'active',
        }).select('role');
        if (!member) {
          ack?.({ ok: false, error: 'Forbidden' });
          return;
        }
        await socket.join(`execution:${executionId}`);
        ack?.({ ok: true });
      } catch {
        ack?.({ ok: false, error: 'Subscription failed' });
      }
    });

    socket.on('unsubscribe:execution', async (executionId) => {
      if (executionId) await socket.leave(`execution:${executionId}`);
    });
  });

  setExecutionEmitter(({ workspaceId, executionId, event, payload }) => {
    if (!ioInstance) return;
    ioInstance.to(`workspace:${workspaceId}`).emit(event, payload);
    ioInstance.to(`execution:${executionId}`).emit(event, payload);
  });

  logger.info('Socket.IO realtime server initialized');
  return ioInstance;
}

export function getIO() {
  return ioInstance;
}
