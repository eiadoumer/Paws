import { ApiError } from "../shared/errors.js";
import { REGIONS } from "../shared/constants.js";

// Fields a shelter account may set. ownerId, id and timestamps are always set by the server.
export const SHELTER_FIELDS = [
  "name",
  "region",
  "address",
  "phone",
  "email",
  "description",
  "openingHours",
  "adoptionPolicy",
  "imageUrl",
  "imageAlt",
  "establishedYear",
];

const TEXT_LIMITS = {
  name: [2, 100],
  address: [3, 200],
  phone: [3, 30],
  email: [3, 254],
  description: [0, 2000],
  adoptionPolicy: [0, 1500],
  imageAlt: [0, 150],
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Checks a create (partial = false) or update (partial = true) body and returns only the
// cleaned, allowed values. Throws a 400 ApiError with per-field messages otherwise.
export function validateShelter(body, { partial = false } = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new ApiError(400, "Send a JSON object.");

  const errors = {};
  const values = {};

  for (const key of Object.keys(body))
    if (!SHELTER_FIELDS.includes(key))
      errors[key] = "This field cannot be changed.";
  if (partial && !Object.keys(body).length)
    errors.form = "Send at least one shelter field.";

  if (!partial)
    for (const key of ["name", "region", "address", "phone"])
      if (body[key] === undefined) errors[key] = "This field is required.";

  for (const [key, [min, max]] of Object.entries(TEXT_LIMITS)) {
    if (body[key] === undefined) continue;
    const text = typeof body[key] === "string" ? body[key].trim() : null;
    if (text === null || text.length < min || text.length > max)
      errors[key] =
        min === 0
          ? `Use up to ${max} characters.`
          : `Use ${min}–${max} characters.`;
    else values[key] = text;
  }

  if (values.email !== undefined) {
    if (!EMAIL.test(values.email))
      errors.email = "Enter a valid email address.";
    else values.email = values.email.toLowerCase();
  }

  if (body.region !== undefined) {
    if (!REGIONS.includes(body.region))
      errors.region = "Choose a valid region.";
    else values.region = body.region;
  }

  if (body.openingHours !== undefined) {
    const lines = body.openingHours;
    if (
      !Array.isArray(lines) ||
      lines.length > 10 ||
      lines.some(
        (line) =>
          typeof line !== "string" || !line.trim() || line.trim().length > 80,
      )
    )
      errors.openingHours = "Use up to 10 lines of up to 80 characters.";
    else values.openingHours = lines.map((line) => line.trim());
  }

  if (body.establishedYear !== undefined) {
    const year = body.establishedYear;
    const thisYear = new Date().getFullYear();
    if (year === null) values.establishedYear = null;
    else if (!Number.isInteger(year) || year < 1900 || year > thisYear)
      errors.establishedYear = `Enter a year from 1900 to ${thisYear}.`;
    else values.establishedYear = year;
  }

  if (body.imageUrl !== undefined) {
    if (typeof body.imageUrl !== "string")
      errors.imageUrl = "Choose a valid photo.";
    else values.imageUrl = body.imageUrl.trim();
  }

  if (Object.keys(errors).length)
    throw new ApiError(400, "Check the highlighted fields.", errors);
  return values;
}
