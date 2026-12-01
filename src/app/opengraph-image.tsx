import { ImageResponse } from "next/og";

export const alt = "KOIN — Know your people. Care for them better.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 80,
          background: "radial-gradient(ellipse at 85% 100%, #1c6f51 0%, #0f1412 55%)",
          color: "#f6f3ec",
          fontFamily: "serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <svg width="56" height="56" viewBox="0 0 32 32" fill="#a9cdb9">
            <rect x="4.5" y="4.5" width="5" height="23" rx="2.5" />
            <path d="M25 6.5C16 7 11 11 11 16s5 9 14 9.5" fill="none" stroke="#a9cdb9" strokeWidth="5" strokeLinecap="round" />
            <circle cx="21" cy="16" r="3.4" />
          </svg>
          <span style={{ fontSize: 40, letterSpacing: 8, fontFamily: "sans-serif", fontWeight: 600 }}>KOIN</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", fontSize: 88, lineHeight: 1.02 }}>
          <span>Know your people.</span>
          <span style={{ color: "#a9cdb9", fontStyle: "italic" }}>Care for them better.</span>
        </div>
        <div style={{ display: "flex", fontSize: 26, color: "rgba(246,243,236,0.6)", fontFamily: "sans-serif" }}>
          Church Connection, made intentional · Built by Grove Connect
        </div>
      </div>
    ),
    size,
  );
}
