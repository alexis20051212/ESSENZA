/**
 * Manchas de acuarela de colores que simulan esencias de perfume.
 * Cada color es una familia olfativa: rosa (floral), ámbar (oriental), lavanda,
 * cítrico, acuático y verde (herbal).
 */

const ESSENCES = {
  rosa: ["#f4a7b9", "#e8668a"],
  ambar: ["#f7c873", "#e0913a"],
  lavanda: ["#c3b1f0", "#8f72d9"],
  citrico: ["#f3e37c", "#d9c22e"],
  acuatico: ["#9fd8e8", "#4fa9c9"],
  verde: ["#b9dcb0", "#6fae73"],
} as const;

type Essence = keyof typeof ESSENCES;

type Stain = { e: Essence; top: string; left: string; size: number; rot: number; delay: number };

// Manchas grandes y difusas
const BG_STAINS: Stain[] = [
  { e: "rosa", top: "6%", left: "4%", size: 300, rot: 12, delay: 0 },
  { e: "lavanda", top: "28%", left: "96%", size: 320, rot: -20, delay: 2 },
  { e: "verde", top: "50%", left: "2%", size: 240, rot: -35, delay: 3 },
  { e: "ambar", top: "72%", left: "94%", size: 280, rot: 40, delay: 4 },
  { e: "acuatico", top: "96%", left: "8%", size: 280, rot: 8, delay: 1 },
];

const HERO_STAINS: Stain[] = [
  { e: "rosa", top: "12%", left: "6%", size: 230, rot: 18, delay: 0 },
  { e: "lavanda", top: "10%", left: "94%", size: 250, rot: -25, delay: 0.2 },
  { e: "ambar", top: "88%", left: "10%", size: 200, rot: -10, delay: 0.4 },
  { e: "citrico", top: "86%", left: "90%", size: 200, rot: 30, delay: 0.6 },
];

function StainBlob({ s, strong }: { s: Stain; strong?: boolean }) {
  const [light, deep] = ESSENCES[s.e];
  return (
    <div
      className="essence-stain absolute"
      style={{
        top: s.top,
        left: s.left,
        width: s.size,
        height: s.size * 0.86,
        animationDelay: `${s.delay}s`,
        ["--rot" as string]: `${s.rot}deg`,
        opacity: strong ? 0.55 : 0.28,
      }}
    >
      {/* cuerpo de la mancha: borde más intenso como la acuarela al secar */}
      <div
        className="absolute inset-0"
        style={{
          borderRadius: "58% 42% 63% 37% / 45% 58% 42% 55%",
          background: `radial-gradient(circle at 42% 40%, ${light}cc 0%, ${light}99 45%, ${deep}aa 78%, ${deep}00 100%)`,
          filter: "blur(18px)",
        }}
      />
      <div
        className="absolute inset-[12%]"
        style={{
          borderRadius: "40% 60% 45% 55% / 60% 40% 60% 40%",
          border: `2px solid ${deep}55`,
          filter: "blur(3px)",
        }}
      />
    </div>
  );
}

export function EssenceBackground() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {BG_STAINS.map((s, i) => (
        <StainBlob key={i} s={s} />
      ))}
    </div>
  );
}

export function EssenceHero() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {HERO_STAINS.map((s, i) => (
        <StainBlob key={i} s={s} strong />
      ))}
    </div>
  );
}
