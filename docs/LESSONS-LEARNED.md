# Lecciones aprendidas

- El atributo `hidden` no oculta un elemento que también lleva una clase `display` de Tailwind (`xl:block`): renderizado condicional.
- `hyphens: auto` heredado de Mobility (pensado para alemán) parte los titulares en español.
- Turbopack traza todo el proyecto si el acceso a ficheros usa rutas dinámicas: anotar con `/*turbopackIgnore: true*/`.
- Antes de lanzar `next start`, matar el servidor anterior en el puerto: si no, se sirven chunks de otra compilación.
