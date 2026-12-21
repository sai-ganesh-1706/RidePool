import { prisma } from '../config/prisma.js';

const INTERVAL_MS = 5 * 60 * 1000;
const EXPIRE_AFTER_MS = 60 * 60 * 1000;
const MESSAGE_RETENTION_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * Periodically:
 * 1. Cancels OPEN rides that nobody joined and whose departure time is long gone.
 * 2. Prunes chat messages from COMPLETED/CANCELLED rides older than 14 days to bound DB growth.
 */
export function startRideExpiryJob() {
  const run = async () => {
    try {
      const now = Date.now();
      const { count } = await prisma.ride.updateMany({
        where: { status: 'OPEN', departureTime: { lt: new Date(now - EXPIRE_AFTER_MS) } },
        data: { status: 'CANCELLED', driverId: null },
      });
      if (count > 0) console.log(`Expired ${count} stale ride(s)`);

      const { count: pruned } = await prisma.message.deleteMany({
        where: {
          ride: {
            status: { in: ['COMPLETED', 'CANCELLED'] },
            departureTime: { lt: new Date(now - MESSAGE_RETENTION_MS) },
          },
        },
      });
      if (pruned > 0) console.log(`Pruned ${pruned} old chat message(s)`);
    } catch (err) {
      console.error('Ride expiry job failed:', err.message);
    }
  };

  run();
  return setInterval(run, INTERVAL_MS).unref();
}
