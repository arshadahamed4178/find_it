import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Hides the dev badge, which covers buttons on phones and in recordings.
  devIndicators: false,
  // Lets phones on the same Wi-Fi open the app during development.
  allowedDevOrigins: ["192.168.*.*"],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
