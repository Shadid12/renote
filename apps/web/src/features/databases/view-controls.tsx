import type {
  DatabaseFilter,
  DatabaseProperty,
  DatabaseSort,
  FilterOperator,
  ViewConfig,
} from "@renote/contracts";
import { MAX_FILTERS, MAX_SORTS } from "@renote/contracts";
import { Button } from "@renote/ui";
import {
  operatorNeedsValue,
  operatorsFor,
  OPERATOR_LABELS,
  OPTION_TYPES,
  sortedOptions,
} from "./values";
import { useDatabaseContext } from "./use-database";

export function orderedProperties(properties: DatabaseProperty[], config: ViewConfig) {
  const live = properties
    .filter((property) => !property.deletedAt)
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  return [...live].sort((a, b) => {
    const index = (id: string) => {
      const i = config.columns?.findIndex((column) => column.propertyId === id) ?? -1;
      return i < 0 ? live.length + live.findIndex((property) => property.id === id) : i;
    };
    return index(a.id) - index(b.id);
  });
}

function initialFilter(property: DatabaseProperty): DatabaseFilter {
  if (property.type === "checkbox")
    return { propertyId: property.id, operator: "eq", value: false };
  if (operatorsFor(property.type).includes("not_empty"))
    return { propertyId: property.id, operator: "not_empty" };
  return { propertyId: property.id, operator: "after", value: new Date().toISOString() };
}

