# Paws Phase 2: authentication and users

**Omar Bacha**: User model, register/login, JWT middleware, `/api/users/me`, the shared
login state in the frontend, Navbar, and Home's featured pets.

## What is in this branch

| Where | What |
|---|---|
| `backend/src/auth/User.js` | The User model (the only one; please don't add another) |
| `backend/src/auth/validation.js` | Input checks for sign-up, login, profile update and deletion |
| `backend/src/auth/tokens.js` | Issuing and verifying JWTs (HS256, with issuer, audience and expiry) |
| `backend/src/auth/authenticate.js` | The shared middleware for protected routes |
| `backend/src/auth/router.js` | The five endpoints |
| `backend/src/auth/index.js` | `createAuthModule()`: one call that wires all of the above |
| `backend/src/auth/openapi.js` | Swagger definitions for Kareem's combined document |
| `backend/test/auth.test.js` | 28 automated tests against a real MongoDB replica set (in memory or Atlas) |
| `backend/src/app.js`, `backend/src/index.js` | **Temporary** server shell so this can run before Eyad's server exists |
| `frontend/src/context/AuthProvider.jsx`, `useAuth.js` | The shared login state for every page |
| `frontend/src/pages/LoginPage.jsx`, `frontend/src/components/Navbar.jsx`, `frontend/src/pages/HomePage.jsx` | Connected to the API |
| `frontend/src/api/client.js` | Shawki's API client (already on main), used for every auth request |

## Endpoints

All responses use `{ "data": ... }`; errors use `{ "error": { "message": "...", "fields": { ... } } }`.
IDs are strings named `id`. No response ever contains a password or hash.

| Method and path | Auth | Body | Success |
|---|---|---|---|
| `POST /api/auth/register` | none | `name, email, password, role, region`, optional `phone, bio`; shelters also send `shelter: { name, address, phone, description? }` | **201** `{ data: { user, accessToken, tokenType, expiresAt } }` |
| `POST /api/auth/login` | none | `email, password` | **200** same as register |
| `GET /api/users/me` | Bearer | none | **200** `{ data: user }` |
| `PATCH /api/users/me` | Bearer | any of `name, region, phone, bio`; or `currentPassword` + `newPassword` | **200** `{ data: user }`, plus `session` with a new token after a password change |
| `DELETE /api/users/me` | Bearer | `password` | **204** |

Errors: **400** validation (with `fields`), **401** wrong login or bad/expired token,
**409** email already registered, **500** generic (no internal details).

Rules enforced on the server:
- Emails are trimmed and lowercased, and unique (a database unique index, not just a check).
- Passwords: 8–72 characters with a letter and a number; stored only as a bcrypt hash (cost 12).
- Login gives the same 401 message for an unknown email and a wrong password, and takes the same time.
- `email`, `role`, `shelterId` and unknown fields are rejected on update. Shelter accounts change
  their region on the shelter profile, because their listings use it.
- A password change logs out every other device (tokens carry a version number).
- A token stops working if its account is deleted.

## Eyad: mounting it in the shared server

```js
import { createAuthModule } from './auth/index.js';

const auth = createAuthModule({
  connection,                              // the shared Mongoose connection
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN, // default 2h
});
app.use('/api/auth', auth.routers.auth);
app.use('/api/users', auth.routers.users);

// Shawki's routers take it directly:
const listingRoutes = createListingRouters({ connection, Pet, authenticate: auth.authenticate });
```

The module throws its errors as `ApiError(status, message, fields)` from
`backend/src/shared/errors.js`, which matches Shawki's. `errorHandler` in that file turns them
into the agreed shape; use it or your own equivalent. Mongo must be a replica set (Atlas is),
because sign-up and account deletion use transactions. Call `await auth.User.init()` on start-up
so the unique email index exists.

`backend/src/app.js` and `backend/src/index.js` are only a stand-in until your server lands. Keep
yours and delete mine.

## Kareem and Shawki: the trusted signed-in user

Put `auth.authenticate` in front of any protected route. On success it sets:

```js
req.user = { id, role, shelterId, name }  // id/shelterId are ObjectId strings; role is 'adopter' | 'shelter'
```

On failure it responds 401 with "Log in to continue.", "Your session has expired. Please log in
again." or "Your session is not valid…". Always take ownership from `req.user.id`, never from
the request body.

### Kareem: shelter sign-up (please confirm)

When `role` is `shelter`, register creates the user **and** a document in the `shelters`
collection in one transaction, so there is never a user without a shelter or a duplicate one:

```js
{ _id, ownerId: user._id, name, region: user.region, address, phone, email: user.email,
  description, openingHours: [], adoptionPolicy: '', imageUrl: '', imageAlt: '', establishedYear: null,
  createdAt, updatedAt }
```

These match the Phase 1 shelter fields. If your Shelter model needs different fields or defaults,
tell me and I'll change the insert (or we call a function you export). The frontend must **not**
create the shelter separately after sign-up.

### Account deletion (Kareem and Shawki, please confirm)

`DELETE /api/users/me` removes, in one transaction: the user, their shelter, their pets, the
requests they sent, and the requests made for their pets. That matches Shawki's rule for deleting
a single pet.

## Eyad: the Register page contract

Call `register` from `useAuth()`; it signs the user in on success (the agreed post-registration
behaviour is to go straight to the dashboard, as Phase 1 did):

```js
const { register } = useAuth();
try {
  await register({
    name, email, password, role, region,                          // required
    phone, bio,                                                   // optional
    ...(role === 'shelter' && { shelter: { name: shelterName, address: shelterAddress,
                                          phone: shelterPhone, description: shelterDescription } }),
  });
  navigate('/dashboard');
} catch (error) {
  // error.status: 400 or 409. error.fields: { email: '...', 'shelter.name': '...', ... }
}
```

Note the shelter field names come back as `shelter.name`, `shelter.address`, `shelter.phone`.
`confirmPassword` and `terms` stay frontend-only and must not be sent.

## The pet-reading call Home needs (Eyad)

Home calls, without a token:

```
GET /api/pets?featured=true&status=available&limit=6   →   200 { data: Pet[], meta: { total, limit, offset } }
```

Each pet needs at least `id, name, species, ageMonths, region, description, imageUrl` (Shawki's
Pet `toJSON` already gives these). Until this endpoint exists, Home shows "We couldn't load the
featured pets" with a Try again button.

## Frontend: the shared login state

`AuthProvider` sits inside `AppDataProvider` in `main.jsx`. Any component can call `useAuth()`:

| Value | Meaning |
|---|---|
| `status` | `"loading"` while a saved login is checked, then `"authenticated"` or `"anonymous"` |
| `user` | The signed-in account from the API, or `null` |
| `isAuthenticated` | `status === "authenticated"` |
| `getToken()` | The current access token |
| `client` | Shawki's `createApiClient` instance, already sending the token |
| `sessionVersion` | Changes on every login, logout and account switch |
| `handleUnauthorized()` | Call on any 401: logs out and shows "session expired" on the login page |
| `login(email, password)`, `register(body)`, `logout()` | |
| `refreshUser()`, `updateProfile(changes)`, `deleteAccount(password)` | |
| `notice` | A message for the login page, such as "Your session has expired" |

The login is saved in `localStorage`, so a refresh keeps you logged in. On load the token is checked
with `GET /api/users/me`; a rejected token logs you out. The app also logs you out automatically
the moment the token expires.

It also keeps `data.currentUserId` (and that user in `data.users`) in step, so pages that still
read the Phase 1 shared data see who is logged in.

### Shawki: connecting `useListingWorkspace`

Your README's names map to mine like this:

```js
const auth = useAuth();
const listings = useListingWorkspace({
  data, setData,
  currentUser: auth.user,
  client: auth.client,               // or createApiClient({ baseUrl: API_BASE_URL, getToken: auth.getToken })
  sessionKey: auth.sessionVersion,
  authLoading: auth.status === 'loading',
  onUnauthorized: auth.handleUnauthorized,
});
```

`API_BASE_URL` is exported from `frontend/src/config.js`.

## Environment variables

Backend (`backend/.env`, see `backend/.env.example`):

| Name | Example | Notes |
|---|---|---|
| `MONGODB_URI` | `mongodb+srv://…/paws` | Atlas (replica set) connection string |
| `JWT_SECRET` | 48+ random characters | Required; at least 32 characters. Never commit it |
| `JWT_EXPIRES_IN` | `2h` | How long a login lasts |
| `CLIENT_ORIGIN` | `http://localhost:5173,https://paws.vercel.app` | Allowed frontend origins for CORS |
| `PORT` | `4000` | |

Frontend (`frontend/.env.local`, see `frontend/.env.example`): `VITE_API_URL`, for example `http://localhost:4000/api`.

## Running it locally

```bash
cd backend
npm install
npm run dev:memory     # API on http://localhost:4000/api with a temporary in-memory MongoDB
# or, with a real database: copy .env.example to .env, fill it in, then
npm run dev
```

In another terminal, from the `frontend` folder: `npm run dev`, then open http://localhost:5173.

The first `dev:memory` or `npm test` run downloads a MongoDB binary (about 630 MB on Windows) for the
in-memory database. On a slow connection, use Atlas instead (below).

## Tests

```bash
cd backend
npm test
```

With no settings, the tests start a temporary in-memory MongoDB. To run them against Atlas, set
`MONGODB_TEST_URI` in `backend/.env` to a database whose name ends in `-test` (for example
`…mongodb.net/paws-test?…`). The tests refuse to run on any other database name, because they
empty the `users`, `shelters`, `pets` and `adoptionrequests` collections.

### Latest results (30 November 2026, MongoDB Atlas M0, Node 26)

**28 tests, 28 passed, 0 failed** (about 26 seconds).

| Area | What is checked |
|---|---|
| Register (8) | adopter sign-up stores only a bcrypt hash; shelter sign-up creates the linked shelter; duplicate email (any case/spaces) → 409 with no orphan shelter; field-by-field validation; password needs a letter and a number; shelter details required for shelters and rejected for adopters; `shelterId`/`tokenVersion` can't be set; malformed JSON → 400 |
| Login (4) | correct password (email case ignored); identical 401 for wrong password and unknown email; both fields required; shelter accounts |
| Middleware and `GET /me` (6) | returns the account; missing/non-Bearer token → 401; expired token → "expired" message; tampered, wrongly signed, `alg: none` and garbage tokens rejected; deleted account's token rejected; sets `req.user = { id, role, shelterId, name }` |
| `PATCH /me` (6) | permitted fields saved; `email`/`role`/`shelterId` rejected; empty and invalid updates rejected; password change needs the current password and logs out older tokens; shelters can't change region here; requires a session |
| `DELETE /me` (3) | needs the correct password; removes the account, its pets and both kinds of requests but leaves other accounts alone; removes a shelter's profile |
| Errors (1) | unknown routes return the shared error shape |

Every response in the tests is also checked for passwords, hashes and `tokenVersion`; none appear.

### Browser checks (same day, frontend against the API on Atlas)

| Check | Result |
|---|---|
| Wrong password | "Email or password is incorrect." and nothing saved |
| Adopter account with "Log in as Shelter" | Refused with "This account uses the Adopter login…" and logged back out |
| Correct login | Opens `/dashboard`; Navbar shows Dashboard, "Hi, Browser" and Log out; the Phase 1 Dashboard greets the real account |
| Refresh | Still logged in (token restored and checked with `GET /api/users/me`) |
| Tampered token in storage | Logged out with "Your session has expired. Please log in again." |
| Expired token in storage | Same message, and the stored token is removed |
| Log out | Token removed, Navbar back to Log in / Register |
| Home, pets endpoint missing | "We couldn't load the featured pets" with a working Try again button |
| Home, pets returned (response simulated in the browser until Eyad's endpoint exists) | Cards show labels, `/pets/<database id>` links, and a paw placeholder for a pet with no photo |
| Phone width (375 px) | No sideways scrolling |

Not checked in the browser yet: the automatic logout at the exact moment a token expires (the
code sets a timer for it), and Home against Eyad's real pets endpoint.

## Deployment notes (frontend)

- Deploy the frontend (Vercel or Netlify) with `VITE_API_URL` set to the deployed API's `/api` URL.
- Add the deployed frontend's origin to the backend's `CLIENT_ORIGIN`.
- Single-page app routing: configure a rewrite of all paths to `index.html` (Vercel does this for
  Vite projects by default; on Netlify add a `_redirects` file with `/* /index.html 200`).
- Use a different, long `JWT_SECRET` in production than anywhere else.

## Known limits

- The token is kept in `localStorage`. That is simple and survives refreshes, but a script injected
  into the page could read it. An `httpOnly` cookie would be safer but needs cookie and CSRF
  handling across two domains; we can switch if the team wants.
- There is no rate limit on login attempts yet. Eyad, if you add a request limiter to the shared
  app, please include `/api/auth/login`.
- There is no account settings page yet. The API and `updateProfile`/`deleteAccount` are ready
  for one.
