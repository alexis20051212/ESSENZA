import Link from "next/link";
import LoginForm from "./LoginForm";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <div className="mx-auto max-w-md py-20">
      <p className="eyebrow mb-3">Mi cuenta</p>
      <h1 className="heading mb-10">Iniciar sesión</h1>
      {next && <p className="mb-6 text-sm text-muted">Inicia sesión para ver los detalles y comprar perfumes.</p>}
      <LoginForm next={next ?? "/"} />
      <div className="mt-12 border-t border-line pt-8">
        <p className="eyebrow mb-4">¿No tienes cuenta?</p>
        <Link href="/registro" className="btn-outline w-full">
          Crear cuenta
        </Link>
      </div>
    </div>
  );
}
