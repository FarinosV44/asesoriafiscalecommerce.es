"use client";

import { useEffect, useRef } from "react";
import { selectEntityInPlace } from "@/app/(plataforma)/app/entity-actions";
import { entityCopy } from "@/content/platform/entity-copy";
import type { PlatformLang } from "@/lib/platform-lang";
import { AppLink } from "./ui/app-link";
import { PremiumSelect } from "./ui/premium-select";

/**
 * Selector de la empresa activa del marco. Solo se pinta con más de una empresa. Es el selector de las pantallas del área privada
 * (combobox de solo selección con lista, teclado completo: flechas, Inicio, Fin, Intro, Esc y escritura) dentro de un formulario con
 * acción de servidor: al elegir se envía solo, la acción comprueba en el servidor que la empresa es de la persona y refresca la
 * pantalla con la empresa nueva. Con `key` por empresa activa, si el servidor rechaza el cambio el selector vuelve a la que
 * realmente está activa. Elegir recarga la pantalla, y el selector lo avisa con una línea visible (también la lee la tecnología de apoyo
 * como descripción del campo); escribir con el menú cerrado lo abre en vez de cambiar de empresa, y tras el cambio el foco vuelve al selector.
 */
export function EntitySwitcher({ lang, entities, activeId }: { lang: PlatformLang; entities: Array<{ id: string; name: string }>; activeId: string }) {
  const c = entityCopy(lang).switcher;
  const trigger = useRef<HTMLButtonElement | null>(null);
  const switching = useRef(false);
  // Al elegir otra empresa la pantalla se refresca y el formulario se vuelve a montar (`key`): el foco se devuelve al selector nuevo.
  useEffect(() => {
    if (switching.current) {
      switching.current = false;
      trigger.current?.focus({ preventScroll: true });
    }
  }, [activeId]);
  return (
    <div data-testid="entity-switcher" className="min-w-0 space-y-1">
      <form action={selectEntityInPlace} key={activeId} onSubmit={() => (switching.current = true)}>
        <PremiumSelect name="entityId" label={c.label} options={entities.map((e) => ({ value: e.id, label: e.name }))} defaultValue={activeId} placeholder={c.placeholder} searchPlaceholder={c.searchPlaceholder} noResultsLabel={c.noResults} hint={c.reloadHint} triggerRef={(el) => (trigger.current = el)} submitOnChange compact testId="entity-select" />
      </form>
      <p className="text-sm">
        <AppLink href="/app/equipo/" className="text-coral-600 hover:text-coral-700 inline-flex min-h-11 items-center font-semibold underline underline-offset-2">
          {c.manage}
        </AppLink>
      </p>
    </div>
  );
}
