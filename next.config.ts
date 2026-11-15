import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A stray lockfile in the home directory makes Next guess the wrong
  // workspace root; pin tracing to this project.
  outputFileTracingRoot: process.cwd(),
};

export default nextConfig;
