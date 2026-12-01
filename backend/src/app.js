import express from "express";
import cors from "cors";
import morgan from "morgan";

import petReadRoutes from "./pets/readRoutes.js";

const app = express();

app.use(express.json());
app.use(morgan("dev"));
app.use(cors({ origin: process.env.CLIENT_URL || "http://localhost:5173" }));

app.get("/api/health", (req, res) => res.json({ ok: true }));

// The 404 and error handlers must stay after every route.

app.use("/api/pets", petReadRoutes);

app.use((req, res) => {
  res.status(404).json({ error: { message: `Route not found: ${req.method} ${req.originalUrl}`, fields: {} } });
});

// Express treats a 4-argument middleware as the error handler.
app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status === 500) console.error(err);
  res.status(status).json({
    error: { message: status === 500 ? "Something went wrong" : err.message, fields: err.fields || {} },
  });
});

export default app;