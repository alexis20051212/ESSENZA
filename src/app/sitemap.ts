import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Páginas que Google puede abrir sin iniciar sesión.
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: SITE_URL, changeFrequency: "daily", priority: 1 },
    { url: `${SITE_URL}/registro`, changeFrequency: "monthly", priority: 0.5 },
  ];
}
