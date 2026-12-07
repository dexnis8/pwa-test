/** In a match or looking at its result; the search screen is neither. */
export const isDuelPath = (path) => /^\/duel\/(?!queue$)/.test(path);

/** Screens where a pop-up would cost the learner something. */
export const isBusyPath = (path) =>
  /^\/duel\/(?!queue$)[^/]+$/.test(path) ||
  path === "/practice/session" ||
  path === "/jamb/exam/simulation";
