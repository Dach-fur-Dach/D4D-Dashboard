import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@d4d/shared"],
  reactStrictMode: true,
};

export default config;
