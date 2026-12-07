/**
 * The server's clock, as best this device can tell.
 *
 * Duel deadlines are times on the server's clock. Comparing them with the
 * phone's own clock is fine until the phone's clock is wrong, and many are: one
 * running 30 seconds fast saw every question's time as already up.
 *
 * Every API response says what time the server thinks it is (X-Server-Time).
 * The difference from this device's clock, allowing for the time the response
 * spent travelling, is the correction. The quicker the round trip, the less
 * there is to allow for, so the quickest one seen lately is the one believed.
 */

const TRUST_MS = 10 * 60 * 1000; // after this, take a fresh reading
const MAX_ROUND_TRIP_MS = 8000; // too slow to tell the time by

let offset = 0;
let bestRoundTrip = Infinity;
let measuredAt = -Infinity;

/** Now, on the server's clock. */
export const serverNow = () => Date.now() + offset;

/**
 * @param {number} serverTime   What the response said, in ms.
 * @param {number} roundTripMs  From request out to response in.
 */
export const noteServerTime = (serverTime, roundTripMs) => {
  if (!Number.isFinite(serverTime) || !(roundTripMs >= 0)) return;
  if (roundTripMs > MAX_ROUND_TRIP_MS) return;

  const reading = serverTime + roundTripMs / 2 - Date.now();

  // performance.now() keeps counting whatever happens to the wall clock.
  const stale = performance.now() - measuredAt > TRUST_MS;
  // Further out than both readings' error can explain: the phone's clock was
  // changed under us.
  const clockMoved =
    Math.abs(reading - offset) > (roundTripMs + bestRoundTrip) / 2 + 1000;

  if (roundTripMs <= bestRoundTrip || stale || clockMoved) {
    offset = reading;
    bestRoundTrip = roundTripMs;
    measuredAt = performance.now();
  }
};
