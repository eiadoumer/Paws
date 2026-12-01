# Paws backend (Phase 2)

The Node.js + Express API and its connection to MongoDB Atlas.

## What is here

- `src/server.js`: loads `.env`, connects to MongoDB and starts the API (Eyad).
- `src/app.js`: the Express app, which puts CORS, JSON, logging, every route group, the 404 handler and the error handler in order (Eyad).
- `src/pets/`: pets. The Pet model, create/edit/delete routes, input checks and Swagger definitions are Shawki's. `readRoutes.js` (`GET /api/pets`, `GET /api/pets/:id`) is Eyad's.
- `src/auth/`: users, register/login and the JWT `authenticate` middleware, with tests in `test/` (Omar). Notes: `docs/phase2/omar-auth-module.md`.
- `src/shared/`: the error type and handler every module uses, and the allowed values.
- `src/seed.js`: fills an empty `pets` collection with the Phase 1 pets (`npm run seed`).

## Run it

1. `npm install`
2. Copy `.env.example` to `.env` and fill it in.
3. `npm run dev`: the API runs on http://localhost:5000/api.

`npm test` runs the auth tests. `npm run dev:memory` runs the API on a throwaway in-memory database.

## Still to come

- Shawki's create/edit/delete pet routes mounted in `app.js` (Eyad)
- Shelters and adoption requests (Kareem)

Never commit a real `.env` file. It is ignored by Git on purpose.
