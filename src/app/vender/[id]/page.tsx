import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import type { Product } from "@/lib/types";
import { deleteProduct, setProductActive } from "@/app/actions/products";
import ProductForm from "../ProductForm";
import ConfirmButton from "@/components/ConfirmButton";

export default async function EditarPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user } = await requireUser(["vendedor"]);
  const { data } = await supabase.from("products").select("*").eq("id", id).eq("seller_id", user.id).maybeSingle();
  if (!data) notFound();
  const p = data as Product;

  return (
    <div className="pt-10">
      <Link href="/vender" className="btn-link">← Mis publicaciones</Link>
      <div className="mb-10 mt-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow mb-2">Editar publicación</p>
          <h1 className="heading">{p.name}</h1>
        </div>
        <div className="flex gap-2">
          <form action={setProductActive}>
            <input type="hidden" name="id" value={p.id} />
            <input type="hidden" name="active" value={String(!p.is_active)} />
            <button className="btn-outline">{p.is_active ? "Archivar" : "Republicar"}</button>
          </form>
          <form action={deleteProduct}>
            <input type="hidden" name="id" value={p.id} />
            <ConfirmButton message="¿Eliminar esta publicación? No se puede deshacer." className="btn-outline border-red-700 text-red-700 hover:bg-red-700">
              Eliminar
            </ConfirmButton>
          </form>
        </div>
      </div>
      <ProductForm product={p} />
    </div>
  );
}
