// Swagger (OpenAPI 3) definitions for Kareem's adoption request endpoints.
// src/docs/swagger.js merges these `paths` and `components` into the team document.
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
const unauthorized = error(
  "Not logged in or session expired",
  "Log in to continue.",
);
const idParam = {
  in: "path",
  name: "id",
  required: true,
  description: "Adoption request ID (24 hex characters)",
  schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" },
};
const statusFilter = {
  in: "query",
  name: "status",
  schema: { type: "string", enum: ["pending", "approved", "rejected"] },
};

const person = (id, name, email, role) => ({
  id,
  name,
  email,
  phone: "+961 1 555 104",
  region: "beirut",
  role,
});
const exampleRequest = {
  id: "665f1c2e8b3a4d0012ab9001",
  petId: "665f1c2e8b3a4d0012ab5001",
  adopterId: "665f1c2e8b3a4d0012ab34cd",
  status: "pending",
  message:
    "I have a fenced garden and would love to meet Maple. I can provide daily walks.",
  createdAt: "2026-11-30T10:00:00.000Z",
  updatedAt: "2026-11-30T10:00:00.000Z",
  pet: { id: "665f1c2e8b3a4d0012ab5001", name: "Maple", status: "pending" },
  adopter: person(
    "665f1c2e8b3a4d0012ab34cd",
    "Alex Morgan",
    "alex@example.com",
    "adopter",
  ),
  owner: person(
    "665f1c2e8b3a4d0012ab0004",
    "Jordan Lee",
    "central@example.com",
    "shelter",
  ),
};

const STATUS_RULES =
  "**How a pet's status follows its requests:** `adopted` once a request is approved; " +
  "`pending` while at least one request is waiting for a reply; `available` otherwise. " +
  "Request and pet changes are saved together in one transaction.";

const one = (description) => ({
  description,
  ...json(
    { type: "object", properties: { data: ref("AdoptionRequest") } },
    { data: exampleRequest },
  ),
});
const list = (description) => ({
  description,
  ...json(
    {
      type: "object",
      properties: { data: { type: "array", items: ref("AdoptionRequest") } },
    },
    { data: [exampleRequest] },
  ),
});

export const adoptionRequestOpenapi = {
  paths: {
    "/api/adoption-requests": {
      post: {
        tags: ["Adoption requests"],
        summary: "Request to adopt a pet (adopter accounts)",
        description:
          "The adopter is always the signed-in user. Refused for your own pet, for an adopted pet, and when you already have a pending request for the same pet. " +
          STATUS_RULES,
        requestBody: {
          required: true,
          ...json(ref("CreateAdoptionRequest"), {
            petId: "665f1c2e8b3a4d0012ab5001",
            message: "I have a fenced garden and would love to meet Maple.",
          }),
        },
        responses: {
          201: one("Request sent; the pet becomes pending"),
          400: error(
            "Validation failed or an extra field (e.g. adopterId) was sent",
            "Check the highlighted fields.",
          ),
          401: unauthorized,
          403: error(
            "Own pet, or not an adopter account",
            "You cannot request your own pet.",
          ),
          404: error("No such pet", "Pet not found."),
          409: error(
            "Pet already adopted, or you already have a pending request for it",
            "You already have a pending request for Maple.",
          ),
        },
      },
    },
    "/api/adoption-requests/sent": {
      get: {
        tags: ["Adoption requests"],
        summary: "Requests you sent",
        description:
          "Newest first. Only ever returns the signed-in user's requests.",
        parameters: [statusFilter],
        responses: {
          200: list("Your sent requests"),
          400: error("Invalid status filter", "Invalid status filter."),
          401: unauthorized,
        },
      },
    },
    "/api/adoption-requests/received": {
      get: {
        tags: ["Adoption requests"],
        summary: "Requests received for your pets",
        description:
          "Newest first. Only requests for pets the signed-in user owns.",
        parameters: [statusFilter],
        responses: {
          200: list("Requests for your listings"),
          400: error("Invalid status filter", "Invalid status filter."),
          401: unauthorized,
        },
      },
    },
    "/api/adoption-requests/{id}/status": {
      parameters: [idParam],
      patch: {
        tags: ["Adoption requests"],
        summary: "Approve or reject a request (the pet's owner only)",
        description:
          "Only a `pending` request can be reviewed. **Approving** marks the pet `adopted` and rejects every other pending request for that pet. **Rejecting** makes the pet `available` again if no other request is waiting. " +
          STATUS_RULES,
        requestBody: {
          required: true,
          ...json(ref("ReviewAdoptionRequest"), { status: "approved" }),
        },
        responses: {
          200: one("The reviewed request, with the pet's new status"),
          400: error(
            "Status must be approved or rejected",
            "Check the highlighted fields.",
          ),
          401: unauthorized,
          403: error(
            "Not the pet's owner",
            "Only the pet's owner can approve or reject this request.",
          ),
          404: error("No such request", "Adoption request not found."),
          409: error("Already decided", "This request was already approved."),
        },
      },
    },
    "/api/adoption-requests/{id}": {
      parameters: [idParam],
      delete: {
        tags: ["Adoption requests"],
        summary: "Cancel a request you sent (adopter only)",
        description:
          "Cancels a `pending` request or removes a `rejected` one. An `approved` request is the record of the adoption and cannot be deleted. " +
          STATUS_RULES,
        responses: {
          204: { description: "Deleted; no response body" },
          400: error("Malformed ID", "Invalid request ID."),
          401: unauthorized,
          403: error(
            "Not your request",
            "You can only cancel requests you sent.",
          ),
          404: error("No such request", "Adoption request not found."),
          409: error(
            "Approved requests stay",
            "An approved adoption cannot be cancelled.",
          ),
        },
      },
    },
  },
  components: {
    schemas: {
      PublicPerson: {
        type: "object",
        description:
          "One side of a request. Contact details are shared so the adopter and owner can arrange a meeting. Never contains passwords.",
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          email: { type: "string", format: "email" },
          phone: { type: "string" },
          region: { type: "string" },
          role: { type: "string", enum: ["adopter", "shelter"] },
        },
      },
      AdoptionRequest: {
        type: "object",
        properties: {
          id: { type: "string" },
          petId: { type: "string" },
          adopterId: { type: "string" },
          status: { type: "string", enum: ["pending", "approved", "rejected"] },
          message: { type: "string" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
          pet: { allOf: [ref("Pet")], nullable: true },
          adopter: ref("PublicPerson"),
          owner: { allOf: [ref("PublicPerson")], nullable: true },
        },
      },
      CreateAdoptionRequest: {
        type: "object",
        additionalProperties: false,
        required: ["petId", "message"],
        properties: {
          petId: { type: "string", pattern: "^[a-fA-F0-9]{24}$" },
          message: { type: "string", minLength: 10, maxLength: 1000 },
        },
      },
      ReviewAdoptionRequest: {
        type: "object",
        additionalProperties: false,
        required: ["status"],
        properties: {
          status: { type: "string", enum: ["approved", "rejected"] },
        },
      },
    },
  },
};
