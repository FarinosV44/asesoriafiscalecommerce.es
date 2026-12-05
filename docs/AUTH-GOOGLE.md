# Acceso con Google y confirmación de correo (ECC, U4)

Instrucciones para el propietario. Este documento no contiene credenciales y no debe contenerlas nunca: el ID y el secreto de cliente se pegan solo en el panel de Supabase, no en el repositorio, en `.env.local` ni en el chat.

ECC usa su propio proyecto de Supabase y su propio cliente OAuth de Google. No se reutiliza nada de Asesoría Fiscal Digital (D-054).

## 1. Cliente OAuth en Google Cloud

1. En Google Cloud Console, un proyecto propio de ECC (por ejemplo «European Commerce Compliance») → **APIs y servicios** → **Pantalla de consentimiento de OAuth**.
   - Tipo de usuario: externo. Nombre de la aplicación: European Commerce Compliance. Correo de asistencia y de contacto: los de la firma.
   - Dominio de la aplicación: `asesoriafiscalecommerce.es`; enlaces a la política de privacidad (`/en/privacy-notice/` en inglés, `/privacidad/` en español) y a las condiciones.
   - Ámbitos: solo `openid`, `email` y `profile` (los que no necesitan verificación de Google).
   - Publicar la aplicación («En producción»); en modo de pruebas solo entran los usuarios de prueba.
2. **Credenciales** → **Crear credenciales** → **ID de cliente de OAuth** → tipo «Aplicación web».
   - Orígenes autorizados de JavaScript: no hacen falta (el flujo es en servidor, con PKCE).
   - URI de redirección autorizados: **solo** el de Supabase, `https://<ref-del-proyecto>.supabase.co/auth/v1/callback` (el valor exacto lo muestra Supabase en Authentication → Providers → Google).
3. Guarda el ID y el secreto del cliente para el paso siguiente. No los copies a ningún otro sitio.

## 2. Supabase (proyecto de ECC)

Authentication → **Providers** → **Google**: activar y pegar ID y secreto de cliente. Dejar desactivado «Skip nonce check».

Authentication → **URL Configuration**:

- **Site URL**: `https://asesoriafiscalecommerce.es`
- **Redirect URLs** (lista permitida):
  - `https://asesoriafiscalecommerce.es/auth/callback/`
  - `https://asesoriafiscalecommerce.es/auth/callback/**`
  - Para staging o pruebas locales, las mismas rutas con su dominio (`http://localhost:3000/auth/callback/**`). Sin comodines en el dominio.

Authentication → **Sign In / Providers** → Email:

- **Confirm email: activado.** Es obligatorio: sin confirmar, no hay cuenta activa. El alta con correo no inicia sesión hasta que se pulsa el enlace.
- Longitud mínima de contraseña: 10 (igual que el formulario). Activar la protección contra contraseñas filtradas si el plan lo permite.
- **Email OTP length** (Authentication → Sign In / Providers → Email): el máximo, 10 dígitos (por defecto son 6). Nuestros enlaces llevan el `token_hash`, no el código, pero el código sigue siendo canjeable por la API de Supabase: cuanto más largo, más difícil de adivinar.
- **Email OTP expiration**: corto, 900 segundos (15 minutos) como mucho (el valor por defecto es 3600). La pantalla de contraseña nueva solo acepta una sesión nacida de un enlace de los últimos 15 minutos.
- **Require current password when updating** (Authentication → Sign In / Providers → Email; ajuste `update_password_require_current_password` de GoTrue): **activado**. Sin él, GoTrue acepta un cambio de contraseña por `PUT /auth/v1/user` desde cualquier sesión (una sesión robada o abandonada basta). Las sesiones nacidas de un enlace del correo (`otp`, `magiclink`, `recovery`) están exentas (`internal/api/factor.go`, `IsRecovery`), así que `/recuperar/nueva/` sigue funcionando; el cambio desde la cuenta pide la contraseña actual.
- **Notificaciones de seguridad** (Authentication → Emails → Notifications): activar `password_changed_enabled`, `mfa_factor_enrolled_enabled` y `mfa_factor_unenrolled_enabled`. Las acciones de ECC ya envían sus avisos por Resend, pero quien llama directamente a la API de Supabase con su sesión no pasa por ellas.
- **Before User Created hook**: no activar un hook lento. `createdByThisCall` (`src/server/auth/email-access.ts`) decide si una cuenta la ha creado esta llamada por la diferencia de `created_at` y `confirmation_sent_at` (3 s): un hook que tarde más haría que una cuenta nueva se tratara como existente (contraseña aleatoria y enlace a «elegir contraseña»; no es inseguro, pero sí molesto).

