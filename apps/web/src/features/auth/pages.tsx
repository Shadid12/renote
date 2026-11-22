import { displayNameSchema, emailSchema, passwordSchema } from "@renote/contracts";
import { Button, FieldError, FormMessage, Input, Label } from "@renote/ui";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AuthLayout } from "../../components/auth-layout";
import { PasswordField } from "../../components/password-field";
import { authClient } from "../../lib/api/auth";
import { consumeReturnTo, isSafeReturn, rememberReturnTo } from "../../lib/return-to";
import { useSession } from "../../lib/session";
import { mockAuth } from "../../lib/mocks/auth";
import { mocksEnabled } from "../../lib/config";

function useIntendedDestination() {
  const [params] = useSearchParams();
  const next = params.get("next");
  useEffect(() => {
    if (next && isSafeReturn(next)) rememberReturnTo(next);
  }, [next]);
}

export function SignupPage() {
  useIntendedDestination();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = {
      displayName: displayNameSchema.safeParse(displayName),
      email: emailSchema.safeParse(email),
      password: passwordSchema.safeParse(password),
    };
    const nextErrors: Record<string, string> = {};
    if (!parsed.displayName.success) nextErrors.displayName = "Use 1–80 characters.";
    if (!parsed.email.success) nextErrors.email = "Enter a valid email address.";
    if (!parsed.password.success)
      nextErrors.password = "Use 12–128 characters. Spaces are allowed.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setPending(true);
    try {
      const result = await authClient.signUp({
        displayName: parsed.displayName.data!,
        email: parsed.email.data!,
        password: parsed.password.data!,
      });
      setMessage(result.message ?? "Check your email for a verification link.");
    } catch {
      setMessage("We could not send that request. Your entries are still here — try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthLayout
      title="Create your account"
      lede="Make a little room for your ideas. Verify your email, then settle in."
    >
      <form className="space-y-4" onSubmit={onSubmit} noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="display-name">Display name</Label>
          <Input
            id="display-name"
            name="name"
            autoComplete="name"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            aria-invalid={Boolean(errors.displayName)}
            maxLength={80}
            required
          />
          <FieldError>{errors.displayName}</FieldError>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={Boolean(errors.email)}
            required
          />
          <FieldError>{errors.email}</FieldError>
        </div>
        <PasswordField
          id="password"
          label="Password"
          name="new-password"
          autoComplete="new-password"
          value={password}
          onChange={setPassword}
          error={errors.password}
        />
        {message ? <FormMessage>{message}</FormMessage> : null}
        <Button type="submit" variant="primary" pending={pending} className="w-full">
          Create account
        </Button>
        <p className="text-sm text-ink-muted">
          Already registered? <Link to="/login">Sign in</Link>
        </p>
      </form>
    </AuthLayout>
  );
}

export function LoginPage() {
  useIntendedDestination();
  const navigate = useNavigate();
  const session = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage(null);
    try {
      const result = await authClient.signIn({ email, password });
      if (!result.ok) {
        setMessage(
          result.code === "EMAIL_NOT_VERIFIED"
            ? "Verify your email before opening your workspace."
            : result.status === 401
              ? "Email or password is incorrect."
              : (result.message ?? "Sign-in is unavailable. Please try again shortly."),
        );
        return;
      }
      if (result.message) setMessage(result.message);
      await session.refresh();
      navigate(consumeReturnTo("/app"));
    } catch {
      setMessage(
        "Could not reach Renote. Check your connection and make sure the server is running, then try again.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthLayout title="Sign in" lede="Welcome back. Your little corner of the world is right here.">
      <form className="space-y-4" onSubmit={onSubmit}>
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </div>
        <PasswordField
          id="password"
          label="Password"
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
        />
        {message ? <FormMessage>{message}</FormMessage> : null}
        <Button type="submit" variant="primary" pending={pending} className="w-full">
          Sign in
        </Button>
        <div className="flex flex-wrap gap-3 text-sm">
          <Link to="/forgot-password">Forgot password</Link>
          <button
            type="button"
            disabled={cooldown > 0}
            onClick={async () => {
              const result = await authClient.sendVerificationEmail(email);
              setMessage(
                result.ok
                  ? "If that account needs verification, we sent a new link."
                  : (result.message ?? "Try again shortly."),
              );
              if (!result.ok) setCooldown(60);
            }}
          >
            {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend verification"}
          </button>
          <Link to="/signup">Create an account</Link>
        </div>
      </form>
    </AuthLayout>
  );
}

export function VerifyEmailPage() {
  const [params, setParams] = useSearchParams();
  const token = params.get("token");
  const error = params.get("error");
  const [status, setStatus] = useState<"idle" | "verified" | "invalid">(error ? "invalid" : "idle");

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    const consume = mocksEnabled
      ? Promise.resolve(mockAuth.consumeVerification(token))
      : fetch("/api/v1/auth/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        }).then((response) => (response.ok ? "verified" : "invalid"));
    void consume.then((result) => {
      if (!cancelled) setStatus(result === "verified" ? "verified" : "invalid");
    });
    const next = new URLSearchParams(params);
    next.delete("token");
    setParams(next, { replace: true });
    return () => {
      cancelled = true;
    };
  }, [params, setParams, token]);

  return (
    <AuthLayout
      title="Verify your email"
      lede="Verification links expire after 24 hours and do not sign you in by themselves."
    >
      {status === "verified" ? (
        <FormMessage>
          Your email is verified. <Link to="/login">Sign in to open your workspace.</Link>
        </FormMessage>
      ) : null}
      {status === "invalid" ? (
        <FormMessage>
          This verification link is invalid or already used. Request a new one from the sign-in
          page.
        </FormMessage>
      ) : null}
      {status === "idle" ? (
        <FormMessage>
          Open the link from your email, or return to sign in and resend it.
        </FormMessage>
      ) : null}
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    try {
      const result = await authClient.requestPasswordReset(email);
      setMessage(
        result.message ?? "If an account can receive that email, we sent reset instructions.",
      );
    } catch {
      setMessage("We could not send that request. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthLayout
      title="Reset your password"
      lede="We respond the same way whether or not that email has an account."
    >
      <form className="space-y-4" onSubmit={onSubmit}>
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </div>
        {message ? <FormMessage>{message}</FormMessage> : null}
        <Button type="submit" variant="primary" pending={pending}>
          Send reset link
        </Button>
      </form>
    </AuthLayout>
  );
}

export function ResetPasswordPage() {
  const [params, setParams] = useSearchParams();
  const token = params.get("token") ?? "";
  const error = params.get("error");
  const [password, setPassword] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(
    error ? "This reset link is invalid or already used." : null,
  );
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = passwordSchema.safeParse(password);
    if (!parsed.success) {
      setFieldError("Use 12–128 characters. Spaces are allowed.");
      return;
    }
    if (!token) {
      setMessage("This reset link is missing its token. Request a new one.");
      return;
    }
    setPending(true);
    try {
      const result = await authClient.resetPassword({ token, newPassword: password });
      if (!result.ok) {
        setMessage(result.message ?? "This reset link is invalid or already used.");
        return;
      }
      setDone(true);
      setMessage("Password updated. Every session was signed out. Sign in with the new password.");
      const next = new URLSearchParams(params);
      next.delete("token");
      setParams(next, { replace: true });
    } catch {
      setMessage("The reset did not finish. Request a fresh link if this one was already used.");
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthLayout
      title="Choose a new password"
      lede="Reset links expire after 30 minutes and work once."
    >
      {done ? (
        <FormMessage>
          {message} <Link to="/login">Sign in</Link>
        </FormMessage>
      ) : (
        <form className="space-y-4" onSubmit={onSubmit}>
          <PasswordField
            id="new-password"
            label="New password"
            name="new-password"
            autoComplete="new-password"
            value={password}
            onChange={setPassword}
            error={fieldError ?? undefined}
          />
          {message ? <FormMessage>{message}</FormMessage> : null}
          <Button
            type="submit"
            variant="primary"
            pending={pending}
            disabled={!token && !mocksEnabled}
          >
            Update password
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
