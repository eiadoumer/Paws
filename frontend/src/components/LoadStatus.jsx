// Shared messages for pages that load data from the API.

export function LoadingMessage({ children = "Loading…" }) {
  return (
    <p
      role="status"
      aria-live="polite"
      className="mt-6 text-navy/70 dark:text-gray-400"
    >
      {children}
    </p>
  );
}

export function LoadError({
  title = "We couldn't load this",
  message,
  onRetry,
}) {
  return (
    <div
      role="alert"
      className="mt-6 rounded-2xl bg-peach p-8 text-center dark:bg-gray-800"
    >
      <h2 className="text-xl font-semibold text-navy dark:text-white">
        {title}
      </h2>
      <p className="mt-2 text-navy/70 dark:text-gray-400">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-5 rounded-full bg-navy px-6 py-3 font-semibold text-cream hover:bg-navy/90 focus:outline-none focus:ring-2 focus:ring-coral focus:ring-offset-2 dark:focus:ring-offset-gray-800"
      >
        Try again
      </button>
    </div>
  );
}
