import { Alert, AppLink } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import type { TeamCopy } from "@/content/platform/team-copy";
import type { TeamActionCode } from "@/server/team/actions-core";
import type { DeliverOutcome } from "@/server/email/deliver";

/** Aviso de una acción de la pantalla de usuarios: siempre un texto cerrado de `team-copy.ts`, nunca el de la base de datos. */
export interface Notice {
  tone: "success" | "warn" | "error";
  text: string;
  /** Con «seat_limit»: ofrece ver los planes. */
  plans?: boolean;
}

export function failureNotice(c: TeamCopy, code: TeamActionCode): Notice {
  return { tone: "error", text: c.errors[code] ?? c.errors.unavailable, plans: code === "seat_limit" };
}

/** Resultado del envío del correo de una invitación: todo lo que no sea «sent» significa que la invitación existe pero el correo puede no haber salido. */
export function deliveryNotice(c: TeamCopy, delivery: DeliverOutcome, email: string, resend: boolean): Notice {
  switch (delivery) {
    case "sent":
      return { tone: "success", text: resend ? c.notices.resent(email) : c.notices.sent(email) };
    case "duplicate":
      return { tone: "warn", text: c.notices.duplicate(email) };
    case "suppressed":
      return { tone: "warn", text: c.notices.suppressed };
    default:
      return { tone: "warn", text: c.notices.notSent(email) };
  }
}

/** Caja del aviso (región en vivo: `status` para éxito y atención, `alert` para error), con enlace a los planes si procede. */
export function NoticeBox({ notice, copy, plansHref, testId }: { notice: Notice | null; copy: TeamCopy; plansHref: string; testId?: string }) {
  if (!notice) return null;
  return (
    <Alert tone={notice.tone === "success" ? "success" : notice.tone === "warn" ? "warn" : "error"} testId={testId ?? "team-notice"}>
      <p>{notice.text}</p>
      {notice.plans && (
        <p className="mt-3">
          <AppLink href={plansHref} className={buttonClasses({ variant: "secondary", className: "w-full sm:w-auto" })}>
            {copy.seats.seePlans}
          </AppLink>
        </p>
      )}
    </Alert>
  );
}
