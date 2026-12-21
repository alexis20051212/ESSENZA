import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { REPORT_REASONS, REPORT_STATUS, money, type Product, type Profile, type Report } from "@/lib/types";
import { adminDeleteProduct, sanctionUser, setAuthenticity, updateReport } from "@/app/actions/admin";
import ConfirmButton from "@/components/ConfirmButton";
import { Empty, PerfumeImage, StatusTag } from "@/components/ui";

type Who = { full_name: string; store_name: string | null; role: string } | null;
type ReportRow = Report & { reporter: Who; reported: Who; product: { name: string; brand: string } | null };

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ tab?: string; estado?: string }> }) {
  const { tab = "reportes", estado = "abiertos" } = await searchParams;
  const { supabase, user } = await requireUser(["admin"]);

  const tabs = [
    ["reportes", "Reportes"],
    ["autenticidad", "Autenticidad"],
    ["usuarios", "Usuarios"],
    ["publicaciones", "Publicaciones"],
  ];

  return (
    <div className="pt-10">
      <p className="eyebrow mb-2">Administrador</p>
      <h1 className="heading mb-8">Panel de control</h1>
      <nav className="mb-8 flex gap-6 overflow-x-auto border-b border-line">
        {tabs.map(([k, l]) => (
          <Link key={k} href={`/admin?tab=${k}`} className={`-mb-px border-b py-4 text-[11px] uppercase tracking-[0.18em] ${tab === k ? "border-ink" : "border-transparent text-muted"}`}>
            {l}
          </Link>
        ))}
      </nav>

      {tab === "reportes" && <Reports supabase={supabase} estado={estado} />}
      {tab === "autenticidad" && <Authenticity supabase={supabase} />}
      {tab === "usuarios" && <Users supabase={supabase} me={user.id} />}
      {tab === "publicaciones" && <Products supabase={supabase} />}
    </div>
  );
}

type SB = Awaited<ReturnType<typeof requireUser>>["supabase"];

