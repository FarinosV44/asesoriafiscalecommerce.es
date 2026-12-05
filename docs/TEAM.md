# Usuarios de la empresa (unidad TEAM)

Hasta 3 usuarios por empresa en el plan Control (`PLAN_LIMITS.control.seats = 3`, sin límite en Empresa, 1 en Gratis). Una empresa (entidad) invita a otras cuentas con un rol; la invitación llega por correo con un enlace de un solo uso (docs/LAUNCH-PLAN.md §2.2). AFD no tiene equipos: esto es propio de ECC.

Estado: **backend hecho** (migración, funciones, servicio, correo, trabajo de caducidad y pruebas). **Faltan las pantallas** (`/app/equipo/` y `/invitacion/[token]/`), que se hacen cuando el área privada `/app/` esté integrada. Nada de esto está aplicado en ningún proyecto ni envía correos reales.

## Reglas que no se discuten
- El correo del invitado **no se guarda en claro**: solo `sha256(lower(btrim(correo)))` (`email_key`). El token del enlace son 32 bytes aleatorios en base64url (`src/lib/security/link-token.ts`, el de las ofertas); en la base solo su `sha256` (`token_hash`, único).
- Caduca a los **7 días**. Una invitación pendiente por empresa y correo: reinvitar **rota el enlace** (el anterior deja de valer), renueva los 7 días y puede cambiar el rol. Como mucho 10 envíos por invitación, 20 pendientes vigentes por empresa y 30 invitaciones nuevas al día por empresa (frenan el uso como lanzador de correo).
- **Plazas**: miembros + pendientes vigentes ≤ `plan_limit(propietario, 'seats')`. Se cuentan por cuenta de facturación (usuarios distintos de todas sus empresas, igual que el disparador de `entity_members`); quien ya ocupa una plaza (miembro de otra empresa del mismo propietario, o ya invitado a otra) no pide otra. Se comprueba bajo el bloqueo de la fila de la empresa y la repite el disparador al aceptar.
- Roles: `owner` (único: el propietario de facturación), `admin`, `member` (edita), `viewer` (solo lee). Se invita como `admin`, `member` o `viewer`.
- **El propietario no se degrada, no se quita y no sale.** Transferir la propiedad queda fuera de esta unidad. Nadie cambia su propio rol ni se quita a sí mismo (para eso, salir).
- Solo funciones `SECURITY DEFINER` con `search_path` fijo. **Nadie escribe en `entity_members` directamente**: la migración retira de `service_role` el INSERT, UPDATE y DELETE que le daba el dominio (D1). Las tablas nuevas no tienen políticas ni privilegios para nadie.
- Aceptar: solo una cuenta con sesión cuyo correo **verificado** (`email_confirmed_at`) coincide exactamente (tras `lower` y `btrim`) con el invitado. No se recortan alias `+`, ni se trata Gmail de forma especial: `ana+x@acme.de` y `ana@acme.de` son personas distintas.

## Decisiones de la unidad (a ratificar por el propietario; no tienen número en DECISIONS.md)
1. **«aal2» = `app_private.mfa_ok()`**: exige aal2 cuando la cuenta tiene un factor verificado, como `create_entity`, `delete_entity` y toda la RLS. Exigir aal2 siempre obligaría a quien no tiene TOTP a activarlo para invitar. Si el propietario lo quiere, es una línea en `app_private.team_require_user()`.
2. **Un admin invita, cambia y quita solo a `member` y `viewer`**; conceder el rol `admin`, o tocar a otro admin, es del owner. Evita que una cuenta admin comprometida cree más admins. (Esto afina el «owner/admin» del plan.)
3. **Sin pista del correo en la lista de invitaciones** (ni «a***@dominio»): el plan pide el correo en hash y un fragmento sigue siendo dato personal. La pantalla muestra rol, fecha de envío, caducidad y número de envíos; para reenviar, se vuelve a escribir el correo (la huella lo reconoce). Si hiciera falta identificar, se añade una columna `email_hint` con una migración.
4. **Los correos de los miembros solo los ven owner y admin** (`team_list`); el resto ve nombre (si lo tienen) y rol.
5. **Traza propia** (`entity_team_events`: invitar, reinvitar, revocar, aceptar, cambiar rol, quitar, salir; solo identificadores seudónimos y rol, nunca correos). No se usa `admin_audit_log` porque es del personal. Plazo de conservación: abierto (LAUNCH-PLAN §6); hoy vive lo que la empresa.
6. Las invitaciones decididas (aceptada, revocada, caducada) se **borran a los 90 días** en el barrido (la huella del correo es dato personal).

