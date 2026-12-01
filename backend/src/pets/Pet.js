import mongoose from "mongoose";
import { REGIONS, SIZES, SPECIES } from "./validation.js";

export function createPetModel(connection) {
  const schema = new mongoose.Schema(
    {
      ownerId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        immutable: true,
      },
      shelterId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Shelter",
        default: null,
        immutable: true,
      },
      name: {
        type: String,
        required: true,
        trim: true,
        minlength: 2,
        maxlength: 60,
      },
      species: { type: String, enum: SPECIES, required: true },
      breed: { type: String, trim: true, maxlength: 80, default: "" },
      ageMonths: {
        type: Number,
        required: true,
        min: 0,
        max: 600,
        validate: Number.isInteger,
      },
      sex: {
        type: String,
        enum: ["female", "male", "unknown"],
        required: true,
      },
      size: { type: String, enum: SIZES, required: true },
      region: { type: String, enum: REGIONS, required: true },
      description: {
        type: String,
        required: true,
        minlength: 30,
        maxlength: 1200,
      },
      imageUrl: { type: String, default: "" },
      vaccinated: { type: Boolean, default: false },
      neutered: { type: Boolean, default: false },
      traits: {
        type: [String],
        default: [],
        validate: (x) => x.length <= 6 && x.every((t) => t.length <= 40),
      },
      status: {
        type: String,
        enum: ["available", "pending", "adopted"],
        default: "available",
      },
      isFeatured: { type: Boolean, default: false },
    },
    { timestamps: true, strict: "throw", optimisticConcurrency: true },
  );
  schema.index({ ownerId: 1, createdAt: -1 });
  schema.index({ species: 1, region: 1, status: 1 });
  schema.set("toJSON", {
    transform(_doc, value) {
      value.id = String(value._id);
      value.ownerId = String(value.ownerId);
      value.shelterId = value.shelterId ? String(value.shelterId) : null;
      delete value._id;
      delete value.__v;
      return value;
    },
  });
  return connection.models.Pet || connection.model("Pet", schema);
}