export function ViewControls({
  config,
  onChange,
}: {
  config: ViewConfig;
  onChange: (config: ViewConfig) => void;
}) {
  const { schema } = useDatabaseContext();
  const properties = orderedProperties(schema.properties, config);
  const filters = config.filters ?? [];
  const sorts = config.sorts ?? [];
  const changeFilter = (index: number, next: DatabaseFilter) =>
    onChange({ ...config, filters: filters.map((filter, i) => (i === index ? next : filter)) });
  const changeSort = (index: number, next: DatabaseSort) =>
    onChange({ ...config, sorts: sorts.map((sort, i) => (i === index ? next : sort)) });
  function columnChange(id: string, input: { hidden?: boolean; width?: number }) {
    onChange({
      ...config,
      columns: properties.map((property) => ({
        ...config.columns?.find((column) => column.propertyId === property.id),
        propertyId: property.id,
        ...(property.id === id ? input : {}),
      })),
    });
  }
  return (
    <details className="db-view-controls">
      <summary>
        Filter, sort & columns
        {filters.length || sorts.length
          ? ` · ${filters.length} filters, ${sorts.length} sorts`
          : ""}
      </summary>
      <div className="db-settings">
        <section aria-label="Filters">
          <h3>
            Filters <span className="db-hint">All conditions must match</span>
          </h3>
          {filters.map((filter, index) => {
            const property = properties.find((item) => item.id === filter.propertyId);
            if (!property)
              return (
                <div key={index}>
                  Unavailable property{" "}
                  <Button
                    onClick={() =>
                      onChange({ ...config, filters: filters.filter((_, i) => i !== index) })
                    }
                  >
                    Remove
                  </Button>
                </div>
              );
            return (
              <div className="db-rule" key={index}>
                <select
                  className="db-input"
                  aria-label={`Filter ${index + 1} property`}
                  value={property.id}
                  onChange={(event) => {
                    const next = properties.find((item) => item.id === event.target.value);
                    if (next) changeFilter(index, initialFilter(next));
                  }}
                >
                  {properties.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
                <select
                  className="db-input"
                  aria-label={`Filter ${index + 1} operator`}
                  value={filter.operator}
                  onChange={(event) => {
                    const operator = event.target.value as FilterOperator;
                    const value =
                      property.type === "checkbox"
                        ? false
                        : property.type === "number"
                          ? 0
                          : property.type.endsWith("_time")
                            ? new Date().toISOString()
                            : property.type === "date"
                              ? new Date().toISOString().slice(0, 10)
                              : OPTION_TYPES.includes(property.type)
                                ? (sortedOptions(schema.options, property.id)[0]?.id ?? "")
                                : "";
                    changeFilter(index, {
                      propertyId: property.id,
                      operator,
                      ...(operatorNeedsValue(operator) ? { value } : {}),
                    });
                  }}
                >
                  {operatorsFor(property.type).map((operator) => (
                    <option key={operator} value={operator}>
                      {OPERATOR_LABELS[operator]}
                    </option>
                  ))}
                </select>
                {operatorNeedsValue(filter.operator) ? (
                  property.type === "checkbox" ? (
                    <select
                      className="db-input"
                      aria-label={`Filter ${index + 1} value`}
                      value={String(filter.value)}
                      onChange={(event) =>
                        changeFilter(index, { ...filter, value: event.target.value === "true" })
                      }
                    >
                      <option value="true">Checked</option>
                      <option value="false">Unchecked</option>
                    </select>
                  ) : OPTION_TYPES.includes(property.type) ? (
                    <select
                      className="db-input"
                      aria-label={`Filter ${index + 1} value`}
                      value={String(filter.value ?? "")}
                      onChange={(event) =>
                        changeFilter(index, { ...filter, value: event.target.value })
                      }
                    >
                      <option value="" disabled>
                        Choose option
                      </option>
                      {sortedOptions(schema.options, property.id, true).map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                          {option.deletedAt ? " (deleted)" : ""}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      className="db-input"
                      aria-label={`Filter ${index + 1} value`}
                      type={
                        property.type === "number"
                          ? "number"
                          : property.type === "date" || property.type.endsWith("_time")
                            ? "date"
                            : "text"
                      }
                      value={String(filter.value ?? "").slice(
                        0,
                        property.type.endsWith("_time") ? 10 : undefined,
                      )}
                      onChange={(event) => {
                        const raw = event.target.value;
                        if (property.type === "number" && !raw) return;
                        if (property.type.endsWith("_time") && !raw) return;
                        changeFilter(index, {
                          ...filter,
                          value:
                            property.type === "number"
                              ? Number(raw)
                              : property.type.endsWith("_time")
                                ? `${raw}T00:00:00.000Z`
                                : raw,
                        });
                      }}
                    />
                  )
                ) : null}
                <Button
                  aria-label={`Remove filter ${index + 1}`}
                  onClick={() =>
                    onChange({ ...config, filters: filters.filter((_, i) => i !== index) })
                  }
                >
                  ×
                </Button>
              </div>
            );
          })}
          <Button
            disabled={filters.length >= MAX_FILTERS || !properties.length}
            onClick={() =>
              onChange({ ...config, filters: [...filters, initialFilter(properties[0]!)] })
            }
          >
            + Add filter
          </Button>
        </section>
        <section aria-label="Sorts">
          <h3>
            Sorts <span className="db-hint">Applied in this order</span>
          </h3>
          {sorts.map((sort, index) => (
            <div className="db-rule" key={index}>
              <select
                className="db-input"
                aria-label={`Sort ${index + 1} property`}
                value={sort.propertyId}
                onChange={(event) => changeSort(index, { ...sort, propertyId: event.target.value })}
              >
                {properties
                  .filter(
                    (item) =>
                      item.id === sort.propertyId || !sorts.some((s) => s.propertyId === item.id),
                  )
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
              </select>
              <select
                className="db-input"
                aria-label={`Sort ${index + 1} direction`}
                value={sort.direction}
                onChange={(event) =>
                  changeSort(index, { ...sort, direction: event.target.value as "asc" | "desc" })
                }
              >
                <option value="asc">Ascending</option>
                <option value="desc">Descending</option>
              </select>
              <Button
                aria-label={`Remove sort ${index + 1}`}
                onClick={() => onChange({ ...config, sorts: sorts.filter((_, i) => i !== index) })}
              >
                ×
              </Button>
            </div>
          ))}
          <Button
            disabled={sorts.length >= MAX_SORTS || sorts.length >= properties.length}
            onClick={() => {
              const property = properties.find(
                (item) => !sorts.some((sort) => sort.propertyId === item.id),
              );
              if (property)
                onChange({
                  ...config,
                  sorts: [...sorts, { propertyId: property.id, direction: "asc" }],
                });
            }}
          >
            + Add sort
          </Button>
        </section>
        <section aria-label="Columns">
          <h3>Columns</h3>
          {properties.map((property, index) => {
            const column = config.columns?.find((item) => item.propertyId === property.id);
            return (
              <div className="db-column-setting" key={property.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={!column?.hidden}
                    disabled={property.type === "title"}
                    onChange={(event) =>
                      columnChange(property.id, { hidden: !event.target.checked })
                    }
                  />{" "}
                  {property.name}
                </label>
                <input
                  className="db-input"
                  type="number"
                  aria-label={`Width of ${property.name}`}
                  min={50}
                  max={2000}
                  value={column?.width ?? (property.type === "title" ? 260 : 180)}
                  onChange={(event) => {
                    const width = Number(event.target.value);
                    if (width >= 50 && width <= 2000) columnChange(property.id, { width });
                  }}
                />
                <Button
                  aria-label={`Move ${property.name} left`}
                  disabled={index === 0}
                  onClick={() => {
                    const reordered = [...properties];
                    [reordered[index - 1], reordered[index]] = [
                      reordered[index]!,
                      reordered[index - 1]!,
                    ];
                    onChange({
                      ...config,
                      columns: reordered.map((item) => ({
                        ...config.columns?.find((col) => col.propertyId === item.id),
                        propertyId: item.id,
                      })),
                    });
                  }}
                >
                  ←
                </Button>
              </div>
            );
          })}
        </section>
      </div>
    </details>
  );
}
