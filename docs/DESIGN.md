# Diseño

## Marca (aprobada, no modificar sin el propietario)
Monograma ECC en cursiva con banda coral ascendente, separador vertical coral y «EUROPEAN / COMMERCE / COMPLIANCE». Colores: tinta #1B1512, coral #F2462E, coral oscuro #C8341F, crema #FBF5EC, marfil #FFFBF5.

Archivos (`public/brand/`): `ecc-logo.svg`, `ecc-logo-negative.svg`, `ecc-logo-mono.svg`, `ecc-logo-mono-negative.svg`, `ecc-mark*.svg`, `favicon.svg`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `og.svg` / `public/og.png`. Componente React: `src/components/brand/logo.tsx`. Generador: `scripts/brand.py`.

Pendiente de arte final: convertir textos a trazados con Helvetica licenciada; plantillas para redes sociales y papelería.

## Decisión del propietario: se mantiene el diseño original
El propietario decidió conservar los colores y el aspecto originales del sitio (coral, crema, tinta cálida; Outfit e Inter; botones en píldora). Esto sustituye a la parte de paleta y tipografía de D-064 (azul tinta, cobre, papel neutro, Newsreader, IBM Plex Sans, botones de radio contenido). De D-064 se conserva el kit de interfaz de la plataforma, que ahora usa los tokens originales. El logotipo no cambia.

## Interfaz
Tokens en `src/app/globals.css` (`@theme`), heredados de Mobility. Outfit para titulares, Inter para texto, autoalojadas con `@fontsource-variable/outfit` y `@fontsource-variable/inter` (importadas en los layouts `(es)`, `(intl)` y `global-not-found`). Botón primario coral con texto tinta (contraste AA), secundario tinta. Radios grandes, sombras suaves, animaciones con `prefers-reduced-motion`. `themeColor` de los layouts públicos: crema `#FBF5EC`.

### Paleta
Verificada por `tests/unit/design-tokens.test.ts`, que lee los valores del CSS, los fija y exige AA.

| Token | Valor | Uso | Contraste |
|---|---|---|---|
| `cream-50` | #FFFBF5 | superficies elevadas (tarjetas, campos) | |
| `cream-100` | #FBF5EC | fondo de página | |
| `cream-200` | #F3E9DA | sección alterna, cabeceras de tabla | |
| `sand-300` | #E8DCCB | filetes y separadores (decorativo) | |
| `sand-500` | #8F8172 | borde de campos y controles | 3,49:1 sobre `cream-100`, 3,67:1 sobre `cream-50`, 3,15:1 sobre `cream-200` |
| `ink-900` | #1B1512 | texto principal, secciones oscuras | 16,66:1 sobre `cream-100` |
| `ink-700` | #3A312B | texto de párrafo | 11,71:1 sobre `cream-100` |
| `ink-500` | #6B5F56 | texto secundario | 5,70:1 sobre `cream-100`, 5,15:1 sobre `cream-200` |
| `coral-500` | #F2462E | relleno y botón principal | tinta sobre él 4,90:1; él sobre `ink-900` 4,90:1; 3,40:1 sobre crema (solo no textual) |
| `coral-600` | #C8341F | coral como texto sobre crema; hover del botón con texto blanco | 4,88:1 sobre `cream-100`, 5,13:1 sobre `cream-50`, blanco sobre él 5,29:1 |
| `coral-700` | #A8291A | enlaces y hover | 6,46:1 sobre `cream-100` |
| `coral-50` / `coral-100` | #FDEEEA / #FBD9D1 | fondos y bordes de acento | `coral-600` sobre `coral-50` 4,69:1 |
| `success-700` | #1D6B43 sobre `success-50` #E6F2EB | confirmación | 6,49:1 sobre blanco, 5,64:1 sobre su fondo |
| `warning-700` | #8A5A00 sobre `warning-50` #FBF1DC | atención | 5,75:1 sobre `cream-50`, 5,28:1 sobre su fondo |
| `danger-700` | #B3261E sobre `danger-50` #FBE9E7 | error | 6,34:1 sobre `cream-50`, 5,58:1 sobre su fondo |

`success-50`, `warning-50` y `danger-50` son los únicos colores añadidos a la paleta original: los necesita el kit de la plataforma (Alert, Pill, FormSuccess). `coral-500` no llega a 4,5:1 como texto sobre crema, por eso el texto coral va en `coral-600`, y sobre `cream-200` ni ése llega (4,41:1): ahí texto tinta. Los estados nunca van solos en color: llevan icono y texto (`Pill`, `Alert`).

