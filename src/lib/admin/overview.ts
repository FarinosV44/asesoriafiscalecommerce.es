import "server-only";
import { legalWatch, legalWatchReview } from "@/content/legal-watch";
import { isIndexable, pages, pathOf } from "@/content/registry";
import { kindLabel } from "@/content/schema";
import { indexUnreviewed, isProduction, siteEnv } from "@/content/site";
import { tools } from "@/content/tools";
import { agentCatalog, toolsIndexable } from "@/lib/agent/catalog";
import type { StoredLead } from "@/lib/leads/store";
import type { LeadsDbState } from "@/lib/leads/db-probe";
import { CALENDAR_VERSION } from "@/rules/calendar";
import { RULES_REVIEW_STATUS, RULES_VERSION } from "@/rules/engine";
import { ROADMAP_REVIEW_STATUS, ROADMAP_RULES_VERSION } from "@/rules/roadmap";
import { VAT_RATES_CHECKED, VAT_RATES_REVIEW } from "@/rules/vat-rates";

/**
 * Cifras del panel de superadmin (estilo de Mobility, D-028). Todo se calcula aquí, en el servidor,
 * a partir de lo que ya existe: solicitudes en disco, fichas de revisión y variables de entorno.
 * Nunca se devuelven valores de secretos, solo si están configurados.
 */
const DAY = 86_400_000;

export function leadStats(leads: StoredLead[], now = Date.now()) {
  const since = (days: number) => leads.filter((l) => now - Date.parse(l.receivedAt) < days * DAY).length;
  const byFunnel = new Map<string, number>();
  const byStatus = new Map<string, number>();
  for (const l of leads) {
    byFunnel.set(l.funnel, (byFunnel.get(l.funnel) ?? 0) + 1);
    byStatus.set(l.status, (byStatus.get(l.status) ?? 0) + 1);
  }
  return {
    total: leads.length,
    last7: since(7),
    last30: since(30),
    open: leads.filter((l) => l.status === "nuevo").length,
    urgent: leads.filter((l) => l.urgent && l.status === "nuevo").length,
    emailPending: leads.filter((l) => l.notification.team !== "enviado").length,
    won: byStatus.get("ganado") ?? 0,
    byFunnel: [...byFunnel.entries()].sort((a, b) => b[1] - a[1]),
    byStatus,
  };
}

export const funnelLabel: Record<string, string> = {
  quick: "Presupuesto rápido",
  tool: "Herramienta",
  express: "Contacto exprés",
  intl: "Internacional",
  notify: "Aviso de apertura",
};

export function contentReview() {
  const rows = pages.map((p) => ({
    path: pathOf(p),
    title: p.navLabel,
    kind: kindLabel[p.kind],
    status: p.review.status,
    reviewer: p.review.reviewer,
    updatedAt: p.review.updatedAt,
    nextReview: p.review.nextReview,
    indexable: isIndexable(p),
  }));
  const extra = [
    { label: "Reglas de las herramientas", version: RULES_VERSION, status: RULES_REVIEW_STATUS },
    { label: "Calendario fiscal", version: CALENDAR_VERSION, status: RULES_REVIEW_STATUS },
    { label: "Hoja de ruta de lanzamiento", version: ROADMAP_RULES_VERSION, status: ROADMAP_REVIEW_STATUS },
    { label: `Tipos de IVA (revisados el ${VAT_RATES_CHECKED})`, version: VAT_RATES_CHECKED, status: VAT_RATES_REVIEW },
    { label: "Novedades normativas", version: legalWatchReview.updatedAt, status: legalWatchReview.status },
  ];
  return {
    rows,
    extra,
    approved: rows.filter((r) => r.status === "approved").length,
    pending: rows.filter((r) => r.status !== "approved").length,
    dueSoon: rows.filter((r) => r.nextReview && Date.parse(r.nextReview) - Date.now() < 30 * DAY).length,
    unverifiedWatch: legalWatch.filter((w) => !w.verified).length,
  };
}

export function seoState() {
  const catalog = agentCatalog();
  return {
    siteEnv,
    isProduction,
    indexUnreviewed,
    catalog,
    tools: tools.length,
    toolsIndexable: toolsIndexable(),
    hidden: pages.filter((p) => !isIndexable(p)).length,
  };
}

/**
 * Comprobaciones de configuración: solo si cada pieza está puesta, nunca su valor. `leadsDb` es el resultado de la sonda de la tabla
 * web_leads (db-probe.ts): lo calcula quien llama (el panel), esta función sigue siendo síncrona y pura. Sin sonda, se trata como «sin configurar».
 */
export function configChecks(leadsDb: LeadsDbState = "unconfigured") {
  const env = process.env;
  const email = !!(env.RESEND_API_KEY && env.EMAIL_FROM && env.EMAIL_TEAM_TO);
  const dbOk = leadsDb === "ok";
  return [
    { id: "env", label: "Entorno", ok: isProduction, value: siteEnv, fix: "SITE_ENV=production (o sin definir en el servidor)" },
    { id: "leadsdb", label: "Solicitudes web en Supabase (almacén principal)", ok: dbOk, value: dbOk ? "configurado y la tabla responde" : leadsDb === "failed" ? "configurado, pero la tabla web_leads no responde" : "sin configurar (solo copia en disco)", fix: "NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY y la migración web_leads" },
    { id: "leads", label: "Copia de solicitudes en disco, fuera de la app", ok: !!env.LEADS_DIR || dbOk, value: env.LEADS_DIR ? "configurada" : dbOk ? "por defecto (opcional: Supabase es el principal)" : "por defecto (se borra en cada despliegue)", fix: "LEADS_DIR=/home/<usuario>/ecc-data/leads" },
    { id: "email", label: "Correo al equipo (Resend)", ok: email, value: email ? "configurado" : "sin configurar", fix: "RESEND_API_KEY, EMAIL_FROM, EMAIL_TEAM_TO" },
    { id: "confirm", label: "Confirmación al cliente", ok: email && env.SEND_CLIENT_CONFIRMATION === "true", value: env.SEND_CLIENT_CONFIRMATION === "true" ? "activada" : "desactivada", fix: "SEND_CLIENT_CONFIRMATION=true" },
    { id: "admin", label: "Acceso al panel", ok: !!(env.ADMIN_USER && env.ADMIN_PASSWORD), value: env.ADMIN_USER ? "con usuario y contraseña" : "sin configurar", fix: "ADMIN_USER y ADMIN_PASSWORD" },
    { id: "ga", label: "Analítica (GA4, con consentimiento)", ok: !!env.NEXT_PUBLIC_GA_ID, value: env.NEXT_PUBLIC_GA_ID ? "configurada" : "sin configurar", fix: "NEXT_PUBLIC_GA_ID" },
  ];
}
