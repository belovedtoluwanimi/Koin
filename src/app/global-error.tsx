"use client";

/**
 * Shown only if the root layout itself fails. It replaces the whole document,
 * so it can't use the site's stylesheet: styles are inline and plain.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100dvh", display: "grid", placeItems: "center", background: "#f7f4ee", color: "#0f1412", fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif" }}>
        <title>Something went wrong · KOIN</title>
        <main style={{ maxWidth: 420, padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 22, fontWeight: 600, margin: 0 }}>KOIN couldn&apos;t load this page.</h1>
          <p style={{ marginTop: 10, fontSize: 15, lineHeight: 1.5, color: "#5f5a4e" }}>Something went wrong on our side. Your church&apos;s information is safe. Please try again in a moment.</p>
          <div style={{ marginTop: 24, display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => retry()}
              style={{ padding: "10px 18px", borderRadius: 8, border: 0, background: "#0e5a46", color: "#fff", fontSize: 14, fontWeight: 600, cursor: "pointer" }}
            >
              Try again
            </button>
            {/* A full page load, on purpose: the app itself failed to render. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" style={{ padding: "10px 18px", borderRadius: 8, border: "1px solid #d9d3c4", color: "#0f1412", fontSize: 14, fontWeight: 600, textDecoration: "none" }}>
              Go to the home page
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
