import mongoose from "mongoose";
import { REGIONS, ROLES } from "../shared/constants.js";

// The User model (owned by Omar). Other modules read users through this model or the
// `users` collection; please don't define a second User model.
export function createUserModel(connection) {
  const schema = new mongoose.Schema(
    {
      name: {
        type: String,
        required: true,
        trim: true,
        minlength: 2,
        maxlength: 80,
      },
      // Stored trimmed and lowercased, so "Alex@Example.com" and "alex@example.com" are the same account.
      email: {
        type: String,
        required: true,
        trim: true,
        lowercase: true,
        maxlength: 254,
        unique: true,
      },
      // Never sent to clients: excluded from queries by default and removed in toJSON.
      passwordHash: { type: String, required: true, select: false },
      role: { type: String, enum: ROLES, required: true, immutable: true },
      region: { type: String, enum: REGIONS, required: true },
      shelterId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Shelter",
        default: null,
      },
      phone: { type: String, trim: true, maxlength: 30, default: "" },
      bio: { type: String, trim: true, maxlength: 500, default: "" },
      // Increased when the password changes, which invalidates every older login token.
      tokenVersion: { type: Number, default: 0, select: false },
    },
    { timestamps: true, strict: "throw" },
  );

  schema.set("toJSON", {
    transform(_doc, value) {
      value.id = String(value._id);
      value.shelterId = value.shelterId ? String(value.shelterId) : null;
      delete value._id;
      delete value.__v;
      delete value.passwordHash;
      delete value.tokenVersion;
      return value;
    },
  });

  return connection.models.User || connection.model("User", schema);
}
