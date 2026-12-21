import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';
import { isDriverBusy, pickAvailableDriver } from '../drivers/drivers.service.js';
import { emitRideUpdated } from '../chat/chat.socket.js';
import { sendPushToUsers } from '../../utils/notifications.js';
import { RIDE_INCLUDE, serializeRide } from './rides.serializer.js';

const ACTIVE_STATUSES = ['OPEN', 'MATCHED'];
const MATCH_WINDOW_MS = 30 * 60 * 1000;
const DEPARTED_GRACE_MS = 15 * 60 * 1000;
const MIN_RIDERS_FOR_MATCH = 2;
const MAX_RIDES_CREATED_PER_DAY = 5;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
// A row lock on the ride (see `fetchRideForUpdate`) already serialises concurrent join/leave/complete
// calls, so the much slower SERIALIZABLE isolation level (which also aborts with retryable errors
// under load) isn't needed.
const TX_OPTIONS = { maxWait: 10_000, timeout: 20_000 };

// ---------- helpers ----------

async function fetchRide(id, db = prisma) {
  const ride = await db.ride.findUnique({ where: { id }, include: RIDE_INCLUDE });
  if (!ride) throw ApiError.notFound('Ride not found');
  return ride;
}

/** Locks the ride row until the surrounding transaction ends, then loads it. */
async function fetchRideForUpdate(id, tx) {
  await tx.$queryRaw`SELECT id FROM rides WHERE id = ${id} FOR UPDATE`;
  return fetchRide(id, tx);
}

/** Returns midnight in Asia/Kolkata (IST, UTC+05:30) as a UTC Date. */
export function startOfIstDay(now = new Date()) {
  const istMs = now.getTime() + IST_OFFSET_MS;
  const istMidnightMs = Math.floor(istMs / DAY_MS) * DAY_MS;
  return new Date(istMidnightMs - IST_OFFSET_MS);
}

/** Prevents a student from creating or joining overlapping active rides within ±30 min. */
async function assertNoOverlappingRide(db, userId, departureTime, excludeRideId) {
  const t = departureTime.getTime();
  const overlap = await db.ride.findFirst({
    where: {
      ...(excludeRideId && { id: { not: excludeRideId } }),
      status: { in: ACTIVE_STATUSES },
      departureTime: { gte: new Date(t - MATCH_WINDOW_MS), lte: new Date(t + MATCH_WINDOW_MS) },
      members: { some: { userId, status: 'JOINED' } },
    },
    select: { id: true },
  });
  if (overlap) {
    throw ApiError.conflict('You already have an active ride scheduled around this time');
  }
}

/**
 * Splits a fare so the shares add up to exactly the total paid.
 * Riders pay an equal whole-rupee share; the organiser (who paid the driver) covers the few
 * leftover rupees, so nobody is ever asked for more than the real fare in total.
 */
export function splitFare(totalFare, riderCount) {
  const riderShare = Math.floor(totalFare / riderCount);
  return { riderShare, creatorShare: totalFare - riderShare * (riderCount - 1) };
}

const assertCreator = (ride, userId) => {
  if (ride.creatorId !== userId) throw ApiError.forbidden('Only the ride creator can do this');
};

const assertActive = (ride) => {
  if (!ACTIVE_STATUSES.includes(ride.status)) throw ApiError.conflict('This ride is no longer active');
};

const assertNotDeparted = (ride) => {
  if (ride.departureTime.getTime() < Date.now() - DEPARTED_GRACE_MS) {
    throw ApiError.conflict('This ride has already departed');
  }
};

/**
 * Keeps ride status and driver in sync with the number of riders:
 *  - 2+ riders  -> MATCHED, and a driver is auto-assigned if there is none
 *  - <2 riders  -> back to OPEN, driver cleared
 */
