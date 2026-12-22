"use client";
import { AUTOMATIC_FIELDS } from "@/lib/form-layout";
import { approved, type Data, type Field, type Snapshot } from "@/lib/config";

export function RecordFields({
  fields,
  editing = false,
  values,
  snapshot,
  site,
  categories,
  onChange,
}: {
  fields: Field[];
  editing?: boolean;
  values: Data;
  snapshot: Snapshot;
  site: string;
  categories: string[];
  onChange: (key: string, value: string) => void;
}) {
  return (
    <div className="form-grid">
      {fields.map((f) => {
        const automatic = AUTOMATIC_FIELDS.has(f.key) && !editing;
        const value = String(values[f.key] ?? "");
        const required = f.required && !automatic;
        const source = f.source;
        const records =
          source && source !== "users"
            ? snapshot.records.filter(
                (r) =>
                  r.module === source &&
                  !r.deleted &&
                  r.status !== "Archived" &&
                  r.status !== "Reversed" &&
                  (["destinationId", "destinationStoreId"].includes(f.key) ||
                    !r.siteId ||
                    r.siteId === site) &&
                  (source !== "boq" || approved(r)),
              )
            : [];
        const change = (
          event: React.ChangeEvent<
            HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
          >,
        ) => onChange(f.key, event.target.value);
        return (
          <label
            key={f.key}
            className={f.type === "textarea" ? "span-two" : ""}
          >
            {f.label}
            {(!required || automatic) && (
              <span className="optional">
                {automatic ? "Automatic" : "Optional"}
              </span>
            )}
            {f.key === "entryUnit" ? (
              <select name={f.key} value={value} onChange={change}>
                <option value="">Material base unit</option>
                {snapshot.records
                  .filter((r) => r.id === values.itemId)
                  .flatMap((r) => [
                    { unit: r.data.unit },
                    ...((r.data.conversions || []) as Data[]),
                  ])
                  .map((c) => (
                    <option key={String(c.unit)} value={String(c.unit)}>
                      {String(c.unit)}
                    </option>
                  ))}
              </select>
            ) : f.type === "textarea" ? (
              <textarea
                name={f.key}
                value={value}
                onChange={change}
                required={required}
                rows={2}
                maxLength={5000}
              />
            ) : f.type === "select" ? (
              <select
                name={f.key}
                value={value}
                onChange={change}
                required={required}
              >
                <option value="">
                  {required
                    ? `Choose ${f.label.toLowerCase()}`
                    : "Not specified"}
                </option>
                {[
                  ...new Set([
                    ...(f.options || []),
                    ...(f.key === "category" ? categories : []),
                  ]),
                ].map((option) => (
                  <option key={option}>{option}</option>
                ))}
                {source === "users" &&
                  (snapshot.members || []).map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                {records.map((r) => (
                  <option key={r.id} value={r.id}>
                    {String(r.data.name || r.data.custodian || r.reference)}
                  </option>
                ))}
              </select>
            ) : (
              <input
                name={f.key}
                type={f.type || "text"}
                value={value}
                onChange={change}
                required={required}
                min={f.min}
                step={f.type === "number" ? "any" : undefined}
                maxLength={f.type === "number" ? undefined : 500}
                placeholder={automatic ? "Generated automatically" : undefined}
              />
            )}
            {f.hint && <small>{f.hint}</small>}
          </label>
        );
      })}
    </div>
  );
}
