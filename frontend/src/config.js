// Where the backend lives. Set VITE_API_URL in .env.local (or in the hosting
// provider's settings) to the deployed API, for example https://paws-api.onrender.com/api
export const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:5000/api"
).replace(/\/$/, "");