async function Reports({ supabase, estado }: { supabase: SB; estado: string }) {
  let q = supabase
    .from("reports")
    .select(
      "*, reporter:profiles!reports_reporter_id_fkey(full_name, store_name, role), reported:profiles!reports_reported_user_id_fkey(full_name, store_name, role), product:products(name, brand)",
    )
    .order("created_at", { ascending: false });
  if (estado === "abiertos") q = q.in("status", ["pendiente", "en_revision"]);
  const { data } = await q;
  const reports = (data ?? []) as unknown as ReportRow[];
  const name = (w: Who) => (w ? `${w.store_name || w.full_name} (${w.role})` : "—");

  return (
    <section>
      <div className="mb-6 flex gap-4 text-[11px] uppercase tracking-[0.18em]">
        <Link href="/admin?tab=reportes&estado=abiertos" className={estado === "abiertos" ? "underline underline-offset-4" : "text-muted"}>Abiertos</Link>
        <Link href="/admin?tab=reportes&estado=todos" className={estado === "todos" ? "underline underline-offset-4" : "text-muted"}>Todos</Link>
      </div>
      {!reports.length ? (
        <Empty>No hay reportes {estado === "abiertos" ? "abiertos" : ""}.</Empty>
      ) : (
        <ul className="space-y-4">
          {reports.map((r) => (
            <li key={r.id} className="card">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-2xl text-sm">
                  <p className="uppercase tracking-[0.08em]">{REPORT_REASONS[r.reason]}</p>
                  <p className="mt-1 text-xs text-muted">
                    De <strong className="text-ink">{name(r.reporter)}</strong> contra <strong className="text-ink">{name(r.reported)}</strong>
                    {r.product && ` · ${r.product.brand} ${r.product.name}`} · {new Date(r.created_at).toLocaleDateString("es")}
                  </p>
                  <p className="mt-3">{r.description}</p>
                </div>
                <StatusTag>{REPORT_STATUS[r.status]}</StatusTag>
              </div>
              <form action={updateReport} className="mt-5 flex flex-wrap items-end gap-3 border-t border-line pt-4">
                <input type="hidden" name="id" value={r.id} />
                <div className="min-w-[220px] flex-1">
                  <label className="label">Nota para los usuarios</label>
                  <input name="admin_note" defaultValue={r.admin_note ?? ""} className="field" />
                </div>
                <select name="status" defaultValue={r.status} className="field w-auto">
                  {Object.entries(REPORT_STATUS).map(([k, l]) => (
                    <option key={k} value={k}>{l}</option>
                  ))}
                </select>
                <button className="btn px-4 py-2">Actualizar</button>
              </form>
              <SanctionForm id={r.reported_user_id} compact />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

async function Authenticity({ supabase }: { supabase: SB }) {
  const { data } = await supabase
    .from("products")
    .select("*")
    .eq("authenticity_status", "pendiente")
    .not("proof_path", "is", null)
    .order("created_at");
  const products = (data ?? []) as Product[];
  const signed = await Promise.all(
    products.map(async (p) => (await supabase.storage.from("pruebas").createSignedUrl(p.proof_path!, 3600)).data?.signedUrl),
  );

  if (!products.length) return <Empty>No hay pruebas de autenticidad pendientes.</Empty>;
  return (
    <ul className="divide-y divide-line border-y border-line">
      {products.map((p, i) => (
        <li key={p.id} className="flex flex-wrap items-center gap-4 py-4">
          <PerfumeImage src={p.images[0]} alt={p.name} className="aspect-[3/4] w-14" />
          <div className="min-w-[200px] flex-1 text-sm">
            <p className="uppercase">{p.brand} · {p.name}</p>
            <p className="text-xs text-muted">Lote: {p.batch_code || "sin código"}</p>
            {signed[i] && (
              <a href={signed[i]} target="_blank" rel="noreferrer" className="btn-link mt-1 inline-block">Ver factura / ticket</a>
            )}
          </div>
          {(["verificado", "rechazado"] as const).map((s) => (
            <form key={s} action={setAuthenticity}>
              <input type="hidden" name="id" value={p.id} />
              <input type="hidden" name="status" value={s} />
              <button className={`${s === "verificado" ? "btn" : "btn-outline"} px-3 py-2 text-[10px]`}>
                {s === "verificado" ? "Aprobar original" : "Rechazar"}
              </button>
            </form>
          ))}
        </li>
      ))}
    </ul>
  );
}

async function Users({ supabase, me }: { supabase: SB; me: string }) {
  const [{ data }, { data: counts }] = await Promise.all([
    supabase.from("profiles").select("*").order("created_at", { ascending: false }).limit(300),
    supabase.from("reports").select("reported_user_id").in("status", ["pendiente", "en_revision"]),
  ]);
  const open = new Map<string, number>();
  (counts ?? []).forEach((r) => open.set(r.reported_user_id, (open.get(r.reported_user_id) ?? 0) + 1));
  const users = (data ?? []) as Profile[];

  return (
    <ul className="divide-y divide-line border-y border-line">
      {users.map((u) => (
        <li key={u.id} className="flex flex-wrap items-center gap-4 py-4">
          <div className="min-w-[220px] flex-1 text-sm">
            <p className="uppercase tracking-[0.06em]">{u.store_name || u.full_name || "Sin nombre"}</p>
            <p className="text-xs text-muted">
              {u.role} · {u.full_name} · desde {new Date(u.created_at).toLocaleDateString("es")}
              {open.get(u.id) ? ` · ${open.get(u.id)} reportes abiertos` : ""}
            </p>
            {u.sanction_note && <p className="text-xs">Sanción: {u.sanction_note}</p>}
          </div>
          <StatusTag>
            {u.account_status}
            {u.account_status === "suspendido" && u.suspended_until && ` hasta ${new Date(u.suspended_until).toLocaleDateString("es")}`}
          </StatusTag>
          {u.id !== me && u.role !== "admin" && <SanctionForm id={u.id} />}
        </li>
      ))}
    </ul>
  );
}

function SanctionForm({ id, compact }: { id: string; compact?: boolean }) {
  return (
    <form action={sanctionUser} className={`flex flex-wrap items-end gap-2 ${compact ? "mt-4 border-t border-line pt-4" : ""}`}>
      <input type="hidden" name="id" value={id} />
      {compact && <span className="label mb-0 mr-2 self-center">Castigo a la cuenta reportada:</span>}
      <input name="note" placeholder="Motivo" className="field w-40" />
      <input name="days" type="number" min={1} defaultValue={7} className="field w-16" title="Días de suspensión" />
      <button name="action" value="suspender" className="btn-outline px-3 py-2 text-[10px]">Suspender días</button>
      <button name="action" value="banear" className="btn-outline border-red-700 px-3 py-2 text-[10px] text-red-700 hover:bg-red-700">Banear</button>
      <button name="action" value="reactivar" className="btn-outline px-3 py-2 text-[10px]">Reactivar</button>
    </form>
  );
}

async function Products({ supabase }: { supabase: SB }) {
  const { data } = await supabase
    .from("products")
    .select("*, seller:profiles!products_seller_id_fkey(full_name, store_name)")
    .order("created_at", { ascending: false })
    .limit(300);
  const products = (data ?? []) as unknown as (Product & { seller: Who })[];
  if (!products.length) return <Empty>No hay publicaciones.</Empty>;
  return (
    <ul className="divide-y divide-line border-y border-line">
      {products.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center gap-4 py-4">
          <PerfumeImage src={p.images[0]} alt={p.name} className="aspect-[3/4] w-12" />
          <div className="min-w-[200px] flex-1 text-sm">
            <p className="uppercase">{p.brand} · {p.name}</p>
            <p className="text-xs text-muted">
              {p.seller?.store_name || p.seller?.full_name} · {money(p.price)} · stock {p.stock} · {p.is_active ? "activa" : "archivada"} · {p.authenticity_status}
            </p>
          </div>
          <form action={adminDeleteProduct}>
            <input type="hidden" name="id" value={p.id} />
            <ConfirmButton message="¿Eliminar esta publicación?" className="btn-outline border-red-700 px-3 py-2 text-[10px] text-red-700 hover:bg-red-700">
              Eliminar
            </ConfirmButton>
          </form>
        </li>
      ))}
    </ul>
  );
}