El panel `/admin` conserva su propia paleta (`admin.css`, familia Sistema Vía: papel `#FBFAF7`, tinta `#16181D`, acento coral). No hereda los tokens del kit; `tests/unit/design-tokens.test.ts` comprueba sus contrastes con sus valores.

### Panel /admin: acabado de producto (D-094, 08/12/2026)
Misma paleta neutra de la familia Sistema Vía y mismo acento coral; cambia el acabado, tomado de los paneles de Asesoría Fiscal Digital y de DECA. Todo vive en la capa compartida (`src/app/admin/admin.css`, `src/components/admin/{shell,sidebar-nav,ui,list}.tsx`), de modo que cada página nueva lo hereda sin tocar su lógica.
- **Escala tipográfica** (`--text-*` de `.adm`): 12 / 14 / 15 / 17 / 19 / 24 / 28 px. Texto de lectura y tablas a 14 px, etiquetas a 12 px, título de página a 24 px, cifras de las tarjetas a 26 px con cifras tabulares. Antes todo el panel iba entre 12 y 15 px y las cifras a 15 px. Una prueba (`design-tokens.test.ts`) impide bajar de 14 px el texto de lectura.
- **Forma**: radios de 4 / 6 / 8 px (tarjetas 8, controles 6), sombra de un filete (`--adm-shadow`), nunca sombras grandes. Los avisos y las insignias llevan tinte, borde y texto; las insignias, además, un punto, para que el estado no dependa solo del color.
- **Menú lateral** (256 px): monograma aprobado del logotipo (componente `Mark`, sin tocar su concepto, con el fondo del panel como color de recorte), grupos plegables (Operación, Plataforma, Web, Gestión; con nada guardado, todos abiertos), un icono distinto por entrada, entrada activa con barra coral y `aria-current`, pie con la cuenta y raíl de iconos al plegarlo en escritorio. En móvil, barra superior y cajón que se cierra con Escape y devuelve el foco. Flechas, Inicio y Fin recorren el menú además de Tab.
- **Barra superior** (escritorio, fija): ruta «Superadmin / sección», entorno (Producción o Pruebas, según `SITE_ENV`), **Vista de cliente** (lleva a `/app/`, el área privada de la propia cuenta), Ver la web pública y Cerrar sesión. En móvil, las mismas acciones al pie del cajón. La vuelta, «Volver al superadmin», la pinta el área privada solo a administradores verificados (ver D-094).
- **Tablas**: cabecera fija sobre un filete (la caja se desplaza con tope de 75 % de la altura), filas alternas, tono coral al pasar el ratón, referencias sin partir. **Tarjetas de cifras** (`StatCard`): la misma caja, cifra grande, barra y color en aviso o peligro. **Avisos** (`Notice`), **secciones** (`Section`), **estados vacíos** con icono, **paginación** y **filtros** comparten tokens. La portada es: avisos que requieren atención, cifras por bloque y paneles.
- Respeta: sin desbordes de 320 a 1920 px (comprobado con maquetas estáticas de la carcasa y las primitivas), foco visible de 3 px, objetivos de 44 px en táctil, `prefers-reduced-motion`, contraste AA de cada tinte (probado). Sin selects nativos (PremiumSelect).

### Área privada /app/: acabado de producto (09/12/2026)
Mismos tokens (tinta, coral, crema, arena); cambia la tipografía y las proporciones, a la altura del panel /admin y de los paneles de Asesoría Fiscal Digital y DECA. Todo vive en el marco (`src/app/(plataforma)/app/shell.css`, `app-font.ts`, `(shell)/layout.tsx`, `bienvenida/layout.tsx`, `components/app/{AppNav,AccountCard}.tsx`, `ui/page-header.tsx`).
- **Tipografía**: Archivo (next/font, autoalojada) en texto y titulares dentro de `.app-shell`; la web pública sigue con Inter y Outfit. Los menús del selector premium se pintan dentro de `.app-shell` para heredarla.
- **Menú lateral** (17 rem): entradas de 40 px (44 px en táctil), 15 px/500, hueco de 2 px; grupos separados por espacio, con rótulo de 12 px en versalitas `ink-500`; icono de 18 px en `ink-500`; entrada activa en píldora `ink-900` con texto crema, icono coral (4,90:1 sobre tinta) y `aria-current="page"`. Marca y selector de empresa fijos arriba, menú con su propio desplazamiento (centra la activa, borde desvanecido) y cuenta fija al pie.
- **Cuenta**: avatar de 40 px con la inicial (`coral-50`/`coral-700`), empresa, correo, píldora del plan (`cream-200` gratis, `ink-900` de pago; enlace a Plan y facturas; con el cobro apagado no se pinta), idioma y «Cerrar sesión» (solo icono con nombre accesible en la barra lateral; con texto en el panel móvil). Sin foto de Google mientras la CSP no admita otros orígenes de imagen.
- **Cabecera de página**: título de 28/32 px (Archivo 700, tracking −0,03 em) y entradilla en `ink-500`; títulos de tarjeta en Archivo 650.
- **Superficie (segunda pasada)**: dentro de `.app-shell`, `--color-cream-50` vale blanco: barra lateral, tarjetas y campos en blanco sobre la página crema (`cream-100`), con filete `sand-300`. **Cuenta**: idioma como un solo botón con globo y el nombre del otro idioma, junto al icono de «Cerrar sesión», bajo un filete; foto de Google (`avatar_url`/`picture`, solo https en `*.googleusercontent.com`, `referrerPolicy="no-referrer"`) con la inicial como respaldo si falta o no carga.

