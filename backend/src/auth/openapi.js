// Swagger (OpenAPI 3) definitions for the authentication and user endpoints.
// Merge `paths` and `components` into the combined team document.
const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema, example) => ({
  content: { "application/json": { schema, ...(example ? { example } : {}) } },
});
const error = (description, example) => ({
  description,
  ...json(ref("Error"), example),
});
const REGIONS = [
  "beirut",
  "mount-lebanon",
  "north",
  "akkar",
  "beqaa",
  "baalbek-hermel",
  "south",
  "nabatieh",
];

const exampleUser = {
  id: "665f1c2e8b3a4d0012ab34cd",
  name: "Alex Morgan",
  email: "alex@example.com",
  role: "adopter",
  region: "beirut",
  shelterId: null,
  phone: "",
  bio: "",
  createdAt: "2026-11-30T10:00:00.000Z",
  updatedAt: "2026-11-30T10:00:00.000Z",
};
const exampleSession = {
  data: {
    user: exampleUser,
    accessToken: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    tokenType: "Bearer",
    expiresAt: "2026-11-30T12:00:00.000Z",
  },
};
const unauthorized = error("Missing, invalid or expired token", {
  error: { message: "Your session has expired. Please log in again." },
});

export const authOpenapi = {
  paths: {
    "/api/auth/register": {
      post: {
        tags: ["Authentication"],
        summary: "Create an adopter or shelter account and log in",
        security: [],
        description:
          "Shelter accounts must include `shelter`; the shelter profile is created together with the account. The email is stored trimmed and lowercased and must be unique.",
        requestBody: {
          required: true,
          ...json(ref("RegisterInput"), {
            name: "Jordan Lee",
            email: "central@example.com",
            password: "PawsDemo123",
            role: "shelter",
            region: "mount-lebanon",
            shelter: {
              name: "Central Paws Rescue",
              address: "12 Kindness Lane, Jounieh",
              phone: "+961 9 555 010",
              description: "A community rescue.",
            },
          }),
        },
        responses: {
          201: {
            description: "Account created; the response also logs the user in",
            ...json(ref("Session"), exampleSession),
          },
          400: error("Validation failed", {
            error: {
              message: "Check the highlighted fields.",
              fields: { password: "Use at least one letter and one number." },
            },
          }),
          409: error("Email already registered", {
            error: {
              message: "An account with this email already exists.",
              fields: { email: "This email is already registered." },
            },
          }),
          500: error("Unexpected server error"),
        },
      },
    },
    "/api/auth/login": {
      post: {
        tags: ["Authentication"],
        summary: "Log in with email and password",
        security: [],
        requestBody: {
          required: true,
          ...json(ref("LoginInput"), {
            email: "alex@example.com",
            password: "PawsDemo123",
          }),
        },
        responses: {
          200: {
            description: "Logged in",
            ...json(ref("Session"), exampleSession),
          },
          400: error("Email or password missing"),
          401: error("Wrong email or password (the same message for both)", {
            error: { message: "Email or password is incorrect." },
          }),
        },
      },
    },
    "/api/users/me": {
      get: {
        tags: ["Users"],
        summary: "Get the signed-in account",
        responses: {
          200: {
            description: "The account",
            ...json(
              { type: "object", properties: { data: ref("User") } },
              { data: exampleUser },
            ),
          },
          401: unauthorized,
        },
      },
      patch: {
        tags: ["Users"],
        summary: "Update your profile or change your password",
        description:
          "Send any of `name`, `region`, `phone`, `bio`. To change the password send both `currentPassword` and `newPassword`; this logs out every other session and returns a new token in `session`. `email`, `role` and `shelterId` cannot be changed. Shelter accounts change their region on the shelter profile.",
        requestBody: {
          required: true,
          ...json(ref("ProfileUpdate"), {
            name: "Alex M.",
            bio: "Looking for a calm cat.",
          }),
        },
        responses: {
          200: {
            description: "Updated account",
            ...json({
              type: "object",
              properties: { data: ref("User"), session: ref("TokenInfo") },
            }),
          },
          400: error("Validation failed or wrong current password"),
          401: unauthorized,
        },
      },
      delete: {
        tags: ["Users"],
        summary: "Delete your account and its linked data",
        description:
          "Requires the password. Removes, in one transaction: the account, its shelter profile, its pet listings, adoption requests it sent and adoption requests for its listings.",
        requestBody: {
          required: true,
          ...json(
            {
              type: "object",
              required: ["password"],
              properties: { password: { type: "string", format: "password" } },
            },
            { password: "PawsDemo123" },
          ),
        },
        responses: {
          204: { description: "Account deleted" },
          400: error("Password missing or incorrect"),
          401: unauthorized,
        },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
    },
    schemas: {
      User: {
        type: "object",
        properties: {
          id: { type: "string", example: exampleUser.id },
          name: { type: "string" },
          email: { type: "string", format: "email" },
          role: { type: "string", enum: ["adopter", "shelter"] },
          region: { type: "string", enum: REGIONS },
          shelterId: {
            type: "string",
            nullable: true,
            description: "Set for shelter accounts",
          },
          phone: { type: "string" },
          bio: { type: "string" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      TokenInfo: {
        type: "object",
        properties: {
          accessToken: {
            type: "string",
            description: 'Send as "Authorization: Bearer <token>"',
          },
          tokenType: { type: "string", enum: ["Bearer"] },
          expiresAt: { type: "string", format: "date-time" },
        },
      },
      Session: {
        type: "object",
        properties: {
          data: {
            allOf: [
              ref("TokenInfo"),
              { type: "object", properties: { user: ref("User") } },
            ],
          },
        },
      },
      RegisterInput: {
        type: "object",
        additionalProperties: false,
        required: ["name", "email", "password", "role", "region"],
        properties: {
          name: { type: "string", minLength: 2, maxLength: 80 },
          email: { type: "string", format: "email", maxLength: 254 },
          password: {
            type: "string",
            format: "password",
            minLength: 8,
            maxLength: 72,
            description: "At least one letter and one number",
          },
          role: { type: "string", enum: ["adopter", "shelter"] },
          region: { type: "string", enum: REGIONS },
          phone: { type: "string", maxLength: 30 },
          bio: { type: "string", maxLength: 500 },
          shelter: {
            type: "object",
            additionalProperties: false,
            required: ["name", "address", "phone"],
            description: "Required when role is shelter; not allowed otherwise",
            properties: {
              name: { type: "string", minLength: 2, maxLength: 100 },
              address: { type: "string", minLength: 3, maxLength: 200 },
              phone: { type: "string", minLength: 3, maxLength: 30 },
              description: { type: "string", maxLength: 1200 },
            },
          },
        },
      },
      LoginInput: {
        type: "object",
        additionalProperties: false,
        required: ["email", "password"],
        properties: {
          email: { type: "string", format: "email" },
          password: { type: "string", format: "password" },
        },
      },
      ProfileUpdate: {
        type: "object",
        additionalProperties: false,
        minProperties: 1,
        properties: {
          name: { type: "string", minLength: 2, maxLength: 80 },
          region: { type: "string", enum: REGIONS },
          phone: { type: "string", maxLength: 30 },
          bio: { type: "string", maxLength: 500 },
          currentPassword: { type: "string", format: "password" },
          newPassword: {
            type: "string",
            format: "password",
            minLength: 8,
            maxLength: 72,
          },
        },
      },
      Error: {
        type: "object",
        properties: {
          error: {
            type: "object",
            required: ["message"],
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
