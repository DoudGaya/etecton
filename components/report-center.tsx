"use client";
import { useState, useEffect } from "react";
import { Download, RefreshCw, LoaderCircle, Clock3 } from "lucide-react";
import { moduleKeys, modules, can, type Snapshot } from "@/lib/config";
import { api, Badge } from "./ui";
import { displayDate } from "@/lib/metrics";
export function ReportCenter({
  snapshot,
  site,
  start,
  end,
}: {
  snapshot: Snapshot;
  site: string;
  start: string;
  end: string;
}) {
  const available = moduleKeys.filter((m) => can(snapshot.user, m, "export"));
  const [selected, setSelected] = useState<string>(available[0] || ""),
    [format, setFormat] = useState("xlsx"),
    [jobs, setJobs] = useState<
      {
        id: string;
        status: string;
        name?: string;
        error?: string;
        createdAt: string;
        filters: string;
      }[]
    >([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const update = () =>
      api("/api/report-jobs")
        .then((result) => {
          if (active) setJobs(result);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    queueMicrotask(update);
    const timer = setInterval(update, 4000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  async function generate() {
    setBusy(true);
    setError("");
    try {
      await api("/api/report-jobs", {
        module: selected,
        format,
        site,
        from: start,
        to: end,
      });
      setJobs(await api("/api/report-jobs"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel report-center">
      <div className="panel-heading">
        <div>
          <h2>
            <Clock3 size={16} />
            Create a report
          </h2>
          <p>
            Choose what you need and a file format. The report uses the site and
            dates selected above.
          </p>
        </div>
      </div>
      <div className="report-job-form">
        <label>
          Report
          <select
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
          >
            {available.map((m) => (
              <option key={m} value={m}>
                {modules[m].title}
              </option>
            ))}
            {can(snapshot.user, "boq", "export") && (
              <option value="progress">Progress reconciliation</option>
            )}
          </select>
        </label>
        <label>
          Format
          <select value={format} onChange={(e) => setFormat(e.target.value)}>
            <option value="xlsx">Excel</option>
            <option value="csv">CSV</option>
            <option value="pdf">PDF report</option>
          </select>
        </label>
        <button
          className="button primary"
          disabled={busy || !selected}
          onClick={generate}
        >
          {busy ? (
            <LoaderCircle className="spin" size={15} />
          ) : (
            <RefreshCw size={15} />
          )}
          Generate report
        </button>
      </div>
      {error && <p className="form-error">{error}</p>}
      {jobs.length > 0 && (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Report</th>
                <th>Requested</th>
                <th>Status</th>
                <th>Download</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => {
                const filters = JSON.parse(job.filters);
                return (
                  <tr key={job.id}>
                    <td>
                      <strong>
                        {modules[filters.module as keyof typeof modules]
                          ?.title || "Progress"}
                      </strong>
                      <small>
                        {filters.from} – {filters.to} ·{" "}
                        {filters.format?.toUpperCase()}
                      </small>
                      {job.error && (
                        <small className="overrun">{job.error}</small>
                      )}
                    </td>
                    <td>{displayDate(job.createdAt)}</td>
                    <td>
                      <Badge status={job.status} />
                    </td>
                    <td>
                      {job.status === "Ready" ? (
                        <a
                          className="button secondary"
                          href={`/api/report-jobs?id=${job.id}&download=true`}
                        >
                          <Download size={14} />
                          Download
                        </a>
                      ) : job.status === "Running" ||
                        job.status === "Queued" ? (
                        <LoaderCircle className="spin" size={15} />
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
