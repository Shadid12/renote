import { displayNameSchema, meSchema, themePreferenceSchema } from "@renote/contracts";
import { successEnvelopeSchema } from "@renote/contracts";
import { Button, FieldError, Input, Label } from "@renote/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { apiRequest } from "../../lib/api/client";
import { queryKeys } from "../../lib/api/query-client";
import { useSession } from "../../lib/session";
import { useTheme } from "../../lib/theme";

export function SettingsPage() {
  const session = useSession();
  const theme = useTheme();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [name, setName] = useState(session.me?.user.displayName ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = displayNameSchema.safeParse(name);
    if (!parsed.success) {
      setError("Use 1–80 characters.");
      return;
    }
    setPending(true);
    try {
      const result = await apiRequest("/api/v1/me", {
        method: "PATCH",
        body: { displayName: parsed.data },
        schema: successEnvelopeSchema(meSchema),
      });
      queryClient.setQueryData(queryKeys.me(), result.data);
      setError(null);
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="settings-screen mx-auto max-w-2xl space-y-8 p-8">
      <header>
        <p className="eyebrow">TUNE YOUR WORKSPACE</p>
        <h1 className="font-serif text-4xl">Settings</h1>
        <p className="mt-2 text-sm text-ink-muted">
          A few small adjustments to make this space feel like you.
        </p>
      </header>
      <form className="space-y-3" onSubmit={onSubmit}>
        <Label htmlFor="display-name">Display name</Label>
        <Input id="display-name" value={name} onChange={(event) => setName(event.target.value)} />
        <FieldError>{error}</FieldError>
        <p className="text-sm text-ink-muted">Account email: {session.me?.user.email}</p>
        <Button type="submit" variant="primary" pending={pending}>
          Save profile
        </Button>
      </form>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Appearance</legend>
        {themePreferenceSchema.options.map((option) => (
          <label key={option} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="theme"
              checked={theme.theme === option}
              onChange={() => theme.setTheme(option)}
            />
            {option}
          </label>
        ))}
      </fieldset>
      <div className="flex gap-2">
        <Button
          type="button"
          onClick={() =>
            void session.signOut().then(
              () => navigate("/login", { replace: true }),
              () => setError("Could not sign out. Please try again."),
            )
          }
        >
          Sign out
        </Button>
        <Button
          type="button"
          variant="danger"
          onClick={() =>
            void session.signOut(true).then(
              () => navigate("/login", { replace: true }),
              () => setError("Could not sign out. Please try again."),
            )
          }
        >
          Sign out all devices
        </Button>
      </div>
    </main>
  );
}
