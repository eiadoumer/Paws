// The public Swagger page for the whole team API (assembled by Kareem).
//
//   GET /api/docs               interactive Swagger UI: read and try every endpoint
//   GET /api/docs/openapi.json  the combined OpenAPI document
//
// Each API owner keeps their own definitions next to their code; this file only joins them.
// To add more endpoints, export { paths, components } from your module and list it in SOURCES.
import { Router } from "express";
import swaggerUi from "swagger-ui-express";

import { authOpenapi } from "../auth/openapi.js";
import { openapi as listingOpenapi } from "../pets/openapi.js";
import { petReadsOpenapi } from "./petReadsOpenapi.js";
import { shelterOpenapi } from "../shelters/openapi.js";
import { adoptionRequestOpenapi } from "../adoptionRequests/openapi.js";

// `tag` groups an owner's endpoints that do not name a tag themselves.
const SOURCES = [
  { owner: "Omar", spec: authOpenapi, tag: "Authentication" },
  { owner: "Eyad", spec: petReadsOpenapi, tag: "Pets" },
  { owner: "Shawki", spec: listingOpenapi, tag: "Pet listings" },
  { owner: "Kareem", spec: shelterOpenapi, tag: "Shelters" },
  { owner: "Kareem", spec: adoptionRequestOpenapi, tag: "Adoption requests" },
];

const TAGS = [
  { name: "Authentication", description: "Register and log in (Omar)" },
  { name: "Users", description: "The signed-in account (Omar)" },
  { name: "Pets", description: "Public pet browsing (Eyad)" },
  {
    name: "Pet listings",
    description: "Your own listings and dashboard (Shawki)",
  },
  { name: "Shelters", description: "Shelter profiles (Kareem)" },
  {
    name: "Adoption requests",
    description: "Sending and reviewing requests (Kareem)",
  },
];

const HTTP_METHODS = ["get", "post", "put", "patch", "delete"];

export function buildOpenapiDocument() {
  const document = {
    openapi: "3.0.3",
    info: {
      title: "Paws API",
      version: "1.0.0",
      description:
        "Pet adoption in Lebanon: CSC443 Phase 2 team API.\n\n" +
        "**To try a protected endpoint:** call `POST /api/auth/login` (or register), copy `accessToken` from the response, " +
        "click **Authorize** at the top and paste it. Endpoints marked with a lock need it.\n\n" +
        'Errors always look like `{ "error": { "message": "...", "fields": { "field": "..." } } }`.',
    },
    servers: [{ url: "/" }],
    // Every endpoint needs a login unless it says `security: []` (public).
    security: [{ bearerAuth: [] }],
    tags: TAGS,
    paths: {},
    components: {
      securitySchemes: {
        bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
      },
      schemas: {},
    },
  };

  for (const { owner, spec, tag } of SOURCES) {
    for (const [path, item] of Object.entries(spec.paths ?? {})) {
      const target = (document.paths[path] ??= {});
      for (const [key, value] of Object.entries(item)) {
        if (!HTTP_METHODS.includes(key)) {
          // Path-level fields such as shared `parameters`: the first definition is kept.
          target[key] ??= value;
          continue;
        }
        if (target[key])
          throw new Error(
            `Swagger: ${key.toUpperCase()} ${path} is documented twice (second time by ${owner}).`,
          );
        target[key] = value.tags ? value : { ...value, tags: [tag] };
      }
    }
    // Shared schemas (Error, Pet, ...) are defined by several owners; the first one is kept.
    for (const [name, schema] of Object.entries(spec.components?.schemas ?? {}))
      document.components.schemas[name] ??= schema;
  }

  return document;
}

export function createDocsRouter() {
  const document = buildOpenapiDocument();
  const router = Router();
  router.get("/openapi.json", (req, res) => res.json(document));
  router.use(
    "/",
    swaggerUi.serve,
    swaggerUi.setup(document, {
      customSiteTitle: "Paws API docs",
      // Keeps the pasted login token when the page is refreshed.
      swaggerOptions: { persistAuthorization: true },
    }),
  );
  return router;
}
