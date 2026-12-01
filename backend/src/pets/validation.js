import sharp from "sharp";

export const SPECIES = ["dog", "cat", "rabbit", "bird", "other"];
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
export const SIZES = ["small", "medium", "large"];
export const FIELDS = [
  "name",
  "species",
  "breed",
  "ageMonths",
  "sex",
  "size",
  "region",
  "description",
  "imageUrl",
  "vaccinated",
  "neutered",
  "traits",
];
export class ApiError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

// Whitelist fields before passing anything to Mongoose; ownership/status are server-controlled.
export function validatePet(body, { partial = false } = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new ApiError(400, "Send a JSON object.");
  const errors = Object.create(null),
    values = {};
  for (const key of Object.keys(body))
    if (!FIELDS.includes(key)) errors[key] = "This field cannot be changed.";
  if (!Object.keys(body).length) errors.form = "Send at least one pet field.";
  const required = [
    "name",
    "species",
    "ageMonths",
    "sex",
    "size",
    "region",
    "description",
  ];
  for (const key of required)
    if (!partial && body[key] === undefined)
      errors[key] = "This field is required.";
  for (const [key, min, max] of [
    ["name", 2, 60],
    ["breed", 0, 80],
    ["description", 30, 1200],
  ]) {
    if (body[key] === undefined) continue;
    if (
      typeof body[key] !== "string" ||
      body[key].trim().length < min ||
      body[key].trim().length > max
    )
      errors[key] = `Use ${min}–${max} characters.`;
    else values[key] = body[key].trim();
  }
  for (const [key, allowed] of Object.entries({
    species: SPECIES,
    size: SIZES,
    region: REGIONS,
    sex: ["female", "male", "unknown"],
  })) {
    if (body[key] !== undefined) {
      if (!allowed.includes(body[key])) errors[key] = `Choose a valid ${key}.`;
      else values[key] = body[key];
    }
  }
  if (body.ageMonths !== undefined) {
    const age = body.ageMonths;
    if (
      !["number", "string"].includes(typeof age) ||
      !/^\d+$/.test(String(age)) ||
      Number(age) > 600
    )
      errors.ageMonths = "Enter a whole number from 0 to 600.";
    else values.ageMonths = Number(age);
  }
  for (const key of ["vaccinated", "neutered"]) {
    if (body[key] === undefined) continue;
    if (typeof body[key] !== "boolean") errors[key] = "Use true or false.";
    else values[key] = body[key];
  }
  if (body.traits !== undefined) {
    if (
      !Array.isArray(body.traits) ||
      body.traits.length > 6 ||
      body.traits.some(
        (x) => typeof x !== "string" || !x.trim() || x.trim().length > 40,
      )
    )
      errors.traits = "Choose up to six short traits.";
    else values.traits = [...new Set(body.traits.map((x) => x.trim()))];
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

// Photos remain inside the MongoDB pet document, so a server restart does not lose them.
// Re-encoding verifies the actual image and strips metadata rather than trusting its MIME label.
export async function normalizePhoto(value) {
  if (!value) return "";
  if (/^\/images\/[A-Za-z0-9/_-]+\.(jpg|jpeg|png|webp)$/i.test(value))
    return value;
  if (value.length <= 2048 && /^https?:\/\//.test(value)) {
    try {
      const url = new URL(value);
      if (!url.username && !url.password) return url.href;
    } catch {
      /* invalid URL */
    }
  }
  const match =
    /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  const invalid = () =>
    new ApiError(400, "Choose a valid photo.", {
      imageUrl: "Use a JPEG, PNG or WebP image up to 5 MB.",
    });
  if (
    !match ||
    match[2].length % 4 ||
    match[2].length > Math.ceil((5 * 1024 * 1024) / 3) * 4
  )
    throw invalid();
  const bytes = Buffer.from(match[2], "base64");
  if (
    !bytes.length ||
    bytes.length > 5 * 1024 * 1024 ||
    bytes.toString("base64") !== match[2]
  )
    throw invalid();
  try {
    const image = sharp(bytes, {
      limitInputPixels: 40_000_000,
      animated: false,
    });
    const info = await image.metadata();
    if (info.format !== match[1] || !info.width || !info.height)
      throw invalid();
    const output = await image
      .rotate()
      .resize({
        width: 1600,
        height: 1600,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 85 })
      .toBuffer();
    if (output.length > 5 * 1024 * 1024) throw invalid();
    return `data:image/webp;base64,${output.toString("base64")}`;
  } catch {
    throw invalid();
  }
}
