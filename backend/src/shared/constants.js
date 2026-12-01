// Allowed values shared with the frontend's src/data/constants.js. Keep them in sync.
export const REGIONS = [
  "beirut",
  "mount-lebanon",
  "north",
  "akkar",
  "beqaa",
  "baalbek-hermel",
  "south",
  "nabatieh",
];
export const ROLES = ["adopter", "shelter"];

export const isObjectIdString = (value) =>
  typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