async function syncMatchState(db, ride, riderCount) {
  if (riderCount >= MIN_RIDERS_FOR_MATCH && ride.status === 'OPEN') {
    const driver = ride.driverId ? null : await pickAvailableDriver(ride.departureTime, db);
    await db.ride.update({
      where: { id: ride.id },
      data: { status: 'MATCHED', ...(driver && { driverId: driver.id }) },
    });
  } else if (riderCount < MIN_RIDERS_FOR_MATCH && ride.status === 'MATCHED') {
    await db.ride.update({ where: { id: ride.id }, data: { status: 'OPEN', driverId: null } });
  }
}

// ---------- queries ----------

export async function getRide(id, viewerId) {
  return serializeRide(await fetchRide(id), viewerId);
}

export async function listRides(viewerId, { toLocationId }) {
  const rides = await prisma.ride.findMany({
    where: {
      status: { in: ACTIVE_STATUSES },
      departureTime: { gte: new Date(Date.now() - DEPARTED_GRACE_MS) },
      ...(toLocationId && { toLocationId }),
    },
    include: RIDE_INCLUDE,
    orderBy: { departureTime: 'asc' },
    take: 50,
  });
  return rides.map((ride) => serializeRide(ride, viewerId));
}

export async function listMyRides(viewerId) {
  const rides = await prisma.ride.findMany({
    where: { members: { some: { userId: viewerId, status: 'JOINED' } } },
    include: RIDE_INCLUDE,
    orderBy: { departureTime: 'desc' },
    take: 100,
  });
  return rides.map((ride) => serializeRide(ride, viewerId));
}

/** Auto-match: open rides on the same route within ±30 minutes that still have seats. */
export async function findSimilarRides(viewerId, { fromLocationId, toLocationId, departureTime }) {
  const t = departureTime.getTime();
  const rides = await prisma.ride.findMany({
    where: {
      status: { in: ACTIVE_STATUSES },
      fromLocationId,
      toLocationId,
      departureTime: {
        gte: new Date(Math.max(t - MATCH_WINDOW_MS, Date.now())),
        lte: new Date(t + MATCH_WINDOW_MS),
      },
      members: { none: { userId: viewerId, status: 'JOINED' } },
    },
    include: RIDE_INCLUDE,
    orderBy: { departureTime: 'asc' },
  });
  return rides.map((ride) => serializeRide(ride, viewerId)).filter((ride) => ride.seatsLeft > 0);
}

// ---------- commands ----------

export async function createRide(userId, input) {
  const { fromLocationId, toLocationId, departureTime, maxRiders, notes } = input;

  if (fromLocationId === toLocationId) throw ApiError.badRequest('Pickup and destination must differ');
  if (departureTime.getTime() < Date.now() - 60_000) {
    throw ApiError.badRequest('Departure time must be in the future');
  }

  const startOfDay = startOfIstDay();
  const createdToday = await prisma.ride.count({
    where: { creatorId: userId, createdAt: { gte: startOfDay } },
  });
  if (createdToday >= MAX_RIDES_CREATED_PER_DAY) {
    throw ApiError.tooMany(`You can post at most ${MAX_RIDES_CREATED_PER_DAY} rides per day`);
  }

  await assertNoOverlappingRide(prisma, userId, departureTime);

  const ride = await prisma.ride.create({
    data: {
      creatorId: userId,
      fromLocationId,
      toLocationId,
      departureTime,
      maxRiders,
      notes,
      members: { create: { userId } },
    },
    include: RIDE_INCLUDE,
  });
  return serializeRide(ride, userId);
}

