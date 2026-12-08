import AccessLayout from "../../(acceso)/layout";
import { archivo } from "../app-font";
import "../shell.css";

// La incorporación va fuera del marco de /app/ (su guarda redirige aquí) y usa el marco ligero de las pantallas de acceso:
// logotipo, selector de idioma y `<main id="contenido">`. Lleva la tipografía del área privada (`.app-shell`), no la de la web pública.
export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`app-shell ${archivo.variable}`}>
      <AccessLayout>{children}</AccessLayout>
    </div>
  );
}
