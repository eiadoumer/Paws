# Paws backend (Phase 2)

This folder will hold the Node.js + Express API and its connection to MongoDB.

## What is here so far

- `src/pets/`: Shawki's pet listing module (the Pet model, the create/edit/delete routes, input checks and their Swagger definitions). It is not connected to a server yet.
- `src/auth/`: Omar's users, register/login and JWT middleware, with tests in `test/` and Swagger definitions. Notes: `docs/phase2/omar-auth-module.md`.
- `src/app.js`, `src/index.js`, `package.json`, `.env.example`: a temporary server so the auth module can run and be tested. To be replaced by the shared Express app.

Run it: `npm install`, copy `.env.example` to `.env` and fill it in, then `npm run dev` (or `npm test`).

## Still to come

- The Express app, MongoDB connection, error handling and `.env.example` (Eyad)
- Shelters and adoption requests (Kareem)

Never commit a real `.env` file. It is ignored by Git on purpose.
