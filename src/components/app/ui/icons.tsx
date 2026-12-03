import { Icon, type IconName } from "@/components/ui/icon";

export type AppIconName = IconName;

/** Icono del área privada: el mismo conjunto que el resto del sitio (`ui/icon`), decorativo y que no se encoge en flex. */
export function AppIcon({ name, className = "size-5", strokeWidth }: { name: AppIconName; className?: string; strokeWidth?: number }) {
  return <Icon name={name} className={`shrink-0 ${className}`} strokeWidth={strokeWidth} />;
}
