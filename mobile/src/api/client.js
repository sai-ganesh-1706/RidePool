import axios from 'axios';
import { API_URL } from '../config';

const client = axios.create({
  baseURL: `${API_URL}/api`,
  timeout: 45000, // free hosting can take a while to wake up
});

/**
 * Free hosting puts the API to sleep when idle, and the first request then waits for it to boot.
 * Pinging /health the moment the app opens starts that wake-up while the user is still on the login
 * screen, so the first real tap is fast. `db=1` also wakes the database.
 */
export const warmUpServer = () => {
  axios.get(`${API_URL}/health`, { params: { db: 1 }, timeout: 60000 }).catch(() => {});
};

let onUnauthorized = null;

export const setAuthToken = (token) => {
  if (token) client.defaults.headers.common.Authorization = `Bearer ${token}`;
  else delete client.defaults.headers.common.Authorization;
};

export const setUnauthorizedHandler = (handler) => {
  onUnauthorized = handler;
};

client.interceptors.response.use(
  (response) => response,
  (error) => {
    const isAuthRoute = error.config?.url?.startsWith('/auth/login') || error.config?.url?.startsWith('/auth/register');
    if (error.response?.status === 401 && !isAuthRoute) onUnauthorized?.();
    return Promise.reject(error);
  },
);

export function getErrorMessage(error) {
  if (!error) return 'Something went wrong. Please try again.';
  const status = error.response?.status;
  const serverMessage = error.response?.data?.message;

  if (status === 429) {
    return serverMessage || 'Too many requests — please wait a moment and try again.';
  }
  if (serverMessage) return serverMessage;
  if (status >= 500) {
    return 'Server is temporarily busy or waking up. Please try again in a few seconds.';
  }
  if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
    return 'The server took too long to respond. Please try again.';
  }
  if (error.message === 'Network Error' || error.code === 'ERR_NETWORK') {
    return 'Cannot reach the server. Check your internet connection.';
  }
  return 'Something went wrong. Please try again.';
}

export default client;
