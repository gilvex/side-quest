import type { MetadataRoute } from "next";

/** Makes Side Quest installable: its own window and icon, opening on the dashboard. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Side Quest",
    short_name: "Side Quest",
    description: "Send real-life quests that pop up on a map.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#1b2038",
    theme_color: "#1b2038",
    categories: ["social", "lifestyle"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      {
        name: "New quest",
        url: "/new",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
