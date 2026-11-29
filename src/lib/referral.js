/**
 * Referral links and the code a visitor arrived with.
 *
 * A learner shares https://app.paceapp.ng/auth/signup?ref=CODE. A friend may
 * land on any page with that link, look around, and only sign up later — so
 * the code is captured on load (main.jsx) and kept until sign-up uses it.
 *
 * Codes are 6–10 letters/digits — a learner's is six letters, a partner's up
 * to ten — matched case-insensitively by the API. Old tutorial links
 * (?ref=pa-...) are not codes and are ignored.
 */

const STORAGE_KEY = "paceReferralCode";
const SIGNUP_URL = "https://app.paceapp.ng/auth/signup";

export const normalizeReferralCode = (code) => {
  const value = String(code ?? "").trim().toUpperCase();
  return /^[A-Z0-9]{6,10}$/.test(value) ? value : null;
};

export const referralLink = (code) =>
  `${SIGNUP_URL}?ref=${encodeURIComponent(code)}`;

/** Call once on load: remembers a valid ?ref= from the current URL. */
export const captureReferralFromUrl = () => {
  try {
    const code = normalizeReferralCode(
      new URLSearchParams(window.location.search).get("ref"),
    );
    if (code) localStorage.setItem(STORAGE_KEY, code);
  } catch {
    // storage blocked — sign-up still reads ?ref= from its own URL
  }
};

export const getStoredReferralCode = () => {
  try {
    return normalizeReferralCode(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
};

export const clearStoredReferralCode = () => {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // nothing to clear
  }
};
