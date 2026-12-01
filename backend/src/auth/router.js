import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { Router } from "express";
import { ApiError } from "../shared/errors.js";
import {
  validateAccountDeletion,
  validateLogin,
  validateProfileUpdate,
  validateRegistration,
} from "./validation.js";

const BCRYPT_COST = 12;

// Compared against when an email is unknown, so a wrong email takes as long as a wrong password.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password-1", BCRYPT_COST);

// Builds Omar's routers:
//   auth  → POST /register, POST /login              (mount at /api/auth)
//   users → GET/PATCH/DELETE /me, all authenticated   (mount at /api/users)
export function createAuthRouters({ connection, User, tokens, authenticate }) {
  const auth = Router();
  const users = Router();
  users.use(authenticate);

  const loadSignedInUser = async (req, withSecrets = false) => {
    const query = User.findById(req.user.id);
    if (withSecrets) query.select("+passwordHash +tokenVersion");
    const user = await query;
    if (!user)
      throw new ApiError(
        401,
        "Your session is no longer valid. Please log in again.",
      );
    return user;
  };

  const checkPassword = async (user, password, field) => {
    if (!(await bcrypt.compare(password, user.passwordHash))) {
      throw new ApiError(400, "Your password is incorrect.", {
        [field]: "Your password is incorrect.",
      });
    }
  };

  // ---------- POST /api/auth/register ----------
  auth.post("/register", async (req, res) => {
    const values = validateRegistration(req.body);
    const passwordHash = await bcrypt.hash(values.password, BCRYPT_COST);

    let user;
    try {
      // The user and (for shelters) their shelter profile are created together or not at all.
      await connection.transaction(async (session) => {
        const userId = new mongoose.Types.ObjectId();
        const shelterId =
          values.role === "shelter" ? new mongoose.Types.ObjectId() : null;
        [user] = await User.create(
          [
            {
              _id: userId,
              name: values.name,
              email: values.email,
              passwordHash,
              role: values.role,
              region: values.region,
              shelterId,
              phone: values.phone ?? "",
              bio: values.bio ?? "",
            },
          ],
          { session },
        );

        if (shelterId) {
          // Shelter documents belong to Kareem's Shelter model; these are the fields agreed for sign-up.
          const now = new Date();
          await connection.collection("shelters").insertOne(
            {
              _id: shelterId,
              ownerId: userId,
              name: values.shelter.name,
              region: values.region,
              address: values.shelter.address,
              phone: values.shelter.phone,
              email: values.email,
              description: values.shelter.description ?? "",
              openingHours: [],
              adoptionPolicy: "",
              imageUrl: "",
              imageAlt: "",
              establishedYear: null,
              createdAt: now,
              updatedAt: now,
            },
            { session },
          );
        }
      });
    } catch (error) {
      if (error?.code === 11000) {
        throw new ApiError(409, "An account with this email already exists.", {
          email: "This email is already registered.",
        });
      }
      throw error;
    }

    const session = tokens.issue(user, 0);
    res
      .status(201)
      .location("/api/users/me")
      .json({ data: { user, ...session } });
  });

  // ---------- POST /api/auth/login ----------
  auth.post("/login", async (req, res) => {
    const { email, password } = validateLogin(req.body);
    const user = await User.findOne({ email }).select(
      "+passwordHash +tokenVersion",
    );
    const matches = await bcrypt.compare(
      password,
      user?.passwordHash ?? DUMMY_HASH,
    );

    // Same message for an unknown email and a wrong password, so accounts can't be discovered.
    if (!user || !matches)
      throw new ApiError(401, "Email or password is incorrect.");

    const session = tokens.issue(user, user.tokenVersion ?? 0);
    res.json({ data: { user, ...session } });
  });

  // ---------- GET /api/users/me ----------
  users.get("/me", async (req, res) => {
    res.json({ data: await loadSignedInUser(req) });
  });

  // ---------- PATCH /api/users/me ----------
  users.patch("/me", async (req, res) => {
    const values = validateProfileUpdate(req.body, { role: req.user.role });
    const user = await loadSignedInUser(req, Boolean(values.newPassword));

    for (const key of ["name", "region", "phone", "bio"])
      if (values[key] !== undefined) user[key] = values[key];

    let newSession;
    if (values.newPassword) {
      await checkPassword(user, values.currentPassword, "currentPassword");
      user.passwordHash = await bcrypt.hash(values.newPassword, BCRYPT_COST);
      // Logs out every other device; this request gets a fresh token instead.
      user.tokenVersion = (user.tokenVersion ?? 0) + 1;
      newSession = tokens.issue(user, user.tokenVersion);
    }

    await user.save();
    res.json(newSession ? { data: user, session: newSession } : { data: user });
  });

  // ---------- DELETE /api/users/me ----------
  users.delete("/me", async (req, res) => {
    const { password } = validateAccountDeletion(req.body);
    const user = await loadSignedInUser(req, true);
    await checkPassword(user, password, "password");

    // Removes the account and everything that only makes sense with it, in one transaction:
    // its shelter, its listings, requests it sent and requests made for its listings.
    await connection.transaction(async (session) => {
      const userId = user._id;
      const ownedPetIds = (
        await connection
          .collection("pets")
          .find({ ownerId: userId }, { projection: { _id: 1 }, session })
          .toArray()
      ).map((pet) => pet._id);

      await connection
        .collection("adoptionrequests")
        .deleteMany(
          { $or: [{ adopterId: userId }, { petId: { $in: ownedPetIds } }] },
          { session },
        );
      await connection
        .collection("pets")
        .deleteMany({ ownerId: userId }, { session });
      await connection
        .collection("shelters")
        .deleteMany({ ownerId: userId }, { session });
      await User.deleteOne({ _id: userId }, { session });
    });

    res.status(204).end();
  });

  return { auth, users };
}
