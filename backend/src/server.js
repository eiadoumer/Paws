import "dotenv/config";
import mongoose from "mongoose";
import { createApp } from "./app.js";

const missing = ["MONGODB_URI", "JWT_SECRET"].filter(
  (name) => !process.env[name],
);
if (missing.length) {
  console.error(
    `Missing environment variables: ${missing.join(", ")}. Copy backend/.env.example to backend/.env.`,
  );
  process.exit(1);
}

const PORT = process.env.PORT || 5000;

try {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log("Connected to MongoDB");

  const { app, auth } = createApp({
    connection: mongoose.connection,
    jwtSecret: process.env.JWT_SECRET,
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || "2h",
    clientOrigins: (process.env.CLIENT_URL || "http://localhost:5173")
      .split(",")
      .map((origin) => origin.trim()),
  });
  // Builds the unique email index before anyone can register.
  await auth.User.init();
  // Kareem: builds the "one shelter per account" and "one pending request per adopter per pet" indexes.
  await mongoose.connection.model("Shelter").init();
  await mongoose.connection.model("AdoptionRequest").init();

  app.listen(PORT, () =>
    console.log(`API running on http://localhost:${PORT}`),
  );
} catch (error) {
  console.error("Could not start the API:", error.message);
  process.exit(1);
}