export async function joinRide(rideId, userId) {
  let wasOpen = false;
  await prisma.$transaction(async (tx) => {
    const ride = await fetchRideForUpdate(rideId, tx);
    assertActive(ride);
    assertNotDeparted(ride);
    wasOpen = ride.status === 'OPEN';

    if (ride.members.some((member) => member.userId === userId)) {
      throw ApiError.conflict('You have already joined this ride');
    }
    if (ride.members.length >= ride.maxRiders) throw ApiError.conflict('This ride is full');
    await assertNoOverlappingRide(tx, userId, ride.departureTime, rideId);

    await tx.rideMember.upsert({
      where: { rideId_userId: { rideId, userId } },
      create: { rideId, userId },
      update: { status: 'JOINED', joinedAt: new Date(), fareShare: null, paymentStatus: 'PENDING' },
    });
    await syncMatchState(tx, ride, ride.members.length + 1);
  }, TX_OPTIONS);

  emitRideUpdated(rideId);
  const updated = await getRide(rideId, userId);
  const joinerName = updated.members.find((m) => m.userId === userId)?.name ?? 'A student';
  const otherIds = updated.members.filter((m) => m.userId !== userId).map((m) => m.userId);
  if (wasOpen && updated.status === 'MATCHED') {
    const driverNote = updated.driver ? ` · Driver ${updated.driver.name} assigned` : '';
    sendPushToUsers(
      updated.members.map((m) => m.userId),
      {
        title: 'Ride matched!',
        body: `${joinerName} joined ${updated.from.name} → ${updated.to.name}${driverNote}`,
        data: { screen: 'ride', rideId },
      },
    );
  } else if (otherIds.length) {
    sendPushToUsers(otherIds, {
      title: 'New co-rider joined',
      body: `${joinerName} joined your ride to ${updated.to.name}`,
      data: { screen: 'ride', rideId },
    });
  }
  return updated;
}

export async function leaveRide(rideId, userId) {
  let leaverName = 'A rider';
  await prisma.$transaction(async (tx) => {
    const ride = await fetchRideForUpdate(rideId, tx);
    assertActive(ride);

    if (ride.creatorId === userId) {
      throw ApiError.badRequest('You created this ride — cancel it instead of leaving');
    }
    const leaver = ride.members.find((member) => member.userId === userId);
    if (!leaver) {
      throw ApiError.badRequest('You are not part of this ride');
    }
    leaverName = leaver.user.name;

    await tx.rideMember.update({
      where: { rideId_userId: { rideId, userId } },
      data: { status: 'LEFT' },
    });
    await syncMatchState(tx, ride, ride.members.length - 1);
  }, TX_OPTIONS);

  emitRideUpdated(rideId);
  const updated = await getRide(rideId, userId);
  const remainingIds = updated.members.map((m) => m.userId);
  if (remainingIds.length) {
    sendPushToUsers(remainingIds, {
      title: 'Rider left',
      body: `${leaverName} left your ride to ${updated.to.name}`,
      data: { screen: 'ride', rideId },
    });
  }
  return updated;
}

export async function cancelRide(rideId, userId) {
  await prisma.$transaction(async (tx) => {
    const ride = await fetchRideForUpdate(rideId, tx);
    assertCreator(ride, userId);
    assertActive(ride);
    await tx.ride.update({
      where: { id: rideId },
      data: { status: 'CANCELLED', driverId: null },
    });
  }, TX_OPTIONS);

  emitRideUpdated(rideId);
  const updated = await getRide(rideId, userId);
  const otherIds = updated.members.filter((m) => m.userId !== userId).map((m) => m.userId);
  if (otherIds.length) {
    sendPushToUsers(otherIds, {
      title: 'Ride cancelled',
      body: `${updated.creator.name} cancelled the ride to ${updated.to.name}`,
      data: { screen: 'ride', rideId },
    });
  }
  return updated;
}

export async function setRideDriver(rideId, userId, driverId) {
  await prisma.$transaction(async (tx) => {
    const ride = await fetchRideForUpdate(rideId, tx);
    assertCreator(ride, userId);
    assertActive(ride);

    const lockedDriver = await tx.$queryRaw`
      SELECT id FROM drivers WHERE id = ${driverId} AND "isActive" = true AND "isVerified" = true FOR UPDATE
    `;
    if (!lockedDriver?.length) throw ApiError.badRequest('Choose a verified driver');

    const busy = await isDriverBusy(driverId, ride.departureTime, { excludeRideId: rideId, db: tx });
    if (busy) throw ApiError.conflict('This driver is already assigned to another ride at that time');

    await tx.ride.update({ where: { id: rideId }, data: { driverId } });
  }, TX_OPTIONS);

  emitRideUpdated(rideId);
  const updated = await getRide(rideId, userId);
  const otherIds = updated.members.filter((m) => m.userId !== userId).map((m) => m.userId);
  if (otherIds.length && updated.driver) {
    sendPushToUsers(otherIds, {
      title: 'Driver updated',
      body: `${updated.driver.name} is now assigned to your ride to ${updated.to.name}`,
      data: { screen: 'ride', rideId },
    });
  }
  return updated;
}

