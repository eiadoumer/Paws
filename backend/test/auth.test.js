import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import request from "supertest";
import { createApp } from "../src/app.js";

process.env.NODE_ENV = "test";
const SECRET = "test-secret-that-is-long-enough-for-hs256-signing";

let replSet, connection, app, auth;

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
  await auth.User.init();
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

const adopter = (overrides = {}) => ({
  name: "Alex Morgan",
  email: "alex@example.com",
  password: "PawsDemo123",
  role: "adopter",
  region: "beirut",
  ...overrides,
});
const shelterAccount = (overrides = {}) => ({
  name: "Jordan Lee",
  email: "central@example.com",
  password: "PawsDemo123",
  role: "shelter",
  region: "mount-lebanon",
  shelter: {
    name: "Central Paws Rescue",
    address: "12 Kindness Lane",
    phone: "+961 1 555 010",
    description: "A rescue.",
  },
  ...overrides,
});
const register = (body) => request(app).post("/api/auth/register").send(body);
const login = (email, password) =>
  request(app).post("/api/auth/login").send({ email, password });
const me = (token) =>
  request(app).get("/api/users/me").set("Authorization", `Bearer ${token}`);

// Nothing the API returns may ever contain a password or hash.
function assertNoSecrets(body) {
  const text = JSON.stringify(body);
  assert.ok(
    !/passwordHash|"password"|tokenVersion|\$2[aby]\$/.test(text),
    `secret leaked: ${text}`,
  );
}

describe("POST /api/auth/register", () => {
  test("creates an adopter, returns the account and a token, and stores only a bcrypt hash", async () => {
    const res = await register(adopter({ email: "  Alex@Example.COM " }));
    assert.equal(res.status, 201);
    const { user, accessToken, tokenType, expiresAt } = res.body.data;
    assert.match(user.id, /^[a-f\d]{24}$/);
    assert.equal(user.email, "alex@example.com");
    assert.equal(user.role, "adopter");
    assert.equal(user.shelterId, null);
    assert.equal(tokenType, "Bearer");
    assert.ok(Date.parse(expiresAt) > Date.now());
    assert.ok(accessToken);
    assertNoSecrets(res.body);

    const stored = await connection
      .collection("users")
      .findOne({ email: "alex@example.com" });
    assert.match(stored.passwordHash, /^\$2[aby]\$12\$/);
    assert.notEqual(stored.passwordHash, "PawsDemo123");
  });

  test("creates a shelter account together with its linked shelter profile", async () => {
    const res = await register(shelterAccount());
    assert.equal(res.status, 201);
    const { user } = res.body.data;
    assert.equal(user.role, "shelter");
    assert.match(user.shelterId, /^[a-f\d]{24}$/);

    const shelter = await connection
      .collection("shelters")
      .findOne({ _id: new mongoose.Types.ObjectId(user.shelterId) });
    assert.equal(String(shelter.ownerId), user.id);
    assert.equal(shelter.name, "Central Paws Rescue");
    assert.equal(shelter.region, "mount-lebanon");
    assert.equal(await connection.collection("shelters").countDocuments(), 1);
  });

  test("rejects a duplicate email, ignoring case and spaces, without creating anything", async () => {
    assert.equal((await register(shelterAccount())).status, 201);
    const res = await register(
      shelterAccount({ email: " CENTRAL@example.com" }),
    );
    assert.equal(res.status, 409);
    assert.equal(
      res.body.error.fields.email,
      "This email is already registered.",
    );
    assert.equal(await connection.collection("users").countDocuments(), 1);
    assert.equal(
      await connection.collection("shelters").countDocuments(),
      1,
      "no orphan shelter left behind",
    );
  });

  test("rejects invalid input field by field", async () => {
    const res = await register({
      name: "A",
      email: "not-an-email",
      password: "short",
      role: "admin",
      region: "paris",
    });
    assert.equal(res.status, 400);
    assert.deepEqual(Object.keys(res.body.error.fields).sort(), [
      "email",
      "name",
      "password",
      "region",
      "role",
    ]);
  });

  test("requires letters and numbers in the password", async () => {
    const res = await register(adopter({ password: "onlyletters" }));
    assert.equal(res.status, 400);
    assert.equal(
      res.body.error.fields.password,
      "Use at least one letter and one number.",
    );
  });

  test("requires shelter details for shelter accounts and rejects them for adopters", async () => {
    const missing = await register(shelterAccount({ shelter: undefined }));
    assert.equal(missing.status, 400);
    assert.ok(missing.body.error.fields.shelter);

    const partial = await register(shelterAccount({ shelter: { name: "X" } }));
    assert.equal(partial.status, 400);
    assert.ok(partial.body.error.fields["shelter.name"]);
    assert.ok(partial.body.error.fields["shelter.address"]);

    const adopterWithShelter = await register(
      adopter({ shelter: { name: "Nope" } }),
    );
    assert.equal(adopterWithShelter.status, 400);
  });

  test("rejects fields the client must not set, like role tricks or shelterId", async () => {
    const res = await register(
      adopter({ shelterId: "0123456789abcdef01234567", tokenVersion: 5 }),
    );
    assert.equal(res.status, 400);
    assert.ok(res.body.error.fields.shelterId);
    assert.ok(res.body.error.fields.tokenVersion);
  });

  test("rejects malformed JSON with a clear message", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .set("Content-Type", "application/json")
      .send("{bad json");
    assert.equal(res.status, 400);
    assert.equal(res.body.error.message, "Send valid JSON.");
  });
});

