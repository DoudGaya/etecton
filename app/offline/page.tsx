import { Suspense } from "react";
import { OfflineCapture } from "@/components/offline-capture";
export default function Page() {
  return (
    <Suspense fallback={<p>Opening field capture…</p>}>
      <OfflineCapture />
    </Suspense>
  );
}
