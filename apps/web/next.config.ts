import path from "node:path";
import type { NextConfig } from "next";

// Only the Docker image sets NEXT_OUTPUT=standalone, so the Vercel build stays as it was.
const standalone = process.env.NEXT_OUTPUT === "standalone";

const config: NextConfig = {
  transpilePackages: ["@d4d/shared"],
  reactStrictMode: true,
  ...(standalone && {
    output: "standalone",
    outputFileTracingRoot: path.join(__dirname, "../.."),
  }),
};

export default config;
