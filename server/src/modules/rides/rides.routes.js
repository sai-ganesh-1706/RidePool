import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { userApiLimiter, writeLimiter } from '../../middleware/rateLimiter.js';
import { validate } from '../../middleware/validate.js';
import { idParams } from '../../utils/schemas.js';
import * as controller from './rides.controller.js';
import {
  claimPaymentSchema,
  completeRideSchema,
  createRideSchema,
  listRidesQuery,
  paymentParams,
  paymentSchema,
  setDriverSchema,
  suggestionsQuery,
} from './rides.schema.js';

const router = Router();
router.use(requireAuth, userApiLimiter);

const withId = validate(idParams, 'params');

// Static paths must be registered before "/:id"
router.get('/', validate(listRidesQuery, 'query'), controller.list);
router.get('/my', controller.listMine);
router.get('/suggestions', validate(suggestionsQuery, 'query'), controller.suggestions);
router.post('/', writeLimiter, validate(createRideSchema), controller.create);

router.get('/:id', withId, controller.get);
router.post('/:id/join', writeLimiter, withId, controller.join);
router.post('/:id/leave', writeLimiter, withId, controller.leave);
router.post('/:id/cancel', writeLimiter, withId, controller.cancel);
router.patch('/:id/driver', writeLimiter, withId, validate(setDriverSchema), controller.setDriver);
router.post('/:id/complete', writeLimiter, withId, validate(completeRideSchema), controller.complete);
router.patch('/:id/fare', writeLimiter, withId, validate(completeRideSchema), controller.updateFare);
router.post('/:id/pay-claim', writeLimiter, withId, validate(claimPaymentSchema), controller.claimPayment);
router.patch(
  '/:id/members/:userId/payment',
  writeLimiter,
  validate(paymentParams, 'params'),
  validate(paymentSchema),
  controller.setPayment,
);
router.get('/:id/messages', withId, controller.messages);

export default router;
