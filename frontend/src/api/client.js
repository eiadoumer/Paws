export class ApiError extends Error {
  constructor(message, status = 0, fields = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}
export function createApiClient({ baseUrl, getToken, fetcher = fetch }) {
  if (typeof getToken !== "function")
    throw new Error("Provide Omar’s access-token getter.");
  const base = baseUrl.replace(/\/$/, "");
  async function request(
    path,
    { method = "GET", body, signal, authenticated = true } = {},
  ) {
    const token = authenticated ? getToken() : null;
    if (authenticated && !token) throw new ApiError("Log in to continue.", 401);
    let response;
    try {
      response = await fetcher(`${base}${path}`, {
        method,
        signal,
        headers: {
          Accept: "application/json",
          ...(body ? { "Content-Type": "application/json" } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    } catch (error) {
      if (error.name === "AbortError") throw error;
      throw new ApiError(
        "Cannot reach the server. Check your connection and try again.",
      );
    }
    if (response.status === 204) return null;
    let result;
    try {
      result = await response.json();
    } catch {
      throw new ApiError(
        "The server returned an invalid response.",
        response.status,
      );
    }
    if (!response.ok)
      throw new ApiError(
        result.error?.message || "The request failed.",
        response.status,
        result.error?.fields,
      );
    return result;
  }
  return {
    request,
    mine: async () => {
      const result = await request("/pets/mine?limit=12&offset=0");
      while (result.data.length < result.meta.total) {
        const page = await request(
          `/pets/mine?limit=12&offset=${result.data.length}`,
        );
        if (!page.data.length) break;
        result.data.push(...page.data);
      }
      return result;
    },
    summary: () => request("/dashboard"),
    detail: (id) =>
      request(`/pets/${encodeURIComponent(id)}`, { authenticated: false }), // Eyad owns reads.
    create: (body) => request("/pets", { method: "POST", body }),
    update: (id, body) =>
      request(`/pets/${encodeURIComponent(id)}`, { method: "PATCH", body }),
    remove: (id) =>
      request(`/pets/${encodeURIComponent(id)}`, { method: "DELETE" }),
    requests: (kind) => request(`/adoption-requests/${kind}`), // Kareem owns request endpoints.
    review: (id, status) =>
      request(`/adoption-requests/${encodeURIComponent(id)}/status`, {
        method: "PATCH",
        body: { status },
      }),
  };
}
export const PET_FIELDS = [
  "name",
  "species",
  "breed",
  "ageMonths",
  "sex",
  "size",
  "region",
  "description",
  "imageUrl",
  "vaccinated",
  "neutered",
  "traits",
];
export function petPayload(values) {
  const payload = Object.fromEntries(
    PET_FIELDS.filter((key) => values[key] !== undefined).map((key) => [
      key,
      values[key],
    ]),
  );
  if (typeof payload.ageMonths === "string" && payload.ageMonths.trim())
    payload.ageMonths = Number(payload.ageMonths);
  return payload;
}
