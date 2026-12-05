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
