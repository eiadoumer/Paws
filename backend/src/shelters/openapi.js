// Swagger (OpenAPI 3) definitions for Kareem's shelter endpoints.
// src/docs/swagger.js merges these `paths` and `components` into the team document.
import { REGIONS } from "../shared/constants.js";

const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema, example) => ({
  content: { "application/json": { schema, ...(example ? { example } : {}) } },
});
const error = (description, message) => ({
  description,
  ...json(
    ref("Error"),
    message ? { error: { message, fields: {} } } : undefined,
  ),
});
const idParam = {
  in: "path",
  name: "id",
  required: true,
  description: "Shelter ID (24 hex characters)",
  schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" },
};

const exampleShelter = {
  id: "665f1c2e8b3a4d0012ab0001",
  ownerId: "665f1c2e8b3a4d0012ab34cd",
  name: "Central Paws Rescue",
  region: "beirut",
  address: "12 Kindness Street, Hamra, Beirut",
  phone: "+961 1 555 104",
  email: "central@example.com",
  description: "A community rescue helping dogs, cats and birds find homes.",
  openingHours: ["Monday–Friday: 10:00–17:00", "Saturday: 10:00–14:00"],
  adoptionPolicy: "Send a request through the pet details page.",
  imageUrl: "/images/shelters/Animal-shelter.jpg",
  imageAlt: "Central Paws Rescue animal shelter",
  establishedYear: 2018,
  adoptablePetCount: 3,
  createdAt: "2026-11-30T10:00:00.000Z",
  updatedAt: "2026-11-30T10:00:00.000Z",
};

const editableFields = {
  name: { type: "string", minLength: 2, maxLength: 100 },
  region: {
    type: "string",
    enum: REGIONS,
    description:
      "Changing it also changes the account's region and the region of every pet of this shelter.",
  },
  address: { type: "string", minLength: 3, maxLength: 200 },
  phone: { type: "string", minLength: 3, maxLength: 30 },
  email: { type: "string", format: "email", maxLength: 254 },
  description: { type: "string", maxLength: 2000 },
  openingHours: {
    type: "array",
    maxItems: 10,
    items: { type: "string", maxLength: 80 },
  },
  adoptionPolicy: { type: "string", maxLength: 1500 },
  imageUrl: {
    type: "string",
    description:
      "Empty, an /images/ path, an HTTP(S) URL or a JPEG/PNG/WebP data URL up to 5 MB.",
  },
  imageAlt: { type: "string", maxLength: 150 },
  establishedYear: { type: "integer", minimum: 1900, nullable: true },
};

const shelterResponse = (description) => ({
  description,
  ...json(
    { type: "object", properties: { data: ref("Shelter") } },
    { data: exampleShelter },
  ),
});

export const shelterOpenapi = {
  paths: {
    "/api/shelters": {
      get: {
        tags: ["Shelters"],
        summary: "List shelters",
        security: [],
        parameters: [
          {
            in: "query",
            name: "region",
            schema: { type: "string", enum: REGIONS },
          },
          {
            in: "query",
            name: "search",
            description: "Matches the shelter name or address",
            schema: { type: "string" },
          },
          {
            in: "query",
            name: "limit",
            schema: { type: "integer", minimum: 1, maximum: 50, default: 12 },
          },
          {
            in: "query",
            name: "offset",
            schema: { type: "integer", minimum: 0, default: 0 },
          },
        ],
        responses: {
          200: {
            description: "A page of shelters, sorted by name",
            ...json(
              {
                type: "object",
                properties: {
                  data: { type: "array", items: ref("Shelter") },
                  meta: ref("PageMeta"),
                },
              },
              {
                data: [exampleShelter],
                meta: { total: 1, limit: 12, offset: 0 },
              },
            ),
          },
          400: error("Invalid region, limit or offset", "Invalid region."),
        },
      },
      post: {
        tags: ["Shelters"],
        summary: "Create a shelter for your shelter account",
        description:
          "Shelter accounts already get a shelter when they register. This is only for a shelter account that has none (for example after deleting it). The shelter is linked to the signed-in account; `email` defaults to the account's email.",
        requestBody: {
          required: true,
          ...json(ref("CreateShelter"), {
            name: "Fresh Start Shelter",
            region: "south",
            address: "1 Harbour Road, Tyre",
            phone: "+961 7 555 000",
          }),
        },
        responses: {
          201: shelterResponse("Shelter created"),
          400: error("Validation failed", "Check the highlighted fields."),
          401: error("Not logged in", "Log in to continue."),
          403: error(
            "Not a shelter account",
            "Only shelter accounts can create a shelter.",
          ),
          409: error(
            "The account already has a shelter",
            "Your account already has a shelter.",
          ),
        },
      },
    },
    "/api/shelters/{id}": {
      parameters: [idParam],
      get: {
        tags: ["Shelters"],
        summary: "Get one shelter",
        description:
          "To list the shelter's pets use `GET /api/pets?shelterId={id}`.",
        security: [],
        responses: {
          200: shelterResponse("The shelter"),
          400: error("Malformed ID", "Invalid shelter ID."),
          404: error("No such shelter", "Shelter not found."),
        },
      },
      patch: {
        tags: ["Shelters"],
        summary: "Edit your shelter (owner only)",
        requestBody: {
          required: true,
          ...json(ref("PatchShelter"), {
            openingHours: ["Monday–Friday: 09:00–16:00"],
            adoptionPolicy: "Meetings are by appointment.",
          }),
        },
        responses: {
          200: shelterResponse("Updated shelter"),
          400: error("Validation failed or a protected field was sent"),
          401: error("Not logged in", "Log in to continue."),
          403: error(
            "Not your shelter",
            "You can only change your own shelter.",
          ),
          404: error("No such shelter", "Shelter not found."),
        },
      },
      delete: {
        tags: ["Shelters"],
        summary: "Delete your shelter (owner only, once it has no listings)",
        description:
          "Clears the account's `shelterId`, so the account can create a new shelter with POST.",
        responses: {
          204: { description: "Deleted; no response body" },
          401: error("Not logged in", "Log in to continue."),
          403: error(
            "Not your shelter",
            "You can only change your own shelter.",
          ),
          404: error("No such shelter", "Shelter not found."),
          409: error(
            "The shelter still has pet listings",
            "This shelter still has 2 pet listings. Delete them first.",
          ),
        },
      },
    },
  },
  components: {
    schemas: {
      Shelter: {
        type: "object",
        properties: {
          id: { type: "string" },
          ownerId: {
            type: "string",
            description: "The shelter account that manages it",
          },
          ...editableFields,
          adoptablePetCount: {
            type: "integer",
            description: "Pets of this shelter that are not adopted yet",
          },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      CreateShelter: {
        type: "object",
        additionalProperties: false,
        required: ["name", "region", "address", "phone"],
        properties: editableFields,
      },
      PatchShelter: {
        type: "object",
        additionalProperties: false,
        minProperties: 1,
        properties: editableFields,
      },
      PageMeta: {
        type: "object",
        properties: {
          total: { type: "integer" },
          limit: { type: "integer" },
          offset: { type: "integer" },
        },
      },
    },
  },
};
