"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { shareLocation, stopLocation } from "@/app/actions/tracking";
import MapView, { type Pin } from "@/components/map/MapView";
import { directionsUrl, distanceKm, distanceLabel, type Point } from "@/lib/geo";

type Live = Point & { updated_at: string };

export default function OrderMap({
  orderId,
  status,
  destination,
  store,
  pickup,
  isSeller,
  initialLive,
}: {
  orderId: string;
  status: string;
  destination: Point | null;
  store: Point | null;
  pickup: boolean;
  isSeller: boolean;
  initialLive: Live | null;
}) {
  const router = useRouter();
  const [live, setLive] = useState<Live | null>(initialLive);
  const active = !pickup && (status === "pendiente" || status === "vendido");

  // Consulta la posición cada 10 s mientras la página está a la vista.
  useEffect(() => {
    if (!active) return;
    const check = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch(`/api/pedido/${orderId}/ubicacion`, { cache: "no-store" });
        if (!r.ok) return;
        const d = (await r.json()) as { status: string; location: Live | null };
        setLive(d.location);
        if (d.status !== status) router.refresh();
      } catch {} // sin conexión: se reintenta en la siguiente vuelta
    };
    const t = setInterval(check, 10_000);
    return () => clearInterval(t);
  }, [active, orderId, status, router]);

  const shownLive = active ? live : null;
  const pins = useMemo<Pin[]>(
    () => [
      ...(store ? [{ ...store, kind: "tienda" as const, label: "Tienda" }] : []),
      ...(destination && !pickup ? [{ ...destination, kind: "cliente" as const, label: "Punto de entrega" }] : []),
      ...(shownLive ? [{ lat: shownLive.lat, lng: shownLive.lng, kind: "vendedor" as const, label: "Tu perfume va aquí" }] : []),
    ],
    [store, destination, pickup, shownLive],
  );
  const goTo = pickup ? (isSeller ? null : store ?? destination) : isSeller ? destination : null;

  return (
    <div className="space-y-4">
      {pins.length ? (
        <>
          <MapView pins={pins} className="h-[420px]" />
          <p className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
            {pins.map((p) => (
              <span key={p.kind}>
                <b className="text-ink">{p.kind[0].toUpperCase()}</b> · {p.label}
              </span>
            ))}
          </p>
        </>
      ) : (
        <p className="border border-line bg-soft px-4 py-6 text-sm text-muted">
          {pickup ? "La tienda aún no marcó su punto en el mapa." : "Este pedido no tiene un punto marcado en el mapa. Usa la dirección escrita o pregunta por el chat."}
        </p>
      )}

      {shownLive && (
        <p aria-live="polite" className="text-sm">
          {isSeller ? "Tu última ubicación compartida" : "Tu perfume va en camino"}
          {destination && ` · a ${distanceLabel(distanceKm(shownLive, destination))} en línea recta`}
          <span className="text-muted">
            {" "}
            · actualizado a las{" "}
            {new Date(shownLive.updated_at).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", timeZone: "America/Mexico_City" })}
          </span>
        </p>
      )}
      {active && !isSeller && !shownLive && (
        <p className="text-sm text-muted">Cuando el vendedor salga y comparta su ubicación, la verás aquí.</p>
      )}

      <div className="flex flex-wrap items-start gap-4">
        {goTo && (
          <a href={directionsUrl(goTo)} target="_blank" rel="noopener noreferrer" className="btn-outline">
            Cómo llegar
          </a>
        )}
        {active && isSeller && (status === "vendido" ? (
          <ShareButton orderId={orderId} onPosition={setLive} />
        ) : (
          <p className="text-xs text-muted">Marca el pedido como «Vendido» para compartir tu ubicación al salir.</p>
        ))}
      </div>
    </div>
  );
}

function ShareButton({ orderId, onPosition }: { orderId: string; onPosition: (p: Live | null) => void }) {
  const [on, setOn] = useState(false);
  const [error, setError] = useState("");
  const last = useRef(0);

  useEffect(() => {
    if (!on) return;
    let lock: WakeLockSentinel | undefined;
    let ended = false;
    // Mantiene la pantalla encendida si el teléfono lo permite: con la pantalla apagada el GPS se pausa.
    navigator.wakeLock?.request("screen").then((l) => {
      if (ended) void l.release();
      else lock = l;
    }).catch(() => {});
    const watch = navigator.geolocation.watchPosition(
      async ({ coords }) => {
        if (Date.now() - last.current < 8_000) return;
        last.current = Date.now();
        const r = await shareLocation(orderId, coords.latitude, coords.longitude).catch(() => ({ error: "Sin conexión. Reintentando…" }));
        if (ended) {
          await stopLocation(orderId).catch(() => {});
          return;
        }
        setError(r.error ?? "");
        if (!r.error) onPosition({ lat: coords.latitude, lng: coords.longitude, updated_at: new Date().toISOString() });
      },
      (e) => {
        setError(e.code === 1 ? "Permite el acceso a tu ubicación en el navegador." : "No se pudo obtener tu ubicación.");
        if (e.code === 1) setOn(false);
      },
      { enableHighAccuracy: true, maximumAge: 5_000 },
    );
    return () => {
      ended = true;
      navigator.geolocation.clearWatch(watch);
      lock?.release().catch(() => {});
    };
  }, [on, orderId, onPosition]);

  async function stop() {
    setOn(false);
    last.current = 0;
    const r = await stopLocation(orderId).catch(() => ({ error: "No se pudo dejar de compartir. Inténtalo de nuevo." }));
    setError(r.error ?? "");
    if (!r.error) onPosition(null);
  }

  return (
    <div>
      <button
        type="button"
        className={on ? "btn-outline" : "btn"}
        onClick={() => {
          if (on) return void stop();
          if (!navigator.geolocation) return setError("Tu navegador no permite compartir la ubicación.");
          setError("");
          setOn(true);
        }}
      >
        {on ? "Dejar de compartir" : "Compartir mi ubicación"}
      </button>
      <p className="mt-2 max-w-sm text-xs text-muted">
        {on
          ? "El cliente ve dónde vas. Deja esta página abierta durante el camino."
          : "Solo la ve el cliente de este pedido. Se borra al entregarlo."}
      </p>
      {error && <p role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}
