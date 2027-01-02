"use client";

import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";

type Ctx = { L: typeof Leaflet; map: Leaflet.Map };

// Crea un mapa de OpenStreetMap dentro del elemento. Leaflet solo funciona en el navegador.
export function useLeaflet() {
  const ref = useRef<HTMLDivElement>(null);
  const [ctx, setCtx] = useState<Ctx | null>(null);
  useEffect(() => {
    let gone = false;
    let map: Leaflet.Map | undefined;
    import("leaflet").then((mod) => {
      const L = (mod as unknown as { default?: typeof Leaflet }).default ?? mod;
      if (gone || !ref.current) return;
      map = L.map(ref.current, { scrollWheelZoom: false }).setView([23.6, -102.5], 4);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);
      setCtx({ L, map });
    });
    return () => {
      gone = true;
      map?.remove();
    };
  }, []);
  return { ref, ctx };
}

export type PinKind = "cliente" | "tienda" | "vendedor";
const LETTER: Record<PinKind, string> = { cliente: "C", tienda: "T", vendedor: "V" };

// Marcador propio: no depende de las imágenes de Leaflet.
export const pinIcon = (L: typeof Leaflet, kind: PinKind) =>
  L.divIcon({ className: `map-pin map-pin-${kind}`, html: `<span><b>${LETTER[kind]}</b></span>`, iconSize: [30, 30], iconAnchor: [15, 36] });
