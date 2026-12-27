import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Qué puede recorrer Google: todo lo público. Lo privado pide iniciar sesión.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/perfil", "/carrito", "/vender", "/api/"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
