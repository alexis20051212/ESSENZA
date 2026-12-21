import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import Navbar from "@/components/Navbar";
import { CartProvider } from "@/components/CartProvider";
import { EssenceBackground } from "@/components/EssenceDrops";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "ESSENZA · Perfumes originales",
  description: "Compra y vende perfumes originales de vendedores verificados.",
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
