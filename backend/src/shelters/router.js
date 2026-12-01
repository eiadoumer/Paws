import { Router } from "express";
import mongoose from "mongoose";
import { ApiError } from "../shared/errors.js";
import { isObjectIdString, REGIONS } from "../shared/constants.js";
import { normalizePhoto } from "../pets/validation.js";
import { validateShelter } from "./validation.js";

const toObjectId = (value, message = "Invalid shelter ID.") => {
  if (!isObjectIdString(value)) throw new ApiError(400, message);
  return new mongoose.Types.ObjectId(value);
};

// Search text goes into a regular expression, so special characters must be escaped.
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Kareem's shelter routes, mounted at /api/shelters:
//   GET    /       public list (filters: region, search; paging: limit, offset)
//   GET    /:id    public detail
//   POST   /       shelter account without a shelter creates one
//   PATCH  /:id    the shelter's own account edits it
//   DELETE /:id    the shelter's own account deletes it (only once it has no pet listings)
export function createShelterRouter({
  connection,
  Shelter,
  User,
  authenticate,
}) {
  if (typeof authenticate !== "function")
    throw new Error("JWT authentication middleware is required.");

  const router = Router();
  const pets = connection.collection("pets");

  // Adds adoptablePetCount (listings not yet adopted) to each shelter in one query.
  async function withPetCounts(shelters) {
    const rows = await pets
      .aggregate([
        {
          $match: {
            shelterId: { $in: shelters.map((shelter) => shelter._id) },
            status: { $ne: "adopted" },
          },
        },
        { $group: { _id: "$shelterId", count: { $sum: 1 } } },
      ])
      .toArray();
    const counts = new Map(rows.map((row) => [String(row._id), row.count]));
    return shelters.map((shelter) => ({
      ...shelter.toJSON(),
      adoptablePetCount: counts.get(String(shelter._id)) ?? 0,
    }));
  }

  // Loads a shelter and checks that the signed-in account manages it.
  async function loadOwnShelter(req) {
    const shelter = await Shelter.findById(toObjectId(req.params.id));
    if (!shelter) throw new ApiError(404, "Shelter not found.");
    if (String(shelter.ownerId) !== req.user.id)
      throw new ApiError(403, "You can only change your own shelter.");
    return shelter;
  }

  // ---------- GET /api/shelters ----------
  router.get("/", async (req, res) => {
    const { region, search } = req.query;
    const filter = {};
    if (region !== undefined) {
      if (!REGIONS.includes(region))
        throw new ApiError(400, "Invalid region.", {
          region: `Must be one of: ${REGIONS.join(", ")}`,
        });
      filter.region = region;
    }
    if (typeof search === "string" && search.trim()) {
      const pattern = new RegExp(escapeRegex(search.trim()), "i");
      filter.$or = [{ name: pattern }, { address: pattern }];
    }

    const limit = req.query.limit === undefined ? 12 : Number(req.query.limit);
    const offset =
      req.query.offset === undefined ? 0 : Number(req.query.offset);
    if (!Number.isInteger(limit) || limit < 1 || limit > 50)
      throw new ApiError(400, "Invalid limit.", {
        limit: "Must be a whole number from 1 to 50",
      });
    if (!Number.isInteger(offset) || offset < 0)
      throw new ApiError(400, "Invalid offset.", {
        offset: "Must be a whole number, 0 or more",
      });

    const [shelters, total] = await Promise.all([
      Shelter.find(filter).sort({ name: 1, _id: 1 }).skip(offset).limit(limit),
      Shelter.countDocuments(filter),
    ]);
    res.json({
      data: await withPetCounts(shelters),
      meta: { total, limit, offset },
    });
  });

  // ---------- GET /api/shelters/:id ----------
  router.get("/:id", async (req, res) => {
    const shelter = await Shelter.findById(toObjectId(req.params.id));
    if (!shelter) throw new ApiError(404, "Shelter not found.");
    const [data] = await withPetCounts([shelter]);
    res.json({ data });
  });

  // ---------- POST /api/shelters ----------
  // Shelter accounts normally get their shelter at registration. This lets a shelter account
  // that has none (for example after deleting it) create a new one. It never makes a second one.
  router.post("/", authenticate, async (req, res) => {
    if (req.user.role !== "shelter")
      throw new ApiError(403, "Only shelter accounts can create a shelter.");

    const values = validateShelter(req.body);
    if (values.imageUrl !== undefined)
      values.imageUrl = await normalizePhoto(values.imageUrl);

    const ownerId = new mongoose.Types.ObjectId(req.user.id);
    let shelter;
    try {
      await connection.transaction(async (session) => {
        const owner = await User.findById(ownerId).session(session);
        if (!owner) throw new ApiError(401, "Log in to continue.");
        if (owner.shelterId)
          throw new ApiError(409, "Your account already has a shelter.");

        [shelter] = await Shelter.create(
          [{ email: owner.email, ...values, ownerId }],
          { session },
        );
        // The account points at its shelter, and shares its region (Omar's rule: a shelter
        // account's region is managed through its shelter).
        owner.shelterId = shelter._id;
        owner.region = shelter.region;
        await owner.save({ session });
      });
    } catch (error) {
      // The unique ownerId index stops two simultaneous creates from both succeeding.
      if (error?.code === 11000)
        throw new ApiError(409, "Your account already has a shelter.");
      throw error;
    }

    res
      .status(201)
      .location(`/api/shelters/${shelter.id}`)
      .json({ data: { ...shelter.toJSON(), adoptablePetCount: 0 } });
  });

  // ---------- PATCH /api/shelters/:id ----------
  router.patch("/:id", authenticate, async (req, res) => {
    await loadOwnShelter(req);
    const values = validateShelter(req.body, { partial: true });
    if (values.imageUrl !== undefined)
      values.imageUrl = await normalizePhoto(values.imageUrl);

    let shelter;
    await connection.transaction(async (session) => {
      shelter = await Shelter.findById(toObjectId(req.params.id)).session(
        session,
      );
      if (!shelter) throw new ApiError(404, "Shelter not found.");
      const regionChanged =
        values.region !== undefined && values.region !== shelter.region;
      shelter.set(values);
      await shelter.save({ session });

      if (regionChanged) {
        // The account and every listing of this shelter follow the shelter's region.
        await User.updateOne(
          { _id: shelter.ownerId },
          { $set: { region: shelter.region } },
          { session },
        );
        // __v is increased so Shawki's listing edits notice the concurrent change.
        await pets.updateMany(
          { shelterId: shelter._id },
          { $set: { region: shelter.region }, $inc: { __v: 1 } },
          { session },
        );
      }
    });

    const [data] = await withPetCounts([shelter]);
    res.json({ data });
  });

  // ---------- DELETE /api/shelters/:id ----------
  router.delete("/:id", authenticate, async (req, res) => {
    await loadOwnShelter(req);
    const shelterId = toObjectId(req.params.id);

    await connection.transaction(async (session) => {
      // Pets keep a fixed shelterId, so deleting a shelter that still has listings would
      // leave them pointing at nothing. The owner deletes those listings first.
      const listings = await pets.countDocuments({ shelterId }, { session });
      if (listings)
        throw new ApiError(
          409,
          `This shelter still has ${listings} pet listing${listings === 1 ? "" : "s"}. Delete them first.`,
        );
      const result = await Shelter.deleteOne(
        { _id: shelterId, ownerId: new mongoose.Types.ObjectId(req.user.id) },
        { session },
      );
      if (!result.deletedCount) throw new ApiError(404, "Shelter not found.");
      await User.updateOne(
        { _id: new mongoose.Types.ObjectId(req.user.id) },
        { $set: { shelterId: null } },
        { session },
      );
    });

    res.status(204).end();
  });

  return router;
}
