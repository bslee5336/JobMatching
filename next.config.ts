import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Docker 이미지 빌드에서만 standalone 출력 (Dockerfile이 NEXT_OUTPUT=standalone 설정)
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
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
