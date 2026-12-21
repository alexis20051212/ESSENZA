// Validación de fotos subidas. No se confía en el tipo ni en el nombre que manda el navegador:
// se leen los primeros bytes del archivo y la extensión se decide aquí.
// Solo JPG, PNG y WEBP (nada de SVG ni HTML, que podrían llevar código).

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

type Kind = { ext: "jpg" | "png" | "webp" | "pdf"; mime: string };

function sniff(b: Uint8Array): Kind | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: "jpg", mime: "image/jpeg" };
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { ext: "png", mime: "image/png" };
  if (
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && // RIFF
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 // WEBP
  )
    return { ext: "webp", mime: "image/webp" };
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return { ext: "pdf", mime: "application/pdf" }; // %PDF
  return null;
}

export type CheckedImage = { body: ArrayBuffer; ext: string; contentType: string };

// Devuelve la imagen lista para subir, o un mensaje de error.
// allowPdf: solo para la prueba de autenticidad (factura en PDF), que va a un bucket privado.
export async function checkImage(file: File, { allowPdf = false } = {}): Promise<CheckedImage | { error: string }> {
  if (file.size > MAX_IMAGE_BYTES) return { error: "Cada archivo debe pesar menos de 5 MB." };
  const body = await file.arrayBuffer();
  const kind = sniff(new Uint8Array(body.slice(0, 16)));
  if (!kind || (kind.ext === "pdf" && !allowPdf))
    return { error: allowPdf ? "La prueba debe ser una foto (JPG, PNG, WEBP) o un PDF." : "Solo se aceptan fotos JPG, PNG o WEBP." };
  return { body, ext: kind.ext, contentType: kind.mime };
}
