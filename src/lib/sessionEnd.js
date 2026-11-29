import tokenManager from "./tokenManager";
import { resetAnalytics } from "./analytics";

/**
 * The session is over and cannot be renewed: forget it and go to sign-in.
 *
 * This is a sign-out too, just not one anybody pressed, so analytics is reset
 * before the redirect — the redirect reloads the page and would cut it off.
 * Already on an auth screen there is nowhere better to go, and reloading it
 * would only loop.
 *
 * `reason` is shown on the sign-in screen. "other_device" means the account
 * was signed in somewhere else (the API allows one device at a time), which a
 * learner should be told rather than left wondering why they were logged out.
 */

const SIGNOUT_REASON_KEY = "pace:signout-reason";

export const endSession = (reason = null) => {
  if (reason) {
    try {
      sessionStorage.setItem(SIGNOUT_REASON_KEY, reason);
    } catch {
      // storage blocked — the redirect still happens
    }
  }
  tokenManager.clearTokens();
  resetAnalytics();
  if (!window.location.pathname.startsWith("/auth")) {
    window.location.href = "/auth/signin";
  }
};

/** Reads and forgets the reason the last session ended, if one was recorded. */
export const consumeSignoutReason = () => {
  try {
    const reason = sessionStorage.getItem(SIGNOUT_REASON_KEY);
    if (reason) sessionStorage.removeItem(SIGNOUT_REASON_KEY);
    return reason;
  } catch {
    return null;
  }
};

export default endSession;
