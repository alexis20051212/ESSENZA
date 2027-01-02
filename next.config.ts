import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";
// Solo el proyecto de Supabase de esta página (no cualquier *.supabase.co).
const supabaseHost = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://invalid.supabase.co").host;

// Política de seguridad del contenido: el navegador solo carga scripts, estilos e imágenes
// de este sitio y de Supabase (más las imágenes del mapa de OpenStreetMap), y los formularios solo pueden enviar aquí o a Stripe.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https://${supabaseHost} https://tile.openstreetmap.org`,
  "font-src 'self'",
  `connect-src 'self' https://${supabaseHost} wss://${supabaseHost}${isDev ? " ws:" : ""}`,
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://*.stripe.com",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" }, // nadie puede meter la página en un iframe
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), payment=()" },
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]),
];

const nextConfig: NextConfig = {
  output: "standalone", // carpeta mínima para el contenedor (ver Dockerfile)
  // Las páginas dependen de la sesión del usuario (cookies), así que se renderizan por petición.
  cacheComponents: false,
  poweredByHeader: false, // no anunciar que el sitio usa Next.js
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // Permite abrir el sitio en desarrollo también como http://127.0.0.1:3000.
  allowedDevOrigins: ["127.0.0.1"],
  experimental: {
    serverActions: {
      // Permite subir varias fotos del perfume en una publicación.
      bodySizeLimit: "10mb",
    },
  },
  images: {
    remotePatterns: [{ protocol: "https", hostname: supabaseHost }],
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
