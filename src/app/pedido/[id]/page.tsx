import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { isUuid, toPoint } from "@/lib/geo";
import { ORDER_STATUS, money, type Order } from "@/lib/types";
import { ChatButton } from "@/components/ChatButton";
import { PerfumeImage, StatusTag } from "@/components/ui";
import OrderMap from "./OrderMap";

export const metadata: Metadata = { title: "Seguimiento del pedido", robots: { index: false } };

export default async function PedidoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user } = await requireUser();
  if (!isUuid(id)) notFound();

  // Las reglas de la base solo devuelven el pedido a su comprador, su vendedor o el admin.
  const { data } = await supabase.from("orders").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const o = data as Order;
  const [{ data: seller }, { data: live }] = await Promise.all([
    supabase.from("seller_public").select("store_lat, store_lng").eq("id", o.seller_id).maybeSingle(),
    supabase.from("order_locations").select("lat, lng, updated_at").eq("order_id", id).maybeSingle(),
  ]);
  const isSeller = o.seller_id === user.id;
  const isParty = isSeller || o.buyer_id === user.id;
  const pickup = o.delivery_method === "recoger";

  return (
    <div className="pt-8">
      <Link href={`/perfil?tab=${isSeller ? "ventas" : "compras"}`} className="btn-link">← Volver</Link>
      <div className="mt-8 grid gap-10 lg:grid-cols-[1.6fr_1fr]">
        <div>
          <h1 className="heading mb-6">{pickup ? "Dónde recoger" : "Seguimiento"}</h1>
          <OrderMap
            orderId={o.id}
            status={o.status}
            destination={toPoint(o.dest_lat, o.dest_lng)}
            store={toPoint(seller?.store_lat, seller?.store_lng)}
            pickup={pickup}
            isSeller={isSeller}
            initialLive={live}
          />
        </div>
        <aside className="h-fit space-y-5 bg-soft p-6 text-sm">
          <div className="flex gap-4">
            <PerfumeImage src={o.product_image} alt={o.product_name} className="aspect-[3/4] w-16" />
            <div>
              <p className="uppercase tracking-[0.06em]">{o.product_name}</p>
              <p className="mt-1 text-xs text-muted">{o.quantity} ud. · {money(o.total)}</p>
              <div className="mt-2"><StatusTag>{ORDER_STATUS[o.status]}</StatusTag></div>
            </div>
          </div>
          <div>
            <p className="eyebrow">{pickup ? "Recoger en" : "Entregar en"}</p>
            <p className="mt-1">{o.delivery_address ?? "La tienda"}</p>
          </div>
          <div>
            <p className="eyebrow">{isSeller ? "Cliente" : "Vendedor"}</p>
            <p className="mt-1">{isSeller ? o.buyer_name || "—" : o.seller_name}</p>
          </div>
          {isParty && <ChatButton orderId={o.id} label={isSeller ? "Chatear con el cliente" : "Chatear con el vendedor"} />}
        </aside>
      </div>
    </div>
  );
}
