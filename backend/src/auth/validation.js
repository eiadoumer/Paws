import { ApiError } from "../shared/errors.js";
import { REGIONS, ROLES } from "../shared/constants.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const normalizeEmail = (email) => String(email).trim().toLowerCase();

function requireObject(body) {
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new ApiError(400, "Send a JSON object.");
}

function rejectUnknown(body, allowed, errors) {
  for (const key of Object.keys(body))
    if (!allowed.includes(key)) errors[key] = "This field cannot be set here.";
}

function text(body, key, { min, max, required }, errors, values) {
  const value = body[key];
  if (value === undefined || value === null || value === "") {
    if (required) errors[key] = "This field is required.";
    else if (value === "") values[key] = "";
    return;
  }
  if (
    typeof value !== "string" ||
    value.trim().length < min ||
    value.trim().length > max
  ) {
    errors[key] =
      min > 0
        ? `Use ${min}–${max} characters.`
        : `Use up to ${max} characters.`;
  } else values[key] = value.trim();
}

// bcrypt only uses the first 72 bytes of a password, so longer ones are rejected rather than silently cut.
export function passwordProblem(password) {
  if (typeof password !== "string" || !password)
    return "This field is required.";
  if (password.length < 8) return "Use at least 8 characters.";
  if (Buffer.byteLength(password, "utf8") > 72)
    return "Use at most 72 characters.";
  if (!/[a-z]/i.test(password) || !/\d/.test(password))
    return "Use at least one letter and one number.";
  return null;
}

const fail = (errors) => {
  if (Object.keys(errors).length)
    throw new ApiError(400, "Check the highlighted fields.", errors);
};

// POST /api/auth/register
export function validateRegistration(body) {
  requireObject(body);
  const errors = {},
    values = {};
  rejectUnknown(
    body,
    ["name", "email", "password", "role", "region", "phone", "bio", "shelter"],
    errors,
  );

  text(body, "name", { min: 2, max: 80, required: true }, errors, values);
  text(body, "phone", { min: 0, max: 30 }, errors, values);
  text(body, "bio", { min: 0, max: 500 }, errors, values);

  if (typeof body.email !== "string" || !body.email.trim())
    errors.email = "This field is required.";
  else if (!EMAIL.test(body.email.trim()) || body.email.trim().length > 254)
    errors.email = "Enter a valid email, like name@example.com.";
  else values.email = normalizeEmail(body.email);

  const problem = passwordProblem(body.password);
  if (problem) errors.password = problem;
  else values.password = body.password;

  if (!ROLES.includes(body.role)) errors.role = "Choose adopter or shelter.";
  else values.role = body.role;

  if (!REGIONS.includes(body.region)) errors.region = "Choose a valid region.";
  else values.region = body.region;

  // A shelter account is created together with its shelter profile (see router.js).
  if (body.role === "shelter") {
    const shelter = body.shelter;
    if (!shelter || typeof shelter !== "object" || Array.isArray(shelter)) {
      errors.shelter = "Shelter accounts need shelter details.";
    } else {
      const shelterErrors = {},
        shelterValues = {};
      rejectUnknown(
        shelter,
        ["name", "address", "phone", "description"],
        shelterErrors,
      );
      text(
        shelter,
        "name",
        { min: 2, max: 100, required: true },
        shelterErrors,
        shelterValues,
      );
      text(
        shelter,
        "address",
        { min: 3, max: 200, required: true },
        shelterErrors,
        shelterValues,
      );
      text(
        shelter,
        "phone",
        { min: 3, max: 30, required: true },
        shelterErrors,
        shelterValues,
      );
      text(
        shelter,
        "description",
        { min: 0, max: 1200 },
        shelterErrors,
        shelterValues,
      );
      for (const [key, message] of Object.entries(shelterErrors))
        errors[`shelter.${key}`] = message;
      values.shelter = shelterValues;
    }
  } else if (body.shelter !== undefined) {
    errors.shelter = "Only shelter accounts have shelter details.";
  }

  fail(errors);
  return values;
}

// POST /api/auth/login: only checks that something was sent, so the response never
// reveals which rule a stored password follows.
export function validateLogin(body) {
  requireObject(body);
  const errors = {};
  rejectUnknown(body, ["email", "password"], errors);
  if (typeof body.email !== "string" || !body.email.trim())
    errors.email = "Enter your email.";
  if (typeof body.password !== "string" || !body.password)
    errors.password = "Enter your password.";
  fail(errors);
  return { email: normalizeEmail(body.email), password: body.password };
}

// PATCH /api/users/me: profile fields, plus an optional password change.
export function validateProfileUpdate(body, { role }) {
  requireObject(body);
  const errors = {},
    values = {};
  if (!Object.keys(body).length)
    errors.form = "Send at least one field to change.";
  for (const key of Object.keys(body)) {
    if (
      ![
        "name",
        "region",
        "phone",
        "bio",
        "currentPassword",
        "newPassword",
      ].includes(key)
    ) {
      errors[key] = "This field cannot be changed.";
    }
  }

  if (body.name !== undefined)
    text(body, "name", { min: 2, max: 80, required: true }, errors, values);
  text(body, "phone", { min: 0, max: 30 }, errors, values);
  text(body, "bio", { min: 0, max: 500 }, errors, values);

  if (body.region !== undefined) {
    // A shelter's listings take their region from the shelter profile, so it is changed there.
    if (role === "shelter")
      errors.region =
        "Shelter accounts change their region on the shelter profile.";
    else if (!REGIONS.includes(body.region))
      errors.region = "Choose a valid region.";
    else values.region = body.region;
  }

  if (body.newPassword !== undefined || body.currentPassword !== undefined) {
    if (typeof body.currentPassword !== "string" || !body.currentPassword)
      errors.currentPassword = "Enter your current password.";
    const problem = passwordProblem(body.newPassword);
    if (problem) errors.newPassword = problem;
    if (!errors.currentPassword && !errors.newPassword) {
      values.currentPassword = body.currentPassword;
      values.newPassword = body.newPassword;
    }
  }

  fail(errors);
  return values;
}

// DELETE /api/users/me requires the password again, so a stolen session alone can't delete the account.
export function validateAccountDeletion(body) {
  requireObject(body ?? {});
  if (typeof body?.password !== "string" || !body.password) {
    throw new ApiError(400, "Enter your password to delete your account.", {
      password: "Enter your password.",
    });
  }
  return { password: body.password };
}
