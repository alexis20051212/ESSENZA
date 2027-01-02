"use client";

import { useEffect, useRef, useState } from "react";
import type { Marker } from "leaflet";
import { toPoint, type Point } from "@/lib/geo";
import { pinIcon, useLeaflet, type PinKind } from "./useLeaflet";

// Mapa para marcar un punto exacto: con el GPS, tocando el mapa o arrastrando el marcador.
export default function LocationPicker({
  value,
  onChange,
  kind,
}: {
  value: Point | null;
  onChange: (p: Point | null) => void;
  kind: PinKind;
}) {
  const { ref, ctx } = useLeaflet();
  const marker = useRef<Marker | null>(null);
  const notify = useRef(onChange);
  const tapped = useRef(false);
  const [status, setStatus] = useState<"idle" | "busy" | string>("idle");

  useEffect(() => {
    notify.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!ctx) return;
    // Desde lejos, cada toque acerca el mapa un poco para poder afinar el punto.
    const click = (e: { latlng: Point }) => {
      tapped.current = true;
      if (ctx.map.getZoom() < 15) ctx.map.setView([e.latlng.lat, e.latlng.lng], ctx.map.getZoom() + 4);
      notify.current(toPoint(e.latlng.lat, e.latlng.lng));
    };
    ctx.map.on("click", click);
    return () => {
      ctx.map.off("click", click);
      marker.current = null;
    };
  }, [ctx]);

  useEffect(() => {
    if (!ctx) return;
    const { L, map } = ctx;
    const byTap = tapped.current;
    tapped.current = false;
    if (!value) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    if (!marker.current) {
      const m = L.marker([value.lat, value.lng], { icon: pinIcon(L, kind), draggable: true, alt: "Punto elegido" }).addTo(map);
      m.on("dragend", () => notify.current(toPoint(m.getLatLng().lat, m.getLatLng().lng)));
      marker.current = m;
      if (!byTap) map.setView([value.lat, value.lng], 16);
    } else {
      marker.current.setLatLng([value.lat, value.lng]);
      if (!byTap && !map.getBounds().contains([value.lat, value.lng])) map.setView([value.lat, value.lng], 16);
    }
  }, [ctx, value, kind]);

  function locate() {
    if (!navigator.geolocation) return setStatus("Tu navegador no permite usar la ubicación. Toca el mapa.");
    setStatus("busy");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onChange(toPoint(pos.coords.latitude, pos.coords.longitude));
        setStatus(pos.coords.accuracy > 100 ? "Ubicación aproximada: arrastra el marcador al punto exacto." : "idle");
      },
      () => setStatus("No se pudo obtener tu ubicación. Revisa el permiso o toca el mapa."),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  return (
    <div>
      <div ref={ref} role="region" aria-label="Mapa para elegir el punto" className="relative isolate z-0 h-64 w-full border border-line bg-soft" />
      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1">
        <button type="button" onClick={locate} disabled={status === "busy"} className="btn-link">
          {status === "busy" ? "Buscando…" : "Usar mi ubicación"}
        </button>
        {value && (
          <button type="button" onClick={() => onChange(null)} className="btn-link text-muted">
            Quitar punto
          </button>
        )}
      </div>
      <p aria-live="polite" className="mt-1 text-xs text-muted">
        {status !== "idle" && status !== "busy"
          ? status
          : value
            ? "Punto marcado. Acerca el mapa y arrástralo hasta el lugar exacto."
            : "Acerca el mapa y toca el lugar exacto."}
      </p>
    </div>
  );
}

// Versión para formularios: manda el punto en dos campos ocultos.
export function LocationField({ name, kind, initial }: { name: string; kind: PinKind; initial: Point | null }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <LocationPicker value={value} onChange={setValue} kind={kind} />
      <input type="hidden" name={`${name}_lat`} value={value?.lat ?? ""} />
      <input type="hidden" name={`${name}_lng`} value={value?.lng ?? ""} />
    </>
  );
}