/** Writes each rider's share for `totalFare`; the organiser's own share is settled by definition. */
async function applyFareSplit(tx, ride, totalFare) {
  if (totalFare < ride.members.length) {
    throw ApiError.badRequest('The fare must be at least ₹1 per rider');
  }
  const { riderShare, creatorShare } = splitFare(totalFare, ride.members.length);

  await tx.rideMember.updateMany({
    where: { rideId: ride.id, status: 'JOINED', userId: { not: ride.creatorId } },
    data: {
      fareShare: riderShare,
      paymentStatus: 'PENDING',
      paymentMethod: null,
      utrLast4: null,
      paymentClaimedAt: null,
      paymentConfirmedAt: null,
      paymentRejectedAt: null,
      paymentConfirmedBy: null,
    },
  });
  // The creator paid the driver up front, so their own share is already paid.
  await tx.rideMember.update({
    where: { rideId_userId: { rideId: ride.id, userId: ride.creatorId } },
    data: { fareShare: creatorShare, paymentStatus: 'PAID' },
  });
}

export async function completeRide(rideId, userId, totalFare) {
  await prisma.$transaction(async (tx) => {
    const ride = await fetchRideForUpdate(rideId, tx);
    assertCreator(ride, userId);
    assertActive(ride);
    if (ride.members.length < MIN_RIDERS_FOR_MATCH) {
      throw ApiError.badRequest('A fare can only be split once another student has joined');
    }

    await applyFareSplit(tx, ride, totalFare);
    await tx.ride.update({ where: { id: rideId }, data: { status: 'COMPLETED', totalFare } });
    if (ride.driverId) {
      await tx.driver.update({ where: { id: ride.driverId }, data: { totalRides: { increment: 1 } } });
    }
  }, TX_OPTIONS);

  emitRideUpdated(rideId);
  const updated = await getRide(rideId, userId);
  const others = updated.members.filter((m) => m.userId !== userId);
  const share = others[0]?.fareShare;
  if (others.length && share) {
    sendPushToUsers(
      others.map((m) => m.userId),
      {
        title: `Ride completed · ₹${share} due`,
        body: `Pay ${updated.creator.name} your ₹${share} share for ${updated.to.name}`,
        data: { screen: 'ride', rideId },
      },
    );
  }
  return updated;
}

/**
 * Lets the organiser correct a mistyped fare after completing the ride.
 * Only allowed while no other rider has been marked as paid, so nobody's recorded payment
 * is silently invalidated.
 */
export async function updateFare(rideId, userId, totalFare) {
  await prisma.$transaction(async (tx) => {
    const ride = await fetchRideForUpdate(rideId, tx);
    assertCreator(ride, userId);
    if (ride.status !== 'COMPLETED') throw ApiError.conflict('The fare can only be edited after the ride is completed');
    if (ride.members.some((member) => member.userId !== ride.creatorId && member.paymentStatus !== 'PENDING')) {
      throw ApiError.conflict('Some riders have already submitted or completed payment, so the fare can no longer be changed');
    }

    await applyFareSplit(tx, ride, totalFare);
    await tx.ride.update({ where: { id: rideId }, data: { totalFare } });
  }, TX_OPTIONS);

  emitRideUpdated(rideId);
  return getRide(rideId, userId);
}

/**
 * Lets a non-creator rider claim they paid their share via UPI (optionally with last 4 UTR digits) or Cash.
 * Prevents duplicate claims by requiring current status to be PENDING.
 */
