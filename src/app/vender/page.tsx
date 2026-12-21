import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { money, type Product } from "@/lib/types";
import { setProductActive } from "@/app/actions/products";
import { Empty, PerfumeImage, StatusTag, VerifiedBadge } from "@/components/ui";
import ProductForm from "./ProductForm";

export default async function VenderPage({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const { ok } = await searchParams;
  const { supabase, user } = await requireUser(["vendedor"]);
  const { data } = await supabase.from("products").select("*").eq("seller_id", user.id).order("created_at", { ascending: false });
  const products = (data ?? []) as Product[];
  const active = products.filter((p) => p.is_active);
  const archived = products.filter((p) => !p.is_active);

  return (
    <div className="pt-10">
      <p className="eyebrow mb-2">Vendedor</p>
      <h1 className="heading mb-10">Nueva publicación</h1>
      {ok && <p className="mb-8 border border-ink px-4 py-3 text-sm">Publicación guardada.</p>}
      <ProductForm />

      <section className="mt-20 border-t border-line pt-10">
        <h2 className="mb-6 text-sm uppercase tracking-[0.18em]">Publicados ({active.length})</h2>
        <ProductTable products={active} />
      </section>

      <section className="mt-14">
        <h2 className="mb-2 text-sm uppercase tracking-[0.18em]">Publicaciones antiguas ({archived.length})</h2>
        <p className="mb-6 text-xs text-muted">Republica una publicación archivada para volver a mostrarla en el Home.</p>
        <ProductTable products={archived} />
      </section>
    </div>
  );
}

function ProductTable({ products }: { products: Product[] }) {
  if (!products.length) return <Empty>Nada por aquí.</Empty>;
  return (
    <ul className="divide-y divide-line border-y border-line">
      {products.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center gap-4 py-4">
          <PerfumeImage src={p.images[0]} alt={p.name} className="aspect-[3/4] w-14" />
          <div className="min-w-[180px] flex-1">
            <p className="eyebrow">{p.brand}</p>
            <p className="text-sm uppercase">{p.name}</p>
            <p className="text-xs text-muted">
              {p.ml} ml · {money(p.price)}
            </p>
          </div>
          <StatusTag>Stock {p.stock}</StatusTag>
          {p.authenticity_status === "verificado" ? (
            <VerifiedBadge status="verificado" />
          ) : (
            <StatusTag>Autenticidad: {p.authenticity_status}</StatusTag>
          )}
          <div className="flex gap-2">
            <Link href={`/vender/${p.id}`} className="btn-outline px-3 py-2 text-[10px]">Editar</Link>
            <form action={setProductActive}>
              <input type="hidden" name="id" value={p.id} />
              <input type="hidden" name="active" value={String(!p.is_active)} />
              <button className={`${p.is_active ? "btn-outline" : "btn"} px-3 py-2 text-[10px]`}>
                {p.is_active ? "Archivar" : "Republicar"}
              </button>
            </form>
          </div>
        </li>
      ))}
    </ul>
  );
}
