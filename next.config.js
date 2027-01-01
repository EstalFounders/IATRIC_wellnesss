/** @type {import('next').NextConfig} */

module.exports = {
  // The deploy workflow builds into a side directory (NEXT_DIST_DIR=.next-next) so the live
  // .next is never touched while building; it is renamed into place only after a good build.
  // At runtime NEXT_DIST_DIR is unset (PM2), so the app reads plain .next as always.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  productionBrowserSourceMaps: false,
  // Next's own gzip for responses it serves. Behind Nginx this is usually redundant
  // (the proxy compresses), but `server.js` serves directly unless a proxy sits in
  // front, and an uncompressed HTML document is the biggest avoidable TTFB cost.
  compress: true,
  experimental: {
    serverSourceMaps: false,
    serverActions: {
      bodySizeLimit: "20mb",
    },
  },
  // Long-lived cache headers for the hashed build assets and the static image
  // directory. `next start` already sends `immutable` for /_next/static, but a
  // custom server (server.js) does not, and nothing set a header for /images at
  // all - so every visit revalidated 154 MB of public images with a conditional
  // request. `immutable` is safe here because the URLs do not change without a
  // deploy: if an image file is replaced, bump its name (or the path).
  async headers() {
    return [
      {
        source: "/:path*.:ext(woff|woff2|ttf|otf|eot)",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        source: "/:all*(svg|jpg|jpeg|png|gif|webp|avif)",
        headers: [
          { key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=86400" },
        ],
      },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "firebasestorage.googleapis.com",
        port: "",
        pathname: "**",
      },
      {
        protocol: "https",
        hostname: "placehold.co",
        port: "",
        pathname: "**",
      },
    ],
    // Optimised images are cached for a year. Safe because every blog cover URL is
    // unique per upload (timestamped filename), so a replaced image is a new URL and
    // a new cache entry.
    minimumCacheTTL: 60 * 60 * 24 * 365,
  },
  // The public blog moved to /our-blog; keep old /blog links working.
  async redirects() {
    return [
      {
        source: "/blog",
        destination: "/our-blog",
        permanent: true,
      },
      {
        source: "/blog/:slug",
        destination: "/our-blog/:slug",
        permanent: true,
      },
    ];
  },
};
