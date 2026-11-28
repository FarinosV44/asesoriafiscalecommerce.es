"use client";

const KEY = "ecc-entry";

/** Página de entrada, referente y UTM de la visita. Sin datos personales; se guarda en sessionStorage. */
export function captureEntry() {
  try {
    if (sessionStorage.getItem(KEY)) return;
    const u = new URL(window.location.href);
    const entry = {
      landingPage: u.pathname,
      referrer: document.referrer ? new URL(document.referrer).hostname : undefined,
      utm: {
        source: u.searchParams.get("utm_source") ?? undefined,
        medium: u.searchParams.get("utm_medium") ?? undefined,
        campaign: u.searchParams.get("utm_campaign") ?? undefined,
      },
    };
    sessionStorage.setItem(KEY, JSON.stringify(entry));
  } catch {}
}

export function readEntry(): { landingPage?: string; referrer?: string; utm?: Record<string, string | undefined> } {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? "{}");
  } catch {
    return {};
  }
}

export async function submitLead(payload: Record<string, unknown>) {
  const entry = readEntry();
  const res = await fetch("/api/leads/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...entry, sourcePage: window.location.pathname, ...payload }),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; reference?: string; error?: string; fields?: Record<string, string> };
  return { ok: res.ok && data.ok === true, ...data };
}
