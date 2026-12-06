import { AppLink, Card } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { servicesCopy } from "@/content/platform/services-copy";
import type { PlatformLang } from "@/lib/platform-lang";
import type { ContactView } from "@/server/services/data";

/**
 * «Tu gestor de cuenta» del plan Empresa (D-081): el nombre y la credencial verificada del personal que el equipo asignó a la empresa.
 * Sin gestor todavía, un aviso neutro con el plazo (un día laborable). No lleva teléfono ni correo: el contacto va por una solicitud.
 * Quien lo monta decide si la cuenta es Empresa (`onEmpresaPlan`); a los demás planes no se les enseña. `canRequest` pone el enlace
 * a pedir un servicio (visores no escriben); es un botón secundario: la acción principal de la pantalla es otra.
 */
export function AccountManagerCard({ lang, manager, canRequest, id = "gestor" }: { lang: PlatformLang; manager: ContactView | null; canRequest: boolean; id?: string }) {
  const c = servicesCopy(lang).overview.accountManager;
  return (
    <Card id={id} title={c.title} description={c.lead} testId="account-manager" fill>
      {manager ? (
        <p className="wrap-anywhere" data-testid="account-manager-name">
          <span className="text-lg font-semibold">{manager.name}</span>
          {manager.credential && (
            <span className="text-ink-700 block text-sm">
              {c.credential}: {manager.credential}
            </span>
          )}
        </p>
      ) : (
        <div data-testid="account-manager-pending">
          <p className="font-semibold">{c.pendingTitle}</p>
          <p className="text-ink-700 mt-1">{c.pending}</p>
        </div>
      )}
      {canRequest && (
        <div className="mt-auto pt-5">
          <AppLink href="/app/servicios/solicitar/" className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })}>
            {c.write}
          </AppLink>
        </div>
      )}
    </Card>
  );
}
