# Lecciones aprendidas

- El atributo `hidden` no oculta un elemento que también lleva una clase `display` de Tailwind (`xl:block`): renderizado condicional.
- `hyphens: auto` heredado de Mobility (pensado para alemán) parte los titulares en español.
- Turbopack traza todo el proyecto si el acceso a ficheros usa rutas dinámicas: anotar con `/*turbopackIgnore: true*/`.
- Antes de lanzar `next start`, matar el servidor anterior en el puerto: si no, se sirven chunks de otra compilación.
- El build local no puede descargar Google Fonts (lista blanca de red) desde que `src/app/admin/layout.tsx` usa `next/font/google`: compilar con `NEXT_FONT_GOOGLE_MOCKED_RESPONSES=/ruta/mock.js`. En Hostinger se descargan con normalidad.
- Los inputs de las fichas de opciones (`Chips`) están ocultos visualmente: en E2E se pulsa la etiqueta, no `check()` sobre el input.
- El BOE y EUR-Lex rechazan la herramienta de lectura web por robots.txt: citar artículos que no se han podido leer como «a verificar» en la revisión, nunca como comprobados.
