// @if auth
import { getEnvironmentData, setEnvironmentData } from 'node:worker_threads';
// @endif
import type { AxiosInstance } from 'axios';
import { createHttpClient } from '@clients/HttpClient';
// @if auth
import { env } from '@config/env';
import { fetchAuthToken } from '@services/AuthService';

const TOKEN_KEY = 'QA_API_TOKEN';

/**
 * Authenticated client. The token is fetched once per Jest worker process. Jest gives every test file
 * its own modules and its own process.env, so the token is kept in Node's environment data instead.
 */
export async function apiClient(): Promise<AxiosInstance> {
  const saved = getEnvironmentData(TOKEN_KEY);
  if (typeof saved === 'string') return createHttpClient({ token: saved });
  const token = await fetchAuthToken({ username: env.TEST_USERNAME, password: env.TEST_PASSWORD });
  setEnvironmentData(TOKEN_KEY, token);
  return createHttpClient({ token });
}

/** Client without credentials, for authorization tests. */
export function anonymousClient(): AxiosInstance {
  return createHttpClient();
}
// @else

/** Client for the API under test. */
export function apiClient(): Promise<AxiosInstance> {
  return Promise.resolve(createHttpClient());
}
// @endif
