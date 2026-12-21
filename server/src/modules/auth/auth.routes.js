import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { credentialsLimiter, userApiLimiter, writeLimiter } from '../../middleware/rateLimiter.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './auth.controller.js';
import { loginSchema, pushTokenSchema, registerSchema, updateProfileSchema } from './auth.schema.js';

const router = Router();

router.post('/register', credentialsLimiter, validate(registerSchema), controller.register);
router.post('/login', credentialsLimiter, validate(loginSchema), controller.login);
router.get('/me', requireAuth, userApiLimiter, controller.me);
router.patch('/me', requireAuth, userApiLimiter, writeLimiter, validate(updateProfileSchema), controller.updateMe);
router.patch('/push-token', requireAuth, userApiLimiter, writeLimiter, validate(pushTokenSchema), controller.setPushToken);

export default router;
