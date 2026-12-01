const response = (description, schema) => ({
  description,
  ...(schema ? { content: { "application/json": { schema } } } : {}),
});
const reference = (name) => ({ $ref: `#/components/schemas/${name}` });
const petInput = {
  type: "object",
  additionalProperties: false,
  properties: {
    name: { type: "string", minLength: 2, maxLength: 60 },
    species: {
      type: "string",
      enum: ["dog", "cat", "rabbit", "bird", "other"],
    },
    breed: { type: "string", maxLength: 80 },
    ageMonths: { type: "integer", minimum: 0, maximum: 600 },
    sex: { type: "string", enum: ["female", "male", "unknown"] },
    size: { type: "string", enum: ["small", "medium", "large"] },
    region: {
      type: "string",
      enum: [
        "beirut",
        "mount-lebanon",
        "north",
        "akkar",
        "beqaa",
        "baalbek-hermel",
        "south",
        "nabatieh",
      ],
    },
    description: { type: "string", minLength: 30, maxLength: 1200 },
    imageUrl: {
      type: "string",
      description:
        "Empty, /images/ path, HTTP(S) URL or a valid JPEG/PNG/WebP data URL up to 5 MB. Data URLs are decoded and re-encoded.",
    },
    vaccinated: { type: "boolean" },
    neutered: { type: "boolean" },
    traits: {
      type: "array",
      maxItems: 6,
      items: { type: "string", maxLength: 40 },
    },
  },
};
const protectedErrors = Object.fromEntries(
  [400, 401, 403, 404, 409, 413, 500].map((status) => [
    status,
    response("Error response", reference("Error")),
  ]),
);
const body = (schema) => ({
  required: true,
  content: { "application/json": { schema } },
});
const petResponse = { type: "object", properties: { data: reference("Pet") } };
export const openapi = {
  openapi: "3.0.3",
  info: {
    title: "Paws — Shawki listing and dashboard APIs",
    version: "1.0.0",
    description:
      "This document covers Shawki’s endpoints only. Kareem assembles the combined team Swagger API.",
  },
  servers: [{ url: "/" }],
  security: [{ bearerAuth: [] }],
  paths: {
    "/api/pets": {
      post: {
        summary: "Create your pet listing",
        requestBody: body(reference("CreatePet")),
        responses: {
          201: response("Created", petResponse),
          ...protectedErrors,
        },
      },
    },
    "/api/pets/mine": {
      get: {
        summary: "List only your own pets",
        parameters: [
          {
            in: "query",
            name: "limit",
            schema: { type: "integer", minimum: 1, maximum: 50, default: 12 },
          },
          {
            in: "query",
            name: "offset",
            schema: {
              type: "integer",
              minimum: 0,
              maximum: 100000,
              default: 0,
            },
          },
          {
            in: "query",
            name: "status",
            schema: {
              type: "string",
              enum: ["available", "pending", "adopted"],
            },
          },
        ],
        responses: {
          200: response("Own listings", {
            type: "object",
            properties: {
              data: { type: "array", items: reference("Pet") },
              meta: {
                type: "object",
                properties: {
                  total: { type: "integer" },
                  limit: { type: "integer" },
                  offset: { type: "integer" },
                },
              },
            },
          }),
          ...protectedErrors,
        },
      },
    },
    "/api/pets/{id}": {
      parameters: [
        {
          in: "path",
          name: "id",
          required: true,
          schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" },
        },
      ],
      patch: {
        summary: "Update your listing; protected fields cannot be set",
        requestBody: body(reference("PatchPet")),
        responses: {
          200: response("Updated", petResponse),
          ...protectedErrors,
        },
      },
      delete: {
        summary: "Delete your listing and its requests atomically",
        responses: {
          204: response("Deleted; no response body"),
          ...protectedErrors,
        },
      },
    },
    "/api/dashboard": {
      get: {
        summary: "Get counts belonging to the signed-in user",
        responses: {
          200: response("Summary", {
            type: "object",
            properties: {
              data: {
                type: "object",
                properties: Object.fromEntries(
                  [
                    "listings",
                    "available",
                    "pending",
                    "adopted",
                    "requestsSent",
                    "requestsReceived",
                    "awaitingReply",
                  ].map((x) => [x, { type: "integer", minimum: 0 }]),
                ),
              },
            },
          }),
          ...protectedErrors,
        },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
    },
    schemas: {
      CreatePet: {
        ...petInput,
        required: [
          "name",
          "species",
          "ageMonths",
          "sex",
          "size",
          "region",
          "description",
        ],
      },
      PatchPet: { ...petInput, minProperties: 1 },
      Pet: {
        type: "object",
        properties: {
          ...petInput.properties,
          id: { type: "string" },
          ownerId: { type: "string" },
          shelterId: { type: "string", nullable: true },
          status: { type: "string", enum: ["available", "pending", "adopted"] },
          isFeatured: { type: "boolean" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      Error: {
        type: "object",
        properties: {
          error: {
            type: "object",
            properties: {
              message: { type: "string" },
              fields: {
                type: "object",
                additionalProperties: { type: "string" },
              },
            },
          },
        },
      },
    },
  },
};
