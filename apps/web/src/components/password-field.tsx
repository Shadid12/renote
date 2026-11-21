import { useState } from "react";
import { FieldError, Input, Label } from "@renote/ui";

export function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  error,
  name = "password",
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  error?: string;
  name?: string;
}) {
  const [visible, setVisible] = useState(false);
  const errorId = `${id}-error`;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          minLength={12}
          maxLength={128}
          required
        />
        <button
          type="button"
          className="h-10 shrink-0 rounded-[var(--radius-control)] border border-line px-3 text-sm"
          onClick={() => setVisible((current) => !current)}
          aria-pressed={visible}
        >
          {visible ? "Hide" : "Show"}
        </button>
      </div>
      <FieldError id={errorId}>{error}</FieldError>
    </div>
  );
}
