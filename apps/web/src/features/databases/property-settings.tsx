import type { DatabaseProperty, EditablePropertyType, OptionColor } from "@renote/contracts";
import { Button, Dialog, useToast } from "@renote/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { isApiError } from "../../lib/api/errors";
import { queryKeys } from "../../lib/api/query-client";
import {
  createProperty,
  deleteProperty,
  restoreProperty,
  updateOption,
  updateProperty,
} from "./api";
import {
  EDITABLE_TYPES,
  isSystem,
  OPTION_COLORS,
  OPTION_TYPES,
  PROPERTY_TYPE_LABELS,
  sortedOptions,
} from "./values";
import { upsertOption, upsertProperty, useDatabaseContext } from "./use-database";

export function PropertySettings({
  property,
  open,
  onClose,
}: {
  property?: DatabaseProperty;
  open: boolean;
  onClose: () => void;
}) {
  const { databaseId, schema, addOption } = useDatabaseContext();
  const client = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(property?.name ?? "");
  const [type, setType] = useState<EditablePropertyType>(
    property && !isSystem(property) ? (property.type as EditablePropertyType) : "text",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [newOption, setNewOption] = useState("");

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(isApiError(failure) ? failure.message : "The property could not be updated.");
    } finally {
      setBusy(false);
      void client.invalidateQueries({ queryKey: queryKeys.database(databaseId) });
      void client.invalidateQueries({ queryKey: queryKeys.databaseRows(databaseId) });
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      title={property ? "Property settings" : "New property"}
    >
      <form
        className="db-settings"
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            const updated = property
              ? await updateProperty(databaseId, property.id, {
                  expectedRevision: property.revision,
                  name: name.trim(),
                  ...(!isSystem(property) ? { type } : {}),
                })
              : await createProperty(databaseId, { name: name.trim(), type });
            upsertProperty(client, databaseId, updated);
            onClose();
          });
        }}
      >
        <label>
          Name
          <input
            className="db-input"
            autoFocus
            required
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
            disabled={busy}
          />
        </label>
        {!property || !isSystem(property) ? (
          <label>
            Type
            <select
              className="db-input"
              value={type}
              disabled={busy || Boolean(property?.valueCount)}
              onChange={(event) => setType(event.target.value as EditablePropertyType)}
            >
              {EDITABLE_TYPES.map((item) => (
                <option key={item} value={item}>
                  {PROPERTY_TYPE_LABELS[item]}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="db-hint">System property · {PROPERTY_TYPE_LABELS[property.type]}</p>
        )}
        {property?.valueCount ? (
          <p className="db-hint">Clear this property’s values before changing its type.</p>
        ) : null}
        {property && OPTION_TYPES.includes(property.type) ? (
          <fieldset disabled={busy}>
            <legend>Options</legend>
            {sortedOptions(schema.options, property.id).map((option) => (
              <div className="db-option-setting" key={option.id}>
                <input
                  className="db-input"
                  aria-label={`Rename ${option.label}`}
                  defaultValue={option.label}
                  key={`${option.id}:${option.label}`}
                  onBlur={(event) => {
                    const label = event.target.value.trim();
                    if (label && label !== option.label)
                      void run(async () => {
                        const result = await updateOption(databaseId, property.id, option.id, {
                          expectedRevision: property.revision,
                          label,
                        });
                        upsertOption(client, databaseId, result.option);
                        upsertProperty(client, databaseId, result.property);
                      });
                  }}
                />
                <select
                  className="db-input"
                  aria-label={`Color for ${option.label}`}
                  value={option.color}
                  onChange={(event) =>
                    void run(async () => {
                      const result = await updateOption(databaseId, property.id, option.id, {
                        expectedRevision: property.revision,
                        color: event.target.value as OptionColor,
                      });
                      upsertOption(client, databaseId, result.option);
                      upsertProperty(client, databaseId, result.property);
                    })
                  }
                >
                  {OPTION_COLORS.map((color) => (
                    <option key={color}>{color}</option>
                  ))}
                </select>
                <Button
                  type="button"
                  aria-label={`Delete ${option.label}`}
                  onClick={() =>
                    void run(async () => {
                      const result = await updateOption(
                        databaseId,
                        property.id,
                        option.id,
                        { expectedRevision: property.revision },
                        true,
                      );
                      upsertOption(client, databaseId, result.option);
                      upsertProperty(client, databaseId, result.property);
                    })
                  }
                >
                  ×
                </Button>
              </div>
            ))}
            <div className="db-option-setting">
              <input
                className="db-input"
                aria-label="New option"
                placeholder="New option…"
                value={newOption}
                onChange={(event) => setNewOption(event.target.value)}
              />
              <Button
                type="button"
                disabled={!newOption.trim()}
                onClick={() =>
                  void run(async () => {
                    if (await addOption(property, newOption.trim())) setNewOption("");
                  })
                }
              >
                Add
              </Button>
            </div>
            <p className="db-hint">Deleting an option keeps existing values, marked as deleted.</p>
          </fieldset>
        ) : null}
        {error ? <p role="alert">{error}</p> : null}
        <div className="db-actions">
          {property && !isSystem(property) ? (
            <Button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const deleted = await deleteProperty(databaseId, property.id, property.revision);
                  upsertProperty(client, databaseId, deleted);
                  toast.push("Property moved to deleted properties. Its values are kept.");
                  onClose();
                })
              }
            >
              Delete property
            </Button>
          ) : null}
          <Button type="submit" variant="primary" disabled={busy || !name.trim()}>
            {busy ? "Saving…" : "Save property"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function DeletedProperties() {
  const { schema, databaseId, canEdit } = useDatabaseContext();
  const client = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const deleted = schema.properties.filter((property) => property.deletedAt);
  if (!canEdit || !deleted.length) return null;
  return (
    <details className="db-deleted">
      <summary>Deleted properties ({deleted.length})</summary>
      {deleted.map((property) => (
        <div key={property.id}>
          {property.name}
          <Button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                upsertProperty(client, databaseId, await restoreProperty(databaseId, property.id));
              } catch (error) {
                toast.push(isApiError(error) ? error.message : "Could not restore this property.");
              } finally {
                setBusy(false);
              }
            }}
          >
            Restore
          </Button>
        </div>
      ))}
    </details>
  );
}
