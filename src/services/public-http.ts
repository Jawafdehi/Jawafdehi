import axios, { type AxiosInstance } from "axios";

import { API_BASE_URL } from "./http";

/**
 * An axios instance WITHOUT the staff interceptor in ./http.
 *
 * For calls made as a member of the public with the public sign-in's own token
 * (services/public-oidc). The staff session and the public session are stored
 * separately and can belong to different Google accounts; through `http`, the
 * staff interceptor would replace the public bearer with the staff one, so a
 * comment shown as written by one account would be posted as another. Here the
 * only Authorization is the one the caller passes.
 */
export const publicHttp: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30_000,
});
