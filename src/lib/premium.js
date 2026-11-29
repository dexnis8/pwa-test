/**
 * "This needs Premium" as an app-wide event.
 *
 * The API answers 403 with `code: "PREMIUM_REQUIRED"` (a Premium feature) or
 * `code: "TRIAL_EXHAUSTED"` (the free practices are used up). The axios layer
 * announces those here and marks the error as handled, so instead of a red
 * toast the learner gets the upgrade sheet (UpgradeProvider) — whichever of
 * the many ways into a practice, exam or duel they came through.
 */

export const PREMIUM_REQUIRED_EVENT = "pace:premium-required";

export const PREMIUM_CODES = new Set(["PREMIUM_REQUIRED", "TRIAL_EXHAUSTED"]);

/**
 * @param {{ code?: string, message?: string, feature?: string }} detail
 */
export const announcePremiumRequired = (detail = {}) => {
  try {
    window.dispatchEvent(new CustomEvent(PREMIUM_REQUIRED_EVENT, { detail }));
  } catch {
    // No window — nothing to show it in.
  }
};

export const isPremiumError = (error) =>
  error?.response?.status === 403 && PREMIUM_CODES.has(error?.response?.data?.code);
