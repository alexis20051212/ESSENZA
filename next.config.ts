import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Las páginas dependen de la sesión del usuario (cookies), así que se renderizan por petición.
  cacheComponents: false,
  // Permite abrir el sitio en desarrollo también como http://127.0.0.1:3000.
  allowedDevOrigins: ["127.0.0.1"],
  experimental: {
    serverActions: {
      // Permite subir varias fotos del perfume en una publicación.
      bodySizeLimit: "10mb",
    },
  },
  images: {
    remotePatterns: [{ protocol: "https", hostname: "*.supabase.co" }],
  },
  turbopack: {
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