describe("POST /api/auth/login", () => {
  beforeEach(async () => {
    await register(adopter());
  });

  test("logs in with the right password (email case does not matter)", async () => {
    const res = await login(" ALEX@example.com ", "PawsDemo123");
    assert.equal(res.status, 200);
    assert.equal(res.body.data.user.email, "alex@example.com");
    assert.ok(res.body.data.accessToken);
    assertNoSecrets(res.body);
  });

  test("gives the same 401 for a wrong password and an unknown email", async () => {
    const wrong = await login("alex@example.com", "WrongPass1");
    const unknown = await login("nobody@example.com", "PawsDemo123");
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.deepEqual(wrong.body, unknown.body);
    assert.equal(wrong.body.error.message, "Email or password is incorrect.");
  });

  test("requires both fields", async () => {
    const res = await request(app).post("/api/auth/login").send({});
    assert.equal(res.status, 400);
    assert.ok(res.body.error.fields.email);
    assert.ok(res.body.error.fields.password);
  });

  test("works for shelter accounts too", async () => {
    await register(shelterAccount());
    const res = await login("central@example.com", "PawsDemo123");
    assert.equal(res.status, 200);
    assert.equal(res.body.data.user.role, "shelter");
    assert.ok(res.body.data.user.shelterId);
  });
});

