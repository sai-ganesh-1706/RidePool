import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { credentialsLimiter, userApiLimiter, writeLimiter } from '../../middleware/rateLimiter.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './auth.controller.js';
import {
  forgotPasswordSchema,
  loginSchema,
  pushTokenSchema,
  registerSchema,
  resendOtpSchema,
  resetPasswordSchema,
  updateProfileSchema,
  verifyOtpSchema,
} from './auth.schema.js';

const router = Router();

router.post('/register', credentialsLimiter, validate(registerSchema), controller.register);
router.post('/login', credentialsLimiter, validate(loginSchema), controller.login);
router.post('/verify-otp', credentialsLimiter, validate(verifyOtpSchema), controller.verifyOtp);
router.post('/resend-otp', credentialsLimiter, validate(resendOtpSchema), controller.resendOtp);
router.post('/forgot-password', credentialsLimiter, validate(forgotPasswordSchema), controller.forgotPassword);
router.post('/reset-password', credentialsLimiter, validate(resetPasswordSchema), controller.resetPassword);
router.get('/me', requireAuth, userApiLimiter, controller.me);
router.patch('/me', requireAuth, userApiLimiter, writeLimiter, validate(updateProfileSchema), controller.updateMe);
router.patch('/push-token', requireAuth, userApiLimiter, writeLimiter, validate(pushTokenSchema), controller.setPushToken);

export default router;
