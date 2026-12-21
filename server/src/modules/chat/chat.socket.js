import { prisma } from '../../config/prisma.js';
import { sendPushToUsers } from '../../utils/notifications.js';
import { verifyToken } from '../../utils/token.js';
import { assertRideMember, sendMessage } from './chat.service.js';

const roomName = (rideId) => `ride:${rideId}`;
const watchRoomName = (rideId) => `ride_watch:${rideId}`;

let ioRef = null;

/** Broadcasts a lightweight invalidation signal to clients viewing a ride. */
export function emitRideUpdated(rideId) {
  ioRef?.to(watchRoomName(rideId)).emit('ride_updated', { rideId });
}

const MAX_SOCKETS_PER_USER = 5;
const MAX_TRACKED_BUCKETS = 10_000;

/**
 * Simple fixed-window per-user rate limiter for Socket.IO events.
 * Bounds memory by evicting the oldest entry if the map grows too large.
 */
function createSocketRateLimiter({ windowMs, max }) {
  const buckets = new Map();

  return (userId) => {
    const now = Date.now();
    const entry = buckets.get(userId);
    if (!entry || entry.resetAt <= now) {
      if (!entry && buckets.size >= MAX_TRACKED_BUCKETS) {
        buckets.delete(buckets.keys().next().value);
      }
      buckets.set(userId, { count: 1, resetAt: now + windowMs });
      return true;
    }
    if (entry.count >= max) return false;
    entry.count += 1;
    return true;
  };
}

const allowJoin = createSocketRateLimiter({ windowMs: 60 * 1000, max: 20 });
const allowMessage = createSocketRateLimiter({ windowMs: 10 * 1000, max: 15 });

const assertValidRideId = (rideId) => {
  if (typeof rideId !== 'string' || rideId.length === 0 || rideId.length > 64) {
    const err = new Error('Invalid rideId');
    err.status = 400;
    throw err;
  }
};

/** Wraps a socket event handler so errors are reported through the ack callback. */
const withAck = (socket, handler) => async (payload, ack) => {
  const reply = typeof ack === 'function' ? ack : () => {};
  try {
    const data = await handler(payload ?? {}, socket.data.userId);
    reply({ ok: true, data });
  } catch (err) {
    if (!err.status) console.error('Socket handler error:', err);
    reply({ ok: false, error: err.status ? err.message : 'Something went wrong' });
  }
};

export function registerChatSocket(io) {
  ioRef = io;
  const activeSockets = new Map();

  io.use((socket, next) => {
    try {
      const userId = verifyToken(socket.handshake.auth?.token);
      if ((activeSockets.get(userId) ?? 0) >= MAX_SOCKETS_PER_USER) {
        return next(new Error('Too many active connections'));
      }
      socket.data.userId = userId;
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.data.userId;
    activeSockets.set(userId, (activeSockets.get(userId) ?? 0) + 1);

    socket.on('disconnect', () => {
      const nextCount = (activeSockets.get(userId) ?? 1) - 1;
      if (nextCount <= 0) activeSockets.delete(userId);
      else activeSockets.set(userId, nextCount);
    });

    socket.on('watch_ride', ({ rideId } = {}) => {
      if (typeof rideId === 'string' && rideId.length > 0 && rideId.length <= 64) {
        socket.join(watchRoomName(rideId));
      }
    });

    socket.on('unwatch_ride', ({ rideId } = {}) => {
      if (typeof rideId === 'string' && rideId.length > 0 && rideId.length <= 64) {
        socket.leave(watchRoomName(rideId));
      }
    });

    socket.on(
      'join_ride_chat',
      withAck(socket, async ({ rideId }, userId) => {
        if (!allowJoin(userId)) {
          const err = new Error('Too many room joins, please slow down');
          err.status = 429;
          throw err;
        }
        assertValidRideId(rideId);
        await assertRideMember(rideId, userId);
        socket.join(roomName(rideId));
      }),
    );

    socket.on(
      'send_message',
      withAck(socket, async ({ rideId, content }, userId) => {
        if (!allowMessage(userId)) {
          const err = new Error('You are sending messages too fast, please slow down');
          err.status = 429;
          throw err;
        }
        assertValidRideId(rideId);
        const message = await sendMessage(rideId, userId, content);
        io.to(roomName(rideId)).emit('new_message', message);

        prisma.rideMember
          .findMany({
            where: { rideId, status: 'JOINED', userId: { not: userId } },
            select: { userId: true },
          })
          .then((members) =>
            sendPushToUsers(
              members.map((m) => m.userId),
              {
                title: `${message.sender.name} · Ride chat`,
                body: message.content,
                data: { screen: 'chat', rideId },
              },
            ),
          )
          .catch(() => {});

        return message; // also returned in the ack so the sender's UI can confirm instantly
      }),
    );
  });
}
