/**
 * A stable id for this browser install, sent when signing in.
 *
 * The API allows one signed-in device per account. This id is how it tells
 * "the same phone signing in again" (its tokens were cleared, say) from "a
 * different device", so a learner is never locked out by their own phone.
 *
 * It is deliberately NOT cleared on sign-out or when the session ends —
 * surviving those is the whole point. It identifies an install, not a person,
 * and carries nothing else.
 */

const DEVICE_ID_KEY = "paceDeviceId";

const makeId = () => {
  try {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  } catch {
    // fall through
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
};

export const getDeviceId = () => {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id = makeId();
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    // Storage blocked (private mode on some browsers): a per-load id still
    // works, it just won't be recognised next time.
    return makeId();
  }
};

export default getDeviceId;