describe("authentication middleware and GET /api/users/me", () => {
  let token, userId;
  beforeEach(async () => {
    const res = await register(adopter());
    token = res.body.data.accessToken;
    userId = res.body.data.user.id;
  });

  test("returns the signed-in account", async () => {
    const res = await me(token);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.id, userId);
    assertNoSecrets(res.body);
  });

  test("rejects a missing or non-Bearer token", async () => {
    assert.equal((await request(app).get("/api/users/me")).status, 401);
    const basic = await request(app)
      .get("/api/users/me")
      .set("Authorization", `Basic ${token}`);
    assert.equal(basic.status, 401);
    assert.equal(basic.body.error.message, "Log in to continue.");
  });

  test('rejects an expired token with an "expired" message', async () => {
    const expired = jwt.sign({ role: "adopter", ver: 0 }, SECRET, {
      subject: userId,
      issuer: "paws-api",
      audience: "paws-web",
      expiresIn: -10,
    });
    const res = await me(expired);
    assert.equal(res.status, 401);
    assert.match(res.body.error.message, /expired/);
  });

  test("rejects tampered, wrongly signed and unsigned tokens", async () => {
    const [header, payload, signature] = token.split(".");
    const otherUser = Buffer.from(
      JSON.stringify({
        ...JSON.parse(Buffer.from(payload, "base64url")),
        sub: "0123456789abcdef01234567",
      }),
    ).toString("base64url");
    const forged = jwt.sign(
      { role: "shelter", ver: 0 },
      "some-other-secret-that-is-also-long-enough",
      {
        subject: userId,
        issuer: "paws-api",
        audience: "paws-web",
      },
    );
    const unsigned = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString("base64url")}.${payload}.`;

    for (const bad of [
      `${header}.${otherUser}.${signature}`,
      forged,
      unsigned,
      "not-a-jwt",
    ]) {
      const res = await me(bad);
      assert.equal(res.status, 401, `accepted: ${bad}`);
    }
  });

  test("rejects the token of an account that no longer exists", async () => {
    await connection.collection("users").deleteMany({});
    assert.equal((await me(token)).status, 401);
  });

  test("sets the trusted req.user identity for other modules", async () => {
    const shelterRes = await register(shelterAccount());
    const { accessToken, user } = shelterRes.body.data;

    // Call the middleware the way Express does for other modules' protected routes.
    const req = {
      get: (name) =>
        name.toLowerCase() === "authorization"
          ? `Bearer ${accessToken}`
          : undefined,
    };
    await new Promise((resolve, reject) =>
      auth.authenticate(req, {}, (error) =>
        error ? reject(error) : resolve(),
      ),
    );

    assert.deepEqual(req.user, {
      id: user.id,
      role: "shelter",
      shelterId: user.shelterId,
      name: "Jordan Lee",
    });
  });
});

describe("PATCH /api/users/me", () => {
  let token;
  beforeEach(async () => {
    token = (await register(adopter())).body.data.accessToken;
  });
  const patch = (body, bearer = token) =>
    request(app)
      .patch("/api/users/me")
      .set("Authorization", `Bearer ${bearer}`)
      .send(body);

  test("updates permitted profile fields", async () => {
    const res = await patch({
      name: "Alex M.",
      region: "south",
      phone: "+961 70 000 000",
      bio: "Cat person.",
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.name, "Alex M.");
    assert.equal(res.body.data.region, "south");
    assert.equal((await me(token)).body.data.bio, "Cat person.");
    assertNoSecrets(res.body);
  });

  test("rejects protected fields such as email, role and shelterId", async () => {
    const res = await patch({
      email: "new@example.com",
      role: "shelter",
      shelterId: "0123456789abcdef01234567",
    });
    assert.equal(res.status, 400);
    assert.deepEqual(Object.keys(res.body.error.fields).sort(), [
      "email",
      "role",
      "shelterId",
    ]);
    assert.equal((await me(token)).body.data.role, "adopter");
  });

  test("rejects an empty update and invalid values", async () => {
    assert.equal((await patch({})).status, 400);
    assert.equal((await patch({ region: "paris" })).status, 400);
    assert.equal((await patch({ name: "" })).status, 400);
  });

  test("changes the password only with the current one, and logs out older tokens", async () => {
    const wrong = await patch({
      currentPassword: "WrongPass1",
      newPassword: "NewPassword2",
    });
    assert.equal(wrong.status, 400);
    assert.ok(wrong.body.error.fields.currentPassword);

    const ok = await patch({
      currentPassword: "PawsDemo123",
      newPassword: "NewPassword2",
    });
    assert.equal(ok.status, 200);
    assert.ok(ok.body.session.accessToken, "a fresh token is returned");

    assert.equal((await me(token)).status, 401, "the old token stops working");
    assert.equal((await me(ok.body.session.accessToken)).status, 200);
    assert.equal((await login("alex@example.com", "PawsDemo123")).status, 401);
    assert.equal((await login("alex@example.com", "NewPassword2")).status, 200);
  });

  test("shelter accounts cannot change region here", async () => {
    const shelterToken = (await register(shelterAccount())).body.data
      .accessToken;
    const res = await patch({ region: "south" }, shelterToken);
    assert.equal(res.status, 400);
    assert.ok(res.body.error.fields.region);
  });

  test("requires a valid session", async () => {
    assert.equal(
      (await request(app).patch("/api/users/me").send({ name: "Hacker" }))
        .status,
      401,
    );
  });
});

describe("DELETE /api/users/me", () => {
  const remove = (token, body) =>
    request(app)
      .delete("/api/users/me")
      .set("Authorization", `Bearer ${token}`)
      .send(body);

  test("requires the correct password", async () => {
    const token = (await register(adopter())).body.data.accessToken;
    assert.equal((await remove(token, {})).status, 400);
    assert.equal((await remove(token, { password: "WrongPass1" })).status, 400);
    assert.equal(await connection.collection("users").countDocuments(), 1);
  });

  test("deletes the account and its linked data, leaving other accounts untouched", async () => {
    const shelterRes = (await register(shelterAccount())).body.data;
    const adopterRes = (await register(adopter())).body.data;
    const shelterUserId = new mongoose.Types.ObjectId(shelterRes.user.id);
    const adopterUserId = new mongoose.Types.ObjectId(adopterRes.user.id);

    // The shelter lists a pet; the adopter lists one and requests the shelter's pet.
    const { insertedId: shelterPet } = await connection
      .collection("pets")
      .insertOne({ ownerId: shelterUserId, name: "Bruno" });
    const { insertedId: adopterPet } = await connection
      .collection("pets")
      .insertOne({ ownerId: adopterUserId, name: "Maple" });
    await connection.collection("adoptionrequests").insertMany([
      { petId: shelterPet, adopterId: adopterUserId, status: "pending" }, // sent by the adopter
      { petId: adopterPet, adopterId: shelterUserId, status: "pending" }, // received by the adopter
    ]);

    const res = await remove(adopterRes.accessToken, {
      password: "PawsDemo123",
    });
    assert.equal(res.status, 204);

    assert.equal(
      await connection
        .collection("users")
        .countDocuments({ _id: adopterUserId }),
      0,
    );
    assert.equal(
      await connection
        .collection("pets")
        .countDocuments({ ownerId: adopterUserId }),
      0,
    );
    assert.equal(
      await connection.collection("adoptionrequests").countDocuments(),
      0,
    );
    // The shelter, its user and its pet are still there.
    assert.equal(
      await connection
        .collection("users")
        .countDocuments({ _id: shelterUserId }),
      1,
    );
    assert.equal(await connection.collection("shelters").countDocuments(), 1);
    assert.equal(
      await connection.collection("pets").countDocuments({ _id: shelterPet }),
      1,
    );
    // And the deleted account's token no longer works.
    assert.equal((await me(adopterRes.accessToken)).status, 401);
  });

  test("deleting a shelter account also removes its shelter profile", async () => {
    const { accessToken } = (await register(shelterAccount())).body.data;
    assert.equal(
      (await remove(accessToken, { password: "PawsDemo123" })).status,
      204,
    );
    assert.equal(await connection.collection("shelters").countDocuments(), 0);
  });
});

test("unknown API routes return the shared error shape", async () => {
  const res = await request(app).get("/api/nope");
  assert.equal(res.status, 404);
  assert.equal(res.body.error.message, "This API route does not exist.");
});
