import "dotenv/config";
import mongoose from "mongoose";
import { createPetModel } from "./pets/Pet.js";
import { mockPets } from "../../frontend/src/data/mockData.js";

const fixedId = (prefix, mockId) =>
  new mongoose.Types.ObjectId(
    prefix + mockId.match(/\d+$/)[0].padStart(23, "0"),
  );

await mongoose.connect(process.env.MONGODB_URI);
const Pet = createPetModel(mongoose.connection);

// The Pet schema rejects unknown fields, so only the fields it defines are copied.
const schemaFields = new Set(Object.keys(Pet.schema.paths));
const keepSchemaFields = (pet) =>
  Object.fromEntries(
    Object.entries(pet).filter(([key]) => schemaFields.has(key)),
  );

if ((await Pet.countDocuments()) > 0) {
  console.log("Pets already exist, nothing to seed.");
} else {
  const pets = mockPets.map((pet) => ({
    ...keepSchemaFields(pet),
    ownerId: fixedId("a", pet.ownerId),
    shelterId: pet.shelterId ? fixedId("b", pet.shelterId) : null,
  }));
  await Pet.insertMany(pets);
  console.log(`Seeded ${pets.length} pets.`);
}

await mongoose.disconnect();
