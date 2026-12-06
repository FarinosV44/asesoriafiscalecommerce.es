"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { leaveCompany } from "@/app/(plataforma)/app/(shell)/ajustes/usuarios/actions";
import { Card } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { teamCopy } from "@/content/platform/team-copy";
import { canLeave } from "@/lib/app/team-ui";
import type { PlatformLang } from "@/lib/platform-lang";
import type { MemberRole } from "@/server/team/schema";
import { failureNotice, NoticeBox, type Notice } from "./notice";

/**
 * Salir de la empresa: cualquier miembro menos el titular (que no puede salir: se le explica). Pide confirmación. Al salir, la persona
 * ya no es miembro, así que se la lleva a la lista de empresas (si no le queda ninguna, la guarda de /app/ la lleva a la bienvenida).
 */
export function TeamLeave({ lang, entityId, myRole, plansHref }: { lang: PlatformLang; entityId: string; myRole: MemberRole; plansHref: string }) {
  const c = teamCopy(lang);
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  async function leave() {
    setNotice(null);
    setBusy(true);
    const r = await leaveCompany({ entityId }).catch(() => null);
    setBusy(false);
    if (!r) return setNotice(failureNotice(c, "unavailable"));
    if (!r.ok) {
      setConfirming(false);
      return setNotice(failureNotice(c, r.code));
    }
    router.replace("/app/equipo/");
    router.refresh();
  }

  if (!canLeave(myRole)) {
    return (
      <Card id="salir" surface="muted" title={c.leave.title} testId="team-leave">
        <p className="text-ink-700" data-testid="team-leave-owner">
          {c.leave.ownerNote}
        </p>
      </Card>
    );
  }
  return (
    <Card id="salir" title={c.leave.title} description={c.leave.lead} testId="team-leave">
      <div className="space-y-4">
        <NoticeBox notice={notice} copy={c} plansHref={plansHref} testId="team-leave-notice" />
        {confirming ? (
          <div role="group" aria-label={c.leave.button} className="space-y-3">
            <p>{c.leave.confirm}</p>
            <p className="text-ink-700 text-sm" data-testid="team-leave-cases-notice">
              {c.leave.casesNotice}
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <button type="button" className={buttonClasses({ variant: "secondary", className: "w-full sm:w-auto" })} disabled={busy} onClick={leave} data-testid="team-leave-yes">
                {c.leave.confirmYes}
              </button>
              <button type="button" className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })} disabled={busy} onClick={() => setConfirming(false)}>
                {c.leave.cancel}
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })} onClick={() => setConfirming(true)} data-testid="team-leave-button">
            {c.leave.button}
          </button>
        )}
      </div>
    </Card>
  );
}
