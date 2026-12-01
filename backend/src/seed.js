import "dotenv/config";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { createUserModel } from "./auth/User.js";
import { createPetModel } from "./pets/Pet.js";
import {
  mockPets,
  mockShelters,
  mockUsers,
} from "../../frontend/src/data/mockData.js";

// Same cost as Omar's register endpoint, so seeded passwords are stored like registered ones.
const BCRYPT_COST = 12;

// user-004 becomes a000…0004 and shelter-001 becomes b000…0001, so the links between
// seeded pets, users and shelters always point at the right documents.
const fixedId = (prefix, mockId) =>
  new mongoose.Types.ObjectId(
    prefix + mockId.match(/\d+$/)[0].padStart(23, "0"),
  );

// Users and shelters are added only if their fixed id is missing, so running the seed
// again never duplicates them and never touches accounts people registered.
async function existingIds(collection, ids) {
  const found = await collection
    .find({ _id: { $in: ids } }, { projection: { _id: 1 } })
    .toArray();
  return new Set(found.map((doc) => String(doc._id)));
}

await mongoose.connect(process.env.MONGODB_URI);
const { connection } = mongoose;
const User = createUserModel(connection);
const Pet = createPetModel(connection);
const shelters = connection.collection("shelters");

await User.init(); // builds the unique email index before any user is added
const takenUsers = await existingIds(
  User.collection,
  mockUsers.map((user) => fixedId("a", user.id)),
);
const newUsers = mockUsers.filter(
  (user) => !takenUsers.has(String(fixedId("a", user.id))),
);
if (newUsers.length) {
  const users = await Promise.all(
    newUsers.map(async (user) => ({
      _id: fixedId("a", user.id),
      name: user.name,
      email: user.email,
      passwordHash: await bcrypt.hash(user.password, BCRYPT_COST),
      role: user.role,
      region: user.region,
      shelterId: user.shelterId ? fixedId("b", user.shelterId) : null,
      phone: user.phone,
      bio: user.bio,
    })),
  );
  await User.insertMany(users);
}
console.log(
  `Users: added ${newUsers.length}, ${mockUsers.length - newUsers.length} already there.`,
);

// Kareem's Shelter model doesn't exist yet, so shelters are written with the same fields
// Omar's register endpoint uses for a new shelter.
const takenShelters = await existingIds(
  shelters,
  mockShelters.map((shelter) => fixedId("b", shelter.id)),
);
const newShelters = mockShelters.filter(
  (shelter) => !takenShelters.has(String(fixedId("b", shelter.id))),
);
if (newShelters.length) {
  const now = new Date();
  await shelters.insertMany(
    newShelters.map(({ id, ownerId, ...fields }) => ({
      _id: fixedId("b", id),
      ownerId: fixedId("a", ownerId),
      ...fields,
      createdAt: now,
      updatedAt: now,
    })),
  );
}
console.log(
  `Shelters: added ${newShelters.length}, ${mockShelters.length - newShelters.length} already there.`,
);

// The Pet schema rejects unknown fields, so only the fields it defines are copied.
const schemaFields = new Set(Object.keys(Pet.schema.paths));
const keepSchemaFields = (pet) =>
  Object.fromEntries(
    Object.entries(pet).filter(([key]) => schemaFields.has(key)),
  );

if ((await Pet.countDocuments()) > 0) {
  console.log("Pets: already there, nothing added.");
} else {
  const pets = mockPets.map((pet) => ({
    ...keepSchemaFields(pet),
    ownerId: fixedId("a", pet.ownerId),
    shelterId: pet.shelterId ? fixedId("b", pet.shelterId) : null,
  }));
  await Pet.insertMany(pets);
  console.log(`Pets: added ${pets.length}.`);
}

await mongoose.disconnect();