### Blog compartido ES/EN (D-098, 08/12/2026)
Mismos tokens; nada nuevo en la paleta. Componentes en `src/components/blog/*` con textos por idioma en `copy.ts`.
- **Índice**: cabecera (migas, sobretítulo, H1 `text-display-lg`, entradilla de 3xl), destacado desde 4 artículos (tarjeta `cream-50` con filete `sand-300`, portada a 7/12 y texto a 5/12; apilada en móvil), filtro por tema desde 2 categorías (botones `aria-pressed` de 44 px, recuento, `role="status"`; en móvil una sola fila con desplazamiento y desvanecido; mejora progresiva: todas las tarjetas están en el HTML y el filtro solo las oculta), banda de serie (la de Amazon, con recuento calculado), rejilla de 1, 2 y 3 columnas con tarjetas del mismo alto, y banda de contacto. Sin formulario y sin «Próximamente».
- **Tarjeta**: portada SVG 1200 × 630 (tinta, cuadrícula de 48 px al 7 % de crema, motivo de ruta coral por categoría, filete coral inferior; sin texto), chip de categoría (`cream-200` con filete, texto tinta), fecha, tiempo de lectura, título como único enlace con el área completa clicable, extracto de 3 líneas y pie con «Equipo editorial de ECC»; la marca verde «Revisado por un abogado» (`success-700` sobre `success-50`, con icono) solo con revisión aprobada. Entrada con `rise-in` escalonada (70 ms), anulada con `prefers-reduced-motion`.
- **Artículo**: héroe de banda completa en `ink-900` con cuadrícula al 6 % de crema y regla coral (sin motivo del logotipo); migas, chip coral (tinta sobre coral, 4,90:1), H1 en crema, entradilla en `cream-200`, publicado, actualizado (si difiere), tiempo de lectura y enlace «Read in English» / «Leer en español» cuando hay gemelo; anillo de foco crema en la banda. Cuerpo en dos columnas desde 1024 px (8/4) dentro del `container-page` de 76 rem: columna de lectura de 46 rem (Inter 17 px / 1,7, `ink-700`; H2 `clamp(1.5rem, 1.2rem + 1vw, 2rem)` con ancla visible al pasar o enfocar; `scroll-mt-28`), caja «Lo esencial» (`cream-50`, regla coral, iconos de verificación), avisos de tres tonos (nota: `cream-100` con regla coral; plazo: `warning-50` y `warning-700` con icono; norma oficial: `cream-200` con filete, texto tinta), tablas con cabecera `cream-200`, filas alternas, primera columna fija y región enfocable con nombre, preguntas, fuentes (enlace externo con aviso para lectores de pantalla), tres lecturas relacionadas y banda de contacto. Lateral fijo (`top-28`, altura máxima con desplazamiento interno): índice con raíl y `aria-current="location"`, ficha de revisión, contacto, herramientas y compartir. En móvil: índice plegable, contacto tras la segunda sección y barra inferior fija (tras el 30 % de lectura, oculta sobre la banda final, bajo el aviso de cookies y con `env(safe-area-inset-bottom)`). Barra de lectura de 3 px (no es una animación).
- **Ficha de revisión** (`ReviewBox`): solo datos de `review`; aprobado = marca verde + revisor + fecha + próxima revisión; pendiente = marca ámbar con icono + «un abogado todavía no lo ha revisado»; adaptación inglesa de un original aprobado = nota del original revisado y de la revisión propia pendiente. El autor es la organización (ficha «ECC»), sin personas ni fotos.
- **Cobertura y Open Graph**: `/og/blog/<es|en>/<slug>.png` (next/og, 1200 × 630, prerrenderizada): mismo fondo y motivo, categoría, título (64, 56 o 48 px según la longitud), monograma aprobado sin tocar y dominio. Usa la fuente por defecto de next/og: una Outfit Bold estática (OFL) sería un recurso nuevo y la decide el propietario.
- Respeta: sin desbordes de 320 a 1920 px (maquetas estáticas), foco visible, objetivos de 44 px, `prefers-reduced-motion`, contraste AA con los pares de la tabla de paleta, fechas `en-GB` en inglés.
- **Páginas relacionadas** (D-057): fila de tarjetas `cream-50` con filete `sand-300` (tipo de página en versalitas, nombre en `font-display`, flecha coral) bajo el artículo y antes de «Sigue leyendo». **Portada**: la cuadrícula de 48 px es un fondo CSS (no repite miles de bytes por tarjeta) y el destacado ancla el motivo a la derecha (`xMaxYMid slice`) para que no se recorte con marcos altos. **Barra fija de móvil**: reserva 5 rem de `scroll-padding-bottom` mientras se ve.

