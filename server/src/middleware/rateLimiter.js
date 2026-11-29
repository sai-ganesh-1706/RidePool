import rateLimit from 'express-rate-limit';

/**
 * Keys authenticated requests by user ID so students sharing a campus Wi-Fi NAT
 * don't hit each other's rate limits, falling back to IP if unauthenticated.
 */
const userOrIpKey = (req) => (req.user?.id ? `user:${req.user.id}` : req.ip);

const makeLimiter = (options) =>
  rateLimit({
    standardHeaders: true,
    legacyHeaders: false,
    ...options,
  });

/** Coarse IP safety net across all `/api` routes (generous for shared campus NAT). */
export const apiIpLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 1500,
  message: { message: 'Too many requests from this network, please try again shortly' },
});

/** Strict IP limiter for login / registration brute-force protection. */
export const credentialsLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  message: { message: 'Too many attempts, please try again later' },
});

/** Per-user general limiter for authenticated read/write traffic. */
export const userApiLimiter = makeLimiter({
  windowMs: 60 * 1000,
  limit: 120,
  keyGenerator: userOrIpKey,
  message: { message: 'You are making requests too fast, please slow down' },
});

/** Stricter per-user limiter for expensive or spam-prone write endpoints. */
export const writeLimiter = makeLimiter({
  windowMs: 60 * 1000,
  limit: 30,
  keyGenerator: userOrIpKey,
  message: { message: 'Too many actions in a short time, please wait a moment' },
});