## Migración `supabase/migrations/20261206120000_team.sql` (reversión: `supabase/rollback/20261206120000_team.down.sql`)
Exige foundations, app_domain y billing. Pruebas: `tests/unit/team-migration.test.ts` (PGlite, 51 casos).

`public.entity_invitations`: `id`, `entity_id` (cascade), `email_key`, `role` (`admin|member|viewer`), `token_hash` (único), `status` (`pending|accepted|revoked|expired`), `invited_by`, `send_count` (1 a 10), `created_at`, `last_sent_at`, `expires_at`, `accepted_at/by`, `revoked_at/by`. Índice único parcial `(entity_id, email_key) where status='pending'`. Restricción de coherencia estado/fechas. Disparador `entity_invitations_guard` (vale para cualquier camino de escritura): solo inserta `pending`; bloquea la fila de la empresa y aplica los topes y las plazas; lo decidido es final; reinvitar exige hash nuevo y `send_count + 1`; empresa, huella y alta no cambian (solo se admite que el borrado de una cuenta anule `invited_by/accepted_by/revoked_by`).

`public.entity_team_events`: traza mínima (ver arriba).

`email_log.kind` admite `'entity_invite'`. RLS activada con la política restrictiva `mfa_required` y sin GRANT para `anon`, `authenticated` ni `service_role`.

### Funciones del cliente (`authenticated`, identidad del JWT; no hay parámetro de usuario ni de reloj)
Todas exigen sesión no anónima y `mfa_ok()`; sin ellas, `permission denied`.
| Función | Quién | Qué hace |
|---|---|---|
| `team_invite(p_entity, p_email, p_role, p_token_hash)` | owner, admin | Crea o reinvita; devuelve `{id, entity_id, role, expires_at, send_count, resend}`. Normaliza y valida el correo; `team_already_member` si ya es miembro |
| `team_list(p_entity)` | cualquier miembro | `{my_role, members, invitations, seats, events}`; correos, invitaciones, plazas y traza solo para owner y admin |
| `team_revoke_invitation(p_entity, p_invitation)` | owner, admin | Idempotente (`false` si ya no estaba pendiente); una aceptada da `team_invitation_unavailable` |
| `team_accept(p_token_hash)` | la cuenta invitada | Un solo uso; devuelve `{entity_id, legal_name, role, already_member}`; exige privacidad aceptada |
| `team_change_role(p_entity, p_user, p_role)` | owner, admin | `false` si ya tenía ese rol |
| `team_remove_member(p_entity, p_user)` | owner, admin | `false` si ya no era miembro; libera la plaza |
| `team_leave(p_entity)` | cualquier miembro menos el owner | Sale |

### Funciones del servidor (`service_role`)
| Función | Qué hace |
|---|---|
| `team_invitation_lookup(p_token_hash, p_now)` | Para la página previa al inicio de sesión: empresa, rol, caducidad y estado efectivo. Sin correo ni quién invita. `null` si no existe |
| `team_invitations_expire_due(p_now)` | Barrido: pendientes vencidas a `expired`; borra las decididas hace más de 90 días; devuelve cuántas caducó |

Errores de la base (mensaje estable): `permission denied` (también «no existe» y «sin segundo factor»: no se distingue), `team_invalid_data`, `team_invitation_not_found`, `team_invitation_unavailable` (pista: `expired|revoked|accepted`), `team_email_mismatch` (pista: `unverified`), `team_already_member`, `plan_limit:seats`, `hard_limit:team_invitations`, `hard_limit:team_invitations_daily`, `team_resend_limit`, `team_owner_protected`, `team_self_change`, `team_member_not_found`, `team_last_admin` (defensa en profundidad: el owner nunca falta), `privacy_not_accepted`, `team_invitation_immutable`.