### Tipografía
- Titulares (`font-display`, h1 a h4): **Outfit Variable**. Tamaños `text-display-xl/lg/md` con interlineado 1,02–1,1 y tracking de −0,02 a −0,035 em.
- Texto (`font-sans`): **Inter Variable** con `font-feature-settings: "cv11", "ss01"`.
- Sin división automática de guiones en español (D-010); en alemán y neerlandés sí (D-026). `fit-words-box` calibrado con 0,55 em por letra (Outfit negrita).

### Forma y movimiento
`rounded-card` 1,25 rem; los botones y enlaces con forma de botón son píldora (`rounded-pill`) y salen de `buttonClasses()`, que es la única fuente; campos del kit con 0,75 rem. Sombras cálidas (`shadow-card`; `shadow-soft` y `shadow-pop` para el kit). Foco visible de 3 px en tinta. Animaciones (`settle-in`, `rise-in`, `draw-route`) desactivadas con `prefers-reduced-motion`.

### Kit de la plataforma
- `src/components/app/ui/*`: Alert, AppLink, Card, DataTable, EmptyState, FilterBar (con SearchField), PageHeader, Pill, PremiumSelect, RouteTabs, Skeleton, StatCard/StatGrid, iconos (`AppIcon`, sobre `ui/icon`) y formateador de euros neutro (`formatMoney`, `formatCents`, `shortDate`). Se importan desde `@/components/app/ui`.
- `src/components/ui/form.tsx`: TextField, SelectField, CheckField, FormAlert, FormSuccess, SubmitButton.
- Clases CSS propias: `.form-input`, `.form-label`, `.form-optional`, `.form-hint`, `.form-error`, `.app-field`, `.app-menu`, y la regla de subgrid que nivela etiqueta, campo y mensajes en formularios de dos columnas desde 640 px. El resto del kit usa utilidades de Tailwind y `buttonClasses()`. La información (`info` en Alert y Pill, tarjeta `tint`) usa `cream-200` con borde `sand-300`: en la paleta cálida no hay azul informativo, y el icono y el texto distinguen el estado.
- `AppLink` usa `next/link` dentro de `/app/` y un `<a>` hacia el resto del sitio (otra CSP con nonce).
- Portado de la plataforma de Asesoría Fiscal Digital con los tokens de ECC; no hay alias con los nombres de AFD.
- Las pestañas de cada pantalla las define quien la construye (`TabItem[]`); no se porta ninguna del autónomo.

### Correos
`src/server/email/layout.ts` y `supabase/templates/*` (generadas con `UPDATE_EMAIL_TEMPLATES=1 npx vitest run tests/unit/email-auth-templates.test.ts`) usan tinta #1B1512, coral #F2462E y crema #FBF5EC. El botón lleva texto tinta sobre coral (4,90:1; el blanco sobre coral no llega a 4,5:1), forma de píldora y, al pasar el ratón, blanco sobre coral oscuro (5,29:1). Enlaces y títulos de ficha en coral oscuro #C8341F (5,29:1 sobre blanco, 4,88:1 sobre crema). Modo oscuro con tinta cálida. Contrastes de todos los pares en `tests/unit/email-brand-colors.test.ts`.

## Aprobaciones del propietario
- D-062 (propietario, 03/12/2026): plataforma completa por fases; el kit de interfaz de la plataforma viene de ahí.
- Propietario (04/12/2026): se mantienen los colores y el aspecto originales del sitio; se retira la paleta azul tinta y cobre de D-064 y sus tipografías.
