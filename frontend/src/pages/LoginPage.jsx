import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import PawIcon from "../components/PawIcon.jsx";
import { useAuth } from "../context/useAuth.js";

// Shared Tailwind classes, written once so every field looks the same.
const labelClass = "mb-1.5 block text-sm font-medium text-navy";
const inputClass =
  "block w-full rounded-lg border border-navy/30 bg-white px-3 py-2.5 text-base text-navy " +
  "placeholder:text-navy/50 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/30 " +
  "aria-[invalid=true]:border-red-600 aria-[invalid=true]:focus:ring-red-600/30 " +
  "dark:bg-gray-900";
const errorClass = "mt-1.5 text-sm text-red-700";

const LOGIN_ROLES = [
  { value: "adopter", label: "Adopter", hint: "Your adopter account" },
  { value: "shelter", label: "Shelter", hint: "Your shelter account" },
];

// Checks the form values and returns an object of error messages.
// An empty object means the form is valid.
function validate(values) {
  const errors = {};

  if (!values.email.trim()) errors.email = "Enter your email";
  else if (!/^\S+@\S+\.\S+$/.test(values.email.trim()))
    errors.email = "Enter a valid email, like name@example.com";

  if (!values.password) errors.password = "Enter your password";

  return errors;
}

function readCredentials(form) {
  const values = new FormData(form);
  return {
    email: String(values.get("email") || ""),
    password: String(values.get("password") || ""),
  };
}

function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const auth = useAuth();

  const [form, setForm] = useState({ email: "", password: "" });
  const [errors, setErrors] = useState({});
  const [loginError, setLoginError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Where to go after logging in: back to the page that sent the user here, or the dashboard.
  const destination = location.state?.from?.pathname || "/dashboard";

  function handleChange(e) {
    setForm(readCredentials(e.currentTarget.form));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    const credentials = readCredentials(e.currentTarget);
    const requestedRole = e.nativeEvent.submitter?.dataset.accountRole;
    setForm(credentials);
    setLoginError("");
    auth.dismissNotice();

    const found = validate(credentials);
    setErrors(found);
    if (Object.keys(found).length > 0) return; // stop if there are errors

    setSubmitting(true);
    try {
      const user = await auth.login(
        credentials.email.trim(),
        credentials.password,
      );

      if (requestedRole && user.role !== requestedRole) {
        auth.logout();
        const accountType = user.role === "shelter" ? "Shelter" : "Adopter";
        setLoginError(
          `This account uses the ${accountType} login. Choose Log in as ${accountType}.`,
        );
        return;
      }

      navigate(destination, { replace: true });
    } catch (error) {
      // 401 is "Email or password is incorrect." The same message for both cases,
      // so the form doesn't reveal which emails are registered.
      if (error.fields) setErrors(error.fields);
      setLoginError(error.message || "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (auth.status === "authenticated" && !submitting) {
    return (
      <main className="min-h-screen bg-peach px-4 py-8 sm:flex sm:items-center sm:justify-center sm:py-12">
        <div className="mx-auto w-full max-w-md rounded-2xl bg-cream p-5 shadow-sm sm:p-8">
          <PawIcon className="size-8 text-coral" />
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-navy sm:text-3xl">
            You're logged in
          </h1>
          <p className="mt-1 text-sm text-navy/80">
            Signed in as <span className="font-semibold">{auth.user.name}</span>{" "}
            ({auth.user.email}).
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link
              to="/dashboard"
              className="flex-1 rounded-lg bg-navy px-4 py-3 text-center font-semibold text-cream hover:bg-navy/90 focus:outline-none focus:ring-2 focus:ring-navy focus:ring-offset-2"
            >
              Go to dashboard
            </Link>
            <button
              type="button"
              onClick={auth.logout}
              className="flex-1 rounded-lg border border-navy/30 px-4 py-3 font-semibold text-navy hover:bg-peach focus:outline-none focus:ring-2 focus:ring-navy/30"
            >
              Log out
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-peach px-4 py-8 sm:flex sm:items-center sm:justify-center sm:py-12">
      <div className="mx-auto w-full max-w-md rounded-2xl bg-cream p-5 shadow-sm sm:p-8">
        <PawIcon className="size-8 text-coral" />
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-navy sm:text-3xl">
          Welcome back
        </h1>
        <p className="mt-1 text-sm text-navy/80">
          Log in to continue your adoption journey.
        </p>

        {auth.notice && !loginError && (
          <p
            role="status"
            className="mt-5 rounded-lg border border-navy/15 bg-peach px-3 py-2.5 text-sm text-navy"
          >
            {auth.notice}
          </p>
        )}

        {loginError && (
          <p
            role="alert"
            className="mt-5 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700"
          >
            {loginError}
          </p>
        )}

        <form
          id="paws-login-form"
          onSubmit={handleSubmit}
          noValidate
          className="mt-6 space-y-5"
        >
          <div>
            <label htmlFor="email" className={labelClass}>
              Email
            </label>
            <input
              type="email"
              name="email"
              id="email"
              autoComplete="email"
              placeholder="name@example.com"
              value={form.email}
              onChange={handleChange}
              required
              aria-invalid={!!errors.email}
              aria-describedby="email-error"
              className={inputClass}
            />
            {errors.email && (
              <p id="email-error" className={errorClass}>
                {errors.email}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="password" className={labelClass}>
              Password
            </label>
            <div className="flex gap-2">
              <input
                type={showPassword ? "text" : "password"}
                name="password"
                id="password"
                autoComplete="current-password"
                value={form.password}
                onChange={handleChange}
                required
                aria-invalid={!!errors.password}
                aria-describedby="password-error"
                className={inputClass}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-pressed={showPassword}
                aria-controls="password"
                className="shrink-0 rounded-lg border border-navy/30 px-3 text-sm font-medium text-navy hover:bg-peach focus:outline-none focus:ring-2 focus:ring-navy/30"
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
            {errors.password && (
              <p id="password-error" className={errorClass}>
                {errors.password}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-navy px-4 py-3 text-base font-semibold text-cream hover:bg-navy/90 focus:outline-none focus:ring-2 focus:ring-navy focus:ring-offset-2 disabled:cursor-wait disabled:opacity-70"
          >
            {submitting ? "Logging in…" : "Log in"}
          </button>
        </form>

        <div className="mt-6">
          <p className="flex items-center gap-3 text-xs font-medium uppercase tracking-wide text-navy/60">
            <span className="h-px flex-1 bg-navy/15" aria-hidden="true" />
            Or sign in by account type
            <span className="h-px flex-1 bg-navy/15" aria-hidden="true" />
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {LOGIN_ROLES.map((account) => (
              <button
                key={account.value}
                type="submit"
                form="paws-login-form"
                data-account-role={account.value}
                disabled={submitting}
                className="rounded-lg border border-navy/20 px-4 py-3 text-left hover:border-coral hover:bg-peach focus:outline-none focus:ring-2 focus:ring-coral disabled:cursor-wait disabled:opacity-70"
              >
                <span className="block font-semibold text-navy">
                  Log in as {account.label}
                </span>
                <span className="block text-sm text-navy/70">
                  {account.hint}
                </span>
              </button>
            ))}
          </div>
        </div>

        <p className="mt-6 text-center text-sm text-navy/80">
          New to Paws?{" "}
          <Link
            to="/register"
            className="rounded font-semibold text-navy underline underline-offset-4 hover:text-coral focus:outline-none focus:ring-2 focus:ring-navy"
          >
            Create an account
          </Link>
        </p>
      </div>
    </main>
  );
}

export default LoginPage;
