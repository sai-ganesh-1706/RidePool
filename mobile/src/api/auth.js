import client from './client';

export const authApi = {
  register: (body) => client.post('/auth/register', body).then((r) => r.data),
  login: (body) => client.post('/auth/login', body).then((r) => r.data),
  verifyOtp: (body) => client.post('/auth/verify-otp', body).then((r) => r.data),
  resendOtp: (body) => client.post('/auth/resend-otp', body).then((r) => r.data),
  forgotPassword: (body) => client.post('/auth/forgot-password', body).then((r) => r.data),
  resetPassword: (body) => client.post('/auth/reset-password', body).then((r) => r.data),
  me: () => client.get('/auth/me').then((r) => r.data.user),
  updateMe: (body) => client.patch('/auth/me', body).then((r) => r.data.user),
  setPushToken: (pushToken) => client.patch('/auth/push-token', { pushToken }).then((r) => r.data),
};
