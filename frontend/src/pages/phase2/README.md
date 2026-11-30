# Phase 2 versions of the Dashboard and Add/Edit pet pages (Shawki)

These two pages are kept here, unchanged, and are **not used by the app yet**.

They expect `AppDataContext` to provide `listings` (from `src/listings/useListingWorkspace.js`), which needs the backend and the login token. Until that is connected they stop with an error, so the live pages in `src/pages/` stay in use.

When the API and login are ready, move these two files over `src/pages/DashboardPage.jsx` and `src/pages/PetFormPage.jsx`. Their import paths are written for that location.

More notes: `docs/phase2/shawki-listing-module.md`.
