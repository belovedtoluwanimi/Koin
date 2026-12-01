import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-20 text-center">
      <h1 className="text-xl font-semibold">We couldn&apos;t find that.</h1>
      <p className="mt-2 text-sm text-sand-600">It may have been removed, or you may not have access to it.</p>
      <Link href="/app" className="mt-6 inline-block text-sm font-medium text-emerald-700 hover:underline">
        Back to your workspace
      </Link>
    </div>
  );
}
