// Kareem's tests: shelter CRUD and adoption requests.
// Uses a throwaway in-memory MongoDB (like auth.test.js), so no real data is touched.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import request from "supertest";
import { createApp } from "../src/app.js";

process.env.NODE_ENV = "test";
const SECRET = "test-secret-that-is-long-enough-for-hs256-signing";

let replSet, connection, app, auth, Pet, Shelter, AdoptionRequest;

before(async () => {
  let uri = process.env.MONGODB_TEST_URI;
  if (!uri) {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: "wiredTiger" },
    });
    uri = replSet.getUri("paws-test");
  }
  connection = await mongoose.createConnection(uri).asPromise();
  if (!connection.name.endsWith("-test")) {
    throw new Error(
      `Refusing to run: the tests empty collections, but database "${connection.name}" does not end in "-test".`,
    );
  }
  ({ app, auth } = createApp({
    connection,
    jwtSecret: SECRET,
    jwtExpiresIn: "1h",
  }));
  Pet = connection.model("Pet");
  Shelter = connection.model("Shelter");
  AdoptionRequest = connection.model("AdoptionRequest");
  await auth.User.init();
  await Shelter.init();
  await AdoptionRequest.init();
});

after(async () => {
  await connection?.close();
  await replSet?.stop();
});

beforeEach(async () => {
  for (const name of ["users", "shelters", "pets", "adoptionrequests"]) {
    await connection.collection(name).deleteMany({});
  }
});

// ---------- helpers ----------

// Registers an account through Omar's real endpoint and returns { token, user }.
async function signUp(kind, email) {
  const body = {
    name: kind === "shelter" ? "Jordan Lee" : "Alex Morgan",
    email,
    password: "PawsDemo123",
    role: kind,
    region: kind === "shelter" ? "mount-lebanon" : "beirut",
    ...(kind === "shelter" && {
      shelter: {
        name: `Shelter of ${email}`,
        address: "12 Kindness Lane",
        phone: "+961 1 555 010",
        description: "A rescue.",
      },
    }),
  };
  const res = await request(app).post("/api/auth/register").send(body);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return { token: res.body.data.accessToken, user: res.body.data.user };
}

// Shawki's create route is not mounted yet, so test pets are saved with the Pet model directly.
const makePet = (owner, overrides = {}) =>
  Pet.create({
    ownerId: owner.id,
    shelterId: owner.shelterId ?? null,
    name: "Maple",
    species: "dog",
    ageMonths: 24,
    sex: "female",
    size: "medium",
    region: "beirut",
    description: "A friendly dog who loves long walks and naps in the sun.",
    ...overrides,
  });

const as = (token) => ({ Authorization: `Bearer ${token}` });
const api = {
  get: (path, token) =>
    request(app)
      .get(path)
      .set(token ? as(token) : {}),
  post: (path, body, token) =>
    request(app)
      .post(path)
      .set(token ? as(token) : {})
      .send(body),
  patch: (path, body, token) =>
    request(app)
      .patch(path)
      .set(token ? as(token) : {})
      .send(body),
  del: (path, token) =>
    request(app)
      .delete(path)
      .set(token ? as(token) : {}),
};
const sendRequest = (
  petId,
  token,
  message = "I have a garden and lots of time.",
) =>
  api.post("/api/adoption-requests", { petId: String(petId), message }, token);
const review = (requestId, status, token) =>
  api.patch(`/api/adoption-requests/${requestId}/status`, { status }, token);
const petStatus = async (petId) => (await Pet.findById(petId)).status;

function assertNoSecrets(body) {
  const text = JSON.stringify(body);
  assert.ok(
    !/passwordHash|"password"|tokenVersion|\$2[aby]\$/.test(text),
    `secret leaked: ${text}`,
  );
}

