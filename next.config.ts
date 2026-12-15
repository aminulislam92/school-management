import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// Finds src/i18n/request.ts automatically.
const withNextIntl = createNextIntlPlugin();

// `npm run dev` serves its page scripts only to the computer's own addresses. A phone that opens the
// mobile scanner through an HTTPS tunnel (SCANNER_BASE_URL) comes from the tunnel's address: allow it.
const tunnelHost = (() => {
  try {
    return process.env.SCANNER_BASE_URL ? new URL(process.env.SCANNER_BASE_URL).hostname : null;
  } catch {
    return null;
  }
})();

const nextConfig: NextConfig = {
  allowedDevOrigins: ["*.trycloudflare.com", "*.ngrok-free.app", "*.ngrok.app", ...(tunnelHost ? [tunnelHost] : [])],
  cacheComponents: true,
  // `npm run build` also writes .next/standalone: a small server.js with only the packages it
  // uses — what the Docker image runs (T7.8, Dockerfile). `npm run start` works as before.
  output: "standalone",
  // PDF fonts are read from disk at run time, so tell the build to ship them too.
  // The user manual's chapters (src/content/manual) are read from disk too, by every school panel page.
  outputFileTracingIncludes: { "/api/pdf/**": ["./src/server/pdf/fonts/**"], "/admin/**": ["./src/content/manual/**"], "/portal/**": ["./src/content/manual/**"], "/super/**": ["./src/content/manual/**"] },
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

export default withNextIntl(nextConfig);
