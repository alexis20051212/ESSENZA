"use client";

import { useState } from "react";
import { PerfumeImage } from "@/components/ui";

// Galería del detalle: marco fijo 3:4 para la foto principal y miniaturas iguales.
export default function Gallery({ images, alt }: { images: string[]; alt: string }) {
  const [i, setI] = useState(0);
  return (
    <div className="flex min-w-0 flex-col-reverse gap-3 sm:flex-row">
      {images.length > 1 && (
        <div className="flex shrink-0 gap-2 overflow-x-auto sm:w-20 sm:flex-col">
          {images.map((src, idx) => (
            <button
              key={src}
              onClick={() => setI(idx)}
              className={`w-16 shrink-0 border sm:w-full ${idx === i ? "border-ink" : "border-transparent"}`}
              aria-label={`Ver foto ${idx + 1}`}
            >
              <PerfumeImage src={src} alt={`${alt} ${idx + 1}`} className="aspect-[3/4] w-full" />
            </button>
          ))}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <PerfumeImage src={images[i]} alt={alt} fit="contain" className="mx-auto aspect-[3/4] w-full max-w-[560px]" />
      </div>
    </div>
  );
}