// ======================================================================
describe("Shelters", () => {
  test("the shelter made at sign-up can be listed and read by anyone", async () => {
    const { user } = await signUp("shelter", "central@example.com");
    await makePet(user);
    await makePet(user, { name: "Biscuit", status: "adopted" });

    const list = await api.get("/api/shelters");
    assert.equal(list.status, 200);
    assert.equal(list.body.meta.total, 1);
    const [shelter] = list.body.data;
    assert.equal(shelter.id, user.shelterId);
    assert.equal(shelter.ownerId, user.id);
    assert.equal(shelter.name, "Shelter of central@example.com");
    assert.equal(shelter.adoptablePetCount, 1, "adopted pets are not counted");
    assert.equal(shelter._id, undefined);

    const one = await api.get(`/api/shelters/${user.shelterId}`);
    assert.equal(one.status, 200);
    assert.equal(one.body.data.id, user.shelterId);
  });

  test("filters by region and rejects bad IDs and filters", async () => {
    await signUp("shelter", "central@example.com");
    assert.equal(
      (await api.get("/api/shelters?region=mount-lebanon")).body.meta.total,
      1,
    );
    assert.equal(
      (await api.get("/api/shelters?region=north")).body.meta.total,
      0,
    );
    assert.equal((await api.get("/api/shelters?region=mars")).status, 400);
    assert.equal((await api.get("/api/shelters/not-an-id")).status, 400);
    assert.equal(
      (await api.get(`/api/shelters/${new mongoose.Types.ObjectId()}`)).status,
      404,
    );
  });

  test("creating needs a login, a shelter account, and no existing shelter", async () => {
    const body = {
      name: "Second Shelter",
      region: "north",
      address: "8 Meadow Road",
      phone: "+961 6 555 106",
    };
    const adopter = await signUp("adopter", "alex@example.com");
    const shelter = await signUp("shelter", "central@example.com");

    assert.equal((await api.post("/api/shelters", body)).status, 401);
    assert.equal(
      (await api.post("/api/shelters", body, adopter.token)).status,
      403,
    );
    const duplicate = await api.post("/api/shelters", body, shelter.token);
    assert.equal(duplicate.status, 409);
    assert.equal(await Shelter.countDocuments(), 1);
  });

  test("only the owner can edit; a region change moves the account and its pets", async () => {
    const owner = await signUp("shelter", "central@example.com");
    const other = await signUp("shelter", "north@example.com");
    const pet = await makePet(owner.user, { region: "mount-lebanon" });
    const path = `/api/shelters/${owner.user.shelterId}`;

    assert.equal(
      (await api.patch(path, { name: "Hijacked" }, other.token)).status,
      403,
    );
    assert.equal((await api.patch(path, { name: "No login" })).status, 401);
    const bad = await api.patch(path, { ownerId: other.user.id }, owner.token);
    assert.equal(bad.status, 400);
    assert.ok(bad.body.error.fields.ownerId);

    const res = await api.patch(
      path,
      {
        name: "Central Paws Rescue",
        region: "north",
        openingHours: ["Monday–Friday: 10:00–17:00"],
        establishedYear: 2018,
      },
      owner.token,
    );
    assert.equal(res.status, 200);
    assert.equal(res.body.data.name, "Central Paws Rescue");
    assert.equal(res.body.data.region, "north");
    assert.deepEqual(res.body.data.openingHours, [
      "Monday–Friday: 10:00–17:00",
    ]);

    assert.equal((await auth.User.findById(owner.user.id)).region, "north");
    assert.equal((await Pet.findById(pet._id)).region, "north");
  });

  test("delete is blocked while listings exist, then frees the account to create a new shelter", async () => {
    const owner = await signUp("shelter", "central@example.com");
    const other = await signUp("shelter", "north@example.com");
    const pet = await makePet(owner.user);
    const path = `/api/shelters/${owner.user.shelterId}`;

    assert.equal((await api.del(path, other.token)).status, 403);
    const blocked = await api.del(path, owner.token);
    assert.equal(blocked.status, 409);
    assert.match(blocked.body.error.message, /1 pet listing/);

    await Pet.deleteOne({ _id: pet._id });
    assert.equal((await api.del(path, owner.token)).status, 204);
    assert.equal(await Shelter.findById(owner.user.shelterId), null);
    assert.equal((await auth.User.findById(owner.user.id)).shelterId, null);

    const created = await api.post(
      "/api/shelters",
      {
        name: "Fresh Start Shelter",
        region: "south",
        address: "1 Harbour Road, Tyre",
        phone: "+961 7 555 000",
      },
      owner.token,
    );
    assert.equal(created.status, 201);
    assert.equal(created.body.data.email, "central@example.com");
    const account = await auth.User.findById(owner.user.id);
    assert.equal(String(account.shelterId), created.body.data.id);
    assert.equal(account.region, "south");
  });
});

