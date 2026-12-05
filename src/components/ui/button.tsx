import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Icon, type IconName } from "./icon";

type Variant = "primary" | "secondary" | "ghost" | "inverse";
type Size = "md" | "lg";

// text-center: una etiqueta que se parte en varias líneas (320 px) se centra, no se queda alineada a la izquierda.
const base =
  "group inline-flex items-center justify-center gap-2 rounded-pill text-center font-semibold transition-[background-color,color,box-shadow,transform] duration-200 ease-out-soft active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60";

const variants: Record<Variant, string> = {
  // Coral de marca con texto tinta: 4,90:1 (AA); hover coral oscuro con texto blanco: 5,29:1.
  primary:
    "bg-coral-500 text-ink-900 hover:bg-coral-600 hover:text-white shadow-[inset_0_-2px_0_rgb(0_0_0/0.12)]",
  secondary:
    "bg-ink-900 text-cream-50 hover:bg-ink-700 shadow-[0_1px_0_rgb(255_255_255/0.08)_inset,0_8px_20px_-12px_rgb(27_21_18/0.6)]",
  ghost: "text-ink-900 ring-1 ring-inset ring-sand-500 hover:bg-cream-200",
  inverse: "bg-cream-100 text-ink-900 hover:bg-white",
};

const sizes: Record<Size, string> = {
  md: "min-h-11 px-5 py-2.5 text-[0.95rem]",
  lg: "min-h-13 px-7 py-3 text-base",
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
