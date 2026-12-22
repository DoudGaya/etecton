import Link from "next/link";
export default function NotFound() {
  return (
    <main className="page-loading">
      <h1>We couldn’t find that page.</h1>
      <p>
        The record may have been removed, or this staff ID may have been
        reissued.
      </p>
      <Link href="/" className="button primary">
        Back to workspace
      </Link>
    </main>
  );
}
