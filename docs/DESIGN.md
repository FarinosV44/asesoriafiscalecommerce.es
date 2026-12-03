# Diseño

## Marca (aprobada, no modificar sin el propietario)
Monograma ECC en cursiva con banda coral ascendente, separador vertical coral y «EUROPEAN / COMMERCE / COMPLIANCE». Colores del logotipo: tinta #1B1512, coral #F2462E, crema #FBF5EC, marfil #FFFBF5.

**D-054 no cambia el logotipo.** Los archivos de `public/brand/*` y `src/components/brand/logo.tsx` llevan sus colores como valores literales y no dependen de los tokens de la interfaz. La interfaz adopta otra paleta; el logotipo sigue siendo el aprobado.

Archivos (`public/brand/`): `ecc-logo.svg`, `ecc-logo-negative.svg`, `ecc-logo-mono.svg`, `ecc-logo-mono-negative.svg`, `ecc-mark*.svg`, `favicon.svg`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `og.svg` / `public/og.png`. Componente React: `src/components/brand/logo.tsx`. Generador: `scripts/brand.py`.

Pendiente de arte final: convertir textos a trazados con Helvetica licenciada; plantillas para redes sociales y papelería.

Aviso conocido: la variante clara y la negativa del logotipo pintan el «recorte» entre letras con el fondo original (crema #FBF5EC y tinta cálida #1B1512). Sobre el papel neutro y el azul tinta nuevos esa diferencia es de apenas un tono en la cabecera y se nota con mucho aumento en el pie. Si el propietario lo quiere resuelto, basta un parámetro opcional de «recorte» en `Logo`, sin tocar los archivos aprobados.

## Interfaz: «firma europea B2B» (D-054)
Dirección: sobria e internacional, como una firma profesional europea y no como una startup. Un fondo de papel neutro, el azul tinta como base de texto y secciones oscuras, y el cobre como único acento, usado con medida (botón principal, cifras destacadas, filetes). La personalidad la pone la tipografía: titulares en serif editorial sobre un texto grotesco humanista muy legible.

Tokens en `src/app/globals.css` (`@theme`). Verificados por `tests/unit/design-tokens.test.ts`, que lee los valores del CSS y exige AA.

### Paleta
| Token | Valor | Uso | Contraste |
|---|---|---|---|
| `paper-50` | #FFFFFF | tarjetas y campos | |
| `paper-100` | #F5F6F6 | fondo de página | |
| `paper-200` | #E9ECEE | sección alterna, cabeceras de tabla | |
| `ink-900` | #0C1B33 | texto principal, secciones oscuras | 15,90:1 sobre `paper-100` |
| `ink-700` | #2B3A52 | texto de párrafo | 10,60:1 sobre `paper-100` |
| `ink-500` | #515E73 | texto secundario | 6,06:1 sobre `paper-100`, 5,53:1 sobre `paper-200` |
| `ink-100` / `ink-50` | #D3DBE7 / #E9EDF3 | anillo de foco, información, selección | `ink-700` sobre `ink-50` 9,77:1 |
| `sand-300` | #D6DAE0 | filetes (decorativo) | |
| `sand-500` | #7A8494 | borde de campos y controles | 3,49:1 sobre `paper-100`, 3,78:1 sobre blanco |
| `copper-500` | #C8793C | relleno y botón principal; texto sobre fondo oscuro | tinta sobre él 5,13:1; él sobre `ink-900` 5,13:1; 3,10:1 sobre papel (solo no textual) |
| `copper-600` | #9C4F1F | cobre como texto sobre papel; hover del botón con texto blanco | 5,46:1 sobre `paper-100`, texto blanco sobre él 5,91:1 |
| `copper-700` | #7E3C14 | enlaces y hover | 7,63:1 sobre `paper-100` |
| `copper-50` / `copper-100` | #FAEFE6 / #F3DAC5 | fondos y borde de acento | `copper-600` sobre `copper-50` 5,22:1 |
| `success-700` | #1D6B43 sobre `success-50` #E6F2EB | confirmación | 6,49:1 sobre blanco, 5,64:1 sobre su fondo |
| `warning-700` | #8A5A00 sobre `warning-50` #FBF1DC | atención | 5,93:1 sobre blanco, 5,28:1 sobre su fondo |
| `danger-700` | #B3261E sobre `danger-50` #FBE9E7 | error | 6,54:1 sobre blanco, 5,58:1 sobre su fondo |

El copper-500 sobre papel no llega a 4,5:1 y no se usa como texto sobre fondo claro: ahí va `copper-600`. Los estados nunca van solos en color: llevan icono y texto (`Pill`, `Alert`).

Nombres heredados: la primera versión del sitio usaba `coral-*` y `cream-*`. Siguen funcionando como alias de `copper-*` y `paper-*` (así las páginas públicas actuales ya muestran la paleta nueva sin editarlas). El código nuevo usa `copper-*` y `paper-*`; los alias se retiran cuando se migren las páginas de captación. El panel `/admin` conserva su shell (tipografía Archivo, radios de 3 px, densidad) pero con la paleta nueva: `admin.css` ya no redefine colores, hereda papel, tinta y cobre de `globals.css` (botón principal `copper-600`, hover `copper-700`, menú activo y etiquetas sobre `copper-50`) y `tests/unit/design-tokens.test.ts` vigila que no vuelva el coral ni se cuelen colores sueltos.

### Tipografía
- Titulares (`font-display`, h1 a h4): **Newsreader Variable**, serif editorial de peso 200–800. Tamaños `text-display-xl/lg/md` con interlineado 1,04–1,12 y tracking de −0,014 a −0,028 em.
- Texto y áreas de trabajo (`font-sans`): **IBM Plex Sans Variable**, de aire institucional europeo, con cifras tabulares limpias para tablas e importes (`tabular-nums`).
- Autoalojadas con `@fontsource-variable/newsreader` y `@fontsource-variable/ibm-plex-sans` (importadas en `globals.css`); la CSP que traerá U3 solo permitirá `font-src 'self'` (hoy la CSP solo fija `frame-ancestors`). Solo se descargan los subconjuntos que usa cada página (latino y latino extendido). Sustituyen a Outfit e Inter.
- Sin división automática de guiones en español (D-010); en alemán y neerlandés sí (D-026). Las reglas `hyphens` y `:lang()` no cambian. `fit-words-box` sigue calibrado con 0,55 em por letra, que cubre la negrita de Newsreader.

### Forma y movimiento
Radios contenidos: `rounded-card` 0,875 rem, `rounded-control` 0,5 rem (todos los botones y enlaces con forma de botón, vía `buttonClasses()`; campos), `rounded-pill` solo para etiquetas y chips. Sombras con tinte azul (`shadow-card`, `shadow-soft`, `shadow-pop`). Foco visible de 3 px en tinta. Animaciones (`settle-in`, `rise-in`, `draw-route`) sin cambios y desactivadas con `prefers-reduced-motion`.

### Kit de la plataforma
- `src/components/app/ui/*`: Alert, AppLink, Card, DataTable, EmptyState, FilterBar (con SearchField), PageHeader, Pill, PremiumSelect, RouteTabs, Skeleton, StatCard/StatGrid, iconos (`AppIcon`, sobre `ui/icon`) y formateador de euros neutro (`formatMoney`, `formatCents`, `shortDate`). Se importan desde `@/components/app/ui`.
- `src/components/ui/form.tsx`: TextField, SelectField, CheckField, FormAlert, FormSuccess, SubmitButton.
- Clases CSS propias: `.form-input`, `.form-label`, `.form-optional`, `.form-hint`, `.form-error`, `.app-field`, `.app-menu`. El resto del kit usa utilidades de Tailwind y `buttonClasses()`.
- `AppLink` usa `next/link` dentro de `/app/` y un `<a>` hacia el resto del sitio (otra CSP con nonce).
- Portado de la plataforma de Asesoría Fiscal Digital con los tokens de ECC; no hay alias con los nombres de AFD.
- Las pestañas de cada pantalla las define quien la construye (`TabItem[]`); no se porta ninguna del autónomo.

## Aprobaciones del propietario
- D-054 (03/12/2026): personalidad «firma europea B2B», azul tinta y acento cobre; el logotipo aprobado no cambia.
