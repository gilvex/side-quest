import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The app moved from gta5map.gilvex.link; old links and bookmarks land on the same page at the new address.
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "gta5map.gilvex.link" }],
        destination: "https://sidequest.gilvex.link/:path*",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        // Browsers check for a new service worker on each visit; never let a cache answer for it.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
};

export default nextConfig;
