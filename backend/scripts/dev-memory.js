// Runs the API against a temporary in-memory MongoDB replica set, for trying things
// out locally without an Atlas account. Everything is deleted when it stops.
import { MongoMemoryReplSet } from "mongodb-memory-server";

const replSet = await MongoMemoryReplSet.create({
  replSet: { count: 1, storageEngine: "wiredTiger" },
});
process.env.MONGODB_URI = replSet.getUri("paws");
process.env.JWT_SECRET ||=
  "local-dev-only-secret-not-for-production-use-0123456789";
process.env.CLIENT_URL ||= "http://localhost:5173";
console.log(
  "Using a temporary in-memory MongoDB. Data is lost when this process stops.",
);

const stop = async () => {
  await replSet.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

await import("../src/server.js");
