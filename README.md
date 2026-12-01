# Paws: Pet Adoption Network

Paws helps people in Lebanon adopt pets. Visitors browse and filter pets and shelters. Adopters send adoption requests, and pet owners and shelters list pets and approve or decline requests from their dashboard.

It is a full-stack app: a **React** frontend, a **Node.js + Express** REST API, and a **MongoDB Atlas** database, with JWT login and bcrypt-hashed passwords. CSC443 group project, Phases 1 and 2.

## Team

Eyad Oumar · Omar Bacha · Kareem Mobayed · Shawki EL Ghandour ([who built what](#team-contributions))

## Links

| | |
|---|---|
| Live website (Vercel) | https://paws-dusky-seven.vercel.app |
| Live API (Render) | https://paws-api-bwry.onrender.com/api |
| API docs (Swagger, try every endpoint) | https://paws-api-bwry.onrender.com/api/docs |
| Code | https://github.com/eiadoumer/Paws |

The API runs on Render's free plan, which sleeps after 15 minutes without visitors. The first request after that can take about a minute while it wakes up.

## Topic and data

**Assigned topic:** Pet Adoption Network. The four data entities are stored as MongoDB collections:

| Collection | Main fields | Links |
|---|---|---|
| `users` | name, email (unique), passwordHash, role (`adopter` or `shelter`), region, phone, bio | `shelterId` → shelters |
| `shelters` | name, region, address, phone, email, description, openingHours, adoptionPolicy, image | `ownerId` → users (one shelter per account) |
| `pets` | name, species, breed, ageMonths, sex, size, region, description, image, vaccinated, neutered, traits, status (`available`, `pending`, `adopted`), isFeatured | `ownerId` → users, `shelterId` → shelters |
| `adoptionrequests` | message, status (`pending`, `approved`, `rejected`) | `petId` → pets, `adopterId` → users |

- **Ownership:** every pet belongs to the user who listed it (`ownerId`). Only that user can edit or delete it, or answer its requests.
- **Pet status follows its requests:** a waiting request makes the pet `pending`, and an approved one makes it `adopted` (and declines the others). These changes run in MongoDB transactions, so a pet and its requests never disagree.
- **Indexes** speed up the pet filters (species, region, status), "my listings" (ownerId), and enforce one shelter per account and one pending request per adopter per pet.
- Regions are Lebanon's 8 governorates.

## Run it locally

You need [Node.js](https://nodejs.org/) 20 or newer, and a MongoDB database. A free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster works; add your IP under **Network Access**.

```bash
git clone https://github.com/eiadoumer/Paws.git
cd Paws
```

### 1. Backend (`backend/`)

```bash
cd backend
npm install
cp .env.example .env      # then fill in the values below
npm run seed              # adds the demo data (safe to run again)
npm run dev               # API on http://localhost:5000/api
```

| Variable in `backend/.env` | What it is |
|---|---|
| `MONGODB_URI` | Atlas connection string, ending in `/paws?...` |
| `JWT_SECRET` | A long random string that signs login tokens. Generate one with `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `JWT_EXPIRES_IN` | How long a login lasts, for example `2h` |
| `CLIENT_URL` | Frontend address(es) allowed by CORS, comma-separated, for example `http://localhost:5173` |
| `PORT` | Optional, defaults to `5000` |

Other commands: `npm test` runs the 40 API tests on a temporary in-memory database (no real data is touched), and `npm run dev:memory` runs the API on a throwaway database without Atlas.

### 2. Frontend (`frontend/`)

In a second terminal:

```bash
cd frontend
npm install
npm run dev               # website on http://localhost:5173
```

The frontend calls `http://localhost:5000/api` by default. To use another API, set `VITE_API_URL` in `frontend/.env.local` (see `.env.example`). Other commands: `npm run build`, `npm run lint`.

### Demo accounts

After `npm run seed` (and on the live site), these accounts exist. They all use the password **`PawsDemo123!`**.

| Email | Role |
|---|---|
| `alex@example.com` | Adopter, with sent requests and a few listings |
| `central@example.com` | Shelter account of Central Paws Rescue, with listings and received requests |
| `north@example.com`, `south@example.com` | The other two shelters |

## API documentation

All endpoints are under `/api`. The full interactive reference, with request and response examples, is the Swagger page at [`/api/docs`](https://paws-api-bwry.onrender.com/api/docs).

**Logging in:** `POST /api/auth/login` (or register) returns an `accessToken`. Send it on protected endpoints (🔒) as the header `Authorization: Bearer <token>`. Tokens expire after `JWT_EXPIRES_IN`.

**Response format:**
- One item: `{ "data": { ... } }`
- A list: `{ "data": [ ... ], "meta": { "total": 18, "limit": 12, "offset": 0 } }`
- An error: `{ "error": { "message": "Check the highlighted fields.", "fields": { "email": "This email is already registered." } } }`

Ids are strings named `id`, dates are ISO strings, and passwords are never returned.

**Status codes:** `400` invalid input (with `fields`) · `401` not logged in or session expired · `403` not your item or wrong role · `404` not found · `409` conflict (email taken, request already pending, pet already adopted) · `413` body too large · `500` unexpected error (no internal details).

### Authentication and users (Omar)

| Method | Path | Auth | Body | Success |
|---|---|---|---|---|
| POST | `/auth/register` | | `name, email, password, role, region`, optional `phone, bio`. Shelter accounts also send `shelter: { name, address, phone, description? }` | `201 { data: { user, accessToken, tokenType, expiresAt } }`. The user is logged in straight away; a shelter account's shelter is created at the same time. |
| POST | `/auth/login` | | `email, password` | `200`, same as register. A wrong email or password both give the same `401`. |
| GET | `/users/me` | 🔒 | | `200 { data: user }` |
| PATCH | `/users/me` | 🔒 | Any of `name, region, phone, bio`; or `currentPassword` + `newPassword` | `200 { data: user }`. A password change logs out other devices and returns a new token in `session`. |
| DELETE | `/users/me` | 🔒 | `password` | `204`. Deletes the account and its shelter, pets and requests. |

Passwords need 8–72 characters with a letter and a number, and are stored only as a bcrypt hash.

### Pets (Eyad: reading · Shawki: listing)

| Method | Path | Auth | Body / query | Success |
|---|---|---|---|---|
| GET | `/pets` | | Query: `species`, `size`, `region`, `status`, `age` (`baby`, `young`, `adult`, `senior`), `search` (name or breed), `shelterId`, `featured=true`, `limit` (1–50, default 12), `offset` | `200` list of pets, newest first |
| GET | `/pets/:id` | | | `200 { data: pet }`, `400` malformed id, `404` not found |
| GET | `/pets/mine` | 🔒 | Query: `status`, `limit`, `offset` | `200` your own listings |
| POST | `/pets` | 🔒 | `name, species, ageMonths, sex, size, region, description` (30–1200 characters), optional `breed, imageUrl, vaccinated, neutered, traits` | `201 { data: pet }`. The owner comes from the token. A shelter account's pets get its shelter and region. |
| PATCH | `/pets/:id` | 🔒 owner | Any of the fields above | `200 { data: pet }`, `403` if it isn't yours |
| DELETE | `/pets/:id` | 🔒 owner | | `204`. Its adoption requests are deleted too. |
| GET | `/dashboard` | 🔒 | | `200` counts for the dashboard: listings by status, requests sent, received and awaiting a reply |

`imageUrl` accepts a path from the site's images, an `https://` link, or an uploaded JPEG, PNG or WebP (up to 5 MB, sent as a `data:` URL).

### Shelters (Kareem)

| Method | Path | Auth | Body / query | Success |
|---|---|---|---|---|
| GET | `/shelters` | | Query: `region`, `search` (name or address), `limit`, `offset` | `200` list, each with `adoptablePetCount` |
| GET | `/shelters/:id` | | | `200 { data: shelter }`, `404` not found |
| POST | `/shelters` | 🔒 shelter account | `name, region, address, phone`, optional `email, description, openingHours, adoptionPolicy, imageUrl, imageAlt, establishedYear` | `201`. Only for a shelter account that has no shelter yet. |
| PATCH | `/shelters/:id` | 🔒 owner | Any of the fields above | `200`. Changing the region also updates the account's and its pets' region. |
| DELETE | `/shelters/:id` | 🔒 owner | | `204`, or `409` while it still has pet listings |

### Adoption requests (Kareem)

| Method | Path | Auth | Body / query | Success |
|---|---|---|---|---|
| POST | `/adoption-requests` | 🔒 adopter | `petId, message` (10–1000 characters) | `201`. Not for your own pet or an adopted one, and only one pending request per pet. |
| GET | `/adoption-requests/sent` | 🔒 | Query: `status` | `200` requests you sent, with the pet and the owner's contact details |
| GET | `/adoption-requests/received` | 🔒 | Query: `status` | `200` requests for your pets, with the adopter's contact details |
| PATCH | `/adoption-requests/:id/status` | 🔒 pet owner | `status`: `approved` or `rejected` | `200`. Approving marks the pet adopted and declines its other pending requests. |
| DELETE | `/adoption-requests/:id` | 🔒 adopter | | `204`. Cancels a pending or rejected request; approved ones are kept. |

### Other

| Method | Path | What it does |
|---|---|---|
| GET | `/health` | `{ "data": { "status": "ok" } }` when the API is running |
| GET | `/docs` | Swagger UI. The raw OpenAPI document is at `/docs/openapi.json`. |

## Screenshots

| Home | Pet List with filters |
|---|---|
| ![Home page](docs/screenshots/home.png) | ![Pet list filtered to large dogs](docs/screenshots/pet-list-filtered.png) |
| **Pet Details** | **Shelter Details** |
| ![Pet details page](docs/screenshots/pet-details.png) | ![Shelter details page](docs/screenshots/shelter-details.png) |
| **Dashboard** | **Add a pet** |
| ![Dashboard with listings](docs/screenshots/dashboard.png) | ![Form to list a new pet](docs/screenshots/pet-form-add.png) |
| **Register** | **Dark mode** |
| ![Register form](docs/screenshots/register.png) | ![Pet list in dark mode](docs/screenshots/pet-list-dark.png) |

<img src="docs/screenshots/pet-list-mobile.png" alt="Pet list on a phone screen" width="260">

## Team contributions

| Member | Phase 1 (React frontend) | Phase 2 (backend and integration) |
|---|---|---|
| **Eyad Oumar** | Pet List with URL filters, Register form, Navbar, Footer, dark mode, Not Found page, shared constants and mock data | Express server and app setup, MongoDB Atlas connection, middleware (JSON, logging, CORS, central errors), pet reading API with filters and pagination, seed script, combining everyone's modules into one API, connecting Pet List, Register, Pet Details and the shelter pages to the API, adoption request form, deployment on Render and Vercel, README |
| **Omar Bacha** | Home page, Login page, shared data provider | User model, register and login, bcrypt hashing, JWT issuing and the `authenticate` middleware, `/users/me`, shared login state (`useAuth`), Login, Navbar and Home connected to the API, 28 auth tests |
| **Kareem Mobayed** | Pet Details page, Shelter Details page | Shelter and AdoptionRequest models, shelter CRUD, the adoption request workflow with transactions, the combined Swagger page, 12 tests |
| **Shawki EL Ghandour** | Dashboard, Add/Edit pet form | Pet model and validation (including photo checks), create, edit and delete with ownership checks, "my listings" and dashboard counts, the frontend API client, Dashboard and Add/Edit pet form on the API |

## Challenges and how we solved them

- **Four people's backend code in one server.** Each module was built separately, so they disagreed on ports, settings and error classes. We agreed one response and error format early, gave every module a "create it with this database connection" function, and mounted them all in one `app.js`. One shared `ApiError` class means every module's error messages reach the user.
- **Route order.** `GET /pets/mine` was being caught by `GET /pets/:id` as if "mine" were an id. The listing routes are now mounted before the reader.
- **Keeping data consistent.** Approving a request must update the request, decline the others and mark the pet adopted, all at once. These run in MongoDB transactions, and unique indexes stop duplicate shelters or duplicate pending requests even when two clicks arrive together.
- **Seeding linked data.** Phase 1 used ids like `user-004`, while MongoDB needs ObjectIds. The seed turns them into fixed ObjectIds (`a000…0004`), so pets, users, shelters and requests stay linked, and running it twice adds nothing.
- **Fast-changing filters.** Quick filter changes could let an old, slow response overwrite a newer one. Each request is cancelled with an `AbortController` when the filters change.
- **Deployment.** Render's changing IPs needed Atlas to allow all addresses; the frontend's API address must include `/api` and needs a rebuild after changing; and opening `/pets` directly gave a 404 on Vercel until `vercel.json` sent every path to the React app.
- **Secrets.** `JWT_SECRET` and the database password live only in `.env` and Render's settings, never in Git, with a different secret in production.

## Project structure

```
frontend/                 React + Vite + Tailwind website
  src/pages/              one file per page
  src/components/         shared pieces (Navbar, PetCard, FilterBar, ...)
  src/context/            login state (AuthProvider) and dashboard data
  src/api/, src/hooks/    API client and data-loading hooks
backend/                  Node.js + Express API
  src/server.js           loads settings, connects to MongoDB, starts the API
  src/app.js              middleware and routes, in order
  src/auth/  src/pets/  src/shelters/  src/adoptionRequests/
                          one folder per area: model, routes, checks, Swagger
  src/seed.js, seedData.js
                          demo data loader
  test/                   API tests
docs/screenshots/         pictures used in this README
```
