import express from "express";
import cors from "cors";
import morgan from "morgan";

import { createListingRouters } from "./pets/router.js";
import { createAuthModule } from "./auth/index.js";
import { createPetModel } from "./pets/Pet.js";
import { createPetReadRouter } from "./pets/readRoutes.js";
import { createShelterModel } from "./shelters/Shelter.js";
import { createShelterRouter } from "./shelters/router.js";
import { createAdoptionRequestModel } from "./adoptionRequests/AdoptionRequest.js";
import { createAdoptionRequestRouter } from "./adoptionRequests/router.js";
import { createDocsRouter } from "./docs/swagger.js";
import { ApiError, errorHandler } from "./shared/errors.js";

// Builds the whole API. The database connection and secrets are passed in, so tests can use their own.
export function createApp({
  connection,
  jwtSecret,
  jwtExpiresIn,
  clientOrigins = ["http://localhost:5173"],
}) {
  const app = express();
  const auth = createAuthModule({ connection, jwtSecret, jwtExpiresIn });
  const Pet = createPetModel(connection);
  const Shelter = createShelterModel(connection);
  const AdoptionRequest = createAdoptionRequestModel(connection);

  app.disable("x-powered-by");
  app.use(cors({ origin: clientOrigins }));
  // 8mb leaves room for pet photos sent with a listing.
  app.use(express.json({ limit: "8mb" }));
  if (process.env.NODE_ENV !== "test") app.use(morgan("dev"));

  app.get("/api/health", (req, res) => res.json({ data: { status: "ok" } }));

  app.use("/api/auth", auth.routers.auth);
  app.use("/api/users", auth.routers.users);
  const listings = createListingRouters({
    connection,
    Pet,
    authenticate: auth.authenticate,
  });

  // Shawki's routes go first, so "/mine" is matched before the reader treats it as a pet id.
  app.use("/api/pets", listings.pets);
  app.use("/api/pets", createPetReadRouter({ Pet }));
  app.use("/api/dashboard", listings.dashboard);

  // Kareem: shelters and adoption requests.
  app.use(
    "/api/shelters",
    createShelterRouter({
      connection,
      Shelter,
      User: auth.User,
      authenticate: auth.authenticate,
    }),
  );
  app.use(
    "/api/adoption-requests",
    createAdoptionRequestRouter({
      connection,
      AdoptionRequest,
      Pet,
      User: auth.User,
      authenticate: auth.authenticate,
    }),
  );

  // Kareem: public Swagger page for the whole team API.
  app.use("/api/docs", createDocsRouter());

  // The 404 and error handlers must stay after every route.
  app.use((req, res, next) =>
    next(new ApiError(404, "This API route does not exist.")),
  );
  app.use(errorHandler);

  return { app, auth };
}
