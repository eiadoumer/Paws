import { Router } from "express";
import mongoose from "mongoose";
import { ApiError } from "../shared/errors.js";
import { isObjectIdString } from "../shared/constants.js";
import { REQUEST_STATUSES } from "./AdoptionRequest.js";

const toObjectId = (value, message) => {
  if (!isObjectIdString(value)) throw new ApiError(400, message);
  return new mongoose.Types.ObjectId(value);
};

function validateNewRequest(body) {
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new ApiError(400, "Send a JSON object.");
  const errors = {};
  for (const key of Object.keys(body))
    if (!["petId", "message"].includes(key))
      errors[key] = "This field cannot be set.";
  if (!isObjectIdString(body.petId)) errors.petId = "Choose a valid pet.";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (message.length < 10 || message.length > 1000)
    errors.message = "Write 10–1000 characters about your home and plans.";
  if (Object.keys(errors).length)
    throw new ApiError(400, "Check the highlighted fields.", errors);
  return { petId: new mongoose.Types.ObjectId(body.petId), message };
}

function validateReview(body) {
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new ApiError(400, "Send a JSON object.");
  const extra = Object.keys(body).filter((key) => key !== "status");
  if (extra.length || !["approved", "rejected"].includes(body.status))
    throw new ApiError(400, "Check the highlighted fields.", {
      status: 'Send { "status": "approved" } or { "status": "rejected" }.',
    });
  return body.status;
}

function readStatusFilter(query) {
  if (query.status === undefined) return {};
  if (!REQUEST_STATUSES.includes(query.status))
    throw new ApiError(400, "Invalid status filter.", {
      status: `Must be one of: ${REQUEST_STATUSES.join(", ")}`,
    });
  return { status: query.status };
}

