"use client";

import { useEffect, useRef } from "react";
import type { Marker } from "leaflet";
import type { Point } from "@/lib/geo";
import { pinIcon, useLeaflet, type PinKind } from "./useLeaflet";

export type Pin = Point & { kind: PinKind; label: string };

export default function MapView({ pins, className = "h-80" }: { pins: Pin[]; className?: string }) {
  const { ref, ctx } = useLeaflet();
  const markers = useRef(new Map<PinKind, Marker>());
  const shown = useRef("");

  useEffect(() => {
    if (!ctx) return;
    const { L, map } = ctx;
    const current = markers.current;
    for (const [kind, m] of current)
      if (!pins.some((p) => p.kind === kind)) {
        m.remove();
        current.delete(kind);
      }
    for (const p of pins) {
      const m = current.get(p.kind);
      if (m) m.setLatLng([p.lat, p.lng]);
      else current.set(p.kind, L.marker([p.lat, p.lng], { icon: pinIcon(L, p.kind), title: p.label, alt: p.label }).addTo(map));
    }
    // Encuadra solo cuando aparece o desaparece un punto, para no mover el mapa mientras lo usan.
    const key = pins.map((p) => p.kind).join();
    if (pins.length && key !== shown.current)
      map.fitBounds(L.latLngBounds(pins.map((p) => [p.lat, p.lng])), { padding: [45, 45], maxZoom: 16 });
    shown.current = key;
  }, [ctx, pins]);

  useEffect(() => {
    const current = markers.current;
    return () => {
      current.clear();
      shown.current = "";
    };
  }, [ctx]);

  return <div ref={ref} role="region" aria-label="Mapa" className={`relative isolate z-0 w-full border border-line bg-soft ${className}`} />;
}
