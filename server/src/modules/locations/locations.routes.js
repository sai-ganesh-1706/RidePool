import { Router } from 'express';
import { prisma } from '../../config/prisma.js';
import { requireAuth } from '../../middleware/auth.js';
import { userApiLimiter } from '../../middleware/rateLimiter.js';
import { asyncHandler } from '../../utils/asyncHandler.js';

const router = Router();

const CACHE_TTL_MS = 5 * 60 * 1000;
let cachedLocations = null;
let cacheExpiresAt = 0;
let inflightQuery = null;

async function getLocations() {
  const now = Date.now();
  if (cachedLocations && now < cacheExpiresAt) return cachedLocations;
  if (!inflightQuery) {
    inflightQuery = prisma.location
      .findMany({ orderBy: [{ isCampus: 'desc' }, { name: 'asc' }] })
      .then((rows) => {
        cachedLocations = rows;
        cacheExpiresAt = Date.now() + CACHE_TTL_MS;
        return rows;
      })
      .finally(() => {
        inflightQuery = null;
      });
  }
  return inflightQuery;
}

router.get(
  '/',
  requireAuth,
  userApiLimiter,
  asyncHandler(async (_req, res) => {
    const locations = await getLocations();
    res.json({ locations });
  }),
);

export default router;
