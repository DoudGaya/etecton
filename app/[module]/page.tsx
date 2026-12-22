import { notFound } from "next/navigation";
import { Suspense } from "react";
import { moduleKeys } from "@/lib/config";
import { WorkspacePage } from "../workspace-page";
async function ModulePage({ params }: { params: Promise<{ module: string }> }) {
  const { module } = await params;
  if (
    ![
      ...moduleKeys,
      "progress",
      "approvals",
      "reports",
      "settings",
      "users",
      "audit",
      "notifications",
      "operations",
      "analytics",
    ].includes(module)
  )
    notFound();
  return <WorkspacePage active={module} />;
}
export default function Page(props: { params: Promise<{ module: string }> }) {
  return (
    <Suspense fallback={null}>
      <ModulePage {...props} />
    </Suspense>
  );
}