## Capa de servidor (`src/server/team/`)
- `schema.ts`: roles, `normaliseInviteEmail` (igual que la base, conserva el `+alias`), validación con zod y los tipos de `team_list`.
- `service.ts`: `inviteMember`, `listTeam`, `revokeInvitation`, `acceptInvitation`, `changeMemberRole`, `removeMember`, `leaveEntity` (con el **cliente de la sesión del usuario**, nunca con service_role: la identidad es la del JWT) y `lookupInvitation`, `expireDueInvitations` (con el cliente de service_role; admiten reloj inyectado). `db` y `newToken` se inyectan.
- `errors.ts`: `TeamError` con códigos (`invalid`, `forbidden`, `invitation_not_found`, `invitation_unavailable`, `email_mismatch`, `already_member`, `seat_limit`, `limit_reached`, `owner_protected`, `self_change`, `member_not_found`, `last_admin`, `privacy_not_accepted`, `unavailable`). Lo que se registra no lleva valores.
- `links.ts`: `invitationPath(token)` = `/invitacion/<token>/`, `invitationUrl`, `tokenFromInvitationPath`, y las constantes de la cookie `ecc_invite` (httpOnly, 2 h) y la ruta `/invitacion/continuar/`.
- `invite-email.ts`: plantilla `entity_invite` en español de España e inglés (D-066). El nombre de la empresa y el de quien invita se recortan, se pasan a una línea y se escapan; el único enlace es el de la invitación.
- `invite-send.ts`: `sendInvitationEmail` por el camino normal (reserva en `email_log` a nombre de quien invita con clave `entity_invite:<invitación>:<envío>`, envío con `Idempotency-Key`, tope de 20 al día por persona que invita, nunca lanza) e `inviteAndNotify` (invita y avisa; **no devuelve el token ni el enlace**).
- `src/server/email/deliver.ts`: se añade el tipo `ExternalEmailKind` (`entity_invite`) para no tocar `EMAIL_KINDS` (que recorren otras pruebas).
- `src/server/cron/jobs/team.ts`: `teamInvitationsExpire`. **Falta registrarlo**: el integrador añade una línea a `HOUSEKEEPING_JOBS` (`src/server/cron/registry.ts`).

## Contrato para las pantallas (sin hacer)
1. **Equipo** (`/app/equipo/`, o dentro de Ajustes): `listTeam(deps(sesión), entityId)`. Con `myRole` ∈ {owner, admin} mostrar invitaciones, plazas (`seats.used` / `seats.limit`, `null` = sin límite) y la traza; para el resto, solo la lista. Acciones con Server Actions que pasan `entityId` de una empresa a la que pertenece el usuario (la base lo vuelve a comprobar). Invitar: `inviteAndNotify(team, email, {entityId, email, role}, {inviterId, inviterName, companyName, lang, origin})`; mostrar el resultado de `delivery` (`sent`, `disabled`, `suppressed`, `failed`). Mapear `seat_limit` a «tu plan no tiene más plazas» con enlace a `/planes/`.
2. **`/invitacion/[token]/`** (noindex, `no-store`, `Referrer-Policy: no-referrer`, CSP con nonce): `lookupInvitation(service, token)` para mostrar empresa y rol sin sesión; el GET **no escribe** (los escáneres de correo abren enlaces). Con sesión: botón «Aceptar» (POST) que llama a `acceptInvitation`. Sin sesión: guardar el token en la cookie `ecc_invite` (httpOnly, 2 h, `SameSite=Lax`, `Secure`) y seguir a `/acceso/?next=/invitacion/continuar/` o `/registro/` — el token NO va en `?next=`. `/invitacion/continuar/` lee la cookie, acepta y la borra. Pantallas claras para `email_mismatch` (con la pista `unverified`: «confirma tu correo»), `invitation_unavailable` (caducada, revocada, ya usada) y `invitation_not_found`.
3. Añadir `/invitacion/` a `private-paths.ts`/matcher del proxy si hace falta (ficheros compartidos del integrador) y la navegación del área privada.
4. Tras aceptar, el nuevo miembro ve la empresa por la RLS de D1 (`entity_members_select`); si el plan se redujo entre el envío y la aceptación, `team_accept` falla con `seat_limit` sin consumir la invitación.

## Pendiente fuera de esta unidad (no hecho a propósito)
- Pantallas, cookie `ecc_invite` y rutas (arriba), registro del trabajo de caducidad, enlace en la navegación.
- Transferir la propiedad de una empresa.
- Revisión de seguridad y de privacidad de TEAM (LAUNCH-PLAN §4), y plazo de conservación de la traza y de las invitaciones decididas (LAUNCH-PLAN §6; hoy, 90 días las invitaciones y sin plazo la traza).
- Qué pasa con los datos que un miembro creó al ser quitado (los expedientes y documentos son de la empresa, no de la persona; si la persona solicita el borrado de su cuenta, es la unidad U10).
- La migración está sin aplicar y sin probar contra un Supabase real (solo PGlite). **Al aplicarla**: confirmar que ninguna ruta del servidor escribe en `entity_members` con service_role (en el código actual ninguna lo hace).
