import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';
import { invalidateCachedUser } from '../../utils/authCache.js';
import { isEmailOtpEnabled, sendOtpEmail } from '../../utils/email.js';
import { signToken } from '../../utils/token.js';

const BCRYPT_ROUNDS = 10;
const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;

const hashOtp = (email, code) =>
  crypto.createHash('sha256').update(`${email}:${code}`).digest('hex');

async function issueEmailOtp(email, { enforceCooldown = false, purpose = 'verify' } = {}) {
  if (enforceCooldown) {
    const existing = await prisma.emailOtp.findUnique({ where: { email } });
    if (existing && Date.now() - existing.createdAt.getTime() < OTP_RESEND_COOLDOWN_MS) {
      const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - (Date.now() - existing.createdAt.getTime())) / 1000);
      throw ApiError.tooMany(`Please wait ${waitSec}s before requesting another code`);
    }
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const now = new Date();
  await prisma.emailOtp.upsert({
    where: { email },
    create: { email, codeHash: hashOtp(email, code), expiresAt: new Date(now.getTime() + OTP_TTL_MS), createdAt: now },
    update: { codeHash: hashOtp(email, code), expiresAt: new Date(now.getTime() + OTP_TTL_MS), attempts: 0, createdAt: now },
  });
  await sendOtpEmail(email, code, { purpose });
}

async function assertValidOtp(email, code) {
  const record = await prisma.emailOtp.findUnique({ where: { email } });
  if (!record || record.expiresAt.getTime() < Date.now()) {
    throw ApiError.badRequest('Verification code expired — please request a new one');
  }
  if (record.attempts >= OTP_MAX_ATTEMPTS) {
    throw ApiError.tooMany('Too many incorrect attempts — please request a new code');
  }

  const expected = Buffer.from(record.codeHash, 'hex');
  const actual = Buffer.from(hashOtp(email, code), 'hex');
  const matches = expected.length === actual.length && crypto.timingSafeEqual(expected, actual);

  if (!matches) {
    await prisma.emailOtp.update({ where: { email }, data: { attempts: { increment: 1 } } });
    throw ApiError.badRequest('Incorrect verification code');
  }
}

export const toPublicUser = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  hostelBlock: user.hostelBlock,
  roomNumber: user.roomNumber,
  upiId: user.upiId ?? null,
  role: user.role,
});

function assertAllowedEmailDomain(email) {
  if (!env.ALLOWED_EMAIL_DOMAIN) return;
  if (!email.endsWith(`@${env.ALLOWED_EMAIL_DOMAIN}`)) {
    throw ApiError.badRequest(`Please sign up with your @${env.ALLOWED_EMAIL_DOMAIN} college email`);
  }
}

export async function register({ password, ...profile }) {
  assertAllowedEmailDomain(profile.email);
  const otpEnabled = isEmailOtpEnabled();
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  const existing = await prisma.user.findUnique({ where: { email: profile.email } });
  let user;
  if (existing) {
    if (existing.emailVerified || !otpEnabled) {
      throw ApiError.conflict('An account with this email already exists');
    }
    user = await prisma.user.update({
      where: { id: existing.id },
      data: { ...profile, passwordHash, role: roleFor(profile.email) },
    });
  } else {
    user = await prisma.user.create({
      data: {
        ...profile,
        passwordHash,
        emailVerified: !otpEnabled,
        role: roleFor(profile.email),
      },
    });
  }

  if (otpEnabled) {
    await issueEmailOtp(user.email);
    return { requiresVerification: true, email: user.email };
  }

  return { user: toPublicUser(user), token: signToken(user.id) };
}

const roleFor = (email) => (env.ADMIN_EMAILS.includes(email) ? 'ADMIN' : 'STUDENT');

export async function login({ email, password }) {
  let user = await prisma.user.findUnique({ where: { email } });
  const valid = user && (await bcrypt.compare(password, user.passwordHash));
  if (!valid || !user.isActive) throw ApiError.unauthorized('Incorrect email or password');

  // ADMIN_EMAILS is the source of truth for admin access, so changing it takes effect on next login.
  if (user.role !== roleFor(email)) {
    user = await prisma.user.update({ where: { id: user.id }, data: { role: roleFor(email) } });
    invalidateCachedUser(user.id);
  }

  if (isEmailOtpEnabled() && !user.emailVerified) {
    await issueEmailOtp(user.email, { enforceCooldown: false }).catch(() => {});
    return { requiresVerification: true, email: user.email };
  }

  return { user: toPublicUser(user), token: signToken(user.id) };
}

export async function verifyOtp({ email, code }) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.isActive) throw ApiError.badRequest('Account not found');
  if (user.emailVerified) return { user: toPublicUser(user), token: signToken(user.id) };

  await assertValidOtp(email, code);

  const [verifiedUser] = await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { emailVerified: true } }),
    prisma.emailOtp.delete({ where: { email } }),
  ]);

  return { user: toPublicUser(verifiedUser), token: signToken(verifiedUser.id) };
}

export async function resendOtp({ email }) {
  if (!isEmailOtpEnabled()) throw ApiError.badRequest('Email verification is not enabled');
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.isActive) throw ApiError.badRequest('Account not found');
  if (user.emailVerified) throw ApiError.badRequest('Email is already verified');

  await issueEmailOtp(email, { enforceCooldown: true });
  return { ok: true };
}

export async function forgotPassword({ email }) {
  if (!isEmailOtpEnabled()) throw ApiError.badRequest('Password reset via email is not enabled');
  const user = await prisma.user.findUnique({ where: { email } });
  // Always return ok so account existence isn't leaked; still enforce cooldown if user exists.
  if (user?.isActive) {
    await issueEmailOtp(email, { enforceCooldown: true, purpose: 'reset' });
  }
  return { ok: true };
}

export async function resetPassword({ email, code, newPassword }) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.isActive) throw ApiError.badRequest('Account not found');

  await assertValidOtp(email, code);

  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  const [updatedUser] = await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash, emailVerified: true } }),
    prisma.emailOtp.delete({ where: { email } }),
  ]);

  return { user: toPublicUser(updatedUser), token: signToken(updatedUser.id) };
}

export async function getProfile(userId) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw ApiError.notFound('User not found');
  return toPublicUser(user);
}

export async function updateProfile(userId, data) {
  const user = await prisma.user.update({ where: { id: userId }, data });
  return toPublicUser(user);
}

export async function updatePushToken(userId, pushToken) {
  await prisma.user.update({ where: { id: userId }, data: { pushToken } });
}
