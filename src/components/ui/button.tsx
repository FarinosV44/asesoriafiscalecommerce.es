import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Icon, type IconName } from "./icon";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "inverse";
type Size = "md" | "lg";

const base =
  "group inline-flex items-center justify-center gap-2 rounded-pill text-center font-semibold text-balance transition-[background-color,color,box-shadow,transform] duration-200 ease-out-soft active:translate-y-px disabled:cursor-not-allowed disabled:active:translate-y-0";

const variants: Record<Variant, string> = {
  // Estados deshabilitados legibles (N7): sin atenuar con opacidad (el texto tinta sobre coral al 60 % perdía contraste); cada variante lleva su
  // propio tono apagado con contraste de texto de al menos 4,5:1 (coral-100/tinta 700, tinta 500/crema, tinta 500 sobre crema).
  // Coral de marca con texto tinta: 4,90:1 (AA); hover coral oscuro con texto blanco: 5,29:1.
  primary:
    "bg-coral-500 text-ink-900 hover:bg-coral-600 hover:text-white shadow-[inset_0_-2px_0_rgb(0_0_0/0.12)] disabled:bg-coral-100 disabled:text-ink-700 disabled:shadow-none disabled:hover:bg-coral-100 disabled:hover:text-ink-700",
  secondary:
    "bg-ink-900 text-cream-50 hover:bg-ink-700 shadow-[0_1px_0_rgb(255_255_255/0.08)_inset,0_8px_20px_-12px_rgb(27_21_18/0.6)] disabled:bg-ink-500 disabled:text-cream-50 disabled:shadow-none disabled:hover:bg-ink-500",
  ghost: "text-ink-900 ring-1 ring-inset ring-sand-500 hover:bg-cream-200 disabled:text-ink-500 disabled:ring-sand-500/60 disabled:hover:bg-transparent",
  // Acción destructiva discreta (baja de la suscripción): el mismo contorno que «ghost» en rojo. Su estado deshabilitado es propio (V1, ronda 3):
  // texto danger-700 al 90 % (4,7:1 o más sobre las tres cremas, la regla N7) y aro al 30 %; sin modificadores `!` que lo anulen desde fuera.
  danger: "text-danger-700 ring-1 ring-inset ring-danger-700/60 hover:bg-cream-200 disabled:text-danger-700/90 disabled:ring-danger-700/30 disabled:hover:bg-transparent",
  inverse: "bg-cream-100 text-ink-900 hover:bg-white disabled:opacity-70",
};

const sizes: Record<Size, string> = {
  md: "min-h-11 px-4 py-2.5 text-[0.95rem] min-[360px]:px-5",
  lg: "min-h-13 px-5 py-3 text-[0.95rem] min-[360px]:px-6 sm:px-7 sm:text-base",
};

type Common = {
  variant?: Variant;
  size?: Size;
  icon?: IconName;
  children: ReactNode;
  className?: string;
};

export function buttonClasses({
  variant = "primary",
  size = "md",
  className,
}: Pick<Common, "variant" | "size" | "className">) {
  return cn(base, variants[variant], sizes[size], className);
}

function Trailing({ icon }: { icon?: IconName }) {
  if (!icon) return null;
  return (
    <Icon
      name={icon}
      className="size-4.5 transition-transform duration-200 group-hover:translate-x-0.5"
    />
  );
}

export function ButtonLink({
  href,
  variant,
  size,
  icon,
  children,
  className,
  ...rest
}: Common & Omit<ComponentProps<typeof Link>, "className" | "children">) {
  return (
    <Link
      href={href}
      // D-057: los enlaces con parámetros (?need=, ?desde=) duplican páginas con canonical; no gastar rastreo en ellos.
      rel={typeof href === "string" && href.includes("?") ? "nofollow" : undefined}
      data-variant={variant ?? "primary"}
      className={buttonClasses({ variant, size, className })}
      {...rest}
    >
      {children}
      <Trailing icon={icon} />
    </Link>
  );
}

export function Button({
  variant,
  size,
  icon,
  children,
  className,
  type = "button",
  ...rest
}: Common & Omit<ComponentProps<"button">, "className" | "children">) {
  return (
    <button
      type={type}
      data-variant={variant ?? "primary"}
      className={buttonClasses({ variant, size, className })}
      {...rest}
    >
      {children}
      <Trailing icon={icon} />
    </button>
  );
}
