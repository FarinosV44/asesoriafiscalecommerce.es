import { notFound } from "next/navigation";
import { connection } from "next/server";
import { setAccountManagerAction } from "@/app/admin/(panel)/gestion/actions";
import { AdminShell } from "@/components/admin/shell";
import { FilterField, inputClass, ResultNotice } from "@/components/admin/list";
import { buttonSecondary, DefinitionList, PageHeader, Panel, Pill } from "@/components/admin/ui";
import { listManagerChoices, managersOf } from "@/server/admin/account-managers";
import { logAdmin } from "@/server/admin/audit";
import { listUserCompanies } from "@/server/admin/companies";
import { getUserDetail } from "@/server/admin/data";
import { RESULT_MESSAGES } from "@/server/admin/engagements-form";
import { fmtDate, fmtDateTime } from "@/server/admin/format";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";
import { isUuid, PLAN_LABEL, STATUS_LABEL } from "@/server/admin/query";

export const generateMetadata = adminMetadata("Usuario");

type Props = { params: Promise<{ id: string }>; searchParams?: Promise<{ r?: string }> };

export default async function AdminUser({ params, searchParams }: Props) {
  await connection();
  const admin = await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const u = await getUserDetail(admin, id);
  if (!u) notFound();
  await logAdmin(admin, "user.view", `/admin/usuarios/${u.id}/`, { targetId: u.id });
  const companies = await listUserCompanies(admin, u.id);
  const { r } = (await searchParams) ?? {};
  const owned = companies.filter((c) => c.ownerId === u.id);
  const [choices, managers] = await Promise.all([owned.length > 0 ? listManagerChoices(admin) : Promise.resolve([]), managersOf(admin, owned.map((c) => c.id))]);
  const sub = u.subscription;
  const effective = sub && (sub.status === "active" || sub.status === "trialing") ? sub.plan : "free";

  return (
    <AdminShell current="users">
      <PageHeader
        back={{ href: "/admin/usuarios/", label: "Usuarios" }}
        title={u.email ?? "Sin correo"}
        description={<span className="font-mono text-xs">{u.id}</span>}
        badges={
          <>
            <Pill tone={effective === "free" ? "neutral" : "success"}>Plan {PLAN_LABEL[effective] ?? effective}</Pill>
            {u.email_confirmed_at ? <Pill tone="success">correo confirmado</Pill> : <Pill tone="warning">correo sin confirmar</Pill>}
          </>
        }
      />
      <ResultNotice result={r} messages={RESULT_MESSAGES} />
      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="Cuenta y empresa" description="Metadatos de la cuenta. El NIF-IVA no se muestra: solo si consta.">
          <DefinitionList
            items={[
              { label: "Nombre", value: u.full_name ?? "—" },
              { label: "Empresa", value: u.company_name ?? "—" },
              { label: "País de establecimiento", value: u.country_of_establishment ?? "—" },
              { label: "NIF-IVA declarado", value: u.has_vat_number ? "consta (sin verificar)" : "no consta" },
              { label: "Alta", value: fmtDateTime(u.created_at) },
              { label: "Último acceso", value: fmtDateTime(u.last_sign_in_at) },
              { label: "Incorporación", value: u.onboarding_step },
              { label: "Consentimiento comercial", value: u.marketing_consent_at ? fmtDate(u.marketing_consent_at) : "no" },
              { label: "Privacidad aceptada", value: u.privacy_accepted_at ? `${fmtDate(u.privacy_accepted_at)} (versión ${u.privacy_policy_version ?? "—"})` : "pendiente" },
            ]}
          />
        </Panel>
        <div className="grid content-start gap-5">
          <Panel title="Suscripción" description="Solo lectura: la escribe el webhook de Stripe.">
            {sub ? (
              <DefinitionList
                columns={1}
                items={[
                  { label: "Plan", value: PLAN_LABEL[sub.plan] ?? sub.plan },
                  { label: "Estado", value: STATUS_LABEL[sub.status as keyof typeof STATUS_LABEL] ?? sub.status },
                  { label: "Periodicidad", value: sub.billing_interval === "year" ? "anual" : sub.billing_interval === "month" ? "mensual" : "—" },
                  { label: "Fin del periodo", value: fmtDate(sub.current_period_end) },
                  { label: "Cancela al terminar el periodo", value: sub.cancel_at_period_end ? "sí" : "no" },
                  { label: "Cambio programado", value: sub.pending_plan ? (PLAN_LABEL[sub.pending_plan] ?? sub.pending_plan) : "—" },
                  { label: "Cliente en Stripe", value: sub.stripe_customer_id ? <span className="font-mono text-xs">{sub.stripe_customer_id}</span> : "sin cliente" },
                  { label: "Actualizada", value: fmtDateTime(sub.updated_at) },
                ]}
              />
            ) : (
              <p className="text-ink-500 text-sm">Sin suscripción: plan gratuito.</p>
            )}
          </Panel>
          <Panel title="Empresas" description="Empresas a las que pertenece (nombre legal, identificador y rol). Un encargo con la app incluida da Control a toda la cuenta del propietario.">
            {companies.length === 0 ? (
              <p className="text-ink-500 text-sm">Sin empresas en la plataforma.</p>
            ) : (
              <ul className="grid gap-3">
                {companies.map((c) => (
                  <li key={c.id} className="border-sand-300 min-w-0 border-b pb-3 text-sm last:border-b-0 last:pb-0">
                    <p className="font-semibold [overflow-wrap:anywhere]">{c.legalName} <span className="text-ink-500 font-normal">({c.country} · {c.role === "owner" ? "propietario" : c.role})</span></p>
                    <p className="text-ink-500 font-mono text-xs [overflow-wrap:anywhere]">{c.id}</p>
                    {c.ownerId !== u.id ? <p className="text-ink-500 text-xs [overflow-wrap:anywhere]">Cuenta propietaria: {c.ownerEmail ?? "sin correo"}</p> : null}
                    <a className="text-coral-700 mt-1 inline-block font-semibold hover:underline" href={`/admin/gestion/?entity=${c.id}#nuevo`}>Crear encargo de gestión</a>
                    {c.ownerId === u.id ? (
                      <form action={setAccountManagerAction} className="mt-2 flex flex-wrap items-end gap-2">
                        <input type="hidden" name="entity_id" value={c.id} />
                        <input type="hidden" name="from_user" value={u.id} />
                        <FilterField label="Gestor de cuenta (plan Empresa)" className="w-full sm:w-64">
                          <select name="staff_id" defaultValue={managers.get(c.id) ?? ""} className={inputClass}>
                            <option value="">Sin gestor</option>
                            {choices.map((s) => (
                              <option key={s.userId} value={s.userId}>{s.name} ({s.role === "admin" ? "administración" : "profesional"})</option>
                            ))}
                          </select>
                        </FilterField>
                        <button type="submit" className={buttonSecondary}>Guardar gestor</button>
                      </form>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Expedientes">
            <p className="text-sm">{u.cases_total} en total, {u.cases_open} abiertos.</p>
            <a className="text-coral-700 mt-2 inline-block text-sm font-semibold hover:underline" href={`/admin/expedientes/?q=${encodeURIComponent(u.id)}`}>Ver sus expedientes</a>
          </Panel>
        </div>
      </div>
    </AdminShell>
  );
}