export async function claimPayment(rideId, userId, { utrLast4, paymentMethod = 'UPI' } = {}) {
  await prisma.$transaction(async (tx) => {
    const ride = await fetchRideForUpdate(rideId, tx);
    if (ride.status !== 'COMPLETED') {
      throw ApiError.conflict('Payments can only be submitted after the ride is completed');
    }
    if (ride.creatorId === userId) {
      throw ApiError.badRequest('Organiser share is already settled');
    }

    const member = ride.members.find((m) => m.userId === userId);
    if (!member) throw ApiError.forbidden('You are not part of this ride');
    if (member.paymentStatus === 'SUBMITTED') {
      throw ApiError.conflict('You have already submitted your payment claim');
    }
    if (member.paymentStatus === 'PAID') {
      throw ApiError.conflict('Your payment has already been confirmed');
    }

    await tx.rideMember.update({
      where: { rideId_userId: { rideId, userId } },
      data: {
        paymentStatus: 'SUBMITTED',
        paymentMethod,
        utrLast4: paymentMethod === 'UPI' ? utrLast4 || null : null,
        paymentClaimedAt: new Date(),
        paymentRejectedAt: null,
      },
    });
  }, TX_OPTIONS);

  emitRideUpdated(rideId);
  const updated = await getRide(rideId, userId);
  const claimer = updated.members.find((m) => m.userId === userId);
  if (claimer) {
    sendPushToUsers([updated.creator.id], {
      title: 'Payment submitted',
      body: `${claimer.name} submitted ₹${claimer.fareShare ?? 0} via ${paymentMethod === 'CASH' ? 'Cash' : 'UPI'}`,
      data: { screen: 'ride', rideId },
    });
  }
  return updated;
}

export async function setPaymentStatus(rideId, actingUserId, targetUserId, { status, paymentMethod } = {}) {
  await prisma.$transaction(async (tx) => {
    const ride = await fetchRideForUpdate(rideId, tx);
    assertCreator(ride, actingUserId);
    if (ride.status !== 'COMPLETED') throw ApiError.conflict('Payments can be tracked after the ride is completed');
    if (targetUserId === ride.creatorId) {
      throw ApiError.badRequest('Organiser share is already settled');
    }

    const member = ride.members.find((m) => m.userId === targetUserId);
    if (!member) throw ApiError.notFound('Rider not found in this ride');

    if (status === 'PAID') {
      if (member.paymentStatus === 'PAID') {
        throw ApiError.conflict('This payment is already confirmed');
      }
      const resolvedMethod = paymentMethod ?? (member.paymentStatus === 'SUBMITTED' ? (member.paymentMethod ?? 'UPI') : 'CASH');
      await tx.rideMember.update({
        where: { rideId_userId: { rideId, userId: targetUserId } },
        data: {
          paymentStatus: 'PAID',
          paymentMethod: resolvedMethod,
          paymentConfirmedAt: new Date(),
          paymentConfirmedBy: actingUserId,
          paymentRejectedAt: null,
        },
      });
    } else {
      await tx.rideMember.update({
        where: { rideId_userId: { rideId, userId: targetUserId } },
        data: {
          paymentStatus: 'PENDING',
          paymentMethod: null,
          utrLast4: null,
          paymentConfirmedAt: null,
          paymentConfirmedBy: null,
          paymentRejectedAt: new Date(),
        },
      });
    }
  }, TX_OPTIONS);

  emitRideUpdated(rideId);
  const updated = await getRide(rideId, actingUserId);
  sendPushToUsers([targetUserId], {
    title: status === 'PAID' ? 'Payment confirmed' : 'Payment marked pending',
    body:
      status === 'PAID'
        ? `${updated.creator.name} confirmed your payment for ${updated.to.name}`
        : `${updated.creator.name} reset your payment status to pending for ${updated.to.name}`,
    data: { screen: 'ride', rideId },
  });
  return updated;
}
