import { Suspense } from "react";
import { currentUser } from "@/lib/auth";
import { getWorkspace } from "@/lib/db";
import { getSnapshot } from "@/lib/engine";
import { AuthScreen } from "@/components/auth-screen";
import { WorkspaceApp } from "@/components/workspace-app";
import { Loading } from "@/components/ui";
async function WorkspaceContent({ active }: { active: string }) {
  const user = await currentUser();
  if (!user) {
    const ws = await getWorkspace();
    return <AuthScreen setup={!ws} production={!!process.env.VERCEL} />;
  }
  return (
    <WorkspaceApp
      key={active}
      initial={await getSnapshot(user)}
      active={active}
    />
  );
}
export function WorkspacePage({ active = "overview" }: { active?: string }) {
  return (
    <Suspense fallback={<Loading />}>
      <WorkspaceContent active={active} />
    </Suspense>
  );
}
