import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // As capas vêm do RAWG. O <Image> do Next só otimiza imagens destes endereços.
    remotePatterns: [{ protocol: "https", hostname: "media.rawg.io" }],
  },
};

export default nextConfig;
