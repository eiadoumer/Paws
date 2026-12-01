import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import FilterBar from "../components/FilterBar.jsx";
import PetCard from "../components/PetCard.jsx";
import { useAuth } from "../context/useAuth.js";

const FILTER_KEYS = ["search", "species", "age", "size", "region", "status"];
const PAGE_SIZE = 12;

const pageButtonClass =
  "rounded-full border border-navy/20 bg-white px-5 py-2 font-semibold text-navy hover:border-coral focus:outline-none focus:ring-2 focus:ring-coral dark:border-gray-600 dark:bg-gray-800 dark:text-white";

function PetListPage() {
  const { client } = useAuth();

  // The filters live in the URL (/pets?species=dog&size=small), so the Home page's
  // species links arrive pre-filtered and a filtered list can be shared or bookmarked.
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = Object.fromEntries(
    FILTER_KEYS.map((key) => [key, searchParams.get(key) || ""]),
  );
  const page = Math.max(1, Number(searchParams.get("page")) || 1);

  // The server filters and pages the pets, so the URL filters become the request's query.
  const params = new URLSearchParams();
  FILTER_KEYS.forEach((key) => filters[key] && params.set(key, filters[key]));
  params.set("limit", PAGE_SIZE);
  params.set("offset", (page - 1) * PAGE_SIZE);
  const query = params.toString();

  // A new key (other filters or a retry) means the saved response is out of date, which is what "loading" means.
  const [retryCount, setRetryCount] = useState(0);
  const requestKey = `${query}#${retryCount}`;
  const [response, setResponse] = useState({
    key: null,
    pets: [],
    total: 0,
    error: "",
  });
  const loading = response.key !== requestKey;

  useEffect(() => {
    const controller = new AbortController();

    client
      .request(`/pets?${query}`, {
        authenticated: false,
        signal: controller.signal,
      })
      .then((result) => {
        setResponse({
          key: requestKey,
          pets: result.data,
          total: result.meta.total,
          error: "",
        });
      })
      .catch((error) => {
        if (error.name === "AbortError") return;
        setResponse({
          key: requestKey,
          pets: [],
          total: 0,
          error: error.message,
        });
      });

    // Cancels a request that is still loading when the filters change or the page closes.
    return () => controller.abort();
  }, [client, query, requestKey]);

  // Phones hide the filters behind a button; from the sm breakpoint up they're always shown.
  const [showFilters, setShowFilters] = useState(false);

  function handleChange(e) {
    const { name, value } = e.target;
    const next = new URLSearchParams(searchParams);
    next.delete("page"); // a new filter starts again from page 1
    if (value) next.set(name, value);
    else next.delete(name); // "All" removes the filter from the URL
    setSearchParams(next, { replace: true });
  }

  function clearFilters() {
    setSearchParams({}, { replace: true });
  }

  function goToPage(newPage) {
    const next = new URLSearchParams(searchParams);
    if (newPage === 1) next.delete("page");
    else next.set("page", newPage);
    setSearchParams(next);
    window.scrollTo(0, 0);
  }

  const activeCount = FILTER_KEYS.filter((key) => filters[key]).length;

  return (
    <main className="min-h-screen bg-cream px-4 py-8 sm:px-8 dark:bg-gray-950">
      <div className="mx-auto max-w-6xl">
        {/* Phones: shelters button under the heading. Bigger screens: on the right. */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-navy sm:text-4xl dark:text-white">
              Find your new friend
            </h1>
            <p className="mt-2 text-navy/70 dark:text-gray-400">
              Browse pets waiting for a home across Lebanon.
            </p>
          </div>
          <Link
            to="/shelters"
            className="shrink-0 rounded-full bg-navy px-6 py-3 text-center font-semibold text-cream hover:bg-navy/90 focus:outline-none focus:ring-2 focus:ring-coral focus:ring-offset-2 dark:focus:ring-offset-gray-950"
          >
            View our shelters
          </Link>
        </div>

        <button
          type="button"
          onClick={() => setShowFilters(!showFilters)}
          aria-expanded={showFilters}
          aria-controls="pet-filters"
          className="mt-6 w-full rounded-full border border-navy/20 bg-white px-4 py-3 font-semibold text-navy focus:outline-none focus:ring-2 focus:ring-coral sm:hidden dark:border-gray-600 dark:bg-gray-800 dark:text-white"
        >
          {showFilters ? "Hide filters" : "Show filters"}
          {activeCount > 0 && ` (${activeCount})`}
        </button>

        <section
          id="pet-filters"
          aria-label="Filters"
          className={`mt-4 sm:mt-6 ${showFilters ? "block" : "hidden sm:block"}`}
        >
          <FilterBar filters={filters} onChange={handleChange} />
        </section>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <p
            aria-live="polite"
            className="font-medium text-navy dark:text-gray-200"
          >
            {loading
              ? "Loading pets…"
              : `${response.total} ${response.total === 1 ? "pet" : "pets"} found`}
          </p>
          {activeCount > 0 && (
            <button
              type="button"
              onClick={clearFilters}
              className="rounded font-semibold text-navy underline decoration-coral underline-offset-4 hover:text-coral focus:outline-none focus:ring-2 focus:ring-coral dark:text-white"
            >
              Clear filters
            </button>
          )}
        </div>

        {loading ? (
          <p className="mt-4 text-navy/70 dark:text-gray-400">Loading pets…</p>
        ) : response.error ? (
          <div
            role="alert"
            className="mt-4 rounded-2xl bg-peach p-8 text-center dark:bg-gray-800"
          >
            <h2 className="text-xl font-semibold text-navy dark:text-white">
              We couldn't load the pets
            </h2>
            <p className="mt-2 text-navy/70 dark:text-gray-400">
              {response.error}
            </p>
            <button
              type="button"
              onClick={() => setRetryCount((count) => count + 1)}
              className="mt-5 rounded-full bg-navy px-6 py-3 font-semibold text-cream hover:bg-navy/90 focus:outline-none focus:ring-2 focus:ring-coral focus:ring-offset-2"
            >
              Try again
            </button>
          </div>
        ) : response.pets.length > 0 ? (
          <div className="mt-4 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {response.pets.map((pet) => (
              <PetCard key={pet.id} pet={pet} />
            ))}
          </div>
        ) : (
          <div className="mt-4 rounded-2xl bg-peach p-8 text-center dark:bg-gray-800">
            <h2 className="text-xl font-semibold text-navy dark:text-white">
              No pets match your filters
            </h2>
            <p className="mt-2 text-navy/70 dark:text-gray-400">
              Try removing a filter or searching for something else.
            </p>
            <button
              type="button"
              onClick={clearFilters}
              className="mt-5 rounded-full bg-navy px-6 py-3 font-semibold text-cream hover:bg-navy/90 focus:outline-none focus:ring-2 focus:ring-coral focus:ring-offset-2"
            >
              Clear filters
            </button>
          </div>
        )}

        {!loading && !response.error && response.total > PAGE_SIZE && (
          <nav
            aria-label="Pages"
            className="mt-8 flex items-center justify-center gap-4"
          >
            {page > 1 && (
              <button
                type="button"
                onClick={() => goToPage(page - 1)}
                className={pageButtonClass}
              >
                Previous
              </button>
            )}
            <span className="font-medium text-navy dark:text-gray-200">
              Page {page} of {Math.ceil(response.total / PAGE_SIZE)}
            </span>
            {page * PAGE_SIZE < response.total && (
              <button
                type="button"
                onClick={() => goToPage(page + 1)}
                className={pageButtonClass}
              >
                Next
              </button>
            )}
          </nav>
        )}
      </div>
    </main>
  );
}

export default PetListPage;