// Kareem's adoption request routes, mounted at /api/adoption-requests. All need a login.
//
//   POST   /             an adopter requests a pet                 → 201 { data: request }
//   GET    /sent         requests the signed-in user sent          → { data: [request] }
//   GET    /received     requests for the signed-in user's pets    → { data: [request] }
//   PATCH  /:id/status   the pet's owner approves or rejects       → { data: request }
//   DELETE /:id          the adopter cancels or removes a request  → 204
//
// Pet status follows its requests: "adopted" once one is approved, "pending" while any
// request is waiting for a reply, "available" otherwise. Request and pet changes are made
// in one transaction, so they never disagree.
export function createAdoptionRequestRouter({
  connection,
  AdoptionRequest,
  Pet,
  User,
  authenticate,
}) {
  if (typeof authenticate !== "function")
    throw new Error("JWT authentication middleware is required.");

  const router = Router();
  router.use(authenticate);

  const signedInId = (req) => new mongoose.Types.ObjectId(req.user.id);

  // Recalculates a pet's status from its requests and writes it. The write always happens
  // and increases __v, so a concurrent pet edit or delete conflicts with this transaction
  // instead of silently overwriting it (agreed with Shawki).
  async function refreshPetStatus(petId, session) {
    // One after the other: a transaction cannot run two operations at once.
    const approved = await AdoptionRequest.exists({
      petId,
      status: "approved",
    }).session(session);
    const pending = await AdoptionRequest.exists({
      petId,
      status: "pending",
    }).session(session);
    const status = approved ? "adopted" : pending ? "pending" : "available";
    await Pet.updateOne(
      { _id: petId },
      { $set: { status }, $inc: { __v: 1 } },
      { session },
    );
  }

  // Adds the related pet and the two people involved (id, name and contact details, so
  // they can arrange a meeting). Never includes passwords: the User model hides them.
  async function present(requests) {
    const pets = await Pet.find({
      _id: { $in: [...new Set(requests.map((r) => String(r.petId)))] },
    });
    const petsById = new Map(pets.map((pet) => [String(pet._id), pet]));
    const userIds = new Set([
      ...requests.map((r) => String(r.adopterId)),
      ...pets.map((pet) => String(pet.ownerId)),
    ]);
    const users = await User.find({ _id: { $in: [...userIds] } }).select(
      "name email phone region role",
    );
    const publicUser = (id) => {
      const user = users.find((u) => String(u._id) === String(id));
      return user
        ? {
            id: String(user._id),
            name: user.name,
            email: user.email,
            phone: user.phone,
            region: user.region,
            role: user.role,
          }
        : null;
    };

    return requests.map((request) => {
      const pet = petsById.get(String(request.petId)) ?? null;
      return {
        ...request.toJSON(),
        pet: pet ? pet.toJSON() : null,
        adopter: publicUser(request.adopterId),
        owner: pet ? publicUser(pet.ownerId) : null,
      };
    });
  }

  // ---------- POST /api/adoption-requests ----------
  router.post("/", async (req, res) => {
    if (req.user.role !== "adopter")
      throw new ApiError(
        403,
        "Only adopter accounts can send adoption requests.",
      );
    const { petId, message } = validateNewRequest(req.body);
    const adopterId = signedInId(req);

    let request;
    try {
      await connection.transaction(async (session) => {
        const pet = await Pet.findById(petId).session(session);
        if (!pet) throw new ApiError(404, "Pet not found.");
        if (pet.ownerId.equals(adopterId))
          throw new ApiError(403, "You cannot request your own pet.");
        if (pet.status === "adopted")
          throw new ApiError(409, `${pet.name} has already been adopted.`);
        if (
          await AdoptionRequest.exists({
            petId,
            adopterId,
            status: "pending",
          }).session(session)
        )
          throw new ApiError(
            409,
            `You already have a pending request for ${pet.name}.`,
          );

        [request] = await AdoptionRequest.create(
          [{ petId, adopterId, message }],
          { session },
        );
        await refreshPetStatus(petId, session);
      });
    } catch (error) {
      // The unique index catches two identical requests sent at the same moment.
      if (error?.code === 11000)
        throw new ApiError(
          409,
          "You already have a pending request for this pet.",
        );
      throw error;
    }

    const [data] = await present([request]);
    res
      .status(201)
      .location(`/api/adoption-requests/${request.id}`)
      .json({ data });
  });

  // ---------- GET /api/adoption-requests/sent ----------
  router.get("/sent", async (req, res) => {
    const requests = await AdoptionRequest.find({
      adopterId: signedInId(req),
      ...readStatusFilter(req.query),
    }).sort({ createdAt: -1, _id: -1 });
    res.json({ data: await present(requests) });
  });

  // ---------- GET /api/adoption-requests/received ----------
  router.get("/received", async (req, res) => {
    const statusFilter = readStatusFilter(req.query);
    const ownPetIds = await Pet.find({ ownerId: signedInId(req) }).distinct(
      "_id",
    );
    const requests = await AdoptionRequest.find({
      petId: { $in: ownPetIds },
      ...statusFilter,
    }).sort({ createdAt: -1, _id: -1 });
    res.json({ data: await present(requests) });
  });

  // ---------- PATCH /api/adoption-requests/:id/status ----------
  router.patch("/:id/status", async (req, res) => {
    const requestId = toObjectId(req.params.id, "Invalid request ID.");
    const status = validateReview(req.body);
    const ownerId = signedInId(req);

    let request;
    await connection.transaction(async (session) => {
      request = await AdoptionRequest.findById(requestId).session(session);
      if (!request) throw new ApiError(404, "Adoption request not found.");
      const pet = await Pet.findById(request.petId).session(session);
      if (!pet) throw new ApiError(404, "Pet not found.");
      if (!pet.ownerId.equals(ownerId))
        throw new ApiError(
          403,
          "Only the pet's owner can approve or reject this request.",
        );
      if (request.status !== "pending")
        throw new ApiError(409, `This request was already ${request.status}.`);

      request.status = status;
      await request.save({ session });

      if (status === "approved") {
        // One adopter gets the pet; everyone else still waiting is told no.
        await AdoptionRequest.updateMany(
          { petId: pet._id, status: "pending", _id: { $ne: request._id } },
          { $set: { status: "rejected" } },
          { session },
        );
      }
      await refreshPetStatus(pet._id, session);
    });

    const [data] = await present([request]);
    res.json({ data });
  });

  // ---------- DELETE /api/adoption-requests/:id ----------
  // The adopter may cancel a pending request or clear away a rejected one. An approved
  // request is the record of a finished adoption, so it stays.
  router.delete("/:id", async (req, res) => {
    const requestId = toObjectId(req.params.id, "Invalid request ID.");
    const adopterId = signedInId(req);

    await connection.transaction(async (session) => {
      const request =
        await AdoptionRequest.findById(requestId).session(session);
      if (!request) throw new ApiError(404, "Adoption request not found.");
      if (!request.adopterId.equals(adopterId))
        throw new ApiError(403, "You can only cancel requests you sent.");
      if (request.status === "approved")
        throw new ApiError(409, "An approved adoption cannot be cancelled.");

      await AdoptionRequest.deleteOne({ _id: requestId }, { session });
      if (await Pet.exists({ _id: request.petId }).session(session))
        await refreshPetStatus(request.petId, session);
    });

    res.status(204).end();
  });

  return router;
}
