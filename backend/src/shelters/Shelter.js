import mongoose from "mongoose";
import { REGIONS } from "../shared/constants.js";

// The Shelter model (owned by Kareem).
//
// A shelter account gets its shelter document when it registers (Omar's POST /api/auth/register
// inserts it in the same transaction as the user). The fields here are exactly the ones that
// insert writes, so both always agree.
export function createShelterModel(connection) {
  const schema = new mongoose.Schema(
    {
      // The shelter account that manages this shelter. One shelter per account.
      ownerId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        immutable: true,
      },
      name: {
        type: String,
        required: true,
        trim: true,
        minlength: 2,
        maxlength: 100,
      },
      region: { type: String, enum: REGIONS, required: true },
      address: {
        type: String,
        required: true,
        trim: true,
        minlength: 3,
        maxlength: 200,
      },
      phone: {
        type: String,
        required: true,
        trim: true,
        minlength: 3,
        maxlength: 30,
      },
      email: {
        type: String,
        required: true,
        trim: true,
        lowercase: true,
        maxlength: 254,
      },
      description: { type: String, trim: true, maxlength: 2000, default: "" },
      // Free-text lines such as "Monday–Friday: 10:00–17:00".
      openingHours: {
        type: [String],
        default: [],
        validate: (lines) =>
          lines.length <= 10 && lines.every((line) => line.length <= 80),
      },
      adoptionPolicy: {
        type: String,
        trim: true,
        maxlength: 1500,
        default: "",
      },
      imageUrl: { type: String, default: "" },
      imageAlt: { type: String, trim: true, maxlength: 150, default: "" },
      establishedYear: { type: Number, default: null, min: 1900 },
    },
    { timestamps: true, strict: "throw" },
  );

  // One shelter per account; also makes "find the shelter of this user" fast.
  schema.index({ ownerId: 1 }, { unique: true });
  schema.index({ region: 1, name: 1 });

  schema.set("toJSON", {
    transform(_doc, value) {
      value.id = String(value._id);
      value.ownerId = String(value.ownerId);
      delete value._id;
      delete value.__v;
      return value;
    },
  });

  return connection.models.Shelter || connection.model("Shelter", schema);
}
