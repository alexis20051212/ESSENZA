import Link from "next/link";
import { requireUser } from "@/lib/auth";
import {
  BUYER_REASONS,
  CARD_COMMISSION,
  PAYMENT_STATUS,
  ORDER_STATUS,
  PAYMENT_LABEL,
  REPORT_REASONS,
  REPORT_STATUS,
  SELLER_REASONS,
  money,
  type Order,
  type Product,
  type Report,
} from "@/lib/types";
import { setOrderStatus } from "@/app/actions/orders";
import { connectStripe, openStripeDashboard } from "@/app/actions/stripe";
import { confirmPendingPayments, fulfillCheckout, settlePendingOrders, syncSellerAccount } from "@/lib/payments";
import { stripeConfigured } from "@/lib/stripe";
import ClearPaidCart from "@/components/ClearPaidCart";
import { ChatButton } from "@/components/ChatButton";
import ReportForm from "@/components/ReportForm";
import { Avatar, Empty, PerfumeImage, StatusTag, Stars, VerifiedBadge } from "@/components/ui";
import { ProfileForm, ReviewForm, StoreForm } from "./forms";

export default async function PerfilPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; pago?: string; session_id?: string; stripe?: string }>;
}) {
  const { tab: tabParam, pago, session_id, stripe: stripeParam } = await searchParams;
  const { supabase, user, profile } = await requireUser();
  const isSeller = profile.role === "vendedor";
  const stripeOn = stripeConfigured();

  // Regreso de Stripe tras pagar: se confirma el pago aquí mismo (además del webhook).
  let paidNow = false;
  let paidProducts: string[] = [];
  if (pago === "ok" && session_id && stripeOn) {
    const { data: mine } = await supabase.from("orders").select("product_id").eq("stripe_session_id", session_id).eq("buyer_id", user.id);
    paidProducts = (mine ?? []).flatMap((o) => (o.product_id ? [o.product_id as string] : []));
    if (mine?.length) paidNow = (await fulfillCheckout(session_id).catch(() => ({ paid: false }))).paid;
  }

  // Regreso del alta en Stripe (o cuenta a medias): se consulta su estado.
  let stripeReady = profile.stripe_ready;
  if (isSeller && stripeOn && profile.stripe_account_id && (!stripeReady || stripeParam)) {
    stripeReady = await syncSellerAccount(profile.stripe_account_id).catch(() => stripeReady);
  }

  // Pagos que Stripe cobró (o que vencieron) y aquí siguen sin confirmar.
  if (stripeOn)
    await Promise.all([
      confirmPendingPayments("buyer_id", user.id),
      ...(isSeller ? [confirmPendingPayments("seller_id", user.id)] : []),
    ]).catch((e) => console.error("No se revisaron los pagos sin confirmar", e));

  // Pagos al vendedor o reembolsos que no se completaron en su momento.
  if (isSeller && stripeOn) await settlePendingOrders(user.id).catch((e) => console.error("No se revisaron los pagos pendientes", e));

  const [{ data: purchases }, { data: myReviews }, { data: reportsMade }] = await Promise.all([
    supabase.from("orders").select("*").eq("buyer_id", user.id).order("created_at", { ascending: false }),
    supabase.from("reviews").select("order_id").eq("buyer_id", user.id),
    supabase.from("reports").select("*").eq("reporter_id", user.id).order("created_at", { ascending: false }),
  ]);
  const reviewed = new Set((myReviews ?? []).map((r) => r.order_id));

  let sales: Order[] = [];
  let products: Product[] = [];
  let reportsAgainst: Report[] = [];
  let stats: { seller_rating: number | null; seller_reviews: number } | null = null;
  if (isSeller) {
    const [s, p, r, st] = await Promise.all([
      supabase.from("orders").select("*").eq("seller_id", user.id).order("created_at", { ascending: false }),
      supabase.from("products").select("*").eq("seller_id", user.id).order("created_at", { ascending: false }),
      supabase.from("reports_received").select("*").order("created_at", { ascending: false }),
      supabase.from("seller_public").select("seller_rating, seller_reviews").eq("id", user.id).maybeSingle(),
    ]);
    sales = (s.data ?? []) as Order[];
    products = (p.data ?? []) as Product[];
    reportsAgainst = (r.data ?? []) as Report[];
    stats = st.data;
  }

  const tabs = [
    ...(isSeller ? [["ventas", "Ventas"], ["perfumes", "Mis perfumes"], ["tienda", "Mi tienda"], ["reportes-recibidos", "Reportes recibidos"]] : []),
    ["compras", "Mis compras"],
    ["datos", "Mis datos"],
    ["reportes", "Mis reportes"],
  ] as [string, string][];
  const tab = tabs.some(([k]) => k === tabParam) ? tabParam! : tabs[0][0];
  const pendingSales = sales.filter((o) => o.status === "pendiente" || o.status === "vendido").length;
  const openReports = reportsAgainst.filter((r) => r.status === "pendiente" || r.status === "en_revision").length;

  return (
    <div className="pt-10">
      <div className="flex flex-wrap items-center gap-5 border-b border-line pb-8">
        <Avatar src={profile.avatar_url} name={profile.full_name} size={64} />
        <div>
          <p className="eyebrow">{profile.role}</p>
          <h1 className="heading">{isSeller ? profile.store_name || profile.full_name : profile.full_name}</h1>
          {isSeller && stats && (
            <div className="mt-1">
              <Stars value={stats.seller_rating} count={stats.seller_reviews} />
            </div>
          )}
        </div>
        {isSeller && (
          <div className="ml-auto flex gap-8 text-center">
            <Stat n={pendingSales} label="Ventas por atender" />
            <Stat n={products.filter((p) => p.is_active).length} label="Publicados" />
            <Stat n={openReports} label="Reportes abiertos" />
          </div>
        )}
      </div>

      <nav className="flex gap-6 overflow-x-auto border-b border-line">
        {tabs.map(([k, l]) => (
          <Link
            key={k}
            href={`/perfil?tab=${k}`}
            className={`-mb-px whitespace-nowrap border-b py-4 text-[11px] uppercase tracking-[0.18em] ${tab === k ? "border-ink" : "border-transparent text-muted hover:text-ink"}`}
          >
            {l}
          </Link>
        ))}
      </nav>

      <div className="pt-8">
        {pago === "ok" && (
          <>
            {paidNow && session_id && <ClearPaidCart sessionId={session_id} productIds={paidProducts} />}
            <p className="mb-8 border border-line bg-soft px-4 py-3 text-sm">
              {paidNow
                ? "¡Pago recibido! El vendedor ya puede preparar tu pedido."
                : "Estamos confirmando tu pago con Stripe. Recarga en unos segundos."}
            </p>
          </>
        )}
        {tab === "ventas" && (
          <Section title="Últimas ventas" hint="Marca «Vendido» cuando confirmes el pedido y «Entregado» cuando el cliente lo reciba. Al entregarlo, el cliente podrá calificarte.">
            {sales.length === 0 ? (
              <Empty>Aún no tienes ventas.</Empty>
            ) : (
              <ul className="divide-y divide-line border-y border-line">
                {sales.map((o) => (
                  <li key={o.id} className="flex flex-wrap gap-4 py-5">
                    <PerfumeImage src={o.product_image} alt={o.product_name} className="aspect-[3/4] w-16" />
                    <div className="min-w-[200px] flex-1 text-sm">
                      <p className="uppercase tracking-[0.06em]">{o.product_name}</p>
                      <p className="text-xs text-muted">
                        {o.quantity} × {money(o.unit_price)} · {PAYMENT_LABEL[o.payment_method]} · {new Date(o.created_at).toLocaleDateString("es")}
                      </p>
                      {o.payment_method === "tarjeta" && (
                        <p className="text-xs text-muted">
                          Comisión ESSENZA ({Math.round(Number(o.commission_rate) * 100)} %): −{money(o.commission_amount)} · Recibes{" "}
                          <span className="text-ink">{money(o.seller_amount ?? o.total)}</span>
                        </p>
                      )}
                      <p className="mt-1 text-xs">
                        Cliente: {o.buyer_name || "—"} {o.buyer_phone && `· ${o.buyer_phone}`}
                      </p>
                      <p className="text-xs text-muted">
                        {o.delivery_method === "recoger" ? "Recoge en tienda" : `Entregar en: ${o.delivery_address}`}
                      </p>
                      <OrderLinks id={o.id} map={o.delivery_method === "recoger" ? "Ver mapa" : "Mapa y entrega"} chat="Chatear con el cliente" />
                      <div className="mt-2">
                        <ReportForm reportedUserId={o.buyer_id} orderId={o.id} productId={o.product_id} reasons={SELLER_REASONS} label="Reportar comprador" />
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      <span className="text-sm">{money(o.total)}</span>
                      <StatusTag>{ORDER_STATUS[o.status]}</StatusTag>
                      {PAYMENT_STATUS[o.payment_status] && <StatusTag>{PAYMENT_STATUS[o.payment_status]}</StatusTag>}
                      {o.status === "pendiente" && o.payment_status === "pendiente" && (
                        <p className="max-w-[180px] text-right text-[11px] text-muted">Esperando a que el cliente termine de pagar.</p>
                      )}
                      {o.status === "pendiente" && o.payment_status !== "pendiente" && (
                        <div className="flex gap-2">
                          <StatusButton id={o.id} status="vendido" label="Marcar vendido" primary />
                          <StatusButton id={o.id} status="cancelado" label="Cancelar" />
                        </div>
                      )}
                      {o.status === "vendido" && (
                        <div className="flex gap-2">
                          <StatusButton id={o.id} status="entregado" label="Marcar entregado" primary />
                          <StatusButton id={o.id} status="cancelado" label="Cancelar" />
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        )}

        {tab === "perfumes" && (
          <Section title="Mis perfumes publicados" action={<Link href="/vender" className="btn">Nueva publicación</Link>}>
            {products.length === 0 ? (
              <Empty>Aún no has publicado perfumes.</Empty>
            ) : (
              <div className="grid grid-cols-2 gap-4 md:grid-cols-4 lg:grid-cols-6">
                {products.map((p) => (
                  <Link key={p.id} href={`/vender/${p.id}`} className="group">
                    <PerfumeImage src={p.images[0]} alt={p.name} className={`aspect-[3/4] w-full ${p.is_active ? "" : "opacity-40"}`} />
                    <p className="eyebrow mt-2">{p.brand}</p>
                    <p className="text-xs uppercase">{p.name}</p>
                    <p className="text-xs text-muted">
                      {money(p.price)} · stock {p.stock} {!p.is_active && "· archivado"}
                    </p>
                    <div className="mt-1">
                      <VerifiedBadge status={p.authenticity_status} />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </Section>
        )}

        {tab === "tienda" && (
          <Section title="Mi tienda">
            <div className="grid gap-12 lg:grid-cols-2">
              <div className="max-w-md">
                <StoreForm profile={profile} />
              </div>
              <StripeBox
                enabled={stripeOn}
                connected={!!profile.stripe_account_id}
                ready={stripeReady}
                error={stripeParam === "error"}
              />
            </div>
          </Section>
        )}

        {tab === "reportes-recibidos" && (
          <Section title="Reportes sobre mi cuenta" hint="El administrador revisa cada reporte. Los reportes confirmados pueden suspender tu cuenta.">
            <ReportList reports={reportsAgainst} empty="No tienes reportes. ¡Sigue así!" />
          </Section>
        )}

        {tab === "compras" && (
          <Section title="Mis últimas compras">
            {!purchases?.length ? (
              <Empty>
                Aún no has comprado. <Link href="/" className="underline">Ver perfumes</Link>
              </Empty>
            ) : (
              <ul className="divide-y divide-line border-y border-line">
                {(purchases as Order[]).map((o) => (
                  <li key={o.id} className="flex flex-wrap gap-4 py-5">
                    <PerfumeImage src={o.product_image} alt={o.product_name} className="aspect-[3/4] w-16" />
                    <div className="min-w-[200px] flex-1 text-sm">
                      {o.product_id ? (
                        <Link href={`/perfume/${o.product_id}`} className="uppercase tracking-[0.06em] hover:underline">{o.product_name}</Link>
                      ) : (
                        <p className="uppercase tracking-[0.06em]">{o.product_name}</p>
                      )}
                      <p className="text-xs text-muted">
                        {o.quantity} ud. · {PAYMENT_LABEL[o.payment_method]} · {new Date(o.created_at).toLocaleDateString("es")}
                      </p>
                      <p className="mt-1 text-xs">
                        Vendedor: {o.seller_name} {o.seller_phone && `· ${o.seller_phone}`}
                      </p>
                      <p className="text-xs text-muted">
                        {o.delivery_method === "recoger" ? `Recoger en: ${o.delivery_address ?? "la tienda"}` : `Envío a: ${o.delivery_address}`}
                      </p>
                      <OrderLinks id={o.id} map={o.delivery_method === "recoger" ? "Dónde recoger" : "Seguir mi pedido"} chat="Chatear con el vendedor" />
                      {o.status === "entregado" && !reviewed.has(o.id) && <ReviewForm orderId={o.id} />}
                      {reviewed.has(o.id) && <p className="mt-2 text-xs text-muted">✓ Ya calificaste esta compra</p>}
                      <div className="mt-2">
                        <ReportForm reportedUserId={o.seller_id} orderId={o.id} productId={o.product_id} reasons={BUYER_REASONS} label="Reportar perfume o vendedor" />
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      <span className="text-sm">{money(o.total)}</span>
                      <StatusTag>{ORDER_STATUS[o.status]}</StatusTag>
                      {PAYMENT_STATUS[o.payment_status] && <StatusTag>{PAYMENT_STATUS[o.payment_status]}</StatusTag>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        )}

        {tab === "datos" && (
          <Section title="Mis datos">
            <div className="max-w-md">
              <ProfileForm profile={profile} />
            </div>
          </Section>
        )}

        {tab === "reportes" && (
          <Section title="Reportes que he enviado">
            <ReportList reports={(reportsMade ?? []) as Report[]} empty="No has enviado reportes." />
          </Section>
        )}
      </div>
    </div>
  );
}

function StripeBox({ enabled, connected, ready, error }: { enabled: boolean; connected: boolean; ready: boolean; error: boolean }) {
  const pct = Math.round(CARD_COMMISSION * 100);
  return (
    <div className="max-w-md border border-line p-6">
      <p className="eyebrow">Pagos con tarjeta</p>
      <h3 className="mt-2 text-sm uppercase tracking-[0.14em]">
        {ready ? "Ya aceptas tarjeta" : connected ? "Termina de configurar Stripe" : "Cobra con tarjeta"}
      </h3>
      <p className="mt-3 text-xs leading-relaxed text-muted">
        Los pagos con tarjeta se procesan con Stripe. Recibes el precio de cada venta menos una comisión del {pct} % para
        ESSENZA. El dinero se te transfiere cuando marcas el pedido como entregado, y Stripe lo deposita en tu cuenta
        bancaria una vez por semana, los viernes. En efectivo no se cobra comisión.
      </p>
      {error && <p className="mt-3 text-xs text-red-700">No se pudo abrir Stripe. Inténtalo de nuevo en un momento.</p>}
      {!enabled ? (
        <p className="mt-4 text-xs text-muted">El pago con tarjeta aún no está activado en la página.</p>
      ) : ready ? (
        <form action={openStripeDashboard} className="mt-5">
          <button className="btn-outline">Ver mis pagos en Stripe</button>
        </form>
      ) : (
        <form action={connectStripe} className="mt-5">
          <button className="btn">{connected ? "Continuar configuración" : "Conectar con Stripe"}</button>
        </form>
      )}
    </div>
  );
}

function OrderLinks({ id, map, chat }: { id: string; map: string; chat: string }) {
  return (
    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
      <Link href={`/pedido/${id}`} className="btn-link">{map}</Link>
      <ChatButton orderId={id} label={chat} link />
    </div>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <div>
      <p className="text-2xl font-light">{n}</p>
      <p className="eyebrow">{label}</p>
    </div>
  );
}

function Section({ title, hint, action, children }: { title: string; hint?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-sm uppercase tracking-[0.18em]">{title}</h2>
          {hint && <p className="mt-1 max-w-2xl text-xs text-muted">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function StatusButton({ id, status, label, primary }: { id: string; status: string; label: string; primary?: boolean }) {
  return (
    <form action={setOrderStatus}>
      <input type="hidden" name="order_id" value={id} />
      <input type="hidden" name="status" value={status} />
      <button className={`${primary ? "btn" : "btn-outline"} px-3 py-2 text-[10px]`}>{label}</button>
    </form>
  );
}

function ReportList({ reports, empty }: { reports: Report[]; empty: string }) {
  if (!reports.length) return <Empty>{empty}</Empty>;
  return (
    <ul className="divide-y divide-line border-y border-line">
      {reports.map((r) => (
        <li key={r.id} className="flex flex-wrap items-start justify-between gap-4 py-4 text-sm">
          <div className="max-w-2xl">
            <p className="uppercase tracking-[0.08em]">{REPORT_REASONS[r.reason]}</p>
            <p className="mt-1 text-xs text-muted">{r.description}</p>
            {r.admin_note && <p className="mt-2 text-xs">Respuesta del administrador: {r.admin_note}</p>}
          </div>
          <div className="text-right">
            <StatusTag>{REPORT_STATUS[r.status]}</StatusTag>
            <p className="mt-1 text-[11px] text-muted">{new Date(r.created_at).toLocaleDateString("es")}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
