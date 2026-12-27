import type { Metadata } from "next";
import Link from "next/link";
import { cleanSearch } from "@/lib/security";
import { getSession } from "@/lib/auth";
import type { Listing } from "@/lib/types";
import ProductCard from "@/components/ProductCard";
import { Empty } from "@/components/ui";
import { EssenceHero } from "@/components/EssenceDrops";

// Los filtros (?q=, ?nota=…) son la misma página para Google.
export const metadata: Metadata = { alternates: { canonical: "/" } };

type SP = { q?: string; nota?: string; min?: string; max?: string; orden?: string };

export default async function Home({ searchParams }: { searchParams: Promise<SP> }) {
  const raw = await searchParams;
  // Un parámetro repetido (?q=a&q=b) llega como lista: se toma solo el primero.
  const sp = Object.fromEntries(
    Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
  ) as SP;
  const { supabase, user } = await getSession();

  let query = supabase.from("product_listing").select("*");
  const q = cleanSearch(sp.q);
  if (q) query = query.or(`name.ilike.%${q}%,brand.ilike.%${q}%`);
  if (sp.nota?.trim()) query = query.contains("notes", [sp.nota.trim().toLowerCase().slice(0, 40)]);
  const min = Number(sp.min);
  const max = Number(sp.max);
  if (sp.min && Number.isFinite(min)) query = query.gte("price", min);
  if (sp.max && Number.isFinite(max)) query = query.lte("price", max);

  switch (sp.orden) {
    case "precio_asc":
      query = query.order("price", { ascending: true });
      break;
    case "precio_desc":
      query = query.order("price", { ascending: false });
      break;
    case "mejor":
      query = query.order("rating", { ascending: false, nullsFirst: false }).order("review_count", { ascending: false });
      break;
    default:
      query = query.order("created_at", { ascending: false });
  }

  const { data, error } = await query.limit(120);
  const items = (data ?? []) as Listing[];
  const filtering = Boolean(q || sp.nota || sp.min || sp.max || sp.orden);

  return (
    <>
      {!filtering && (
        <section className="relative -mx-4 overflow-hidden border-b border-line px-4 py-16 text-center sm:-mx-8 sm:py-28">
          <EssenceHero />
          <div className="relative">
          <p className="eyebrow mb-4">Nueva temporada</p>
          <h1 className="text-4xl font-extralight uppercase tracking-[0.2em] sm:text-6xl">Perfumes originales</h1>
          <p className="mx-auto mt-5 max-w-md text-sm text-muted">
            Fragancias de vendedores con pruebas de autenticidad revisadas. Recoge en tienda o recibe en casa.
          </p>
          {!user && (
            <div className="mt-8 flex justify-center gap-3">
              <Link href="/login" className="btn">Iniciar sesión</Link>
              <Link href="/registro" className="btn-outline">Vender perfumes</Link>
            </div>
          )}
          </div>
        </section>
      )}

      <section className="pt-10">
        <div className="mb-8 flex items-end justify-between">
          <div>
            <p className="eyebrow">{filtering ? "Resultados" : "Todos los perfumes"}</p>
            <p className="mt-1 text-xs text-muted">{items.length} artículos</p>
          </div>
          {filtering && (
            <Link href="/" className="btn-link">
              Quitar filtros
            </Link>
          )}
        </div>

        {error ? (
          <Empty>No se pudo cargar el catálogo. Revisa la configuración de Supabase (.env.local y schema.sql).</Empty>
        ) : items.length === 0 ? (
          <Empty>No hay perfumes que coincidan.</Empty>
        ) : (
          <div className="grid grid-cols-2 gap-x-4 gap-y-12 md:grid-cols-3 xl:grid-cols-4">
            {items.map((p) => (
              <ProductCard key={p.id} p={p} loggedIn={Boolean(user)} userId={user?.id} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}
