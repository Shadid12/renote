import type { DatabaseProperty, DatabaseRow } from "@renote/contracts";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@renote/ui";
import { useRef, useState, type KeyboardEvent } from "react";
import {
  cellValue,
  displayValue,
  editText,
  OPTION_TYPES,
  parseInput,
  sortedOptions,
} from "./values";
import { useDatabaseContext } from "./use-database";

/** The edit snapshot is deliberately isolated from polling until the user commits or cancels. */
export function DatabaseCell({ row, property }: { row: DatabaseRow; property: DatabaseProperty }) {
  const { schema, canEdit, save, isSaving, addOption } = useDatabaseContext();
  const value = cellValue(row, property);
  const pending = isSaving(row.id, property.id);
  const [edit, setEdit] = useState<{ row: DatabaseRow; text: string } | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const committing = useRef(false);
  const cancelled = useRef(false);
  const lastAttempt = useRef<string | null>(null);
  const label = `${property.name}: ${displayValue(property, value, schema.options)}`;

  async function commit(retry = false) {
    if (!edit || committing.current || cancelled.current) return;
    if (!retry && lastAttempt.current === edit.text) return;
    const parsed = parseInput(property.type, edit.text);
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }
    committing.current = true;
    lastAttempt.current = edit.text;
    const ok = await save(edit.row, property, parsed.value);
    committing.current = false;
    if (ok) {
      setEdit(null);
      setError("");
    } else setError("Not saved. Retry or press Escape to cancel.");
  }

  function navigate(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      cancelled.current = true;
      setEdit(null);
      setError("");
    } else if (event.key === "Enter") {
      event.preventDefault();
      void commit();
    }
  }

  if (property.type === "created_time" || property.type === "updated_time") {
    return (
      <span className="db-cell-readonly" title={String(value)}>
        {displayValue(property, value, schema.options)}
      </span>
    );
  }
  if (!canEdit)
    return (
      <span className="db-cell-readonly">{displayValue(property, value, schema.options)}</span>
    );
  if (property.type === "checkbox") {
    return (
      <label className="db-checkbox">
        <input
          type="checkbox"
          aria-label={property.name}
          checked={value === true}
          disabled={pending}
          onChange={(event) => void save(row, property, event.target.checked)}
        />
        {pending ? <span className="sr-only">Saving</span> : null}
      </label>
    );
  }
  if (OPTION_TYPES.includes(property.type)) {
    const options = sortedOptions(schema.options, property.id);
    const selected = Array.isArray(value)
      ? (value as string[])
      : typeof value === "string"
        ? [value]
        : [];
    const matches = options.filter((option) =>
      option.label.toLowerCase().includes(search.toLowerCase()),
    );
    async function choose(id: string | null) {
      const next =
        property.type === "multi_select"
          ? id === null
            ? null
            : selected.includes(id)
              ? selected.filter((item) => item !== id)
              : [...selected, id]
          : id;
      if (await save(row, property, next)) {
        setSearch("");
        if (property.type !== "multi_select") setOpen(false);
      }
    }
    return (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger className="db-cell-button" aria-label={label} disabled={pending}>
          {selected.length ? (
            selected.map((id) => {
              const option = schema.options.find((item) => item.id === id);
              return (
                <span key={id} className="db-option" data-color={option?.color ?? "gray"}>
                  {option?.label ?? "Unknown option"}
                  {option?.deletedAt ? " (deleted)" : ""}
                </span>
              );
            })
          ) : (
            <span className="db-empty">Empty</span>
          )}
        </PopoverTrigger>
        <PopoverContent className="db-option-picker" align="start">
          <input
            className="db-input"
            aria-label="Find or create an option"
            placeholder="Find or create an option…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <div role="group" aria-label={property.name}>
            {matches.map((option) => (
              <button
                type="button"
                key={option.id}
                className="db-option-choice"
                aria-pressed={selected.includes(option.id)}
                disabled={pending || creating}
                onClick={() => void choose(option.id)}
              >
                <span className="db-option" data-color={option.color}>
                  {option.label}
                </span>
                <span>{selected.includes(option.id) ? "✓" : ""}</span>
              </button>
            ))}
            {!matches.length ? <p className="db-hint">No matching options.</p> : null}
          </div>
          {search.trim() &&
          !options.some((option) => option.label.toLowerCase() === search.trim().toLowerCase()) ? (
            <Button
              type="button"
              disabled={creating || pending}
              onClick={async () => {
                setCreating(true);
                const option = await addOption(property, search.trim());
                if (option) await choose(option.id);
                setCreating(false);
              }}
            >
              {creating ? "Creating…" : `Create “${search.trim()}”`}
            </Button>
          ) : null}
          <Button type="button" disabled={pending} onClick={() => void choose(null)}>
            Clear
          </Button>
        </PopoverContent>
      </Popover>
    );
  }
  if (edit)
    return (
      <div className="db-edit" data-editing="true">
        <input
          autoFocus
          className="db-input"
          aria-label={property.name}
          aria-invalid={Boolean(error)}
          type={property.type === "date" ? "date" : "text"}
          inputMode={
            property.type === "number" ? "decimal" : property.type === "email" ? "email" : "text"
          }
          value={edit.text}
          disabled={pending}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => {
            setEdit({ ...edit, text: event.target.value });
            setError("");
          }}
          onBlur={() => void commit()}
          onKeyDown={navigate}
        />
        {error ? (
          <span className="db-cell-error" role="alert">
            {error}{" "}
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => void commit(true)}
            >
              Retry
            </button>
          </span>
        ) : null}
      </div>
    );
  return (
    <button
      type="button"
      className="db-cell-button"
      aria-label={label}
      disabled={pending}
      onClick={() => {
        cancelled.current = false;
        lastAttempt.current = null;
        setEdit({ row, text: editText(property.type, value) });
      }}
    >
      {value === null || value === "" ? (
        <span className="db-empty">{property.type === "title" ? "Untitled" : "Empty"}</span>
      ) : (
        displayValue(property, value, schema.options)
      )}
      {pending ? <span className="sr-only">Saving</span> : null}
    </button>
  );
}
