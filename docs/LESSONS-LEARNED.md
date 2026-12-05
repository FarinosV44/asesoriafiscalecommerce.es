# Lecciones aprendidas

- El atributo `hidden` no oculta un elemento que también lleva una clase `display` de Tailwind (`xl:block`): renderizado condicional.
- `hyphens: auto` heredado de Mobility (pensado para alemán) parte los titulares en español.
- Turbopack traza todo el proyecto si el acceso a ficheros usa rutas dinámicas: anotar con `/*turbopackIgnore: true*/`.
- Antes de lanzar `next start`, matar el servidor anterior en el puerto: si no, se sirven chunks de otra compilación.
- El build local no puede descargar Google Fonts (lista blanca de red) desde que `src/app/admin/layout.tsx` usa `next/font/google`: compilar con `NEXT_FONT_GOOGLE_MOCKED_RESPONSES=/ruta/mock.js`. En Hostinger se descargan con normalidad.
- Los inputs de las fichas de opciones (`Chips`) están ocultos visualmente: en E2E se pulsa la etiqueta, no `check()` sobre el input.
- El BOE y EUR-Lex rechazan la herramienta de lectura web por robots.txt: citar artículos que no se han podido leer como «a verificar» en la revisión, nunca como comprobados.
- En un SVG con viewBox de origen negativo, `<rect width="100%" height="100%">` empieza en (0,0), no en el borde del viewBox: el fondo debe llevar x/y del viewBox.
- El Chrome de Playwright no trae diccionarios de separación silábica: `hyphens: auto` no hace nada en las pruebas. Para palabras compuestas largas en títulos hay que dejar sitio (`fit-words`), no confiar en el guion.
- E2E en este equipo: `CHROME_PATH="C:/Program Files/Google/Chrome/Application/chrome.exe"` (el navegador de Playwright no está instalado) y el servidor con `ADMIN_USER`/`ADMIN_PASSWORD` de prueba para la del panel.

- 05/12/2026 — `npm run build` (webpack) fallaba con `TypeError: Cannot read properties of undefined (reading 'length') at WasmHash._updateWithBuffer` tras un merge que no tocaba código de la aplicación. Causa: caché de webpack en `.next/cache` inconsistente (varias compilaciones y ramas sobre la misma carpeta). Arreglo: apartar `.next/cache` (renombrarla) y volver a compilar. No es un fallo del código.
