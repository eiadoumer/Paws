import { useState } from "react";
import { Link, useLocation, useParams } from "react-router";
import { LoadError, LoadingMessage } from "../components/LoadStatus.jsx";
import { useAuth } from "../context/useAuth.js";
import { SPECIES, SIZES, REGIONS } from "../data/constants";
import { getPetAgeLabel } from "../data/selectors";
import { useApiGet } from "../hooks/useApiGet.js";

// Turn a stored value like "mount-lebanon" into its label "Mount Lebanon".
function getLabel(list, value) {
  const match = list.find((item) => item.value === value);
  return match ? match.label : value;
}

// Badge colors for each pet status.
const STATUS_STYLES = {
  available: "bg-primary-500/15 text-primary-800 dark:text-primary-500",
  pending: "bg-primary-700 text-white",
  adopted: "bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-200",
};

const PRIMARY_BUTTON =
  "w-full rounded-full bg-primary-700 py-4 font-semibold text-white shadow-lg hover:bg-primary-800 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 md:py-3 md:shadow-none dark:focus:ring-offset-gray-800";

function PetDetailsPage() {
  const { id } = useParams();
  const petRequest = useApiGet(`/pets/${encodeURIComponent(id)}`);
  const pet = petRequest.data;
  const shelterRequest = useApiGet(
    pet?.shelterId ? `/shelters/${pet.shelterId}` : null,
  );
  const shelter = shelterRequest.data;

  if (petRequest.loading && !pet) {
    return (
      <main className="min-h-screen bg-gray-50 px-4 py-8 sm:px-8 dark:bg-gray-950">
        <div className="mx-auto max-w-5xl">
          <LoadingMessage>Loading pet…</LoadingMessage>
        </div>
      </main>
    );
  }

  // 404: no pet with this id. 400: the id in the URL isn't a valid id at all.
  const notFound = [400, 404].includes(petRequest.error?.status);
  if (petRequest.error && !notFound) {
    return (
      <main className="min-h-screen bg-gray-50 px-4 py-8 sm:px-8 dark:bg-gray-950">
        <div className="mx-auto max-w-5xl">
          <LoadError
            title="We couldn't load this pet"
            message={petRequest.error.message}
            onRetry={petRequest.retry}
          />
        </div>
      </main>
    );
  }

  if (notFound || !pet) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gray-50 p-6 dark:bg-gray-950">
        <div className="max-w-md rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-gray-200 dark:bg-gray-800 dark:ring-gray-700">
          <h1 className="mb-2 text-2xl font-bold text-gray-900 dark:text-white">
            Pet not found
          </h1>
          <p className="mb-6 text-gray-600 dark:text-gray-400">
            Please choose a pet from the list to see their details.
          </p>
          <Link
            to="/pets"
            className="inline-block rounded-full bg-primary-700 px-6 py-3 font-semibold text-white hover:bg-primary-800 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2"
          >
            Browse pets
          </Link>
        </div>
      </main>
    );
  }

  const status = pet.status || "available";

  // Only show facts the pet actually has.
  const facts = [
    { label: "Species", value: pet.species && getLabel(SPECIES, pet.species) },
    { label: "Breed", value: pet.breed },
    { label: "Age", value: getPetAgeLabel(pet.ageMonths) },
    { label: "Sex", value: pet.sex },
    { label: "Size", value: pet.size && getLabel(SIZES, pet.size) },
    { label: "Region", value: pet.region && getLabel(REGIONS, pet.region) },
  ].filter((fact) => fact.value);

  return (
    <main className="min-h-screen bg-gray-50 px-4 py-8 sm:px-8 dark:bg-gray-950">
      <div className="mx-auto max-w-5xl">
        {/* py-2 gives the link a bigger tap area on phones */}
        <Link
          to="/pets"
          className="mb-4 inline-flex items-center gap-1 py-2 font-medium text-gray-700 hover:text-primary-700 sm:mb-6 dark:text-gray-300 dark:hover:text-primary-500"
        >
          ← Back to all pets
        </Link>

        {/* Phones: photo on top, info below. Tablets and up: side by side. */}
        <div className="grid gap-6 md:grid-cols-2 md:items-start md:gap-8">
          {/* Photo: shorter (4:3) on phones so the info is visible sooner, square on bigger screens */}
          <div className="aspect-[4/3] overflow-hidden rounded-2xl bg-primary-500/15 md:aspect-square">
            {pet.imageUrl ? (
              <img
                src={pet.imageUrl}
                alt={pet.imageAlt || `${pet.name}, ${pet.breed || "a pet"}`}
                className="h-full w-full object-cover"
              />
            ) : (
              <div
                className="flex h-full w-full items-center justify-center text-7xl"
                aria-hidden="true"
              >
                🐾
              </div>
            )}
          </div>

          {/* Info card */}
          <div className="flex flex-col rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-200 sm:p-8 dark:bg-gray-800 dark:ring-gray-700">
            <div className="flex items-start justify-between gap-3">
              {/* min-w-0 + break-words stop long names from pushing the badge off screen */}
              <div className="min-w-0">
                <h1 className="break-words text-3xl font-bold text-gray-900 sm:text-4xl dark:text-white">
                  {pet.name}
                </h1>
                <div className="mt-3 h-1 w-12 rounded-full bg-primary-600" />
              </div>
              <span
                className={`shrink-0 rounded-full px-3 py-1 text-sm font-semibold capitalize ${
                  STATUS_STYLES[status] || STATUS_STYLES.available
                }`}
              >
                {status}
              </span>
            </div>

            {facts.length > 0 && (
              <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-3">
                {facts.map((fact) => (
                  <div
                    key={fact.label}
                    className="rounded-xl bg-gray-100 p-3 dark:bg-gray-700/60"
                  >
                    <dt className="text-xs font-semibold uppercase tracking-wide text-primary-700 dark:text-primary-500">
                      {fact.label}
                    </dt>
                    <dd className="font-medium capitalize text-gray-900 dark:text-gray-100">
                      {fact.value}
                    </dd>
                  </div>
                ))}
              </dl>
            )}

            {pet.description && (
              <div className="mt-6">
                <h2 className="mb-2 text-xl font-semibold text-gray-900 dark:text-white">
                  About {pet.name}
                </h2>
                <p className="leading-relaxed text-gray-700 dark:text-gray-300">
                  {pet.description}
                </p>
              </div>
            )}

            {shelter && (
              <p className="mt-6 text-gray-700 dark:text-gray-300">
                Cared for by{" "}
                <Link
                  to={`/shelters/${shelter.id}`}
                  className="font-semibold text-gray-900 underline decoration-primary-600 underline-offset-4 hover:text-primary-700 dark:text-white dark:hover:text-primary-500"
                >
                  {shelter.name}
                </Link>
              </p>
            )}

            <AdoptionRequest pet={pet} onSent={petRequest.retry} />
          </div>
        </div>
      </div>
    </main>
  );
}

