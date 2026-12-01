// Swagger definitions for Eyad's public pet-reading routes (src/pets/readRoutes.js).
// Drafted by Kareem from that code for the combined document. Eyad: please check them,
// and move this file into src/pets/ if you prefer.
import { REGIONS } from "../shared/constants.js";
import { SIZES, SPECIES } from "../pets/validation.js";

const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const errorResponse = (description) => ({
  description,
  content: { "application/json": { schema: ref("Error") } },
});
const query = (name, schema, description) => ({
  in: "query",
  name,
  schema,
  ...(description ? { description } : {}),
});

export const petReadsOpenapi = {
  paths: {
    "/api/pets": {
      get: {
        tags: ["Pets"],
        summary: "List and filter pets (public)",
        security: [],
        parameters: [
          query("species", { type: "string", enum: SPECIES }),
          query("size", { type: "string", enum: SIZES }),
          query("region", { type: "string", enum: REGIONS }),
          query("status", {
            type: "string",
            enum: ["available", "pending", "adopted"],
          }),
          query(
            "age",
            { type: "string", enum: ["baby", "young", "adult", "senior"] },
            "baby 0–11 months, young 12–35, adult 36–95, senior 96+",
          ),
          query("search", { type: "string" }, "Matches the pet name or breed"),
          query(
            "shelterId",
            { type: "string", pattern: "^[a-fA-F0-9]{24}$" },
            "Only pets of this shelter",
          ),
          query(
            "featured",
            { type: "string", enum: ["true"] },
            "Only featured pets",
          ),
          query("limit", {
            type: "integer",
            minimum: 1,
            maximum: 50,
            default: 12,
          }),
          query("offset", { type: "integer", minimum: 0, default: 0 }),
        ],
        responses: {
          200: {
            description: "A page of pets, newest first",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    data: { type: "array", items: ref("Pet") },
                    meta: ref("PageMeta"),
                  },
                },
              },
            },
          },
          400: errorResponse("Invalid filter, limit or offset"),
        },
      },
    },
    "/api/pets/{id}": {
      get: {
        tags: ["Pets"],
        summary: "Get one pet (public)",
        security: [],
        responses: {
          200: {
            description: "The pet",
            content: {
              "application/json": {
                schema: { type: "object", properties: { data: ref("Pet") } },
              },
            },
          },
          400: errorResponse("Malformed ID"),
          404: errorResponse("No such pet"),
        },
      },
    },
  },
  components: { schemas: {} },
};
