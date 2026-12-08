import type { Metadata } from "next";
import { headers } from "next/headers";
import { AccountCard } from "@/components/app/AccountCard";
import { AdminBackLink } from "@/components/app/AdminBackLink";
import { accountAvatarUrl } from "@/components/app/avatar";
import { AppNav, MobileMenu } from "@/components/app/AppNav";
import { EntitySwitcher } from "@/components/app/EntitySwitcher";
import { Logo } from "@/components/brand/logo";
import { authCopy } from "@/content/platform/auth-copy";
import { entityCopy } from "@/content/platform/entity-copy";
import { appCopy } from "@/content/platform/app-copy";
import { platformLang } from "@/lib/platform-i18n";
import { loadEntityState } from "@/server/app/entity";
import { requireAppSession } from "@/server/app/guard";
import { loadMyEntitlements } from "@/server/billing/entitlements";
import { onEmpresaPlan } from "@/content/plan-limits";
import { planCopy } from "@/content/platform/plan-copy";
import { queueSessionEmails } from "@/server/email/account-emails";
import { archivo } from "../app-font";
import "../shell.css";

export const metadata: Metadata = { robots: { index: false, follow: false, nocache: true } };

// La raíz de la plataforma ya renderiza por petición (`connection()`); lo dinámico aquí es la sesión.
export const dynamic = "force-dynamic";

/**
 * Marco del área privada: barra lateral en escritorio, menú desplegable en móvil, enlace para saltar al contenido y `<main>`.
 * Sesión, segundo factor y condiciones aceptadas se comprueban en el servidor (`requireAppSession`). El layout NO redirige a la
 * incorporación (no conoce la ruta y perdería el destino) y no se vuelve a ejecutar al navegar entre pestañas: cada página llama a
 * su propia guarda, que además exige los datos de empresa. La incorporación (`/app/bienvenida/`) queda fuera de este marco a
 * propósito, para que esa guarda no entre en bucle.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const lang = await platformLang();
  const { supabase, user, amr, sessionId, profile } = await requireAppSession("/app/");
  // Bienvenida (cuenta nueva) y aviso de inicio de sesión (sesión nueva), tras responder y sin IP: docs/EMAIL.md.
  queueSessionEmails({ lang, user, sessionId, amr, userAgent: (await headers()).get("user-agent") });
  const home = lang === "en" ? "/en/" : "/";
  const shell = appCopy(lang).shell;
  // Empresas de la persona y la activa (D4). Si no se pueden leer, el marco sigue sin selector: cada página que necesita la empresa falla por su cuenta.
  const { entities, active } = await loadEntityState(supabase, user.id).catch(() => ({ entities: [], active: null }));
  // Vista de grupo (/app/grupo/): con dos o más empresas propias, o con el plan Empresa y al menos una. Si no se puede leer el plan, solo cuentan las empresas.
  const owned = entities.filter((e) => e.role === "owner").length;
  // El plan efectivo (una lectura por petición, la misma que las pantallas) alimenta la vista de grupo y la píldora de plan de la cuenta.
  const ents = await loadMyEntitlements(supabase).catch(() => null);
  const hasGroup = owned >= 2 || (owned >= 1 && ents !== null && onEmpresaPlan(ents));
  const navCtx = { scopes: [], hasGroup };
  // Con el cobro apagado todo está abierto (`source: "open"`): la píldora diría «Empresa» sin que nadie lo haya contratado, así que no se pinta.
  const plan = ents && ents.source !== "open" ? { label: planCopy(lang).yourPlan[ents.plan], title: planCopy(lang).yourPlan.title, free: ents.plan === "free" } : null;
  const accountProps = { lang, email: user.email ?? "", company: active?.legalName ?? profile?.company_name ?? null, plan, avatarUrl: accountAvatarUrl(user.user_metadata) };
  const switcher = entities.length > 1 && active ? <EntitySwitcher lang={lang} entities={entities.map((e) => ({ id: e.id, name: e.legalName }))} activeId={active.id} /> : null;

  return (
    // Al imprimir (ficha de /app/informes/ficha/) no hay marco: ni menú, ni barra, ni selector de empresa; el contenido ocupa toda la hoja.
    <div className={`app-shell ${archivo.variable} min-h-dvh lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] print:block`}>
      <a href="#contenido" className="bg-ink-900 text-cream-50 sr-only z-[60] rounded-md px-4 py-2 focus:not-sr-only focus:fixed focus:top-3 focus:left-3 print:hidden">
        {authCopy(lang).common.skipToContent}
      </a>
      <header className="border-sand-300 bg-cream-50 sticky top-0 z-40 flex h-16 items-center justify-between gap-3 border-b px-4 lg:hidden print:hidden">
        {/* Enlace normal, no <Link>: sale de la raíz de la plataforma a la de la web pública (carga completa). */}
        <a href={home} aria-label={shell.homeLink} className="rounded-md">
          <Logo className="h-8" />
        </a>
        <MobileMenu lang={lang} ctx={navCtx}>
          <AppNav lang={lang} ctx={navCtx} />
          <div className="border-sand-300 mt-8 grid gap-3 border-t pt-5">
            <AdminBackLink lang={lang} />
            <AccountCard {...accountProps} variant="drawer" />
          </div>
        </MobileMenu>
      </header>
      {switcher && (
        <section aria-label={entityCopy(lang).switcher.label} className="border-sand-300 bg-cream-50 border-b px-4 py-3 lg:hidden print:hidden">
          {switcher}
        </section>
      )}
      {/* Barra lateral: marca y selector de empresa fijos arriba, menú con su propio desplazamiento y cuenta fija al pie (siempre a la vista, también con 13 entradas en 720 px de alto). */}
      <aside className="border-sand-300 bg-cream-50 hidden border-r lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col print:hidden">
        <div className="flex h-[4.5rem] shrink-0 items-center px-6">
          <a href={home} aria-label={shell.homeLink} className="focus-visible:outline-coral-600 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4">
            <Logo className="h-9" />
          </a>
        </div>
        {switcher && <div className="shrink-0 px-3 pb-3">{switcher}</div>}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-3 pb-7 [mask-image:linear-gradient(to_bottom,transparent,black_0.75rem,black_calc(100%-1.5rem),transparent)] [scrollbar-color:var(--color-sand-300)_transparent] [scrollbar-width:thin]">
          <AppNav lang={lang} ctx={navCtx} />
        </div>
        <div className="border-sand-300 grid shrink-0 gap-3 border-t p-3">
          <AdminBackLink lang={lang} />
          <AccountCard {...accountProps} />
        </div>
      </aside>
      <main id="contenido" tabIndex={-1} className="mx-auto w-full max-w-6xl min-w-0 px-4 py-6 outline-none sm:px-8 sm:py-8 lg:px-10 lg:py-10 print:max-w-none print:p-0">
        {children}
      </main>
    </div>
  );
}
