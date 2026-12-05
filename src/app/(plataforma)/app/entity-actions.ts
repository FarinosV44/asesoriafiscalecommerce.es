"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { site } from "@/content/site";
import { platformLang } from "@/lib/platform-i18n";
import { allowEntitySwitch, allowProfileUpdate } from "@/server/auth/limiters";
import { verifiedAcceptedSession } from "@/server/app/guard";
import { applyAccountFill, loadProfileChecked, type AccountFillClient, type ProfileCheckedReadClient } from "@/server/app/account-fill";
import { listMyEntities, type MembershipClient } from "@/server/app/entity";
import { accountFillPlan, createEntityCore, ENTITY_COOKIE, isSelectRedirect, roleAtLeast, updateEntityCore, UUID_RE, type CreateEntityResult, type EntityRef, type UpdateEntityResult } from "@/server/app/entity-core";
import { isProfileComplete, markOnboardingDone, ONBOARDING_DONE, type ProfileWriteClient } from "@/server/app/profile";

const ONE_YEAR_S = 60 * 60 * 24 * 365;

/** La empresa elegida es una preferencia, no una autorización: httpOnly, mismo sitio, solo bajo /app/. Se valida en cada petición. */
async function rememberEntity(id: string): Promise<void> {
  (await cookies()).set(ENTITY_COOKIE, id, { path: "/app", maxAge: ONE_YEAR_S, sameSite: "lax", httpOnly: true, secure: site.url.startsWith("https://") });
}

/**
 * Alta de una empresa (incorporación y «Añadir una empresa»). Una acción de servidor se puede invocar sin pasar por la página: la
 * sesión (con 2FA y condiciones), el límite por titular y todos los datos se comprueban aquí; el propietario de facturación sale
 * de la sesión (`create_entity` usa `auth.uid()`), nunca del formulario. Los límites del plan los aplica el disparador de la base de
 * datos: `plan_limit:entities` llega como `code: "plan_limit"` y la pantalla ofrece pasar a otro plan.
 *
 * La primera empresa también completa los datos de la cuenta (`profiles.company_*`) si faltaban (quien entró con Google), para que
 * la guarda de /app/ no vuelva a mandar a la bienvenida. Solo con el perfil leído sin error, solo los campos vacíos, con los valores
 * ya validados por el núcleo (nunca la entrada cruda) y con la condición «sigue vacío» en la propia escritura: nunca se pisa una
 * empresa de la cuenta ya escrita. La empresa creada pasa a ser la activa.
 */
export async function createEntity(input: { legalName: string; country: string; vatNumber: string; profile: unknown }): Promise<CreateEntityResult> {
  const lang = await platformLang();
  const s = await verifiedAcceptedSession();
  const result = await createEntityCore(
    {
      lang,
      signedIn: Boolean(s),
      allow: () => (s ? allowProfileUpdate(s.user.id) : true),
      create: async ({ name, country, vat }) => {
        const r = await s!.supabase.rpc("create_entity", { p_legal_name: name, p_country: country, p_vat_number: vat });
        return { id: r.data, error: r.error };
      },
      saveProfile: async (entityId, patch) => await s!.supabase.from("entities").update(patch).eq("id", entityId).select("id"),
      now: () => new Date(),
    },
    input,
  );
  if (!result.ok || !s) return result;
  const { account, ...forBrowser } = result;
  await rememberEntity(result.entityId);
  // Un error de lectura no es una cuenta vacía: sin perfil leído no se escribe nada (la guarda de la página lo resolverá).
  const read = await loadProfileChecked(s.supabase as unknown as ProfileCheckedReadClient, s.user.id);
  if (read.ok && read.profile) {
    if (isProfileComplete(read.profile)) {
      if (read.profile.onboarding_step !== ONBOARDING_DONE) await markOnboardingDone(s.supabase as unknown as ProfileWriteClient, s.user.id);
    } else {
      // Cortesía: si falla, la guarda de la página vuelve a intentarlo desde la empresa creada.
      const plan = accountFillPlan(read.profile, account);
      if (plan) await applyAccountFill(s.supabase as unknown as AccountFillClient, s.user.id, plan);
    }
  }
  revalidatePath("/app", "layout");
  return forBrowser;
}

/**
 * Edita los datos de una empresa: `entityId` explícito, comprobado contra la pertenencia y el rol (solo owner y admin) antes de
 * escribir; la cookie de empresa activa no interviene. RLS y el GRANT por columna de `entities` hacen el resto.
 */
export async function updateEntity(input: { entityId: string; legalName: string; vatNumber: string; intraEu: string; intrastat: string; profile?: unknown }): Promise<UpdateEntityResult> {
  const lang = await platformLang();
  const s = await verifiedAcceptedSession();
  // El limitador va antes de leer las pertenencias (el núcleo lo llama antes de `roleOf`): quien repite la acción no gasta lecturas.
  const result = await updateEntityCore(
    {
      lang,
      signedIn: Boolean(s),
      allow: () => (s ? allowProfileUpdate(s.user.id) : true),
      // Error de lectura de las pertenencias: el núcleo lo trata como fallo (no se escribe nada).
      roleOf: async (id) => (await listMyEntities(s!.supabase as unknown as MembershipClient, s!.user.id)).find((e) => e.id === id)?.role ?? null,
      update: async (id, patch) => await s!.supabase.from("entities").update(patch).eq("id", id).select("id"),
      now: () => new Date(),
    },
    input,
  );
  if (result.ok) revalidatePath("/app", "layout");
  return result;
}

/**
 * Pertenencia de la persona a `entityId` (explícito, nunca la cookie), con el limitador por delante de la lectura. «limited» y
 * «none» se tratan igual hacia fuera: no se cambia nada.
 */
async function memberEntity(entityId: unknown): Promise<EntityRef | null> {
  if (typeof entityId !== "string" || !UUID_RE.test(entityId)) return null;
  const s = await verifiedAcceptedSession();
  if (!s || !allowEntitySwitch(s.user.id)) return null;
  const entities = await listMyEntities(s.supabase as unknown as MembershipClient, s.user.id).catch(() => null);
  const entity = entities?.find((e) => e.id === entityId.toLowerCase());
  return entity && roleAtLeast(entity.role, "viewer") ? entity : null;
}

/**
 * Cambia la empresa activa (selector y lista de empresas). Formulario con acción de servidor: funciona sin JavaScript. El `entityId`
 * se comprueba contra la pertenencia antes de guardarlo (con límite por titular); uno ajeno no cambia nada. El destino es de una
 * lista cerrada, no una URL del formulario.
 */
export async function selectEntity(formData: FormData): Promise<void> {
  const target = formData.get("redirectTo");
  const to = isSelectRedirect(target) ? target : "/app/";
  const entity = await memberEntity(formData.get("entityId"));
  if (!entity) redirect("/app/equipo/?switch=failed");
  await rememberEntity(entity.id);
  revalidatePath("/app", "layout");
  redirect(to);
}

/** Variante para el selector del marco: se queda en la misma pantalla (la acción de servidor refresca el árbol con la cookie nueva). */
export async function selectEntityInPlace(formData: FormData): Promise<void> {
  const entity = await memberEntity(formData.get("entityId"));
  if (!entity) return;
  await rememberEntity(entity.id);
  revalidatePath("/app", "layout");
}
