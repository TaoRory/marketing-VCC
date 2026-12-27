import type { NextConfig } from "next";

// Không bật cacheComponents: mọi trang đều cần số liệu mới nhất sau đăng nhập.
const nextConfig: NextConfig = {
  // Bản Docker cần "standalone"; Vercel tự đóng gói theo cách riêng.
  output: process.env.VERCEL ? undefined : "standalone",
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
