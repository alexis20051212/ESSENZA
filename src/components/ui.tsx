/* eslint-disable @next/next/no-img-element */
export function Stars({ value, count, size = 12 }: { value: number | null; count?: number; size?: number }) {
  const v = value ?? 0;
  return (
    <span className="inline-flex items-center gap-1" title={value ? `${value} de 5` : "Sin calificaciones"}>
      {[1, 2, 3, 4, 5].map((i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 24 24" fill={i <= Math.round(v) ? "#111" : "none"} stroke="#111" strokeWidth="1.5">
          <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />
        </svg>
      ))}
      {count !== undefined && <span className="ml-1 text-[11px] text-muted">({count})</span>}
    </span>
  );
}

export function Avatar({ src, name, size = 28 }: { src: string | null; name: string; size?: number }) {
  if (src) return <img src={src} alt={name} width={size} height={size} className="rounded-full object-cover" style={{ width: size, height: size }} />;
  return (
    <span
      className="inline-flex items-center justify-center rounded-full bg-ink text-[10px] uppercase text-white"
      style={{ width: size, height: size }}
    >
      {name.slice(0, 1) || "?"}
    </span>
  );
}

export function VerifiedBadge({ status }: { status: string }) {
  if (status !== "verificado") return null;
  return (
    <span className="inline-flex items-center gap-1 bg-ink px-2 py-1 text-[10px] uppercase tracking-[0.16em] text-white">
      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
        <path d="m5 12 5 5L20 7" />
      </svg>
      Original verificado
    </span>
  );
}

/**
 * Foto del perfume dentro de un marco de tamaño fijo (lo define `className`,
 * normalmente aspect-[3/4]). La foto nunca cambia el tamaño del marco:
 * "cover" llena el marco recortando, "contain" muestra la foto completa.
 */
export function PerfumeImage({
  src,
  alt,
  className = "",
  fit = "cover",
}: {
  src?: string | null;
  alt: string;
  className?: string;
  fit?: "cover" | "contain";
}) {
  return (
    <div className={`relative shrink-0 overflow-hidden bg-soft ${className}`}>
      {src ? (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          className={`absolute inset-0 h-full w-full ${fit === "contain" ? "object-contain" : "object-cover"}`}
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center">
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#bbb" strokeWidth="1">
            <rect x="6" y="8" width="12" height="13" rx="2" />
            <path d="M9 8V5h6v3M10 3h4" />
          </svg>
        </div>
      )}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="border border-dashed border-line px-6 py-10 text-center text-sm text-muted">{children}</p>;
}

export function StatusTag({ children }: { children: React.ReactNode }) {
  return <span className="chip whitespace-nowrap">{children}</span>;
}
