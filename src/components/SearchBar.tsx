"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

// Buscador con filtros por notas, precio y mejor valorado.
export default function SearchBar() {
  const router = useRouter();
  const params = useSearchParams();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState(params.get("q") ?? "");
  const [nota, setNota] = useState(params.get("nota") ?? "");
  const [min, setMin] = useState(params.get("min") ?? "");
  const [max, setMax] = useState(params.get("max") ?? "");
  const [orden, setOrden] = useState(params.get("orden") ?? "recientes");

  function submit(e?: React.FormEvent) {
    e?.preventDefault();
    const sp = new URLSearchParams();
    if (q.trim()) sp.set("q", q.trim());
    if (nota.trim()) sp.set("nota", nota.trim());
    if (min) sp.set("min", min);
    if (max) sp.set("max", max);
    if (orden !== "recientes") sp.set("orden", orden);
    setOpen(false);
    router.push(`/${sp.toString() ? `?${sp}` : ""}`);
  }

  function clear() {
    setQ("");
    setNota("");
    setMin("");
    setMax("");
    setOrden("recientes");
    setOpen(false);
    router.push("/");
  }

  return (
    <form onSubmit={submit} className="relative">
      <div className="flex items-center gap-3 border-b border-ink">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="BUSCAR PERFUME O MARCA"
          className="w-full bg-transparent py-2 text-xs uppercase tracking-[0.14em] outline-none placeholder:text-muted"
        />
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="whitespace-nowrap text-[11px] uppercase tracking-[0.18em] hover:opacity-60"
        >
          Filtros {open ? "−" : "+"}
        </button>
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-full z-50 mt-2 grid gap-5 border border-line bg-white p-5 sm:grid-cols-4">
          <div>
            <label className="label">Nota olfativa</label>
            <input className="field" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="vainilla, oud…" />
          </div>
          <div>
            <label className="label">Precio mín.</label>
            <input className="field" type="number" min={0} value={min} onChange={(e) => setMin(e.target.value)} />
          </div>
          <div>
            <label className="label">Precio máx.</label>
            <input className="field" type="number" min={0} value={max} onChange={(e) => setMax(e.target.value)} />
          </div>
          <div>
            <label className="label">Ordenar</label>
            <select className="field" value={orden} onChange={(e) => setOrden(e.target.value)}>
              <option value="recientes">Más recientes</option>
              <option value="mejor">Mejor valorados</option>
              <option value="precio_asc">Precio: menor a mayor</option>
              <option value="precio_desc">Precio: mayor a menor</option>
            </select>
          </div>
          <div className="flex gap-3 sm:col-span-4">
            <button className="btn">Aplicar</button>
            <button type="button" onClick={clear} className="btn-outline">
              Limpiar
            </button>
          </div>
        </div>
      )}
    </form>
  );
}
