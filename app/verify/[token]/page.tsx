import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { db, getWorkspace } from "@/lib/db";
import { Brand, Badge } from "@/components/ui";
import { currentUser } from "@/lib/auth";
import { can, scopeAllows } from "@/lib/config";
import { AttendanceScan } from "@/components/attendance-scan";
async function Content({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  if (!/^[a-f0-9]{48}$/.test(token)) notFound();
  const row = await db()
    .prepare(
      "SELECT data,siteId FROM records WHERE module='staff' AND deleted=0 AND status='Approved' AND json_extract(data,'$.revisionOf') IS NULL AND json_extract(data,'$.qrToken')=?",
    )
    .get(token);
  if (!row) notFound();
  const data = JSON.parse(String(row.data)),
    ws = (await getWorkspace())!;
  const user = await currentUser();
  return (
    <main className="verify-page">
      <article className="verify-card">
        <Brand />
        <h1>{String(data.name)}</h1>
        <p>
          {String(data.trade)}
          <br />
          {ws.company}
          <br />
          Staff ID: {String(data.staffNumber)}
        </p>
        <Badge
          status={data.qrActive === false ? "ID disabled" : String(data.state)}
        />
        {user &&
          can(user, "attendance", "create") &&
          scopeAllows(user, String(row.siteId)) &&
          data.qrActive !== false &&
          data.state === "Active" && <AttendanceScan token={token} />}
        <small>
          This page verifies the current status of an E-Tecton staff ID.
          Attendance and site access must be verified by the site supervisor. No
          payroll or private contact information is shared.
        </small>
      </article>
    </main>
  );
}
export default function Page(props: { params: Promise<{ token: string }> }) {
  return (
    <Suspense fallback={null}>
      <Content {...props} />
    </Suspense>
  );
}