// ======================================================================
describe("Adoption requests", () => {
  test("an adopter can request an available pet; the pet becomes pending", async () => {
    const shelter = await signUp("shelter", "central@example.com");
    const adopter = await signUp("adopter", "alex@example.com");
    const pet = await makePet(shelter.user);

    const res = await sendRequest(pet._id, adopter.token);
    assert.equal(res.status, 201);
    const data = res.body.data;
    assert.equal(data.status, "pending");
    assert.equal(data.petId, String(pet._id));
    assert.equal(data.adopterId, adopter.user.id);
    assert.equal(data.pet.name, "Maple");
    assert.equal(data.adopter.name, "Alex Morgan");
    assert.equal(data.owner.id, shelter.user.id);
    assertNoSecrets(res.body);
    assert.equal(await petStatus(pet._id), "pending");
  });

  test("rejects duplicates, own pets, adopted pets, unknown pets, bad input and non-adopters", async () => {
    const shelter = await signUp("shelter", "central@example.com");
    const adopter = await signUp("adopter", "alex@example.com");
    const pet = await makePet(shelter.user);
    const ownPet = await makePet(adopter.user, { name: "Pepper" });
    const adoptedPet = await makePet(shelter.user, {
      name: "Biscuit",
      status: "adopted",
    });

    assert.equal((await sendRequest(pet._id, adopter.token)).status, 201);
    assert.equal((await sendRequest(pet._id, adopter.token)).status, 409);
    assert.equal((await sendRequest(ownPet._id, adopter.token)).status, 403);
    assert.equal(
      (await sendRequest(adoptedPet._id, adopter.token)).status,
      409,
    );
    assert.equal(
      (await sendRequest(new mongoose.Types.ObjectId(), adopter.token)).status,
      404,
    );
    assert.equal(
      (await sendRequest(pet._id, adopter.token, "too short")).status,
      400,
    );
    assert.equal((await sendRequest(pet._id, shelter.token)).status, 403);
    assert.equal((await sendRequest(pet._id)).status, 401);
    const sneaky = await api.post(
      "/api/adoption-requests",
      {
        petId: String(pet._id),
        message: "Please let me adopt this lovely dog.",
        adopterId: shelter.user.id,
      },
      adopter.token,
    );
    assert.equal(sneaky.status, 400, "adopterId comes from the login only");
    assert.equal(await AdoptionRequest.countDocuments(), 1);
  });

  test("two identical requests sent at the same moment save only one", async () => {
    const shelter = await signUp("shelter", "central@example.com");
    const adopter = await signUp("adopter", "alex@example.com");
    const pet = await makePet(shelter.user);

    const results = await Promise.all([
      sendRequest(pet._id, adopter.token),
      sendRequest(pet._id, adopter.token),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    assert.equal(await AdoptionRequest.countDocuments(), 1);
  });

  test("sent and received only show the signed-in user's own requests", async () => {
    const shelter = await signUp("shelter", "central@example.com");
    const otherShelter = await signUp("shelter", "north@example.com");
    const alex = await signUp("adopter", "alex@example.com");
    const sam = await signUp("adopter", "sam@example.com");
    const maple = await makePet(shelter.user);
    const luna = await makePet(otherShelter.user, { name: "Luna" });

    await sendRequest(maple._id, alex.token);
    await sendRequest(luna._id, sam.token);

    const sent = await api.get("/api/adoption-requests/sent", alex.token);
    assert.equal(sent.status, 200);
    assert.deepEqual(
      sent.body.data.map((r) => r.pet.name),
      ["Maple"],
    );
    const received = await api.get(
      "/api/adoption-requests/received",
      shelter.token,
    );
    assert.deepEqual(
      received.body.data.map((r) => r.adopter.name + ":" + r.pet.name),
      ["Alex Morgan:Maple"],
    );
    assertNoSecrets(received.body);
    assert.equal(
      (await api.get("/api/adoption-requests/received", alex.token)).body.data
        .length,
      0,
    );
    assert.equal(
      (await api.get("/api/adoption-requests/sent?status=nope", alex.token))
        .status,
      400,
    );
    assert.equal((await api.get("/api/adoption-requests/sent")).status, 401);
  });

  test("approval adopts the pet and rejects the competing requests", async () => {
    const shelter = await signUp("shelter", "central@example.com");
    const alex = await signUp("adopter", "alex@example.com");
    const sam = await signUp("adopter", "sam@example.com");
    const pet = await makePet(shelter.user);
    const first = (await sendRequest(pet._id, alex.token)).body.data;
    const second = (await sendRequest(pet._id, sam.token)).body.data;

    assert.equal((await review(first.id, "approved", alex.token)).status, 403);
    assert.equal((await review(first.id, "maybe", shelter.token)).status, 400);

    const res = await review(first.id, "approved", shelter.token);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.status, "approved");
    assert.equal(res.body.data.pet.status, "adopted");
    assert.equal(await petStatus(pet._id), "adopted");
    assert.equal(
      (await AdoptionRequest.findById(second.id)).status,
      "rejected",
    );

    assert.equal(
      (await review(first.id, "rejected", shelter.token)).status,
      409,
      "a decided request cannot be decided again",
    );
    assert.equal(
      (await sendRequest(pet._id, alex.token)).status,
      409,
      "an adopted pet takes no new requests",
    );
  });

  test("rejecting the last waiting request makes the pet available again", async () => {
    const shelter = await signUp("shelter", "central@example.com");
    const alex = await signUp("adopter", "alex@example.com");
    const sam = await signUp("adopter", "sam@example.com");
    const pet = await makePet(shelter.user);
    const first = (await sendRequest(pet._id, alex.token)).body.data;
    const second = (await sendRequest(pet._id, sam.token)).body.data;

    await review(first.id, "rejected", shelter.token);
    assert.equal(await petStatus(pet._id), "pending", "one is still waiting");
    await review(second.id, "rejected", shelter.token);
    assert.equal(await petStatus(pet._id), "available");
  });

  test("only the adopter can cancel; approved requests stay", async () => {
    const shelter = await signUp("shelter", "central@example.com");
    const alex = await signUp("adopter", "alex@example.com");
    const sam = await signUp("adopter", "sam@example.com");
    const maple = await makePet(shelter.user);
    const luna = await makePet(shelter.user, { name: "Luna" });
    const pending = (await sendRequest(maple._id, alex.token)).body.data;
    const toApprove = (await sendRequest(luna._id, alex.token)).body.data;
    await review(toApprove.id, "approved", shelter.token);

    const path = (id) => `/api/adoption-requests/${id}`;
    assert.equal((await api.del(path(pending.id), sam.token)).status, 403);
    assert.equal((await api.del(path(pending.id), shelter.token)).status, 403);
    assert.equal((await api.del(path("bad-id"), alex.token)).status, 400);

    assert.equal((await api.del(path(pending.id), alex.token)).status, 204);
    assert.equal(await AdoptionRequest.findById(pending.id), null);
    assert.equal(await petStatus(maple._id), "available");

    assert.equal((await api.del(path(toApprove.id), alex.token)).status, 409);
    assert.equal(await petStatus(luna._id), "adopted");
  });
});
