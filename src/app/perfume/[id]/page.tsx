import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { money, type Listing } from "@/lib/types";
import BuyButton from "@/components/BuyButton";
import { ChatButton } from "@/components/ChatButton";
import MapView from "@/components/map/MapView";
import { directionsUrl, isUuid, toPoint } from "@/lib/geo";
import ReportForm from "@/components/ReportForm";
import Gallery from "./Gallery";
import { Avatar, Empty, Stars, VerifiedBadge } from "@/components/ui";

type ReviewRow = { id: string; rating: number; comment: string | null; created_at: string; buyer_name: string };

export default async function PerfumePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user, profile } = await requireUser();

  if (!isUuid(id)) notFound();
  const { data } = await supabase.from("product_listing").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const p = data as Listing;

  const { data: reviews } = await supabase
    .from("review_listing")
    .select("id, rating, comment, created_at, buyer_name")
    .eq("product_id", id)
    .order("created_at", { ascending: false });

  const store = p.has_store ? toPoint(p.store_lat, p.store_lng) : null;
  const isOwner = user.id === p.seller_id;

  return (
    <div className="pt-8">
      <Link href="/" className="btn-link">← Volver</Link>

      <div className="mt-8 grid gap-10 lg:grid-cols-[1.3fr_1fr] lg:gap-16">
        <Gallery images={p.images} alt={p.name} />

        <div className="lg:sticky lg:top-28 lg:self-start">
          <VerifiedBadge status={p.authenticity_status} />
          <p className="eyebrow mt-4">{p.brand}</p>
          <h1 className="mt-2 text-3xl font-light uppercase tracking-[0.1em]">{p.name}</h1>
          <div className="mt-3 flex items-center gap-3">
            <Stars value={p.rating} count={p.review_count} />
          </div>
          <p className="mt-6 text-2xl font-light">{money(p.price)}</p>
          <p className="mt-1 text-xs text-muted">{p.ml} ml</p>

          <div className="mt-8">
            <BuyButton listing={p} loggedIn isOwner={isOwner} withQty />
          </div>

          <dl className="mt-10 divide-y divide-line border-y border-line text-sm">
            <Row label="Marca">{p.brand}</Row>
            <Row label="Mililitros">{p.ml} ml</Row>
            <Row label="Notas">
              <div className="flex flex-wrap justify-end gap-1.5">
                {p.notes.length ? p.notes.map((n) => <span key={n} className="chip">{n}</span>) : "—"}
              </div>
            </Row>
            <Row label="Estación ideal">
              <span className="capitalize">{p.seasons.join(", ") || "—"}</span>
            </Row>
            <Row label="Entrega">
              {[p.has_store && "Recoger en tienda", p.delivers && "Envío a domicilio"].filter(Boolean).join(" · ")}
            </Row>
          </dl>

          <div className="mt-8">
            <p className="eyebrow mb-3">Descripción</p>
            <p className="whitespace-pre-line text-sm leading-relaxed text-muted">{p.description || p.summary}</p>
          </div>

          <div className="mt-8 flex items-center gap-3 border border-line p-4">
            <Avatar src={p.seller_avatar} name={p.store_name ?? p.seller_name} size={40} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs uppercase tracking-[0.14em]">{p.store_name ?? p.seller_name}</p>
              <Stars value={p.seller_rating} count={p.seller_reviews} size={11} />
              {p.has_store && p.store_address && <p className="mt-1 truncate text-xs text-muted">{p.store_address}</p>}
            </div>
          </div>

          {store && (
            <div className="mt-4">
              <MapView pins={[{ ...store, kind: "tienda", label: p.store_name ?? "Tienda" }]} className="h-56" />
              <a href={directionsUrl(store)} target="_blank" rel="noopener noreferrer" className="btn-link mt-2 inline-block">
                Cómo llegar a la tienda
              </a>
            </div>
          )}
          {!isOwner && (
            <div className="mt-4">
              <ChatButton productId={p.id} label="Preguntar al vendedor" />
            </div>
          )}

          {!isOwner && profile.role !== "admin" && (
            <div className="mt-4">
              <ReportForm
                reportedUserId={p.seller_id}
                productId={p.id}
                reasons={["producto_falso", "problema_vendedor", "otro"]}
                label="Reportar publicación"
              />
            </div>
          )}
        </div>
      </div>

      <section className="mt-20 border-t border-line pt-10">
        <p className="eyebrow mb-6">Reseñas de compradores ({reviews?.length ?? 0})</p>
        {!reviews?.length ? (
          <Empty>Este perfume aún no tiene reseñas.</Empty>
        ) : (
          <ul className="grid gap-6 md:grid-cols-2">
            {(reviews as ReviewRow[]).map((r) => (
              <li key={r.id} className="border border-line p-5">
                <div className="flex items-center justify-between">
                  <Stars value={r.rating} />
                  <span className="text-[11px] text-muted">{new Date(r.created_at).toLocaleDateString("es")}</span>
                </div>
                <p className="mt-3 text-sm leading-relaxed">{r.comment || "Sin comentario."}</p>
                <p className="eyebrow mt-3">{r.buyer_name}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-6 py-3">
      <dt className="label mb-0 pt-0.5">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}
