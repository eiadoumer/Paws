# Paws — My Phase 2 Work

**Shawki El Ghandour — Dashboard and Add/Edit Pet**

This folder contains my listing-management part of Phase 2. It includes the pet
backend code, my updated pages, and the helpers they use to call the API.

I kept it in a separate `shawki-phase2` folder so we can add it to GitHub without
replacing the working Phase 1 pages before the connections are ready. Eyad, Omar
and Kareem can use the notes below to connect it to their parts.

## What is included

- The Pet model and server-side validation.
- Creating, editing and deleting a pet, getting my listings, and Dashboard counts.
- Ownership checks so an account can only edit or delete its own listings.
- Photo validation and storage with the pet in MongoDB.
- Dashboard and Add/Edit API calls, loading states, errors and success messages.
- An API helper, a listing-state hook, and Swagger definitions for my endpoints.

The shared server, MongoDB connection, authentication and dependency setup stay
with the team's backend. Those files are not included here. There are also no test
reports, environment files, package files or lock files in this folder.

## Where the files go

| File in this folder | Where to connect it |
|---|---|
| `backend/Pet.js` | The shared backend's listing folder |
| `backend/validation.js` | The same folder as Pet.js and router.js |
| `backend/router.js` | The same folder; it exports `createListingRouters` |
| `backend/openapi.js` | Add its definitions to the combined Swagger documentation |
| `frontend/pages/DashboardPage.jsx` | Replace `src/pages/DashboardPage.jsx` once the provider is connected |
| `frontend/pages/PetFormPage.jsx` | Replace `src/pages/PetFormPage.jsx` once the provider is connected |
| `frontend/api/client.js` | `src/api/client.js`, or connect it to our shared API helper |
| `frontend/listings/useListingWorkspace.js` | `src/listings/useListingWorkspace.js` |

The page files include my existing Phase 1 layout and helpers along with the Phase 2
changes. They still use `src/pages/workspace.css`, the shared constants/selectors,
React Router and AppDataContext from main. Keep those existing files.

## Eyad: server and MongoDB connection

Please mount the listing routes in the shared Express server and use the same Pet
model for your reading endpoints. The module uses Node ES modules, Express 5+,
Mongoose 8 and sharp 0.34, or compatible versions we review together. Add the
dependencies to the shared backend's package files.

```js
import { createPetModel } from './listings/Pet.js';
import { createListingRouters } from './listings/router.js';

app.use(express.json({ limit: '8mb' }));
const Pet = createPetModel(connection);
const listingRoutes = createListingRouters({
  connection, Pet, authenticate: omarAuthenticate,
});
app.use('/api/pets', listingRoutes.pets);
app.use('/api/pets', eyadPublicPetRouter);
app.use('/api/dashboard', listingRoutes.dashboard);
```

The variable names above are examples; use the names in our shared server. Mount
`/pets/mine` before the `/pets/:id` reader. Each listing route uses the supplied
authentication middleware, so your public reading routes can stay public.

The JSON limit is 8 MB because a photo of up to 5 MB becomes larger when encoded
as base64. Use MongoDB Atlas or another replica set because deleting a listing and
its linked requests uses a transaction.

Please keep logging, CORS and error handling in the shared app. My validation errors
provide `status` and optional `fields`. Return errors as:

```json
{"error":{"message":"Check the highlighted fields.","fields":{"name":"Use 2–60 characters."}}}
```

Use 400 for validation, 401 for an invalid session, 403 for ownership/permission
errors, 404 for a missing pet, 409 for a version conflict and a generic 500 for an
unexpected failure. Avoid returning internal database errors.

The collections this code uses are `pets`, `users`, `shelters` and
`adoptionrequests`. IDs and references in MongoDB are ObjectIds. API responses
use string IDs named `id`; the old Phase 1 IDs such as `pet-001` need to be replaced
when we prepare database data.

## Omar: authentication and the frontend provider

Please pass verified authentication middleware to the routes. It needs to set:

```js
req.user = { id, role, shelterId };
```

`id` and optional `shelterId` are MongoDB ID strings. The role is `adopter` or
`shelter`. The backend uses this identity to check ownership, rather than accepting
an owner ID from the form. Login, JWT verification/expiry, token storage, logout and
restoring the signed-in account remain connected through your code.

The API helper receives your token getter. It does not issue or store tokens.
Here is the connection needed inside our existing AppDataProvider:

