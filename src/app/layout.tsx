import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { SITE_URL } from "@/lib/site";
import Navbar from "@/components/Navbar";
import { CartProvider } from "@/components/CartProvider";
import { EssenceBackground } from "@/components/EssenceDrops";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "ESSENZA · Perfumes originales", template: "%s · ESSENZA" },
  description:
    "Compra y vende perfumes originales en México. Vendedores con pruebas de autenticidad revisadas; recoge en tienda o recibe en casa.",
  openGraph: { siteName: "ESSENZA", type: "website", locale: "es_MX" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body className="min-h-screen">
        <EssenceBackground />
        <CartProvider>
          <Navbar />
          <main className="relative z-10 mx-auto max-w-[1400px] px-4 pb-24 sm:px-8">{children}</main>
          <footer className="relative z-10 border-t border-line py-10 text-center">
            <p className="eyebrow">ESSENZA · Perfumes originales · {new Date().getFullYear()}</p>
          </footer>
        </CartProvider>
      </body>
    </html>
  );
}
