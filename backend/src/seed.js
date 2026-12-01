import "dotenv/config";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { createAdoptionRequestModel } from "./adoptionRequests/AdoptionRequest.js";
import { createUserModel } from "./auth/User.js";
import { createPetModel } from "./pets/Pet.js";
import {
  mockAdoptionRequests,
  mockPets,
  mockShelters,
  mockUsers,
} from "./seedData.js";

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
const AdoptionRequest = createAdoptionRequestModel(connection);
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

// Shelters are written with the same fields Omar's register endpoint and Kareem's Shelter model use.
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

// Pets get new ids when they are seeded, so each request finds its pet again by name and owner.
if ((await AdoptionRequest.countDocuments()) > 0) {
  console.log("Adoption requests: already there, nothing added.");
} else {
  const seededPets = await Pet.find({}, "name ownerId");
  const petIds = new Map(
    seededPets.map((pet) => [`${pet.name}|${pet.ownerId}`, pet._id]),
  );
  const requests = mockAdoptionRequests.flatMap((request) => {
    const pet = mockPets.find((item) => item.id === request.petId);
    const petId = pet && petIds.get(`${pet.name}|${fixedId("a", pet.ownerId)}`);
    return petId
      ? [
          {
            petId,
            adopterId: fixedId("a", request.adopterId),
            status: request.status,
            message: request.message,
            createdAt: new Date(request.createdAt),
            updatedAt: new Date(request.updatedAt),
          },
        ]
      : [];
  });

  await AdoptionRequest.init(); // builds the "one pending request per adopter per pet" index
  await AdoptionRequest.insertMany(requests, { timestamps: false }); // keeps the Phase 1 dates

  // Same rule as the requests API: approved means adopted, waiting means pending.
  for (const petId of new Set(
    requests.map((request) => String(request.petId)),
  )) {
    const own = requests.filter((request) => String(request.petId) === petId);
    const status = own.some((request) => request.status === "approved")
      ? "adopted"
      : own.some((request) => request.status === "pending")
        ? "pending"
        : "available";
    await Pet.updateOne({ _id: petId }, { $set: { status } });
  }
  console.log(`Adoption requests: added ${requests.length}.`);
}

await mongoose.disconnect();
