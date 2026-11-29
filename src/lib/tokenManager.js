import axiosInstance from "./axios";
import { getDeviceId } from "./device";

// Token key names in localStorage
const ACCESS_TOKEN_KEY = "token";
const REFRESH_TOKEN_KEY = "refreshToken";
const TOKEN_EXPIRY_KEY = "tokenExpiry";

/**
 * Fired on `window` whenever the session is created, refreshed or cleared in
 * this tab. Other tabs see the same change as a `storage` event. The socket
 * layer listens so it can connect after sign-in and pick up refreshed tokens
 * without a page load.
 */
export const AUTH_CHANGED_EVENT = "pace:auth-changed";

const announce = () => {
  try {
    window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
  } catch {
    // No window (tests, SSR) — nothing is listening anyway.
  }
};

/**
 * localStorage stringifies whatever it is given, so a token written as
 * `undefined` reads back as the string "undefined" — truthy, and sent as
 * "Bearer undefined". A broken refresh used to write exactly that, so treat
 * those leftovers as no token at all.
 */
const readToken = (key) => {
  const value = localStorage.getItem(key);
  return value && value !== "undefined" && value !== "null" ? value : null;
};

/**
 * True when the server looked at the refresh token and refused it (expired,
 * revoked, or missing), meaning the session is over. A network failure or a
 * 5xx is not that: the session may be fine, and signing the learner out over
 * a dropped connection would be worse than letting the request fail.
 */
export const isRefreshRejected = (error) => {
  if (error?.refreshRejected) return true;
  const status = error?.response?.status;
  return Boolean(status && status >= 400 && status < 500);
};

// Utility functions for token management
export const tokenManager = {
  // Store tokens and expiry
  setTokens: (accessToken, refreshToken, expiresIn = 3600) => {
    if (!accessToken || !refreshToken) {
      // Storing these would write the literal string "undefined" and leave
      // the app holding a session that every request then fails with.
      console.error("[auth] Refused to store an incomplete session.");
      return false;
    }

    localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
    localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);

    // Calculate expiry time (current time + expiry seconds)
    const expiryTime = new Date().getTime() + expiresIn * 1000;
    localStorage.setItem(TOKEN_EXPIRY_KEY, expiryTime.toString());

    announce();
    return true;
  },

  // Get access token
  getAccessToken: () => readToken(ACCESS_TOKEN_KEY),

  // Get refresh token
  getRefreshToken: () => readToken(REFRESH_TOKEN_KEY),

  // Check if token is expired
  isTokenExpired: () => {
    const expiry = localStorage.getItem(TOKEN_EXPIRY_KEY);
    if (!expiry) return true;

    return new Date().getTime() > parseInt(expiry);
  },

  // Clear all tokens (logout)
  clearTokens: () => {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem(TOKEN_EXPIRY_KEY);
    announce();
  },

  /**
   * Exchanges the refresh token for a new pair and stores it.
   *
   * Clears the session only when the server rejects the refresh token. Any
   * other failure is rethrown with the tokens left in place, so the next
   * attempt can succeed once the connection is back.
   */
  refreshAccessToken: async () => {
    const refreshToken = tokenManager.getRefreshToken();

    if (!refreshToken) {
      tokenManager.clearTokens();
      const error = new Error("No refresh token available");
      error.refreshRejected = true;
      throw error;
    }

    try {
      const response = await axiosInstance.post(
        "auth/refresh-token",
        // deviceId lets a session from before single-device sign-in claim
        // this device as its own on its first refresh.
        { refreshToken, deviceId: getDeviceId() },
        // Skip the interceptor to avoid infinite loop
        { skipAuthRefresh: true },
      );

      // Every API payload sits under the envelope's `data` key, as it does
      // for sign-in. Reading the tokens off the envelope itself got undefined
      // for both, and the session broke on its first refresh.
      const {
        token,
        refreshToken: newRefreshToken,
        expiresIn,
      } = response.data?.data ?? {};

      if (!token || !newRefreshToken) {
        // The API revokes the old refresh token as it issues a new one, so a
        // reply without the new pair leaves nothing usable to fall back on.
        const error = new Error("The refresh response carried no tokens.");
        error.refreshRejected = true;
        throw error;
      }

      tokenManager.setTokens(token, newRefreshToken, expiresIn);
      return token;
    } catch (error) {
      // Two tabs can refresh at the same moment. The API rotates the refresh
      // token on every use, so the slower tab's request is turned down — but
      // the faster tab has already stored a working pair for both of them.
      const current = tokenManager.getRefreshToken();
      if (current && current !== refreshToken) {
        return tokenManager.getAccessToken();
      }

      console.error("Failed to refresh token:", error);
      if (isRefreshRejected(error)) {
        tokenManager.clearTokens();
      }
      throw error;
    }
  },
};

export default tokenManager;
