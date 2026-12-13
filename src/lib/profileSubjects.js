// Profile subjects arrive in two spellings: ids ("mathematics") from the
// interests screens, and display names ("Mathematics") from the sign-in
// response. The exam works in ids, so everything goes through here first.

// Names whose id is not just the lowercased, space-free name.
const ALIASES = {
  civiceducation: "civileducation",
  literatureinenglish: "literature",
  christianreligiousknowledge: "crk",
  christianreligiousstudies: "crk",
  islamicreligiousknowledge: "irk",
  islamicstudies: "irk",
};

export const toSubjectId = (value) => {
  const id = String(value ?? "")
    .toLowerCase()
    .replace(/\s+/g, "");
  return ALIASES[id] || id;
};

/** The learner's profile subjects as unique exam ids, in profile order. */
export const profileSubjectIds = (interests) => [
  ...new Set((interests || []).map(toSubjectId).filter(Boolean)),
];
