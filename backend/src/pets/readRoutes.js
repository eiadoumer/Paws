import { Router } from "express";
import mongoose from "mongoose";
import { ApiError } from "../shared/errors.js";
import { REGIONS, SIZES, SPECIES } from "./validation.js";

const STATUSES = ["available", "pending", "adopted"];
const AGE_GROUPS = {
  baby: [0, 11],
  young: [12, 35],
  adult: [36, 95],
  senior: [96, 600],
};

function badRequest(message, fields = {}) {
  return new ApiError(400, message, fields);
}

function checkOneOf(name, value, allowed) {
  if (value !== undefined && !allowed.includes(value)) {
    throw badRequest(`Invalid ${name}.`, {
      [name]: `Must be one of: ${allowed.join(", ")}`,
    });
  }
}

function toObjectId(value, name = "id") {
  if (!mongoose.isValidObjectId(value)) throw badRequest(`Invalid ${name}.`);
  return new mongoose.Types.ObjectId(value);
}

// Search text goes into a regular expression, so special characters must be escaped.
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function createPetReadRouter({ Pet }) {
  const router = Router();

  router.get("/", async (req, res) => {
    const { species, size, region, status, age, search, shelterId, featured } =
      req.query;
    checkOneOf("species", species, SPECIES);
    checkOneOf("size", size, SIZES);
    checkOneOf("region", region, REGIONS);
    checkOneOf("status", status, STATUSES);
    checkOneOf("age", age, Object.keys(AGE_GROUPS));

    const filter = {};
    if (species) filter.species = species;
    if (size) filter.size = size;
    if (region) filter.region = region;
    if (status) filter.status = status;
    if (age)
      filter.ageMonths = { $gte: AGE_GROUPS[age][0], $lte: AGE_GROUPS[age][1] };
    if (shelterId) filter.shelterId = toObjectId(shelterId, "shelterId");
    if (featured === "true") filter.isFeatured = true;
    if (search?.trim()) {
      const pattern = new RegExp(escapeRegex(search.trim()), "i");
      filter.$or = [{ name: pattern }, { breed: pattern }];
    }

    const limit = req.query.limit === undefined ? 12 : Number(req.query.limit);
    const offset =
      req.query.offset === undefined ? 0 : Number(req.query.offset);
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      throw badRequest("Invalid limit.", {
        limit: "Must be a whole number from 1 to 50",
      });
    }
    if (!Number.isInteger(offset) || offset < 0) {
      throw badRequest("Invalid offset.", {
        offset: "Must be a whole number, 0 or more",
      });
    }

    // _id breaks ties between pets created at the same moment, so pages never repeat a pet.
    const [pets, total] = await Promise.all([
      Pet.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(offset)
        .limit(limit),
      Pet.countDocuments(filter),
    ]);

    res.json({ data: pets, meta: { total, limit, offset } });
  });

  router.get("/:id", async (req, res) => {
    const pet = await Pet.findById(toObjectId(req.params.id));
    if (!pet) throw new ApiError(404, "Pet not found.");
    res.json({ data: pet });
  });

  return router;
}
