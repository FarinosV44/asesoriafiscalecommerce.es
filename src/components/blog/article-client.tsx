"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";

export type TocItem = { id: string; label: string };

/** Contenido en escritorio: lista con raíl; el apartado que se lee lleva `aria-current="location"` y el raíl coral. */
export function TocDesktop({ items, title }: { items: TocItem[]; title: string }) {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    const targets = items.map((i) => document.getElementById(i.id)).filter((el): el is HTMLElement => Boolean(el));
    if (!targets.length || typeof IntersectionObserver === "undefined") return;
    const visible = new Set<string>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) (e.isIntersecting ? visible.add(e.target.id) : visible.delete(e.target.id));
        // El primero, en el orden del documento, de los que están en la franja de lectura.
        const first = items.find((i) => visible.has(i.id));
        if (first) setActive(first.id);
      },
      { rootMargin: "-96px 0px -65% 0px" },
    );
    for (const t of targets) io.observe(t);
    return () => io.disconnect();
  }, [items]);
  return (
    <nav aria-label={title} className="hidden lg:block">
      <p className="font-display text-ink-900 font-semibold">{title}</p>
      <ol className="border-sand-300 mt-3 border-l">
        {items.map((i) => (
          <li key={i.id}>
            <a
              href={`#${i.id}`}
              aria-current={active === i.id ? "location" : undefined}
              className={cn(
                "-ml-px block border-l-2 py-1.5 pr-2 pl-4 text-[0.93rem] leading-snug transition-colors motion-reduce:transition-none",
                active === i.id ? "border-coral-600 text-ink-900 font-semibold" : "text-ink-700 hover:text-ink-900 hover:border-sand-500 border-transparent",
              )}
            >
              {i.label}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Barra de lectura de 3 px bajo la cabecera. No es una animación (solo refleja el desplazamiento), así que no depende de `prefers-reduced-motion`. */
export function ReadingProgress({ targetId }: { targetId: string }) {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = document.getElementById(targetId);
      if (!el || !bar.current) return;
      const r = el.getBoundingClientRect();
      const total = r.height - window.innerHeight * 0.6;
      const done = total > 0 ? Math.min(1, Math.max(0, -r.top / total)) : 0;
      bar.current.style.transform = `scaleX(${done})`;
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [targetId]);
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-[55] h-[3px]">
      <div ref={bar} className="bg-coral-500 h-full origin-left" style={{ transform: "scaleX(0)" }} />
    </div>
  );
}

/** Copiar el enlace canónico. El aviso va en una región `aria-live="polite"` que existe siempre, para que se anuncie. */
export function CopyLink({ url, label, done }: { url: string; label: string; done: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2500);
          } catch {
            // Sin permiso del portapapeles no se muestra nada falso: el aviso solo sale si se copió.
          }
        }}
        className="text-ink-900 hover:bg-cream-200 ring-sand-500 inline-flex min-h-11 items-center gap-2 rounded-pill px-4 text-[0.93rem] font-semibold ring-1 ring-inset"
      >
        <Icon name="copy" className="size-4" />
        {label}
      </button>
      <span role="status" aria-live="polite" className="text-success-700 text-sm font-semibold">
        {copied ? done : ""}
      </span>
    </>
  );
}

/**
 * Barra de contacto fija en móvil: aparece tras un 30 % de lectura y se oculta sobre la banda final. Queda bajo el aviso de cookies
 * (z-40 frente a z-50) para que este nunca quede tapado, y respeta el área segura del dispositivo. Solo existe por debajo de 1024 px.
 */
export function StickyCta({ href, label, endId, articleId }: { href: string; label: string; endId: string; articleId: string }) {
  const [past, setPast] = useState(false);
  const [atEnd, setAtEnd] = useState(false);
  useEffect(() => {
    const onScroll = () => {
      const el = document.getElementById(articleId);
      if (!el) return;
      const r = el.getBoundingClientRect();
      setPast(-r.top > r.height * 0.3 - window.innerHeight * 0.3);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    const end = document.getElementById(endId);
    // La banda final cuenta como alcanzada también cuando ya quedó por encima de la ventana (salto rápido con Fin o con el ancla):
    // con `isIntersecting` solo, la barra reaparecería sobre el pie.
    const io =
      end && typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(([e]) => setAtEnd(e.isIntersecting || e.boundingClientRect.top < 0), { threshold: 0.05 })
        : null;
    if (end && io) io.observe(end);
    return () => {
      window.removeEventListener("scroll", onScroll);
      io?.disconnect();
    };
  }, [articleId, endId]);
  const visible = past && !atEnd;
  // Mientras la barra tapa el borde inferior, el foco y las anclas no deben quedar detrás de ella.
  useEffect(() => {
    if (!visible) return;
    const root = document.documentElement;
    const previous = root.style.scrollPaddingBottom;
    root.style.scrollPaddingBottom = "5rem";
    return () => {
      root.style.scrollPaddingBottom = previous;
    };
  }, [visible]);
  if (!visible) return null;
  return (
    <div className="border-sand-300 bg-cream-50/95 fixed inset-x-0 bottom-0 z-40 border-t px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
      <Link href={href} className="bg-coral-500 text-ink-900 hover:bg-coral-600 flex min-h-12 w-full items-center justify-center gap-2 rounded-pill px-5 text-center font-semibold hover:text-white">
        {label}
        <Icon name="arrowRight" className="size-4.5" />
      </Link>
    </div>
  );
}
