import { prisma } from '../config/prisma.js';

const EXPO_PUSH_URL = 'https://exp.push.service/api/v2/push/send';
const CHUNK_SIZE = 100;

const isExpoPushToken = (token) =>
  typeof token === 'string' && /^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/.test(token);

/**
 * Sends push notifications via Expo's Push API to the given user IDs.
 * Fire-and-forget: logs errors and prunes unregistered tokens, never throws.
 */
export async function sendPushToUsers(userIds, { title, body, data = {} }) {
  try {
    const uniqueIds = [...new Set((userIds ?? []).filter(Boolean))];
    if (!uniqueIds.length) return;

    const users = await prisma.user.findMany({
      where: { id: { in: uniqueIds }, isActive: true, pushToken: { not: null } },
      select: { id: true, pushToken: true },
    });

    const targets = users.filter((u) => isExpoPushToken(u.pushToken));
    if (!targets.length) return;

    for (let i = 0; i < targets.length; i += CHUNK_SIZE) {
      const chunk = targets.slice(i, i + CHUNK_SIZE);
      const messages = chunk.map((u) => ({
        to: u.pushToken,
        sound: 'default',
        priority: 'high',
        channelId: 'default',
        title,
        body,
        data,
      }));

      const res = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Accept-Encoding': 'gzip, deflate',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(messages),
      });

      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        console.error('Expo push HTTP error:', res.status, detail);
        continue;
      }

      const json = await res.json();
      const tickets = Array.isArray(json?.data) ? json.data : [];
      const staleUserIds = [];
      tickets.forEach((ticket, idx) => {
        if (ticket?.status === 'error') {
          console.error('Expo push ticket error:', ticket.details?.error ?? ticket.message);
          if (ticket?.details?.error === 'DeviceNotRegistered') {
            staleUserIds.push(chunk[idx].id);
          }
        }
      });

      if (staleUserIds.length) {
        await prisma.user.updateMany({
          where: { id: { in: staleUserIds } },
          data: { pushToken: null },
        });
      }
    }
  } catch (err) {
    console.error('Push notification dispatch failed:', err.message);
  }
}