```js
const client = useMemo(() => createApiClient({
  baseUrl: API_BASE_URL,
  getToken: () => authRef.current.accessToken,
}), [API_BASE_URL]);

const listings = useListingWorkspace({
  data, setData, currentUser, client,
  sessionKey: authSessionVersion,
  authLoading,
  onUnauthorized: clearAuthenticatedSession,
});

return <AppDataContext.Provider value={{ ...yourExistingContext, listings }}>
  {children}
</AppDataContext.Provider>;
```

Import `createApiClient` from `src/api/client.js` and `useListingWorkspace` from
`src/listings/useListingWorkspace.js`. These are example variable names to match
with your implementation. Keep the client stable with `useMemo` and change
`sessionKey` on every login, logout or account switch.

The shared data needs `pets`, `users`, `shelters` and `adoptionRequests` arrays.
`setData` must support functional updates. `currentUser` needs `id`, full `name`,
`role`, `region` and `shelterId` where applicable. IDs should be strings in the
frontend. Clear private data and the token on logout; Navbar can keep using your
normal logout function.

Please connect `context.listings` before replacing the two page files. The pages
expect that connection and will show an error if it is missing. They do not use a
mock-data fallback for API changes. The hook ignores old responses after the
session changes and delegates 401 handling to `onUnauthorized`.

## Kareem: adoption requests and shelters

The Dashboard calls these endpoints:

- `GET /api/adoption-requests/sent`
- `GET /api/adoption-requests/received`
- `PATCH /api/adoption-requests/:id/status` with `{status: "approved"|"rejected"}`

The list response is `{data: requests}`. Each request needs string `id`, `petId`,
`adopterId`, `status`, `message`, ISO `createdAt`, and its related `pet`, public
`adopter` and `owner` objects. The public user objects need at least `id` and `name`;
do not include passwords or hashes. If your response format differs, adjust the
mapping in `loadRequests` in the listing hook.

Shelter documents need ObjectId `_id`, ObjectId `ownerId` and `region`. A shelter
listing uses the region in that account's shelter record. Adoption requests use
ObjectId `petId` and `adopterId` in the `adoptionrequests` collection.

Please make request creation/review write the referenced Pet inside the same
transaction, so requests cannot be created while that pet is being deleted. For
query-based pet status updates, increment `__v`; Mongoose document `save()` already
handles this. This lets the listing updates detect concurrent changes.

Your backend checks request ownership and status transitions. My pages call it
and then reload the relevant data. Please also merge `backend/openapi.js` into our
shared Swagger documentation.

## My endpoints

All of these require authentication:

| Method and path | Response |
|---|---|
| `POST /api/pets` | 201 `{data:pet}` |
| `PATCH /api/pets/:id` | 200 `{data:pet}` |
| `DELETE /api/pets/:id` | 204, after deleting the pet and linked requests together |
| `GET /api/pets/mine` | 200 `{data:pets,meta:{total,limit,offset}}` |
| `GET /api/dashboard` | 200 `{data:counts}` |

Creating a pet requires `name`, `species`, `ageMonths`, `sex`, `size`, `region` and
`description`. Optional fields are `breed`, `imageUrl`, `vaccinated`, `neutered`
and `traits`. PATCH accepts a nonempty subset. Protected fields such as `ownerId`,
`status` and `id`, and unknown fields, are rejected. The full field constraints and
response schemas are in `backend/openapi.js`.

The personal-listings endpoint accepts `status`, `limit` from 1–50 (default 12),
and `offset` from 0–100000 (default 0). The helper loads bounded pages for the
existing Dashboard layout. Dashboard counts belong only to the signed-in user.

Uploaded photos must be JPEG, PNG or WebP, up to 5 MB and 40 million pixels. They
are checked with sharp, stripped of metadata, resized/re-encoded as WebP and saved
with the pet. Existing `/images/` paths and HTTP(S) URLs are also accepted. Remote
URLs are stored without the server downloading them.

## Checks after connecting everything

The module's backend and API helper were checked with a separate test setup,
including MongoDB. That test server and its authentication fixtures are outside
this ZIP. The frontend also builds with a connected test provider. Full-team
browser testing and production deployment are still pending.

Once the parts are connected, we need to check:

- Login with two accounts and confirm each one sees its own listings.
- Create, edit and delete a pet, including checking its details and photo.
- Reject invalid inputs, expired sessions and another account's edit/delete attempt.
- Refresh the page and restart the backend to confirm data remains in MongoDB.
- Display sent/received requests and approve or reject them through Kareem's API.
- Confirm deletion removes the right linked requests and leaves unrelated data alone.
- Check loading, errors, retry controls and the pages on mobile and desktop.

After that, we can add the deployed links, current screenshots/GIF, each member's
contributions in both phases, and the verified results to the shared final README.
For now this folder is my module for the team to connect; uploading it alone does
not activate the Phase 2 website.
