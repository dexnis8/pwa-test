import axios from "axios";
import { normalizeError } from "./apiError";
import tokenManager, { isRefreshRejected } from "./tokenManager";
import { endSession } from "./sessionEnd";
import { announcePremiumRequired, PREMIUM_CODES } from "./premium";
import { noteServerTime } from "./serverClock";

// Vite sets PROD for `vite build` and DEV for `vite dev`, so the API target
// follows the build mode automatically: running locally talks to the local
// backend, a production build talks to the deployed one. There is deliberately
// no env flag to override this - a stale flag is what previously shipped a
// localhost URL to production.
const baseURL = import.meta.env.PROD
  ? import.meta.env.VITE_API_URL
  : import.meta.env.VITE_API_DEV_URL;

if (!baseURL) {
  throw new Error(
    import.meta.env.PROD
      ? "VITE_API_URL must be set for a production build."
      : "VITE_API_DEV_URL must be set for local development.",
  );
}

// Last line of defence: a deployed bundle can never reach a local API.
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];
if (
  import.meta.env.PROD &&
  LOCAL_HOSTS.some((host) => baseURL.includes("//" + host))
) {
  console.error(
    `[api] Production build is pointing at a local API (${baseURL}). ` +
      "Check VITE_API_URL in the deploy environment.",
  );
}

let refreshPromise = null;

// endSession (lib/sessionEnd.js): the session is over and cannot be renewed —
// forget it and go to sign-in, optionally saying why.

/**
 * Attaches the normalized form to the error and hands it back.
 *
 * The interceptor deliberately does **not** toast. It used to, and that single
 * line was the reason one failed action could paint three or four red popups:
 * the interceptor fired once per attempt (React Query retries), then the
 * mutation's own `onError` fired again with its own wording. Presentation now
 * happens in exactly one place — the React Query cache handlers in
 * `lib/react-query.js` — and every layer below this one just reports facts.
 */
const decorate = (error) => {
  if (error && typeof error === "object") {
    error.normalized = normalizeError(error);
  }
  return error;
};

const axiosInstance = axios.create({
  baseURL,
  headers: {
    "Content-Type": "application/json",
  },
});

// Request interceptor
axiosInstance.interceptors.request.use(
  (config) => {
    config.sentAt = performance.now();

    // Skip token check if explicitly marked to skip auth refresh
    if (config.skipAuthRefresh) {
      return config;
    }

    const token = tokenManager.getAccessToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(decorate(error)),
);

// Keeps the app's idea of the server's clock right, for the duel timers.
const readClock = (response) => {
  const serverTime = Number(response?.headers?.["x-server-time"]);
  if (serverTime > 0) {
    noteServerTime(serverTime, performance.now() - response.config?.sentAt);
  }
};

// Response interceptor
axiosInstance.interceptors.response.use(
  (response) => {
    readClock(response);
    return response;
  },
  async (error) => {
    readClock(error.response);

    // Get the original request config
    const originalRequest = error.config;
    const status = error.response?.status;
    const code = error.response?.data?.code;

    // This device's session was ended because the account signed in on
    // another device (the API allows one at a time), or an admin ended it.
    // A refresh cannot bring it back, so skip it and say why on sign-in.
    if (status === 401 && code === "SESSION_REVOKED" && !originalRequest?.skipAuthRefresh) {
      error.handledByAuthFlow = true;
      endSession(
        error.response?.data?.reason === "signed_out" ? "signed_out" : "other_device",
      );
      return Promise.reject(decorate(error));
    }

    // A Premium feature, or the free practices are used up. The upgrade
    // sheet is the answer, not a red toast — every launch path (practice,
    // play again, exam, duel invite, rematch...) ends up here.
    if (status === 403 && PREMIUM_CODES.has(code)) {
      error.handledByUpgradeFlow = true;
      announcePremiumRequired({ code, message: error.response?.data?.message });
      return Promise.reject(decorate(error));
    }

    // Check if error is due to token expiration (401 Unauthorized). The API
    // answers a missing, invalid or expired access token with 401; a 403
    // means "known, and still not allowed" and is never worth a refresh.
    //
    // `skipAuthRefresh` has to be honoured here and not only on the way out.
    // The refresh call itself carries the flag, and when a refresh token has
    // genuinely expired that call comes back 401 — without this check it fell
    // into the branch below, found `refreshPromise` already set, and awaited
    // the very promise it was itself blocking. The result was not an error
    // message: it was a request that never settled, so the learner sat on a
    // spinner instead of being sent to sign in.
    const isAuthFailure =
      error.response?.status === 401 && !originalRequest?.skipAuthRefresh;

    // Nothing to refresh with — the session already ended (a rejected refresh
    // elsewhere cleared it, or storage was wiped). Retrying cannot help, and
    // leaving the learner on a screen whose every request fails is worse than
    // sending them to sign in.
    if (isAuthFailure && !tokenManager.getRefreshToken()) {
      error.handledByAuthFlow = true;
      endSession();
      return Promise.reject(decorate(error));
    }

    if (isAuthFailure && !originalRequest?._retry) {
      originalRequest._retry = true;

      try {
        // Share a single refresh request across concurrent 401 responses.
        if (!refreshPromise) {
          refreshPromise = tokenManager
            .refreshAccessToken()
            .finally(() => {
              refreshPromise = null;
            });
        }

        const access = await refreshPromise;
        if (access) {
          originalRequest.headers.Authorization = `Bearer ${access}`;
        }

        return axiosInstance(originalRequest);
      } catch (refreshError) {
        // The refresh never got an answer (offline, or the API is down). The
        // session itself may be fine, so keep it and report the failure that
        // actually happened — "you appear to be offline" — rather than
        // signing the learner out over a dropped connection.
        if (!isRefreshRejected(refreshError)) {
          return Promise.reject(decorate(refreshError));
        }

        // The server refused the refresh token: the session is over. The
        // redirect is the message — a toast that unmounts a frame later would
        // only flash, so mark both this error and the original as handled.
        endSession();
        if (refreshError && typeof refreshError === "object") {
          refreshError.handledByAuthFlow = true;
        }
        error.handledByAuthFlow = true;
        return Promise.reject(decorate(refreshError));
      }
    }

    return Promise.reject(decorate(error));
  },
);

export default axiosInstance;
