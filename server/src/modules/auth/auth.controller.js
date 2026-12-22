import { asyncHandler } from '../../utils/asyncHandler.js';
import * as authService from './auth.service.js';

export const register = asyncHandler(async (req, res) => {
  res.status(201).json(await authService.register(req.body));
});

export const login = asyncHandler(async (req, res) => {
  res.json(await authService.login(req.body));
});

export const verifyOtp = asyncHandler(async (req, res) => {
  res.json(await authService.verifyOtp(req.body));
});

export const resendOtp = asyncHandler(async (req, res) => {
  res.json(await authService.resendOtp(req.body));
});

export const forgotPassword = asyncHandler(async (req, res) => {
  res.json(await authService.forgotPassword(req.body));
});

export const resetPassword = asyncHandler(async (req, res) => {
  res.json(await authService.resetPassword(req.body));
});

export const me = asyncHandler(async (req, res) => {
  res.json({ user: await authService.getProfile(req.user.id) });
});

export const updateMe = asyncHandler(async (req, res) => {
  res.json({ user: await authService.updateProfile(req.user.id, req.body) });
});

export const setPushToken = asyncHandler(async (req, res) => {
  await authService.updatePushToken(req.user.id, req.body.pushToken);
  res.json({ ok: true });
});
