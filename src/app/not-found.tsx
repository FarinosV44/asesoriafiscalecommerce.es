import { ButtonLink } from "@/components/ui/button";

export default function NotFound() {
  return (
    <section className="container-page py-24 text-center">
      <p className="text-coral-700 text-sm font-semibold tracking-[0.14em] uppercase">Error 404</p>
      <h1 className="text-display-lg mt-4 font-bold">Esta página no existe</h1>
      <p className="text-ink-700 mx-auto mt-4 max-w-lg text-lg">Puede que el enlace haya cambiado. Vuelve al inicio o cuéntanos qué buscabas.</p>
      <div className="mt-8 flex justify-center gap-3">
        <ButtonLink href="/" variant="secondary">Ir al inicio</ButtonLink>
        <ButtonLink href="/contacto/" variant="ghost">Contactar</ButtonLink>
      </div>
    </section>
  );
}
