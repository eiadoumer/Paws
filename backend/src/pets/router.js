import { Router } from "express";
import mongoose from "mongoose";
import { ApiError, normalizePhoto, validatePet } from "./validation.js";

const id = (value) => {
  if (typeof value !== "string" || !/^[a-f\d]{24}$/i.test(value))
    throw new ApiError(400, "Invalid pet ID.");
  return new mongoose.Types.ObjectId(value);
};
export function createListingRouters({ connection, Pet, authenticate }) {
  if (typeof authenticate !== "function")
    throw new Error("JWT authentication middleware is required.");
  const pets = Router(),
    dashboard = Router();
  dashboard.use(authenticate);
  const actor = (req) => {
    if (!req.user?.id || !/^[a-f\d]{24}$/i.test(req.user.id))
      throw new ApiError(401, "Log in to continue.");
    if (!["adopter", "shelter"].includes(req.user.role))
      throw new ApiError(403, "This account cannot manage listings.");
    return new mongoose.Types.ObjectId(req.user.id);
  };
  const owned = async (req) => {
    const ownerId = actor(req),
      pet = await Pet.findById(id(req.params.id));
    if (!pet) throw new ApiError(404, "Pet not found.");
    if (String(pet.ownerId) !== String(ownerId))
      throw new ApiError(403, "You can only change your own listings.");
    return pet;
  };
  async function input(req, partial) {
    actor(req);
    const values = validatePet(req.body, { partial });
    if (req.user.role === "shelter") {
      if (!/^[a-f\d]{24}$/i.test(req.user.shelterId || ""))
        throw new ApiError(
          403,
          "Your shelter account needs a shelter profile.",
        );
      const shelter = await connection.collection("shelters").findOne({
        _id: new mongoose.Types.ObjectId(req.user.shelterId),
        ownerId: actor(req),
      });
      if (!shelter)
        throw new ApiError(403, "Shelter profile not found for this account.");
      values.region = shelter.region;
    }
    if (values.imageUrl !== undefined)
      values.imageUrl = await normalizePhoto(values.imageUrl);
    return values;
  }
  // Mount this router before Eyad's /pets/:id reader so "mine" is never read as an ID.
  pets.get("/mine", authenticate, async (req, res) => {
    const filter = { ownerId: actor(req) };
    if (req.query.status !== undefined) {
      if (!["available", "pending", "adopted"].includes(req.query.status))
        throw new ApiError(400, "Invalid status filter.");
      filter.status = req.query.status;
    }
    const limit = req.query.limit === undefined ? 12 : Number(req.query.limit);
    const offset =
      req.query.offset === undefined ? 0 : Number(req.query.offset);
    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 50 ||
      !Number.isInteger(offset) ||
      offset < 0 ||
      offset > 100000
    )
      throw new ApiError(
        400,
        "Use limit 1–50 and a nonnegative offset up to 100000.",
      );
    const [items, total] = await Promise.all([
      Pet.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(offset)
        .limit(limit),
      Pet.countDocuments(filter),
    ]);
    res.json({ data: items, meta: { total, limit, offset } });
  });
  pets.post("/", authenticate, async (req, res) => {
    const values = await input(req, false);
    const pet = await Pet.create({
      ...values,
      ownerId: actor(req),
      shelterId: req.user.role === "shelter" ? req.user.shelterId : null,
    });
    res.status(201).location(`/api/pets/${pet.id}`).json({ data: pet });
  });
  pets.patch("/:id", authenticate, async (req, res) => {
    const pet = await owned(req);
    pet.set(await input(req, true));
    // Mongoose's version check prevents silently overwriting a concurrent status update.
    await pet.save();
    res.json({ data: pet });
  });
  pets.delete("/:id", authenticate, async (req, res) => {
    await owned(req);
    // Atlas/replica-set transaction: either the listing AND its requests are removed, or neither is.
    await connection.transaction(async (session) => {
      const result = await Pet.deleteOne(
        { _id: id(req.params.id), ownerId: actor(req) },
        { session },
      );
      if (!result.deletedCount) throw new ApiError(404, "Pet not found.");
      await connection
        .collection("adoptionrequests")
        .deleteMany({ petId: id(req.params.id) }, { session });
    });
    res.status(204).end();
  });
  dashboard.get("/", async (req, res) => {
    const userId = actor(req);
    const ownedIds = await Pet.find({ ownerId: userId }).select("_id");
    const [statuses, sent, received, awaitingReply] = await Promise.all([
      Pet.aggregate([
        { $match: { ownerId: userId } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
      connection
        .collection("adoptionrequests")
        .countDocuments({ adopterId: userId }),
      connection
        .collection("adoptionrequests")
        .countDocuments({ petId: { $in: ownedIds.map((p) => p._id) } }),
      connection.collection("adoptionrequests").countDocuments({
        petId: { $in: ownedIds.map((p) => p._id) },
        status: "pending",
      }),
    ]);
    const counts = { available: 0, pending: 0, adopted: 0 };
    for (const row of statuses) counts[row._id] = row.count;
    res.json({
      data: {
        listings: Object.values(counts).reduce((a, b) => a + b, 0),
        ...counts,
        requestsSent: sent,
        requestsReceived: received,
        awaitingReply,
      },
    });
  });
  return { pets, dashboard };
}
