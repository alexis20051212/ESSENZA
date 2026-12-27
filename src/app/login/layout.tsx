import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Iniciar sesión",
  robots: { index: false }, // Google llega aquí desde cada perfume; no aporta nada en los resultados
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