Authentication → **Email Templates**: subir las plantillas de `supabase/templates/*.html` (se generan desde `src/server/email/auth-templates.ts`; ver docs/EMAIL.md). Están en español; los correos de alta y de contraseña nueva que envía ECC por Resend salen en inglés o español según el idioma de quien los pide, y esos no pasan por las plantillas de Supabase.

## 3. Variables de entorno

| Variable | Valor | Para qué |
|---|---|---|
| `NEXT_PUBLIC_AUTH_GOOGLE_ENABLED` | `true` | Muestra «Continue with Google» en `/acceso/` y `/registro/`. Cualquier otro valor lo oculta. Se incrusta en el build: tras cambiarla hay que volver a compilar. |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | los del proyecto de ECC | Cliente de Supabase (navegador y servidor). |
| `SUPABASE_SERVICE_ROLE_KEY` y `RESEND_API_KEY` + `EMAIL_FROM` | los de ECC | Modo «Resend»: ECC genera el enlace con `auth.admin.generateLink` y envía él mismo el correo de confirmación y de contraseña nueva. Sin ellos, el formulario usa el envío de Supabase. |

No activar `NEXT_PUBLIC_AUTH_GOOGLE_ENABLED` hasta haber hecho los pasos 1 y 2: con la bandera encendida y el proveedor sin configurar, el botón lleva a un error de Supabase.

## 4. Cómo funciona el flujo

1. `/acceso/` o `/registro/` → «Continue with Google» → `supabase.auth.signInWithOAuth({ provider: "google" })` con PKCE y `redirectTo = /auth/callback/?next=<destino>`.
2. Google → Supabase → `/auth/callback/?code=…`. El servidor canjea el código por la sesión (`exchangeCodeForSession`), copia al perfil los datos de empresa si los hubiera, y redirige: al segundo factor si hay un factor TOTP verificado, a `/app/bienvenida/` si no ha terminado la incorporación, o a `next`. Cualquier `next` que no sea una ruta interna se descarta (`safeNext`).
3. Quien entra con Google por primera vez no ha escrito empresa ni país: la incorporación (`/app/bienvenida/`, U6) se los pide. La aceptación de condiciones (`/aceptar-condiciones/`) es obligatoria antes de usar `/app/`.
4. Errores del proveedor: `/acceso/?error=google` o `?error=google_cancelado` (el usuario cierra la ventana de Google). Un código desconocido no muestra nada.
5. La CSP no necesita cambios: el navegador navega a Supabase y a Google con `window.location`, no con `fetch` ni formularios.

## 5. Comprobación manual tras configurarlo

- [ ] En `/acceso/` aparece el botón y lleva a la pantalla de Google de «European Commerce Compliance».
- [ ] Una cuenta nueva con Google acaba en `/aceptar-condiciones/` o `/app/bienvenida/`, no en una página de error.
- [ ] Cancelar en Google vuelve a `/acceso/` con el aviso de cancelación.
- [ ] Un alta con correo y contraseña no deja entrar hasta pulsar el enlace del correo; el enlace abre `/auth/confirm/`, que no gasta el token hasta pulsar el botón.
- [ ] Un correo ya registrado con otra contraseña, al darse de alta de nuevo, recibe la misma pantalla «Check your email» (sin revelar que existe).
- [ ] Un mismo correo con Google y con contraseña: Supabase enlaza las identidades solo si el correo de Google está verificado. Comprobar en Authentication → Users que no se crean dos cuentas.

## 6. Pendiente del propietario

Crear el cliente (paso 1), configurar Supabase (paso 2), encender la bandera (paso 3) y la revisión jurídica de los textos de privacidad y condiciones que se enlazan desde el formulario (docs/LEGAL-REVIEW.md). La cookie funcional `ecc_lang` (idioma de la plataforma, 1 año, solo servidor) debe constar en la página de cookies.
