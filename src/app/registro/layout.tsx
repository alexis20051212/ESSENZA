import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Crear cuenta",
  description: "Regístrate gratis en ESSENZA para comprar perfumes originales o vender los tuyos.",
  alternates: { canonical: "/registro" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
