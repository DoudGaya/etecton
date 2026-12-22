import { Suspense } from "react";
import Image from "next/image";
import { redirect, notFound } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { records, getWorkspace, audit } from "@/lib/db";
import { visible, sanitize } from "@/lib/engine";
import {
  modules,
  moduleKeys,
  can,
  type ModuleKey,
  type Data,
  money,
} from "@/lib/config";
import { displayDate } from "@/lib/metrics";
import { PrintButton } from "@/components/print-button";
import { Brand } from "@/components/ui";
async function Content({
  params,
  searchParams,
}: {
  params: Promise<{ module: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await currentUser();
  if (!user) redirect("/");
  const { module } = await params;
  if (!moduleKeys.includes(module as ModuleKey)) notFound();
  const key = module as ModuleKey;
  if (!can(user, key, "export"))
    return (
      <main className="print-page">
        <h1>Export access required</h1>
        <p>Your role does not permit printing this module.</p>
      </main>
    );
  const query = await searchParams,
    ws = (await getWorkspace())!;
  const all = (await records())
    .filter((r) => visible(user, r))
    .map((r) => sanitize(user, r));
  const selected = all.filter(
    (r) =>
      r.module === key &&
      (key!=="staff"||(r.status==="Approved"&&!r.data.revisionOf)) &&
      (!query.id || r.id === query.id) &&
      (!query.site ||
        query.site === "all" ||
        r.siteId === query.site ||
        key === "inventory") &&
      (!r.data.date ||
        ((!query.from || String(r.data.date) >= query.from) &&
          (!query.to || String(r.data.date) <= query.to))),
  );
  await audit(user.id, "Print generated", key, query.id || "report", {
    site: query.site || "all",
    from: query.from,
    to: query.to,
    count: selected.length,
  });
  return (
    <main className="print-page">
      <PrintButton />
      <header className="print-header">
        <div>
          <Brand />
          <h1>{ws.company}</h1>
          <p>
            {ws.project} · {ws.reference}
            <br />
            {modules[key].title} · {query.from || "Project start"} to{" "}
            {query.to || "Current"}
          </p>
        </div>
        <p>
          Generated{" "}
          {new Date().toLocaleString("en-GB", { timeZone: "Africa/Lagos" })}
          <br />
          Africa/Lagos · NGN
          <br />
          {selected.length} source records · Status shown per record
        </p>
      </header>
      {!selected.length && <p>No authorized records match these filters.</p>}
      {key === "staff" ? (
        <div className="staff-id-grid">
          {selected.map((r) => (
            <article className="staff-id" key={r.id}>
              <Brand />
              <p>
                {ws.company} · {ws.reference}
              </p>
              <h2>{String(r.data.name)}</h2>
              <p>
                {String(r.data.trade)}
                <br />
                {String(
                  all.find((s) => s.id === r.siteId)?.data.name || ws.project,
                )}
                <br />
                Status: {String(r.data.state)}
              </p>
              <div className="staff-id-bottom">
                <div>
                  <strong>{String(r.data.staffNumber)}</strong>
                  <p>
                    STAFF IDENTIFICATION
                    <br />
                    Scan to verify current status.
                  </p>
                </div>
                <Image
                  src={`/api/staff/${r.id}/qr`}
                  alt={`QR verification for ${String(r.data.name)}`}
                  width={100}
                  height={100}
                  unoptimized
                />
              </div>
            </article>
          ))}
        </div>
      ) : (
        selected.map((r) => (
          <article key={r.id} className="print-record">
            <h2>
              {query.employee ? "Individual payslip · " : ""}
              {r.reference} ·{" "}
              {String(
                r.data.name ||
                  r.data.description ||
                  r.data.custodian ||
                  modules[key].singular,
              )}{" "}
              · {r.status}
            </h2>
            <dl>
              {modules[key].fields
                .filter((f) => r.data[f.key] !== undefined)
                .map((f) => (
                  <div key={f.key}>
                    <dt>{f.label}</dt>
                    <dd>
                      {["amount", "rate", "cost", "total"].includes(f.key)
                        ? money(r.data[f.key])
                        : String(r.data[f.key] || "—")}
                    </dd>
                  </div>
                ))}
              <div>
                <dt>Site</dt>
                <dd>
                  {String(
                    all.find((s) => s.id === r.siteId)?.data.name ||
                      "Project-wide",
                  )}
                </dd>
              </div>
              <div>
                <dt>Approved by / on</dt>
                <dd>
                  {String(r.data.approvedBy || "—")} ·{" "}
                  {displayDate(r.data.approvedAt)}
                </dd>
              </div>
              {r.data.paymentReference ? (
                <div>
                  <dt>Payment reference</dt>
                  <dd>{String(r.data.paymentReference)}</dd>
                </div>
              ) : null}
            </dl>
            {Array.isArray(r.data.lines) && (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      {key === "payroll" ? (
                        <>
                          <th>Staff</th>
                          <th>Base pay</th>
                          <th>Overtime</th>
                          <th>Allowances</th>
                          <th>Deductions</th>
                          <th>Net pay</th>
                        </>
                      ) : (
                        <>
                          <th>Work item</th>
                          <th>Section</th>
                          <th>Quantity</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {(r.data.lines as Data[])
                      .filter(
                        (l) =>
                          key !== "payroll" ||
                          !query.employee ||
                          l.staffId === query.employee,
                      )
                      .map((l, i) => (
                        <tr key={i}>
                          {key === "payroll" ? (
                            <>
                              <td>
                                {String(l.name)} · {String(l.staffNumber)}
                              </td>
                              <td>{money(l.base)}</td>
                              <td>{money(l.overtime)}</td>
                              <td>{money(l.allowances)}</td>
                              <td>{money(l.deductions)}</td>
                              <td>{money(l.net)}</td>
                            </>
                          ) : (
                            <>
                              <td>
                                {String(
                                  all.find((b) => b.id === l.workItemId)?.data
                                    .name || l.workItemId,
                                )}
                              </td>
                              <td>{String(l.section)}</td>
                              <td>{String(l.quantity)}</td>
                            </>
                          )}
                        </tr>
                      ))}
                  </tbody>
                </table>
                {key === "payroll" && (
                  <p>
                    Net total:{" "}
                    {money(
                      query.employee
                        ? (r.data.lines as Data[]).find(
                            (l) => l.staffId === query.employee,
                          )?.net || 0
                        : r.data.total,
                    )}
                    . Formula: effective-dated rate × approved attendance +
                    overtime × multiplier + allowances − deductions.
                  </p>
                )}
              </div>
            )}
          </article>
        ))
      )}
    </main>
  );
}
export default function Page(props: {
  params: Promise<{ module: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  return (
    <Suspense fallback={null}>
      <Content {...props} />
    </Suspense>
  );
}