// The "Adopt" button and the request form behind it. Requests go to POST /api/adoption-requests,
// which only adopter accounts may use, and never for their own pet or an adopted one.
function AdoptionRequest({ pet, onSent }) {
  const location = useLocation();
  const { user, client, handleUnauthorized } = useAuth();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [sent, setSent] = useState(false);

  // On phones the button sticks to the bottom of the screen while scrolling the card.
  const wrapper = "sticky bottom-4 mt-8 md:static";

  if (pet.status === "adopted") {
    return (
      <div className={wrapper}>
        <button type="button" disabled className={PRIMARY_BUTTON}>
          {pet.name} has been adopted
        </button>
      </div>
    );
  }

  if (!user) {
    return (
      <div className={wrapper}>
        <Link
          to="/login"
          state={{ from: location }}
          className={`block text-center ${PRIMARY_BUTTON}`}
        >
          Log in to adopt {pet.name}
        </Link>
      </div>
    );
  }

  if (user.id === pet.ownerId || user.role !== "adopter") {
    return (
      <p className="mt-8 rounded-xl bg-gray-100 p-4 text-sm text-gray-700 dark:bg-gray-700/60 dark:text-gray-300">
        {user.id === pet.ownerId
          ? "This is your listing. You can manage it and its requests from your "
          : "Only adopter accounts can send adoption requests. Shelters see requests in their "}
        <Link
          to="/dashboard"
          className="font-semibold underline underline-offset-4"
        >
          dashboard
        </Link>
        .
      </p>
    );
  }

  if (sent) {
    return (
      <p
        role="status"
        className="mt-8 rounded-xl bg-primary-500/15 p-4 text-primary-800 dark:text-primary-500"
      >
        Your request for {pet.name} was sent. You can follow it under{" "}
        <Link
          to="/dashboard"
          className="font-semibold underline underline-offset-4"
        >
          My requests
        </Link>{" "}
        in your dashboard.
      </p>
    );
  }

  if (!open) {
    return (
      <div className={wrapper}>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={PRIMARY_BUTTON}
        >
          Adopt {pet.name}
        </button>
      </div>
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (sending) return;
    const text = message.trim();
    if (text.length < 10 || text.length > 1000) {
      setFieldError("Write 10–1000 characters about your home and plans.");
      return;
    }
    setSending(true);
    setError("");
    setFieldError("");
    try {
      await client.request("/adoption-requests", {
        method: "POST",
        body: { petId: pet.id, message: text },
      });
      setSent(true);
      onSent(); // reloads the pet, whose status becomes "pending"
    } catch (reason) {
      if (reason.status === 401) handleUnauthorized(reason);
      setFieldError(reason.fields?.message || "");
      setError(reason.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-3">
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300"
        >
          {error}
        </p>
      )}
      <label
        htmlFor="request-message"
        className="block text-sm font-medium text-gray-900 dark:text-gray-100"
      >
        Tell the owner about your home and why {pet.name} would fit in
      </label>
      <textarea
        id="request-message"
        rows={4}
        maxLength={1000}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        aria-invalid={!!fieldError}
        aria-describedby="request-message-error"
        className="block w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-base text-gray-900 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/40 aria-[invalid=true]:border-red-500 dark:border-gray-600 dark:bg-gray-900 dark:text-white"
      />
      {fieldError && (
        <p
          id="request-message-error"
          className="text-sm text-red-600 dark:text-red-400"
        >
          {fieldError}
        </p>
      )}
      <div className="flex flex-col gap-3 sm:flex-row">
        <button
          type="submit"
          disabled={sending}
          className={`${PRIMARY_BUTTON} sm:flex-1`}
        >
          {sending ? "Sending…" : "Send request"}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-full border border-gray-300 px-6 py-3 font-semibold text-gray-700 hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

export default PetDetailsPage;
