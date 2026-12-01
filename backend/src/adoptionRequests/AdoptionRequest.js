import mongoose from "mongoose";

export const REQUEST_STATUSES = ["pending", "approved", "rejected"];

// The AdoptionRequest model (owned by Kareem). Stored in the "adoptionrequests" collection,
// which Omar's account deletion and Shawki's pet deletion also clean up.
export function createAdoptionRequestModel(connection) {
  const schema = new mongoose.Schema(
    {
      petId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Pet",
        required: true,
        immutable: true,
      },
      // The adopter who sent the request, always taken from the signed-in user.
      adopterId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        immutable: true,
      },
      status: { type: String, enum: REQUEST_STATUSES, default: "pending" },
      message: {
        type: String,
        required: true,
        trim: true,
        minlength: 10,
        maxlength: 1000,
      },
    },
    { timestamps: true, strict: "throw" },
  );

  // At most one pending request per adopter per pet. The database enforces it, so two
  // requests sent at the same moment cannot both be saved.
  schema.index(
    { petId: 1, adopterId: 1 },
    { unique: true, partialFilterExpression: { status: "pending" } },
  );
  schema.index({ adopterId: 1, createdAt: -1 });
  schema.index({ petId: 1, status: 1 });

  schema.set("toJSON", {
    transform(_doc, value) {
      value.id = String(value._id);
      value.petId = String(value.petId);
      value.adopterId = String(value.adopterId);
      delete value._id;
      delete value.__v;
      return value;
    },
  });

  return (
    connection.models.AdoptionRequest ||
    connection.model("AdoptionRequest", schema)
  );
}
