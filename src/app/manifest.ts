import type { MetadataRoute } from "next";

/** Lets churches add KOIN to their phone's home screen like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "KOIN — Church connection, made intentional",
    short_name: "KOIN",
    description: "Welcome, follow up, disciple and care for every person in your church.",
    start_url: "/app",
    display: "standalone",
    background_color: "#f6f3ec",
    theme_color: "#0e5a46",
    icons: [
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
